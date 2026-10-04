import { redirect } from "next/navigation";
import { getDb } from "@/lib/store";
import { currentUserId, homeFor, ROLE_LABEL } from "@/lib/auth";
import { signInAs } from "@/lib/actions";

export const dynamic = "force-dynamic";

const WHAT: Record<string, string> = {
  platform: "Every company, every order, all sales and activity across the network",
  manager: "Whole yard: orders, stock, reorder advice, sales, problems",
  counter: "Accept new orders, log phone orders, hand over collections",
  yard: "Pick lists — tick every line so nothing goes out wrong",
  driver: "Today's deliveries and proof of delivery",
  owner: "Spend, every job's materials, approvals and problems",
  office: "Order materials, track deliveries, confirm what arrived",
  crew: "Order for your job, see when it lands, check it in on site",
};

export default async function Home() {
  const uid = await currentUserId();
  const db = await getDb();
  if (uid) {
    const u = db.users.find((x) => x.id === uid);
    const o = u && db.orgs.find((x) => x.id === u.orgId);
    if (o) redirect(homeFor(o.kind));
  }
  const groups = [...db.orgs].sort((a, b) => ["platform", "supplier", "roofer"].indexOf(a.kind) - ["platform", "supplier", "roofer"].indexOf(b.kind));
  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-8">
        <p className="text-sm font-semibold uppercase tracking-wider text-brand">RoofLink D&amp;G · demo</p>
        <h1 className="mt-1 text-3xl font-bold leading-tight sm:text-4xl">Roofers and suppliers on one system</h1>
        <p className="mt-3 max-w-2xl text-[15px] text-mute">
          Roofing companies order materials straight into the supplier&apos;s system. The yard picks against a checklist, the roofer approves any swap,
          the driver records who signed for it and the roofer checks it in on site. Nothing on paper, nothing forgotten. Stock updates itself and
          the yard is told what to reorder before it runs out.
        </p>
        <p className="mt-3 text-sm text-mute">Pick a role to try it. Everything is sample data.</p>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        {groups.map((org) => (
          <section key={org.id} className={`overflow-hidden rounded-xl border border-edge bg-card shadow-sm ${org.kind === "platform" ? "md:col-span-2" : ""}`}>
            <header className="px-4 py-3 text-white" style={{ background: org.color }}>
              <div className="text-xs uppercase tracking-wide text-white/80">{org.kind === "supplier" ? "Supplier" : org.kind === "roofer" ? "Roofing company" : "System owner"} · {org.town}</div>
              <div className="text-lg font-semibold">{org.name}</div>
            </header>
            <ul className="divide-y divide-edge">
              {db.users.filter((u) => u.orgId === org.id).map((u) => (
                <li key={u.id}>
                  <form action={signInAs.bind(null, u.id)}>
                    <button className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50">
                      <span>
                        <span className="block font-medium">{ROLE_LABEL[u.role]}</span>
                        <span className="block text-sm text-mute">{WHAT[u.role]}</span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold text-brand">Open →</span>
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
