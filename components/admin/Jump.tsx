"use client";

import { Suspense, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";

const EVENT = "cc-jump";

/** The link a number box uses to open the records behind it: `show` picks the filter, `at` is the section to scroll to. */
export function jumpHref(path: string, show: string, at?: string) {
  return `${path}?show=${encodeURIComponent(show)}${at ? `&at=${encodeURIComponent(at)}` : ""}`;
}

/**
 * Click handler for a box linking with `jumpHref`: on the same page there is nothing to load, so the page's <Jump> applies
 * the filter straight away (and pressing the same box twice works). Returns true if it handled the click.
 */
export function jumpHere(href: string): boolean {
  const u = new URL(href, window.location.href);
  if (u.pathname !== window.location.pathname || !u.searchParams.get("show")) return false;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { show: u.searchParams.get("show"), at: u.searchParams.get("at") } }));
  return true;
}

function apply(onShow: ((show: string) => void) | undefined, show: string, at: string | null) {
  onShow?.(show);
  // after the filter has redrawn the list
  window.setTimeout(() => {
    if (at) document.getElementById(at)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 80);
}

function JumpInner({ onShow }: { onShow?: (show: string) => void }) {
  const params = useSearchParams();
  const ref = useRef(onShow);
  useEffect(() => {
    ref.current = onShow;
  });

  // arriving from another page: apply once, then tidy the address so a refresh doesn't re-open it
  const show = params.get("show");
  const at = params.get("at");
  useEffect(() => {
    if (!show) return;
    apply(ref.current, show, at);
    const rest = new URLSearchParams(window.location.search);
    rest.delete("show");
    rest.delete("at");
    const q = rest.toString();
    window.history.replaceState(window.history.state, "", window.location.pathname + (q ? `?${q}` : ""));
  }, [show, at]);

  // a box on this same page
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ show: string; at: string | null }>).detail;
      apply(ref.current, d.show, d.at);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return null;
}

/** Put on any page a number box can link to: applies `?show=` and scrolls to `?at=`. */
export function Jump({ onShow }: { onShow?: (show: string) => void }) {
  return (
    <Suspense fallback={null}>
      <JumpInner onShow={onShow} />
    </Suspense>
  );
}
