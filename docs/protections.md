# Protections before real firms join

The system owner's checklist is at **Network → 🛡️ Protections** (`/admin/protections`). It ticks each item off from the data:

1. **Terms that say the network only connects people.** The terms (`lib/legal.ts`, version 2027-01-02) say each roofing company does its own work under its own contract with the homeowner, each supplier sells its own goods, payments go directly between people, roofers must stay insured and quotes are estimates. Everyone agrees again when the version changes. Tick "A solicitor has read version …" once one has; a new version needs reading again.
2. **Roofing companies' public liability insurance.** `/start` asks for insurer, cover (£1m–£10m) and end date. Approving needs "I've seen their certificate" ticked. Homeowners are only matched (`matchRoofers`, "Find a verified roofer") with companies whose insurance is checked and in date. Owners renew at **Safety → Insurance** (`/r/insurance`); a renewal waits for the system owner's check. Reminders 30 and 7 days before it ends and the day after (daily run). Demo companies carry "Sample insurer (demo)".
3. **Sign-ins.** Shows whether texts (Twilio) and email (Resend) are connected and whether the demo role picker is on. Switch the demo off (`DEMO_MODE=off`) last, once texts work.
4. **The company behind the network.** Registered name, number, trading name, ICO registration number and privacy email: saved here, shown on the privacy notice (`/legal`). Placeholders until then.
5. **The network's own insurance.** Professional indemnity and cyber: insurer and end date, with reminders. Not required by law for software.

Rules: `lib/biz/protections.ts` (tests: `protections.test.ts`). Not legal advice.
