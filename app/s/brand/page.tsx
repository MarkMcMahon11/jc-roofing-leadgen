import { requireMe } from "@/lib/auth";
import { LogoStudio } from "@/components/LogoStudio";

export default async function Brand() {
  const { org } = await requireMe("supplier", ["manager"]);
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold tracking-tight">Company logo</h1>
      <p className="mb-4 max-w-3xl text-sm text-mute">Your logo goes in your header on every screen{org.kind === "roofer" ? " and wherever homeowners see you — your quotes and the verified roofer list" : ""}. The logo assistant fits it for you.</p>
      <LogoStudio org={{ id: org.id, name: org.name, short: org.short, color: org.color, logo: org.logo, kind: org.kind }} />
    </>
  );
}
