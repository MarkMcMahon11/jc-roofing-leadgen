// Owner / manager dashboard: how many money checks are waiting, one tap to Money watch.
import Link from "next/link";
import type { Db, Org } from "@/lib/types";
import { moneyWatch } from "@/lib/biz/moneywatch";

export function MoneyWatchBanner({ db, org, now }: { db: Db; org: Org; now: number }) {
  const f = moneyWatch(db, org, now);
  const held = f.filter((x) => x.kind === "held").length;
  const href = org.kind === "roofer" ? "/r/money/watch" : "/s/watch";
  if (!f.length) return <p className="mb-5 flex flex-wrap items-center gap-2 text-sm text-good"><span aria-hidden>🛡️</span><b>Money watch:</b> all clear — every order and delivery checked.</p>;
  return (
    <Link href={href} data-guide={held ? "Orders from your team are waiting for your OK" : "Money watch has things for you to check"} data-guide-p="2"
      className="lift mb-5 flex flex-wrap items-center gap-3 rounded-2xl border-2 p-4" style={{ borderColor: "#f59e0b", background: "rgba(245,158,11,0.10)" }}>
      <span aria-hidden className="text-2xl">🛡️</span>
      <span className="min-w-0 flex-1"><b className="block">Money watch — {f.length} to check</b><span className="text-sm text-mute">{held ? `${held} order${held === 1 ? "" : "s"} from your team waiting for your OK · ` : ""}{f.length - held ? `${f.length - held} thing${f.length - held === 1 ? "" : "s"} to verify` : "nothing else to verify"}</span></span>
      <span className="font-semibold text-brand">Check →</span>
    </Link>
  );
}
