import { requireMe } from "@/lib/auth";
import { Notifications } from "@/components/Notifications";
export default async function Page() { return <Notifications me={await requireMe("platform")} />; }
