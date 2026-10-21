import { seesMoney } from "@/lib/biz/common";
import { requireMe } from "@/lib/auth";
import { NewJobForm } from "@/components/biz/NewJobForm";

export default async function NewJob() {
  const { user } = await requireMe("roofer", ["owner", "office"]);
  return (<><h1 className="mb-4 text-2xl font-bold">New job</h1><NewJobForm showPrice={seesMoney(user.role)} /></>);
}
