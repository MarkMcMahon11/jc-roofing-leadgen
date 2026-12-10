import { requireMe } from "@/lib/auth";
import { clock } from "@/lib/format";
import { MoneyWatchPage } from "@/components/biz/MoneyWatchPage";

export default async function Watch() {
  const { db, org } = await requireMe("supplier", ["manager"]);
  return <MoneyWatchPage db={db} org={org} now={clock()} />;
}
