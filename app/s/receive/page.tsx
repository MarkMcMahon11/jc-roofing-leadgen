import { redirect } from "next/navigation";
// Booking in manufacturers' deliveries now happens on the Deliveries page.
export default function OldReceive() { redirect("/s/deliveries#in"); }
