import { neon } from "@neondatabase/serverless";

export function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return neon(url);
}

let ready: Promise<unknown> | null = null;

/** Creates the table on first use so no manual migration is needed. */
export function ensureSchema() {
  if (!ready) {
    const sql = db();
    ready = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS pageviews (
          id         BIGSERIAL PRIMARY KEY,
          ts         TIMESTAMPTZ NOT NULL DEFAULT now(),
          path       TEXT NOT NULL,
          referrer   TEXT,
          country    TEXT,
          city       TEXT,
          device     TEXT,
          browser    TEXT,
          visitor    TEXT NOT NULL
        )`;
      await sql`CREATE INDEX IF NOT EXISTS pageviews_ts_idx ON pageviews (ts)`;
      // Tagged links: ?ref=upwork or ?utm_source=linkedin
      await sql`ALTER TABLE pageviews ADD COLUMN IF NOT EXISTS source TEXT`;
      // Inquiries (contact form sent) and clicks (outbound links, email, WhatsApp)
      await sql`
        CREATE TABLE IF NOT EXISTS events (
          id       BIGSERIAL PRIMARY KEY,
          ts       TIMESTAMPTZ NOT NULL DEFAULT now(),
          name     TEXT NOT NULL,
          label    TEXT,
          visitor  TEXT NOT NULL
        )`;
      await sql`CREATE INDEX IF NOT EXISTS events_ts_idx ON events (ts)`;
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

const BOT_RE =
  /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|pingdom|monitor|curl|wget|python|vercel/i;

export function isBot(ua: string) {
  return !ua || BOT_RE.test(ua);
}

export function deviceOf(ua: string) {
  if (/ipad|tablet/i.test(ua)) return "Tablet";
  if (/mobi|iphone|android/i.test(ua)) return "Mobile";
  return "Desktop";
}

export function browserOf(ua: string) {
  if (/edg\//i.test(ua)) return "Edge";
  if (/opr\/|opera/i.test(ua)) return "Opera";
  if (/samsungbrowser/i.test(ua)) return "Samsung";
  if (/firefox|fxios/i.test(ua)) return "Firefox";
  if (/chrome|crios/i.test(ua)) return "Chrome";
  if (/safari/i.test(ua)) return "Safari";
  return "Other";
}

/** Anonymous daily visitor id: same person counts once per day, no cookies, no stored IP. */
export async function visitorId(ip: string, ua: string) {
  const day = new Date().toISOString().slice(0, 10);
  const salt = process.env.ADMIN_PASSWORD ?? "";
  const data = new TextEncoder().encode(`${day}|${ip}|${ua}|${salt}`);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Buffer.from(hash).toString("hex").slice(0, 32);
}

/** Identity and location of the person behind a request. */
export async function requestInfo(headers: Headers) {
  const ua = headers.get("user-agent") ?? "";
  const ip = (headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const cityRaw = headers.get("x-vercel-ip-city");
  return {
    ua,
    bot: isBot(ua),
    visitor: await visitorId(ip, ua),
    country: headers.get("x-vercel-ip-country"),
    city: cityRaw ? decodeURIComponent(cityRaw) : null,
  };
}

/** `?ref=upwork` or `?utm_source=LinkedIn` → "upwork" / "linkedin". */
export function sourceFromSearch(search: string) {
  try {
    const q = new URLSearchParams(search);
    const raw = q.get("ref") ?? q.get("utm_source") ?? q.get("source");
    const clean = raw?.toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 40);
    return clean || null;
  } catch {
    return null;
  }
}

export async function recordEvent(name: string, label: string | null, visitor: string) {
  await ensureSchema();
  await db()`INSERT INTO events (name, label, visitor) VALUES (${name}, ${label}, ${visitor})`;
}

/**
 * Where each visitor came from: the first tagged source or referrer we saw from
 * them in the window. Use as a subquery: (visitor, source).
 */
export function firstSourceSql(sql: ReturnType<typeof db>, since: unknown, until?: unknown) {
  return sql`
    SELECT DISTINCT ON (visitor) visitor,
           coalesce(source, referrer, 'Direct / none') AS source
    FROM pageviews
    WHERE ts >= ${since} ${until ? sql`AND ts < ${until}` : sql``}
    ORDER BY visitor, (source IS NULL AND referrer IS NULL), ts`;
}
