import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { Resend } from "resend";
import { ADMIN_COOKIE, isValidSession } from "@/lib/admin-auth";
import { buildWeeklyReport, renderWeeklyReport } from "@/lib/weekly-report";

const TO = "vicmar.yanson@gmail.com";

/**
 * Runs every Monday 8:00 AM Manila (see vercel.json). Vercel calls it with
 * `Authorization: Bearer $CRON_SECRET`.
 *
 * Signed in to /admin you can also open it in the browser:
 *   /api/cron/weekly-report         preview the email
 *   /api/cron/weekly-report?send=1  send it now
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const fromCron = !!secret && req.headers.get("authorization") === `Bearer ${secret}`;
  const fromAdmin = await isValidSession((await cookies()).get(ADMIN_COOKIE)?.value);
  if (!fromCron && !fromAdmin) return new NextResponse("Unauthorized", { status: 401 });

  const report = await buildWeeklyReport();
  const html = renderWeeklyReport(report, `${req.nextUrl.origin}/admin`);

  if (fromAdmin && req.nextUrl.searchParams.get("send") !== "1") {
    return new NextResponse(html, { headers: { "content-type": "text/html; charset=utf-8" } });
  }

  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: "vjyanson.com <onboarding@resend.dev>",
    to: TO,
    subject:
      `${report.visitors} visitor${report.visitors === 1 ? "" : "s"}` +
      (report.inquiries ? `, ${report.inquiries} inquir${report.inquiries === 1 ? "y" : "ies"}` : "") +
      ` last week · ${report.rangeLabel}`,
    html,
  });

  if (error) {
    console.error("weekly report failed", error);
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
  return NextResponse.json({ ok: true, visitors: report.visitors });
}
