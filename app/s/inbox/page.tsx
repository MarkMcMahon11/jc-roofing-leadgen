import type { Metadata } from "next";
import { requireMe } from "@/lib/auth";
import { InboxPage } from "@/components/biz/inbox/InboxPage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Messages" };

export default async function Page({ searchParams }: { searchParams: Promise<{ c?: string; to?: string }> }) {
  return <InboxPage me={await requireMe("supplier")} params={await searchParams} />;
}
