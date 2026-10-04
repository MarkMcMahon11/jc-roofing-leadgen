import { requireMe } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai";
import { ImportWizard } from "@/components/ImportWizard";

export default async function ImportPage() {
  await requireMe("supplier", ["manager"]);
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Bring in your existing stock list</h1>
      <p className="mb-4 max-w-3xl text-sm text-mute">Paste a link to your spreadsheet, upload the file, paste the rows, or photograph the stock book. We work out which column is which, give every item a unique code, and show you exactly what will change before anything is saved.</p>
      <ImportWizard ai={aiEnabled()} />
    </>
  );
}
