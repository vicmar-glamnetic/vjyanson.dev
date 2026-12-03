"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

function send(payload: Record<string, unknown>) {
  if (location.hostname === "localhost") return;
  fetch("/api/track", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => {});
}

/** Record a click-type event, e.g. trackClick("Copy email"). */
export function trackClick(label: string) {
  send({ event: "click", label });
}

const NAMED_HOSTS: Record<string, string> = {
  "wa.me": "WhatsApp",
  "api.whatsapp.com": "WhatsApp",
  "linkedin.com": "LinkedIn",
};

function labelFor(a: HTMLAnchorElement) {
  const href = a.getAttribute("href") ?? "";
  if (href.startsWith("mailto:")) return "Email link";
  if (href.startsWith("tel:")) return "Phone";
  let url: URL;
  try {
    url = new URL(a.href);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || url.hostname === location.hostname) return null;
  const host = url.hostname.replace(/^www\./, "");
  return NAMED_HOSTS[host] ?? host;
}

export default function Tracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin")) return;
    send({ path: pathname, referrer: document.referrer, search: location.search });
  }, [pathname]);

  // Outbound links: client sites, WhatsApp, LinkedIn, email.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (location.pathname.startsWith("/admin")) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a) return;
      const label = labelFor(a);
      if (label) trackClick(label);
    };
    // Capture + auxclick so middle-clicks and new-tab opens are counted too.
    document.addEventListener("click", onClick, true);
    document.addEventListener("auxclick", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("auxclick", onClick, true);
    };
  }, []);

  return null;
}
