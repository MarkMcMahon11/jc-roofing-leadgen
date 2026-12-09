import type { Metadata } from "next";
import { requireMe } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai";
import { foremanSuggestions } from "@/lib/biz/foreman";
import { ForemanChat } from "@/components/biz/ForemanChat";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ask Foreman" };

/** Ask Foreman: plain-English questions about your own business, answered from your live figures. */
export default async function Page() {
  const { org, user } = await requireMe("supplier");
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Ask Foreman</h1>
      <p className="mb-4 text-sm text-mute">Ask in your own words. Foreman answers from {org.short}{org.short.endsWith("s") ? "'" : "'s"} live figures and only shows what your role can see.</p>
      <ForemanChat suggestions={foremanSuggestions(org, user)} company={org.short} aiOn={aiEnabled()} />
    </>
  );
}
