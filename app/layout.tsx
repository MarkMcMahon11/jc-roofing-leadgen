import { LiquidBackdrop } from "@/components/LiquidBackdrop";
import { GlassFX } from "@/components/GlassFX";
import { SceneBackdrop } from "@/components/SceneBackdrop";
import { SCENE_SCRIPT } from "@/lib/scene";
import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LegalGate, type LegalWho } from "@/components/LegalGate";
import { currentUserId, optionalMe, ROLE_LABEL } from "@/lib/auth";
import { companyName } from "@/lib/biz/common";
import { latestAcceptance } from "@/lib/biz/legal";
import { LEGAL_VERSION, requiredDone } from "@/lib/legal";

export const metadata: Metadata = {
  title: "RoofBridge — roofers and suppliers on one system",
  description: "RoofBridge connects roofing companies, their suppliers and homeowners across the UK, region by region, starting in Dumfries & Galloway.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0f5c4d" };

// Runs before the page paints so dark mode never flashes white: saved choice, otherwise the device setting.
const THEME_SCRIPT = `try{var t=localStorage.getItem("theme")||"system";var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);if(d)document.documentElement.classList.add("dark")}catch(e){}`;

/** Who is signed in (if anyone), for the privacy & agreement pop-up. Never lets a storage error break every page. */
async function legalWho(): Promise<LegalWho> {
  const uid = await currentUserId(); // outside the try: Next needs to see the cookie read
  if (!uid) return null;
  try {
    const me = await optionalMe();
    if (!me) return null;
    const last = latestAcceptance(me.db, me.user.id);
    return {
      role: me.user.role, name: me.user.name, roleLabel: ROLE_LABEL[me.user.role], company: companyName(me.org),
      serverAccepted: !!last && last.version === LEGAL_VERSION && requiredDone(last.consents, me.user.role),
    };
  } catch {
    return null;
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const who = await legalWho();
  return (
    <html lang="en-GB" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT + ";" + SCENE_SCRIPT }} />
      </head>
      <body className="min-h-dvh antialiased">
        <LiquidBackdrop />
        <SceneBackdrop />
        <GlassFX />
        {children}
        <ThemeToggle floating />
        <LegalGate who={who} />
      </body>
    </html>
  );
}
