"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Logo } from "./Logo";
import "./sidebar.css";

export type NavItem = { href: string; icon: React.ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean }>; label: string; badge?: number; tone?: "red" | "amber" };
export type NavGroup = { title?: string; items: NavItem[] };

/* which sections the owner folded away: remembered on this device (and kept in memory if storage is blocked) */
const KEY = "jc_nav_closed";
const EVT = "jc-nav-closed";
let memo: string | null = null;
const readClosed = () => {
  if (memo !== null) return memo;
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};
const writeClosed = (titles: string[]) => {
  memo = titles.join("|");
  try {
    localStorage.setItem(KEY, memo);
  } catch {
    // storage blocked: the fold still works for this visit
  }
  window.dispatchEvent(new Event(EVT));
};
const subscribe = (cb: () => void) => {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener("storage", cb);
  };
};
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The logo sitting straight on the glass (no box), with a one-off silver shine that runs again on hover. */
export function SideBrand({ onHome }: { onHome: () => void }) {
  return (
    <div className="side-brand relative flex flex-col items-center px-4 pb-3 pt-4">
      <Link href="/admin" onClick={onHome} aria-label="Cairn Campbell Roofing dashboard home" className="side-logo relative inline-flex rounded-xl">
        <Logo className="h-[4.5rem] w-auto" priority />
        <span aria-hidden className="side-logo-sheen" />
      </Link>
      <div className="relative mt-0.5 flex items-center gap-2 text-[11px] font-medium tracking-wide text-steel">
        <span aria-hidden className="side-dot" />
        Owner dashboard · Dumfries
      </div>
    </div>
  );
}

/**
 * The menu list. One blue glass pill slides (with a little spring) to whichever item was tapped, straight away, before the
 * page has even loaded; each tap ripples from the finger; titled sections fold away and remember it. A folded section
 * still shows its total badge, red if anything inside is urgent, so nothing urgent can be hidden by folding.
 */
