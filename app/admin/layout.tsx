import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { template: "%s · Cairn Campbell Roofing", default: "Dashboard · Cairn Campbell Roofing" },
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
