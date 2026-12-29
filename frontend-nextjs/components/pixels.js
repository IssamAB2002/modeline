"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import Script from "next/script";
import { prepareMatching } from "@/lib/meta-match";

/**
 * Loads the Meta + TikTok pixels after the page has loaded (lazyOnload, like
 * static's requestIdleCallback) from /pixels/script, which carries the IDs
 * from the environment. That script fires the first PageView.
 *
 * App Router navigations don't reload the page, so later path changes send
 * their own PageView. Query-only changes (shop sort/page) don't, matching the
 * static site where those never reloaded either. If the pixels haven't loaded
 * yet, nothing is sent here: the script's own PageView covers the page it
 * loads on. The ref skips the first run and React Strict Mode's re-run.
 */
export function Pixels() {
  const pathname = usePathname();
  const lastPath = useRef(pathname);

  useEffect(() => { prepareMatching(); }, []);

  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    if (!window.__pixelsReady) return;
    try {
      if (typeof window.fbq === "function") window.fbq("track", "PageView");
      if (typeof window.ttq?.page === "function") window.ttq.page();
    } catch { /* never break navigation */ }
  }, [pathname]);

  return (
    <>
      <Script id="ml-pixels" src="/pixels/script" strategy="lazyOnload" />
      <noscript>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img height="1" width="1" style={{ display: "none" }} alt="" src="/pixels/noscript" />
      </noscript>
    </>
  );
}
