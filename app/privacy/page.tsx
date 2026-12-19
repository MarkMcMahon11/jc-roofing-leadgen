import { redirect } from "next/navigation";

// The privacy notice now lives on the Legal & privacy page, with the terms, cookies, staff and supplier notices.
export default function Privacy() {
  redirect("/legal#privacy");
}
