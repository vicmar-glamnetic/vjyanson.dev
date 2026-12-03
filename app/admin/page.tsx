import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { ADMIN_COOKIE, isValidSession } from "@/lib/admin-auth";
import { db, ensureSchema, firstSourceSql } from "@/lib/analytics";
import { login, logout } from "./actions";

export const metadata: Metadata = {
  title: "Admin — Visitors",
  robots: { index: false, follow: false },
};

const RANGES = { "1": "Today", "7": "7 days", "30": "30 days", "90": "90 days" } as const;
type RangeKey = keyof typeof RANGES;
const TZ = "Asia/Manila";

type Row = Record<string, unknown>;

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const authed = await isValidSession((await cookies()).get(ADMIN_COOKIE)?.value);

  if (!authed) return <Login error={params.error === "1"} />;

  const range: RangeKey =
    typeof params.range === "string" && params.range in RANGES
      ? (params.range as RangeKey)
      : "7";

  return (
    <main className="min-h-screen bg-canvas text-ink">
      <div className="mx-auto max-w-6xl px-5 py-10">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-ink-3">vjyanson.com</p>
            <h1 className="font-display text-3xl font-semibold">Visitors</h1>
          </div>
          <div className="flex items-center gap-4">
            <nav className="flex rounded-md border border-line bg-paper text-sm">
              {(Object.keys(RANGES) as RangeKey[]).map((k) => (
                <Link
                  key={k}
                  href={`/admin?range=${k}`}
                  className={`px-3 py-1.5 first:rounded-l-md last:rounded-r-md ${
                    k === range ? "bg-ink text-paper" : "text-ink-2 hover:bg-canvas"
                  }`}
                >
                  {RANGES[k]}
                </Link>
              ))}
            </nav>
            <form action={logout}>
              <button className="text-sm text-ink-3 hover:text-ink">Sign out</button>
            </form>
          </div>
        </header>
        <Dashboard days={Number(range)} />
      </div>
    </main>
  );
}

