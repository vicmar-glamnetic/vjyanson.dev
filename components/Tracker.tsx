"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

export default function Tracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin")) return;
    if (location.hostname === "localhost") return;
    const body = JSON.stringify({ path: pathname, referrer: document.referrer });
    fetch("/api/track", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  }, [pathname]);

  return null;
}
