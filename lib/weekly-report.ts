import { db, ensureSchema, firstSourceSql } from "@/lib/analytics";

const TZ = "Asia/Manila";

type Row = { label: string; n: number };

export type WeeklyReport = {
  rangeLabel: string;
  visitors: number;
  views: number;
  prevVisitors: number;
  prevViews: number;
  inquiries: number;
  prevInquiries: number;
  inquiryList: { type: string; source: string }[];
  clicks: Row[];
  daily: { label: string; n: number }[];
  sources: Row[];
  countries: Row[];
  devices: Row[];
};

/** Last full week, Monday 00:00 to Monday 00:00 Manila time, plus the week before it. */
export async function buildWeeklyReport(): Promise<WeeklyReport> {
  await ensureSchema();
  const sql = db();
  const end = sql`(date_trunc('week', now() AT TIME ZONE ${TZ}) AT TIME ZONE ${TZ})`;
  const start = sql`(${end} - interval '7 days')`;
  const prevStart = sql`(${end} - interval '14 days')`;
  const inWeek = sql`ts >= ${start} AND ts < ${end}`;

  const inquiriesIn = (from: unknown, to: unknown) =>
    sql`SELECT count(*)::int AS n FROM events WHERE name = 'inquiry' AND ts >= ${from} AND ts < ${to}`;

  const [range, cur, prev, daily, sources, countries, devices, inq, prevInq, inqList, clicks] = await Promise.all([
    sql`SELECT to_char(${start} AT TIME ZONE ${TZ}, 'Mon DD') || ' – ' ||
               to_char((${end} - interval '1 day') AT TIME ZONE ${TZ}, 'Mon DD, YYYY') AS label`,
    sql`SELECT count(DISTINCT visitor)::int AS visitors, count(*)::int AS views
        FROM pageviews WHERE ${inWeek}`,
    sql`SELECT count(DISTINCT visitor)::int AS visitors, count(*)::int AS views
        FROM pageviews WHERE ts >= ${prevStart} AND ts < ${start}`,
    sql`SELECT to_char(d, 'Dy') AS label, count(DISTINCT p.visitor)::int AS n
        FROM generate_series((${start} AT TIME ZONE ${TZ})::date,
                             (${end} AT TIME ZONE ${TZ})::date - 1, '1 day') AS d
        LEFT JOIN pageviews p ON (p.ts AT TIME ZONE ${TZ})::date = d
        GROUP BY d ORDER BY d`,
    sql`SELECT source AS label, count(*)::int AS n
        FROM (${firstSourceSql(sql, start, end)}) s GROUP BY 1 ORDER BY 2 DESC LIMIT 5`,
    sql`SELECT coalesce(country, '??') AS label, count(DISTINCT visitor)::int AS n
        FROM pageviews WHERE ${inWeek} GROUP BY 1 ORDER BY 2 DESC LIMIT 5`,
    sql`SELECT device AS label, count(DISTINCT visitor)::int AS n
        FROM pageviews WHERE ${inWeek} GROUP BY 1 ORDER BY 2 DESC`,
    inquiriesIn(start, end),
    inquiriesIn(prevStart, start),
    sql`SELECT coalesce(e.label, 'Contact form') AS type, coalesce(s.source, 'Unknown') AS source
        FROM events e
        LEFT JOIN LATERAL (
          SELECT coalesce(source, referrer, 'Direct / none') AS source FROM pageviews p
          WHERE p.visitor = e.visitor AND p.ts <= e.ts
          ORDER BY (p.source IS NULL AND p.referrer IS NULL), p.ts LIMIT 1
        ) s ON true
        WHERE e.name = 'inquiry' AND e.ts >= ${start} AND e.ts < ${end}
        ORDER BY e.ts`,
    sql`SELECT label, count(DISTINCT visitor)::int AS n FROM events
        WHERE name = 'click' AND ${inWeek} GROUP BY 1 ORDER BY 2 DESC LIMIT 5`,
  ]);

  return {
    rangeLabel: String(range[0].label),
    visitors: cur[0].visitors,
    views: cur[0].views,
    prevVisitors: prev[0].visitors,
    prevViews: prev[0].views,
    inquiries: inq[0].n,
    prevInquiries: prevInq[0].n,
    inquiryList: inqList as { type: string; source: string }[],
    clicks: clicks as Row[],
    daily: daily as Row[],
    sources: sources as Row[],
    countries: (countries as Row[]).map((r) => ({ ...r, label: countryName(r.label) })),
    devices: devices as Row[],
  };
}