async function Dashboard({ days }: { days: number }) {
  if (!process.env.DATABASE_URL) {
    return (
      <p className="mt-10 rounded-md border border-line bg-paper p-6 text-ink-2">
        <code>DATABASE_URL</code> is not set, so nothing is being recorded yet.
      </p>
    );
  }

  await ensureSchema();
  const sql = db();
  // "Today" means since midnight Manila time; otherwise the last N days.
  const since =
    days === 1
      ? sql`date_trunc('day', now() AT TIME ZONE ${TZ}) AT TIME ZONE ${TZ}`
      : sql`now() - make_interval(days => ${days})`;

  const firstSource = firstSourceSql(sql, since);

  const [totals, inq, daily, pages, referrers, countries, devices, recent, clicks, inquiries] = await Promise.all([
    sql`SELECT count(*)::int AS views, count(DISTINCT visitor)::int AS visitors
        FROM pageviews WHERE ts >= ${since}`,
    sql`SELECT count(*)::int AS n FROM events WHERE name = 'inquiry' AND ts >= ${since}`,
    days === 1
      ? sql`SELECT to_char(date_trunc('hour', ts AT TIME ZONE ${TZ}), 'HH24:00') AS label,
                   count(*)::int AS views, count(DISTINCT visitor)::int AS visitors
            FROM pageviews WHERE ts >= ${since} GROUP BY 1 ORDER BY 1`
      : sql`SELECT to_char(d, 'Mon DD') AS label,
                   coalesce(count(p.id), 0)::int AS views,
                   count(DISTINCT p.visitor)::int AS visitors
            FROM generate_series(
                   (now() AT TIME ZONE ${TZ})::date - (${days}::int - 1),
                   (now() AT TIME ZONE ${TZ})::date, '1 day') AS d
            LEFT JOIN pageviews p ON (p.ts AT TIME ZONE ${TZ})::date = d
            GROUP BY d ORDER BY d`,
    sql`SELECT path AS label, count(*)::int AS n FROM pageviews
        WHERE ts >= ${since} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
    sql`SELECT source AS label, count(*)::int AS n
        FROM (${firstSource}) s GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
    sql`SELECT coalesce(country, '??') AS label, count(DISTINCT visitor)::int AS n
        FROM pageviews WHERE ts >= ${since} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
    sql`SELECT device || ' · ' || browser AS label, count(DISTINCT visitor)::int AS n
        FROM pageviews WHERE ts >= ${since} GROUP BY 1 ORDER BY 2 DESC LIMIT 8`,
    sql`SELECT to_char(ts AT TIME ZONE ${TZ}, 'Mon DD, HH12:MI AM') AS at, path,
               coalesce(source, referrer) AS referrer, country, city, device, browser
        FROM pageviews ORDER BY ts DESC LIMIT 25`,
    sql`SELECT label, count(DISTINCT visitor)::int AS n FROM events
        WHERE name = 'click' AND ts >= ${since} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
    sql`SELECT to_char(e.ts AT TIME ZONE ${TZ}, 'Mon DD, HH12:MI AM') AS at, e.label AS type,
               coalesce(s.source, 'Unknown') AS source
        FROM events e
        LEFT JOIN LATERAL (
          SELECT coalesce(source, referrer, 'Direct / none') AS source FROM pageviews p
          WHERE p.visitor = e.visitor AND p.ts <= e.ts
          ORDER BY (p.source IS NULL AND p.referrer IS NULL), p.ts LIMIT 1
        ) s ON true
        WHERE e.name = 'inquiry' AND e.ts >= ${since}
        ORDER BY e.ts DESC LIMIT 20`,
  ]);

  const t = totals[0] as { views: number; visitors: number };
  const inquiryCount = Number(inq[0].n);

  return (
    <div className="mt-8 space-y-8">
      <section className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3">
        <Stat label="Unique visitors" value={t.visitors} />
        <Stat label="Page views" value={t.views} />
        <Stat
          label="Inquiries"
          value={inquiryCount}
          note={t.visitors ? `${((inquiryCount / t.visitors) * 100).toFixed(1)}% of visitors` : undefined}
        />
      </section>

      <section className="rounded-lg border border-line bg-paper p-5">
        <h2 className="mb-4 text-sm font-medium text-ink-2">
          Visitors per {days === 1 ? "hour" : "day"}
        </h2>
        <BarChart rows={daily as Row[]} />
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <List title="Top pages" unit="views" rows={pages as Row[]} />
        <List title="Where they came from" unit="visitors" rows={referrers as Row[]} />
        <List title="Countries" unit="visitors" rows={(countries as Row[]).map(withFlag)} />
        <List title="Devices" unit="visitors" rows={devices as Row[]} />
        <List title="Clicks" unit="visitors" rows={clicks as Row[]} />
        <div className="rounded-lg border border-line bg-paper p-5">
          <div className="mb-3 flex justify-between text-sm">
            <h2 className="font-medium text-ink-2">Inquiries</h2>
            <span className="text-ink-3">came from</span>
          </div>
          {inquiries.length === 0 ? (
            <p className="text-sm text-ink-3">No inquiries in this period.</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {(inquiries as Row[]).map((r, i) => (
                <li key={i} className="flex justify-between gap-4 py-2">
                  <span>
                    <span className="block">{(r.type as string) ?? "Contact form"}</span>
                    <span className="font-mono text-xs text-ink-3">{String(r.at)}</span>
                  </span>
                  <span className="text-right text-ink-2">{String(r.source)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="rounded-lg border border-line bg-paper">
        <h2 className="border-b border-line px-5 py-3 text-sm font-medium text-ink-2">
          Latest visits
        </h2>
        {recent.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-3">No visits recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-ink-3">
                <tr>
                  {["When (PH time)", "Page", "From", "Location", "Device"].map((h) => (
                    <th key={h} className="px-5 py-2 font-normal">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(recent as Row[]).map((r, i) => (
                  <tr key={i} className="border-t border-line">
                    <td className="whitespace-nowrap px-5 py-2 font-mono text-xs text-ink-2">{String(r.at)}</td>
                    <td className="px-5 py-2">{String(r.path)}</td>
                    <td className="px-5 py-2 text-ink-2">{(r.referrer as string) ?? "—"}</td>
                    <td className="px-5 py-2 text-ink-2">
                      {[r.city, r.country].filter(Boolean).join(", ") || "—"}
                    </td>
                    <td className="px-5 py-2 text-ink-2">{`${r.device} · ${r.browser}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="bg-paper p-6">
      <p className="text-sm text-ink-3">{label}</p>
      <p className="mt-1 font-display text-4xl font-semibold tabular-nums">
        {value.toLocaleString()}
      </p>
      {note && <p className="mt-1 text-xs text-ink-3">{note}</p>}
    </div>
  );
}

function BarChart({ rows }: { rows: Row[] }) {
  if (rows.length === 0) return <p className="text-sm text-ink-3">No data yet.</p>;
  const max = Math.max(1, ...rows.map((r) => Number(r.visitors)));
  const step = Math.ceil(rows.length / 10);
  return (
    <div>
      <div className="flex h-40 items-end gap-1">
        {rows.map((r, i) => (
          <div
            key={i}
            className="group relative flex h-full flex-1 items-end"
            title={`${r.label}: ${r.visitors} visitors, ${r.views} views`}
          >
            <div
              className="w-full rounded-t-sm bg-brand transition-colors group-hover:bg-brand-dark"
              style={{ height: `${(Number(r.visitors) / max) * 100}%`, minHeight: Number(r.visitors) ? 2 : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-1 font-mono text-[10px] text-ink-3">
        {rows.map((r, i) => (
          <span key={i} className="flex-1 truncate text-center">
            {i % step === 0 ? String(r.label) : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

function List({ title, unit, rows }: { title: string; unit: string; rows: Row[] }) {
  const max = Math.max(1, ...rows.map((r) => Number(r.n)));
  return (
    <div className="rounded-lg border border-line bg-paper p-5">
      <div className="mb-3 flex justify-between text-sm">
        <h2 className="font-medium text-ink-2">{title}</h2>
        <span className="text-ink-3">{unit}</span>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-ink-3">No data yet.</p>
      ) : (
        <ul className="space-y-1">
          {rows.map((r, i) => (
            <li key={i} className="relative flex justify-between rounded px-2 py-1 text-sm">
              <span
                className="absolute inset-y-0 left-0 rounded bg-brand-tint"
                style={{ width: `${(Number(r.n) / max) * 100}%` }}
              />
              <span className="relative truncate pr-4">{String(r.label)}</span>
              <span className="relative tabular-nums text-ink-2">{Number(r.n).toLocaleString()}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function withFlag(r: Row): Row {
  const code = String(r.label);
  if (!/^[A-Z]{2}$/.test(code)) return { ...r, label: "Unknown" };
  const flag = String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0)));
  let name = code;
  try {
    name = new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {}
  return { ...r, label: `${flag} ${name}` };
}

function Login({ error }: { error: boolean }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-5">
      <form action={login} className="w-full max-w-sm rounded-lg border border-line bg-paper p-6">
        <h1 className="font-display text-2xl font-semibold">Admin</h1>
        <label className="mt-5 block text-sm text-ink-2" htmlFor="password">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          autoFocus
          required
          className="mt-1 w-full rounded-md border border-line-strong px-3 py-2 outline-none focus:border-brand"
        />
        {error && <p className="mt-2 text-sm text-red-600">Wrong password.</p>}
        <button className="mt-4 w-full rounded-md bg-ink py-2 text-sm font-medium text-paper hover:bg-ink-2">
          Sign in
        </button>
        {!process.env.ADMIN_PASSWORD && (
          <p className="mt-3 text-xs text-ink-3">ADMIN_PASSWORD is not set on the server.</p>
        )}
      </form>
    </main>
  );
}
