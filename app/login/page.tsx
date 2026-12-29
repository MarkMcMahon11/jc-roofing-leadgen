import Link from "next/link";
import type { Metadata } from "next";
import { getDb } from "@/lib/store";
import { demoMode } from "@/lib/session";
import { smsEnabled } from "@/lib/sms";
import { ROLE_LABEL } from "@/lib/auth-labels";
import { ukDisplay } from "@/lib/phone-login";
import { DEMO_PHONES } from "@/lib/biz/staff";
import { PhoneSignIn } from "@/components/PhoneSignIn";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in · D&G Roof Network OS", robots: { index: false } };

/** Staff sign in with their mobile and a code by text. The demo lists its sample numbers (never real ones). */
export default async function Login() {
  const db = await getDb();
  const demo = demoMode();
  const demoNumbers = new Set(Object.values(DEMO_PHONES));
  const people = demo
    ? db.users.filter((u) => u.phone && demoNumbers.has(u.phone)).flatMap((u) => {
        const org = db.orgs.find((o) => o.id === u.orgId);
        if (!org) return [];
        const generic = u.name.startsWith(org.short); // e.g. "Cairn Campbell owner": show the company, then the role
        return [{ name: generic ? org.short : u.name, detail: generic ? ROLE_LABEL[u.role] : `${ROLE_LABEL[u.role]} · ${org.short}`, phone: ukDisplay(u.phone!) }];
      })
    : [];
  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <Link href="/" className="mb-4 inline-flex min-h-10 items-center text-sm font-semibold text-brand">← Main page</Link>
      <PhoneSignIn people={people} demo={demo} sms={smsEnabled()} />
      <p className="mt-5 text-center text-sm">Roofing company not on the network yet? <Link href="/start" className="font-semibold text-brand underline">Ask to join</Link></p>
      <p className="mt-4 text-center text-xs text-mute"><Link href="/legal" className="underline">Privacy protected · Legal &amp; privacy</Link></p>
    </main>
  );
}
