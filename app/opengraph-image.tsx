import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = "Vicmar Yanson — I build websites and online stores that hold up.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#161616";
const LIME = "#95bf47";

export default async function Image() {
  const [display, sans] = await Promise.all([
    readFile(join(process.cwd(), "assets/Bricolage-SemiBold.ttf")),
    readFile(join(process.cwd(), "assets/Inter-Regular.ttf")),
  ]);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: INK,
          color: "#fff",
          padding: "64px 80px",
          fontFamily: "Inter",
        }}
      >
        {/* Logo + name */}
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <svg width="52" height="52" viewBox="0 0 32 32" fill="none">
            <path d="M5 5.5L16 19L27 5.5" stroke="#fff" strokeWidth="3.4" strokeLinejoin="miter" />
            <path d="M16 18v9" stroke={LIME} strokeWidth="3.4" />
          </svg>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontFamily: "Bricolage", fontSize: 30, letterSpacing: "-0.02em" }}>Vicmar Yanson</div>
            <div style={{ fontSize: 20, color: "rgba(255,255,255,0.55)" }}>Web &amp; Shopify Developer</div>
          </div>
        </div>

        {/* Headline */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            fontFamily: "Bricolage",
            fontSize: 92,
            lineHeight: 1,
            letterSpacing: "-0.045em",
          }}
        >
          <div>I build websites</div>
          <div>and online stores</div>
          <div style={{ display: "flex" }}>
            that&nbsp;<span style={{ color: LIME }}>hold up.</span>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid rgba(255,255,255,0.14)",
            paddingTop: 24,
            fontSize: 22,
            color: "rgba(255,255,255,0.6)",
          }}
        >
          <div>Shopify · Shopify Plus · WordPress · Next.js</div>
          <div style={{ color: "#fff" }}>vjyanson.com</div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Bricolage", data: display, style: "normal", weight: 600 },
        { name: "Inter", data: sans, style: "normal", weight: 400 },
      ],
    }
  );
}
