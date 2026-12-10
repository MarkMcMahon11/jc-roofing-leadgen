"use client";
// The roofer's public link: copy it to put on their website, Facebook page, van or business cards.
import { useState, useSyncExternalStore } from "react";
import { btnGhost } from "@/components/ui";

const noop = () => () => {};
export function ShareLink({ path }: { path: string }) {
  const origin = useSyncExternalStore(noop, () => window.location.origin, () => "");
  const [copied, setCopied] = useState(false);
  const url = `${origin}${path}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 break-all rounded-lg bg-slate-100 px-3 py-2 text-sm dark:bg-white/10">{url}</code>
      <button type="button" className={btnGhost} onClick={async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { /* copy by hand */ } }}>{copied ? "Copied ✓" : "Copy link"}</button>
      <a href={path} target="_blank" rel="noopener" className={btnGhost}>Open it</a>
    </div>
  );
}
