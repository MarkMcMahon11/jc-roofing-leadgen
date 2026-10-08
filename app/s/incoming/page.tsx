import { redirect } from "next/navigation";
// Incoming deliveries now live on the Deliveries page.
export default function OldIncoming() { redirect("/s/deliveries#in"); }
