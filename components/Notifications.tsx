import Link from "next/link";
import type { Me } from "@/lib/auth";
import { notesFor } from "@/lib/views";
import { ago } from "@/lib/format";
import { Card, Empty, btnGhost } from "./ui";
import { ActButton } from "./ActButton";
import { markAllRead } from "@/lib/actions";

export function Notifications({ me }: { me: Me }) {
  const list = notesFor(me.db, me.user, me.org).slice(0, 100);
  return (
    <>
      <div className="mb-4 flex items-center justify-between"><h1 className="text-2xl font-bold">Notifications</h1>{list.length > 0 && <ActButton action={markAllRead} className={btnGhost}>Mark all read</ActButton>}</div>
      <Card>
        {list.length ? (
          <ul className="-mx-4 divide-y divide-edge">
            {list.map((n) => {
              const unread = !n.readBy.includes(me.user.id);
              return (
                <li key={n.id}>
                  <Link href={n.href} className={`flex gap-3 px-4 py-3 hover:bg-slate-50 ${unread ? "" : "opacity-70"}`}>
                    <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${n.level === "warning" ? "bg-bad" : n.level === "action" ? "bg-amber-500" : "bg-slate-400"}`} />
                    <span className="min-w-0 flex-1"><span className={`block text-sm ${unread ? "font-semibold" : ""}`}>{n.text}</span><span className="text-xs text-mute">{ago(n.at)}</span></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : <Empty>Nothing yet. Place or move an order and notifications appear here (and on WhatsApp once it&apos;s connected).</Empty>}
      </Card>
    </>
  );
}
