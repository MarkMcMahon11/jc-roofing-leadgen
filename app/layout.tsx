import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeToggle } from "@/components/ThemeToggle";

export const metadata: Metadata = {
  title: "RoofLink D&G — roofers and suppliers on one system",
  description: "Orders, picking, deliveries and yard stock for Dumfries & Galloway roofing companies and their suppliers.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0f5c4d" };

// Runs before the page paints so dark mode never flashes white: saved choice, otherwise the device setting.
const THEME_SCRIPT = `try{var t=localStorage.getItem("theme")||"system";var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);if(d)document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh antialiased">
        {children}
        <ThemeToggle floating />
      </body>
    </html>
  );
}
