import { redirect } from "next/navigation";
// The live tracker now lives on the Deliveries page.
export default function OldTracking() { redirect("/s/deliveries"); }
