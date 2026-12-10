import type { Metadata } from "next";
import { RecordsIndex } from "@/components/records/pages";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "All records" };

/** Every signed record across the network, filterable by business. */
export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <RecordsIndex side="platform" searchParams={searchParams} />;
}
