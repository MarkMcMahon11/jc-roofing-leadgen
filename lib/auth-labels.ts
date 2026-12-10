import type { Role } from "./types";

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  office: "Office",
  crew: "Squad leader",
  manager: "Owner / manager",
  counter: "Counter",
  yard: "Yard picker",
  driver: "Driver",
  platform: "System owner",
};
