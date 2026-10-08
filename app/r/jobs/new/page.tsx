import { requireMe } from "@/lib/auth";
import { NewJobForm } from "@/components/biz/NewJobForm";

export default async function NewJob() {
  await requireMe("roofer", ["owner", "office"]);
  return (<><h1 className="mb-4 text-2xl font-bold">New job</h1><NewJobForm /></>);
}
