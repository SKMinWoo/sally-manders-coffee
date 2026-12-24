"use client";

import { useEffect, useRef, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { LEAVE_EVENT, type Leave } from "@/components/front/leave";
import { PORTFOLIO } from "@/lib/site";

/** Set when the shop is served under a path (the résumé site proxies it at /shop). */
const BASE = process.env.NEXT_PUBLIC_SHOP_BASE ?? "";
/** The shop's stop on the résumé's page. */
const STOP = "/#shop";
/** The note the résumé reads before its first frame (alex-kim-portfolio app/lib/shopTurn.ts, RETURN_KEY). */
const RETURN_KEY = "sally-return";
/** Remembers, for this tab, that the résumé is on this very site: a local copy or a preview of it. */
const HOME_KEY = "sally-home";

/** The résumé is on this origin: its own site, or one this tab came in from. */
function atHome(): boolean {
  if (!BASE) return false;
  if (location.origin === PORTFOLIO) return true;
  try {
    const from = document.referrer ? new URL(document.referrer) : null;
    if (from && from.origin === location.origin && from.pathname !== BASE && !from.pathname.startsWith(`${BASE}/`)) sessionStorage.setItem(HOME_KEY, "1");
    return sessionStorage.getItem(HOME_KEY) === "1";
  } catch {
    return false;
  }
}

const never = () => () => {};

/**
 * The way back to the résumé, to the stop the reader left it at. From the model's own page the roof goes back on
 * first, and the résumé's camera turns away from that very model, back into the town (its ShopTurn.tsx). Everywhere
 * else, and for a modified click or under reduced motion, it is a plain link.
 */
export function BackLink({ children }: { children: ReactNode }) {
  const home = useSyncExternalStore(never, atHome, () => false);
  const going = useRef(false);
  useEffect(() => {
    const shown = () => { going.current = false; };
    addEventListener("pageshow", shown);
    return () => removeEventListener("pageshow", shown);
  }, []);

  const go = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (going.current) return e.preventDefault();
    if (!atHome() || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const leave: Leave = (at) => {
      try {
        const img = at && new URL(at.img, location.href);
        if (at && img && img.origin === location.origin)
          sessionStorage.setItem(RETURN_KEY, JSON.stringify({ at: Date.now(), x: at.x, y: at.y, w: at.w, h: at.h, vw: innerWidth, img: img.pathname + img.search }));
      } catch { /* no storage: the résumé just opens at its stop */ }
      // another app at the site's root, so a full page load, not a route of this one
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      location.assign(STOP);
    };
    // taken by a model in view (it calls preventDefault), else the link goes as links do
    if (dispatchEvent(new CustomEvent<Leave>(LEAVE_EVENT, { detail: leave, cancelable: true }))) return;
    e.preventDefault();
    going.current = true;
  };

  return <a href={home ? STOP : PORTFOLIO + STOP} onClick={go}>{children}</a>;
}
