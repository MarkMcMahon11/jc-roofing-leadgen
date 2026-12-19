import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Shell } from "@/components/admin/Shell";
import { OpsProvider } from "@/lib/ops/store";
import { ownerSession } from "@/lib/server/auth";
import { metaOf } from "@/lib/server/background";
import { openAdmin } from "@/lib/session";
import { after } from "next/server";
import { getLegalDoc, purgeExpired } from "@/lib/store";
import { ownerAcceptance } from "@/lib/legal";
import { OwnerAgreementGate } from "@/components/admin/OwnerAgreement";
import { parseTheme, resolveTheme, SCHEME_COOKIE, THEME_COOKIE } from "@/lib/theme";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Real check (the proxy in front is only an optimistic gate)
  const session = await ownerSession();
  if (!session) redirect("/admin/login");

  const background = await metaOf();
  // Has the business accepted the current Service Agreement + DPA? null = records unreadable (the browser's copy decides).
  const agreed = await getLegalDoc().then((d) => !!ownerAcceptance(d)).catch(() => null);
  // the deletions promised on the Legal & privacy page also run when the owner opens the dashboard (at most hourly)
  after(() => purgeExpired().then(() => undefined).catch(console.error));
  const jar = await cookies();
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const dark = jar.get(SCHEME_COOKIE)?.value === "dark";
  return (
    <OpsProvider theme={resolveTheme(theme, jar.get(SCHEME_COOKIE)?.value)}>
      <Shell open={openAdmin()} ownerName={session.name} background={background} theme={theme} systemDark={dark} overlay={<OwnerAgreementGate serverAccepted={agreed} ownerName={session.name} />}>{children}</Shell>
    </OpsProvider>
  );
}
