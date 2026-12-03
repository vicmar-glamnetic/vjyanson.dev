import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  browserOf,
  db,
  deviceOf,
  ensureSchema,
  recordEvent,
  requestInfo,
  sourceFromSearch,
} from "@/lib/analytics";
import { ADMIN_COOKIE, isValidSession } from "@/lib/admin-auth";

// Events the browser may report. Inquiries are recorded server-side in /api/contact.
const CLIENT_EVENTS = new Set(["click"]);

const done = () => new NextResponse(null, { status: 204 });

export async function POST(req: NextRequest) {
  try {
    const info = await requestInfo(req.headers);
    if (info.bot) return done();

    // Don't count your own visits once you're signed in to /admin.
    const session = (await cookies()).get(ADMIN_COOKIE)?.value;
    if (await isValidSession(session)) return done();

    const body = await req.json().catch(() => ({}));

    if (body.event) {
      const name = String(body.event);
      if (!CLIENT_EVENTS.has(name)) return done();
      const label = body.label ? String(body.label).slice(0, 80) : null;
      await recordEvent(name, label, info.visitor);
      return done();
    }

    const path = String(body.path ?? "/").slice(0, 300);
    if (path.startsWith("/admin")) return done();

    let referrer: string | null = null;
    if (body.referrer) {
      try {
        const host = new URL(String(body.referrer)).hostname.replace(/^www\./, "");
        if (host && host !== req.nextUrl.hostname.replace(/^www\./, "")) referrer = host;
      } catch {}
    }
    const source = sourceFromSearch(String(body.search ?? ""));

    await ensureSchema();
    await db()`
      INSERT INTO pageviews (path, referrer, source, country, city, device, browser, visitor)
      VALUES (${path}, ${referrer}, ${source}, ${info.country}, ${info.city},
              ${deviceOf(info.ua)}, ${browserOf(info.ua)}, ${info.visitor})`;

    return done();
  } catch (err) {
    console.error("track failed", err);
    return done();
  }
}
