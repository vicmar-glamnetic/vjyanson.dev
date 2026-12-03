import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { Resend } from "resend";
import { recordEvent, requestInfo } from "@/lib/analytics";
import { ADMIN_COOKIE, isValidSession } from "@/lib/admin-auth";

export async function POST(req: NextRequest) {
  try {
    const { name, email, message, type } = await req.json();

    if (!name || !email || !message) {
      return NextResponse.json({ ok: false, error: "All fields required" }, { status: 400 });
    }

    const resend = new Resend(process.env.RESEND_API_KEY);

    const { error } = await resend.emails.send({
      from:    "Portfolio Contact <onboarding@resend.dev>",
      to:      "vicmar.yanson@gmail.com",
      replyTo: email,
      subject: `Portfolio Inquiry from ${name}`,
      text:    `New inquiry from your portfolio.\n\nName: ${name}\nEmail: ${email}\n\nMessage:\n${message}`,
    });
    if (error) throw error;

    // Count it on /admin (skip your own tests while signed in). Never block the reply on this.
    try {
      const self = await isValidSession((await cookies()).get(ADMIN_COOKIE)?.value);
      if (!self) {
        const info = await requestInfo(req.headers);
        await recordEvent("inquiry", type ? String(type).slice(0, 80) : null, info.visitor);
      }
    } catch (err) {
      console.error("inquiry tracking failed", err);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ ok: false, error: "Failed to send" }, { status: 500 });
  }
}
