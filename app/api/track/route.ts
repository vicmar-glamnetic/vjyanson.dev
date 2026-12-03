import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  browserOf,
  db,
  deviceOf,
  ensureSchema,
  isBot,
  visitorId,
} from "@/lib/analytics";
import { ADMIN_COOKIE, isValidSession } from "@/lib/admin-auth";

export async function POST(req: NextRequest) {
  try {
    const ua = req.headers.get("user-agent") ?? "";
    if (isBot(ua)) return new NextResponse(null, { status: 204 });

    // Don't count your own visits once you're signed in to /admin.
    const session = (await cookies()).get(ADMIN_COOKIE)?.value;
    if (await isValidSession(session)) return new NextResponse(null, { status: 204 });

    const body = await req.json().catch(() => ({}));
    const path = String(body.path ?? "/").slice(0, 300);
    if (path.startsWith("/admin")) return new NextResponse(null, { status: 204 });

    let referrer: string | null = null;
    if (body.referrer) {
      try {
        const host = new URL(String(body.referrer)).hostname.replace(/^www\./, "");
        if (host && host !== req.nextUrl.hostname.replace(/^www\./, "")) referrer = host;
      } catch {}
    }

    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
    const country = req.headers.get("x-vercel-ip-country");
    const cityRaw = req.headers.get("x-vercel-ip-city");
    const city = cityRaw ? decodeURIComponent(cityRaw) : null;

    await ensureSchema();
    const sql = db();
    await sql`
      INSERT INTO pageviews (path, referrer, country, city, device, browser, visitor)
      VALUES (${path}, ${referrer}, ${country}, ${city}, ${deviceOf(ua)}, ${browserOf(ua)}, ${await visitorId(ip, ua)})`;

    return new NextResponse(null, { status: 204 });
  } catch (err) {
    console.error("track failed", err);
    return new NextResponse(null, { status: 204 });
  }
}
