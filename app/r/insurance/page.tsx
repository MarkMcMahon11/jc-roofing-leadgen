import { requireMe } from "@/lib/auth";
import { clock, dateOnly } from "@/lib/format";
import { liabilityState, STATE_LABEL, type LiabilityState } from "@/lib/biz/protections";
import { LiabilityForm } from "@/components/protections/Forms";
import { Badge, Card, type Tone } from "@/components/ui";

const TONE: Record<LiabilityState, Tone> = { missing: "red", unchecked: "amber", expired: "red", expiring: "amber", ok: "green" };

export default async function Insurance() {
  const { org } = await requireMe("roofer", ["owner"]);
  const now = clock();
  const l = org.liability;
  const state = liabilityState(l, now);
  const shown = state === "ok" || state === "expiring";
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Public liability insurance</h1>
      <p className="mb-5 max-w-3xl text-sm text-mute">Every roofing company on D&amp;G Roof Network is insured. Homeowners are only matched with you once we&apos;ve seen your certificate and while the policy is in date. You&apos;re reminded 30 and 7 days before it ends.</p>
      <Card title="Your policy" action={<Badge tone={TONE[state]}>{STATE_LABEL[state]}</Badge>}>
        {l ? (
          <dl className="mb-4 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
            <div><dt className="text-mute">Insurer</dt><dd className="font-semibold">{l.insurer}</dd></div>
            <div><dt className="text-mute">Cover</dt><dd className="font-semibold">£{l.cover} million</dd></div>
            <div><dt className="text-mute">Ends</dt><dd className="font-semibold">{dateOnly(l.expires)}</dd></div>
          </dl>
        ) : <p className="mb-4 text-sm">No insurance on file yet.</p>}
        <p className="mb-4 rounded-lg bg-slate-50 p-3 text-sm">{shown
          ? "Homeowners can be matched with you."
          : state === "unchecked" ? "Homeowners aren't matched with you until we've checked it. Text or email a photo of the certificate to D&G Roof Network."
          : "Homeowners aren't matched with you. Add your current policy below, then send us a photo of the certificate."}</p>
        <h2 className="mb-2 text-sm font-semibold">{l ? "Renewed? Enter the new policy" : "Add your policy"}</h2>
        <LiabilityForm current={l ? { insurer: l.insurer, cover: l.cover, expires: l.expires } : undefined} />
      </Card>
    </>
  );
}
