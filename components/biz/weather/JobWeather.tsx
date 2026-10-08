import type { Me } from "@/lib/auth";
import type { Job } from "@/lib/types";

/** Section on the job page — filled in by its feature. */
export function JobWeather({ me, job }: { me: Me; job: Job }) {
  void me;
  void job;
  return null;
}
