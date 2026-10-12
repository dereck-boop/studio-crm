import { requireUser } from "@/lib/auth";
import { TZ } from "@/lib/format";
import { Card, Field, PageHeader } from "@/components/ui";
import { saveStudio } from "../admin/actions";

export default async function SettingsPage() {
  const { studio } = await requireUser();
  return (
    <>
      <PageHeader title="Studio settings" />
      <Card>
        <form action={saveStudio} className="grid gap-4 sm:grid-cols-2">
          <Field label="Studio name"><input name="name" required defaultValue={studio.name} className="input" /></Field>
          <Field label="Email"><input name="email" defaultValue={studio.email ?? ""} className="input" /></Field>
          <Field label="Phone"><input name="phone" defaultValue={studio.phone ?? ""} className="input" /></Field>
          <Field label="Address"><input name="address" defaultValue={studio.address ?? ""} className="input" /></Field>
          <Field label="Invoice prefix"><input name="invoicePrefix" defaultValue={studio.invoicePrefix} className="input" /></Field>
          <Field label="Quote prefix"><input name="quotePrefix" defaultValue={studio.quotePrefix} className="input" /></Field>
          <Field label="Default booking deposit %"><input name="depositPercent" type="number" min={0} max={100} defaultValue={studio.depositPercent} className="input" /></Field>
          <Field label="Default tax rate %"><input name="defaultTaxRate" inputMode="decimal" defaultValue={studio.defaultTaxRate.toString()} className="input" /></Field>
          <p className="text-sm text-gray-500 sm:col-span-2">Public booking page: <code>/book/{studio.slug}</code> · Timezone: {TZ} (set STUDIO_TIMEZONE to change)</p>
          <div className="sm:col-span-2"><button className="btn-primary">Save settings</button></div>
        </form>
      </Card>
    </>
  );
}
