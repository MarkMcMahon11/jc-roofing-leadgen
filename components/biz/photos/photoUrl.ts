export const photoUrl = (jobId: string, key: string, token?: string) => `/api/job-photo/${encodeURIComponent(jobId)}/${encodeURIComponent(key)}${token ? `?t=${encodeURIComponent(token)}` : ""}`;
export const STAGE_LABEL = { before: "Before", during: "During", after: "After", damage: "Damage" } as const;
