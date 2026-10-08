"use client";
import { btnGhost } from "@/components/ui";

export function PrintButton({ children = "Print / save as PDF" }: { children?: React.ReactNode }) {
  return <button type="button" className={`${btnGhost} print:hidden`} onClick={() => window.print()}>{children}</button>;
}
