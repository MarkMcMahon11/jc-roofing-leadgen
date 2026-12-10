import type { Metadata } from "next";
import { RecordShow } from "@/components/records/pages";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Signed record" };

/** One signed record from any business, printable. */
export default function Page({ params }: { params: Promise<{ kind: string; id: string }> }) {
  return <RecordShow side="platform" params={params} />;
}
