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