export function SideNav({ groups, isActive, path, onNavigate, scroll }: { groups: NavGroup[]; isActive: (href: string) => boolean; path: string; onNavigate: () => void; scroll: boolean }) {
  const uid = useId();
  const navRef = useRef<HTMLElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const [pending, setPending] = useState<{ href: string; from: string } | null>(null);
  const closedRaw = useSyncExternalStore(subscribe, readClosed, () => "");
  const closed = useMemo(() => new Set(closedRaw ? closedRaw.split("|") : []), [closedRaw]);

  let activeHref = "";
  for (const g of groups) for (const n of g.items) if (isActive(n.href) && n.href.length > activeHref.length) activeHref = n.href;
  // the pill goes to a tapped item at once; once the page changes, the real current page takes over again
  const target = pending && pending.from === path ? pending.href : activeHref;

  const targetRef = useRef(target);
  const first = useRef(true);

  const place = useCallback((animate: boolean) => {
    const nav = navRef.current;
    const pill = pillRef.current;
    if (!nav || !pill) return;
    const t = targetRef.current;
    const link = t ? nav.querySelector<HTMLElement>(`[data-href="${CSS.escape(t)}"]`) : null;
    if (!link || link.closest("[data-closed='true']")) {
      pill.style.opacity = "0";
      return;
    }
    if (!animate) pill.style.transition = "none";
    pill.style.opacity = "1";
    pill.style.height = `${link.offsetHeight}px`;
    pill.style.transform = `translateY(${link.offsetTop}px)`;
    if (!animate) {
      void pill.offsetHeight;
      pill.style.transition = "";
    }
  }, []);

  useLayoutEffect(() => {
    targetRef.current = target;
    const nav = navRef.current;
    const pill = pillRef.current;
    if (!nav || !pill) return;
    if (first.current) {
      first.current = false;
      place(false);
      nav.classList.add("pill-ready");
      // open with the current page in view (long menus on short screens)
      const link = target ? nav.querySelector<HTMLElement>(`[data-href="${CSS.escape(target)}"]`) : null;
      const box = scroll ? nav : nav.closest<HTMLElement>("[data-side-scroll]");
      if (link && box) {
        const r = link.getBoundingClientRect();
        const b = box.getBoundingClientRect();
        if (r.bottom > b.bottom || r.top < b.top) box.scrollBy({ top: r.top - b.top - b.height / 3 });
      }
      return;
    }
    place(true);
    pill.classList.remove("is-arrive");
    void pill.offsetWidth;
    pill.classList.add("is-arrive");
  }, [target, place, scroll]);

  // keep the pill glued to its item while sections fold, badges change or the window resizes
  useEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => place(false));
    ro.observe(nav);
    nav.querySelectorAll(".side-fold").forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [place]);

  const go = (e: React.MouseEvent, href: string) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    setPending({ href, from: path });
    // if the page never changes (blocked or offline), the pill goes back to where you really are
    setTimeout(() => setPending((p) => (p && p.href === href ? null : p)), 6000);
    onNavigate();
  };

  const ripple = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || calm()) return;
    const host = e.currentTarget.querySelector<HTMLElement>(".side-ripples");
    if (!host) return;
    const r = host.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2.2;
    const s = document.createElement("span");
    s.className = "side-ripple";
    s.style.width = s.style.height = `${size}px`;
    s.style.left = `${e.clientX - r.left - size / 2}px`;
    s.style.top = `${e.clientY - r.top - size / 2}px`;
    host.appendChild(s);
    s.addEventListener("animationend", () => s.remove());
  };

  const toggle = (title: string) => {
    const next = new Set(closed);
    if (next.has(title)) next.delete(title);
    else next.add(title);
    writeClosed([...next]);
  };

  return (
    <nav ref={navRef} aria-label="Dashboard sections" className={`side-nav relative flex-1 space-y-2.5 px-3 py-2 ${scroll ? "overflow-y-auto" : ""}`}>
      <span ref={pillRef} aria-hidden className="side-pill" />
      {groups.map((g, gi) => {
        const isClosed = !!g.title && closed.has(g.title);
        const id = `${uid}-g${gi}`;
        const sum = g.items.reduce((s, n) => s + (n.badge || 0), 0);
        const urgent = g.items.some((n) => !!n.badge && n.tone !== "amber");
        const holdsOn = isClosed && g.items.some((n) => n.href === target);
        return (
          <div key={gi}>
            {g.title && (
              <button
                type="button"
                onClick={() => toggle(g.title as string)}
                onPointerDown={ripple}
                aria-expanded={!isClosed}
                aria-controls={id}
                className={`side-head relative flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-[11px] font-semibold uppercase tracking-wider ${holdsOn ? "text-brand" : "text-steel hover:text-night"}`}
              >
                <span aria-hidden className="side-ripples" />
                <span className="relative">{g.title}</span>
                {isClosed && sum > 0 && <Badge n={sum} tone={urgent ? "red" : "amber"} />}
                <ChevronDown size={14} aria-hidden className="side-chev relative ml-auto" />
              </button>
            )}
            <div id={id} data-closed={isClosed} inert={isClosed} className="side-fold">
              <div className="side-fold-inner space-y-0.5">
                {g.items.map((n) => {
                  const on = target === n.href;
                  return (
                    <Link
                      key={n.href}
                      href={n.href}
                      data-href={n.href}
                      onClick={(e) => go(e, n.href)}
                      onPointerDown={ripple}
                      aria-current={activeHref === n.href ? "page" : undefined}
                      className={`side-item group relative flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium ${on ? "is-on text-brand" : "text-night"}`}
                    >
                      <span aria-hidden className="side-ripples" />
                      <n.icon size={18} aria-hidden className={`side-ico relative shrink-0 ${on ? "text-brand" : "text-steel group-hover:text-night"}`} />
                      <span className="relative min-w-0 flex-1">{n.label}</span>
                      {!!n.badge && <Badge n={n.badge} tone={n.tone} />}
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
    </nav>
  );
}

/** Red = urgent (with a slow halo so it is noticed), amber = needs a look. */
function Badge({ n, tone }: { n: number; tone?: "red" | "amber" }) {
  return (
    <span className={`side-badge relative shrink-0 ${tone === "amber" ? "side-badge-warn bg-amber-100 text-amber-900" : "side-badge-urgent bg-danger text-white"}`}>
      <span className="sr-only">, </span>
      {n}
    </span>
  );
}
