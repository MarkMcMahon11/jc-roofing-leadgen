import type { Metadata } from "next";

export const metadata: Metadata = { title: "Hours and pay" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
