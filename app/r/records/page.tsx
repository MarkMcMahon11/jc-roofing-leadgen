import type { Metadata } from "next";
import { RecordsIndex } from "@/components/records/pages";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Records" };

/** Records library: every signed delivery, collection and customer job sign-off. */
export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <RecordsIndex side="roofer" searchParams={searchParams} />;
}
