import { getDb } from "@/lib/store";
import { claimInvite } from "@/lib/biz/assign-actions";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false } };

export default async function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const w = db.workers.find((x) => x.invite?.token === token && x.active);
  const org = w && db.orgs.find((o) => o.id === w.rooferId);
  if (!w || !org) return <main className="mx-auto max-w-md px-4 py-16 text-center"><h1 className="text-2xl font-bold">This invite link has been used or has expired</h1><p className="mt-2 text-mute">Ask your boss for a new one.</p></main>;
  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-2xl border border-edge bg-card p-6 shadow-sm">
        <div className="mb-4 grid size-12 place-items-center rounded-xl text-lg font-bold text-white" style={{ background: org.color }}>{org.short.slice(0, 2).toUpperCase()}</div>
        <h1 className="text-2xl font-bold">Hi {w.name.split(" ")[0]} 👋</h1>
        <p className="mt-2 text-[15px]">{org.name.replace(" (demo)", "")} has invited you to their D&amp;G Roof Network OS app. You&apos;ll see the jobs you&apos;re on, get told when you&apos;re assigned, clock in on site and sign the RAMS.</p>
        <form action={claimInvite.bind(null, token)} className="mt-5">
          <button className="min-h-12 w-full rounded-lg bg-brand px-4 font-semibold text-white">Join {org.short}</button>
        </form>
        <p className="mt-3 text-xs text-mute">Demo: joining signs you straight in. In the live app you&apos;ll set your own password or sign in with your phone number.</p>
      </div>
    </main>
  );
}
