"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { requestDue, type PrivacyRequest } from "@/lib/legal";

/** On the dashboard: a privacy request is waiting (the law gives one month to reply). Hidden when there are none. */
export function PrivacyAlert() {
  const [open, setOpen] = useState<PrivacyRequest[]>([]);
  const [now] = useState(() => Date.now());
  useEffect(() => {
    let live = true;
    fetch("/api/admin/legal", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { requests?: PrivacyRequest[] } | null) => live && setOpen((j?.requests ?? []).filter((r) => r.status === "open")))
      .catch(() => {});
    return () => { live = false; };
  }, []);
  if (!open.length) return null;
  const first = open.map(requestDue).sort()[0];
  const late = Date.parse(first) < now;
  return (
    <Link href="/admin/legal" className="flex min-h-12 items-center gap-3 rounded-2xl border-[1.5px] border-danger bg-danger-tint px-4 py-2.5 text-sm text-danger">
      <ShieldAlert size={18} aria-hidden className="flex-none" />
      <span className="min-w-0 flex-1">
        <b>{open.length === 1 ? "A privacy request is waiting" : `${open.length} privacy requests are waiting`}.</b>{" "}
        {late ? "The reply is overdue." : `Reply by ${new Date(first).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" })}.`}
      </span>
      <span className="font-semibold underline">Open</span>
    </Link>
  );
}