function countryName(code: string) {
  if (!/^[A-Z]{2}$/.test(code)) return "Unknown";
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

function change(cur: number, prev: number) {
  if (prev === 0) return cur === 0 ? "same as the week before" : "up from 0 the week before";
  const pct = Math.round(((cur - prev) / prev) * 100);
  if (pct === 0) return "same as the week before";
  return `${pct > 0 ? "▲" : "▼"} ${Math.abs(pct)}% vs. the week before (${prev})`;
}

const INK = "#161616";
const MUTED = "#767676";
const LINE = "#e4e3de";
const BRAND = "#008060";
const TINT = "#e8f4ee";

function table(title: string, rows: Row[]) {
  if (rows.length === 0) return "";
  const max = Math.max(1, ...rows.map((r) => r.n));
  const body = rows
    .map(
      (r) => `
      <tr>
        <td style="padding:4px 0;font-size:14px;color:${INK}">${esc(r.label)}</td>
        <td style="padding:4px 0;width:45%">
          <div style="background:${TINT};height:8px;border-radius:4px;width:${Math.max(4, (r.n / max) * 100)}%"></div>
        </td>
        <td style="padding:4px 0 4px 12px;font-size:14px;color:${INK};text-align:right;width:40px">${r.n}</td>
      </tr>`,
    )
    .join("");
  return `
    <h3 style="margin:28px 0 8px;font-size:13px;font-weight:600;color:${MUTED};text-transform:uppercase;letter-spacing:.06em">${title}</h3>
    <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${body}</table>`;
}

function inquiryRows(list: { type: string; source: string }[]) {
  if (list.length === 0) return "";
  const rows = list
    .map(
      (i) => `
      <tr>
        <td style="padding:6px 0;font-size:14px;color:${INK};border-top:1px solid ${LINE}">${esc(i.type)}</td>
        <td style="padding:6px 0;font-size:14px;color:${MUTED};text-align:right;border-top:1px solid ${LINE}">via ${esc(i.source)}</td>
      </tr>`,
    )
    .join("");
  return `
    <h3 style="margin:28px 0 8px;font-size:13px;font-weight:600;color:${MUTED};text-transform:uppercase;letter-spacing:.06em">Inquiries</h3>
    <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${rows}</table>`;
}

export function renderWeeklyReport(r: WeeklyReport, adminUrl: string) {
  const max = Math.max(1, ...r.daily.map((d) => d.n));
  const bars = r.daily
    .map(
      (d) => `
      <td valign="bottom" align="center" style="padding:0 3px">
        <div style="font-size:11px;color:${MUTED};margin-bottom:4px">${d.n || ""}</div>
        <div style="background:${d.n ? BRAND : LINE};height:${Math.max(2, Math.round((d.n / max) * 80))}px;border-radius:3px 3px 0 0"></div>
        <div style="font-size:11px;color:${MUTED};margin-top:6px">${d.label}</div>
      </td>`,
    )
    .join("");

  return `<!DOCTYPE html>
<html><body style="margin:0;background:#f6f5f1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Arial,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid ${LINE};border-radius:10px">
      <tr><td style="padding:28px">
        <p style="margin:0;font-size:12px;letter-spacing:.12em;color:${MUTED};text-transform:uppercase">vjyanson.com · weekly visitors</p>
        <h1 style="margin:6px 0 0;font-size:20px;color:${INK}">${esc(r.rangeLabel)}</h1>

        <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px">
          <tr>
            <td width="34%" valign="top">
              <div style="font-size:13px;color:${MUTED}">Unique visitors</div>
              <div style="font-size:36px;font-weight:700;color:${INK}">${r.visitors}</div>
              <div style="font-size:12px;color:${MUTED}">${change(r.visitors, r.prevVisitors)}</div>
            </td>
            <td width="33%" valign="top">
              <div style="font-size:13px;color:${MUTED}">Page views</div>
              <div style="font-size:36px;font-weight:700;color:${INK}">${r.views}</div>
              <div style="font-size:12px;color:${MUTED}">${change(r.views, r.prevViews)}</div>
            </td>
            <td width="33%" valign="top">
              <div style="font-size:13px;color:${MUTED}">Inquiries</div>
              <div style="font-size:36px;font-weight:700;color:${r.inquiries ? BRAND : INK}">${r.inquiries}</div>
              <div style="font-size:12px;color:${MUTED}">${change(r.inquiries, r.prevInquiries)}</div>
            </td>
          </tr>
        </table>

        <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:28px;table-layout:fixed"><tr>${bars}</tr></table>

        ${inquiryRows(r.inquiryList)}
        ${table("Where they came from", r.sources)}
        ${table("Clicks", r.clicks)}
        ${table("Countries", r.countries)}
        ${table("Devices", r.devices)}

        <p style="margin:32px 0 0"><a href="${adminUrl}" style="display:inline-block;background:${INK};color:#fff;text-decoration:none;font-size:14px;padding:10px 16px;border-radius:6px">Open dashboard</a></p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}
