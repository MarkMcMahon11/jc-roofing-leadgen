import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { FEATURES } from "@/lib/biz/features";
import { Card, btnPrimary, btnGhost } from "@/components/ui";
import { ActButton } from "@/components/ActButton";
import { markAllRead } from "@/lib/actions";

export default async function Guide() {
  const { user } = await requireMe("roofer");
  const list = FEATURES.filter((f) => !f.roles || f.roles.includes(user.role as "owner"));
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">What&apos;s new &amp; how to use it</h1>
      <p className="mb-4 max-w-3xl text-sm text-mute">D&amp;G Roof Network OS now runs the whole business, not just materials. Here&apos;s each new feature in a minute, with the steps to use it.</p>
      <nav className="mb-5 flex flex-wrap gap-2" aria-label="Features">
        {list.map((f) => <a key={f.id} href={`#${f.id}`} className={btnGhost}>{f.title}</a>)}
      </nav>
      <div className="space-y-4">
        {list.map((f, i) => (
          <section key={f.id} id={f.id} className="scroll-mt-32">
            <Card title={<span className="flex items-center gap-2"><span className="grid size-7 place-items-center rounded-full bg-brand text-xs font-bold text-white">{i + 1}</span>{f.title}</span>} action={<Link href={f.href} className={btnPrimary}>Open</Link>}>
              <p className="mb-2 text-[15px]">{f.what}</p>
              <ol className="list-decimal space-y-1 pl-5 text-sm">{f.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            </Card>
          </section>
        ))}
      </div>
      <div className="mt-6"><ActButton action={markAllRead} className={btnGhost}>Got it — clear the new-feature notices</ActButton></div>
    </>
  );
}
