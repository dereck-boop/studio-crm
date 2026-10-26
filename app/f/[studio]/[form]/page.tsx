import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { parseFields } from "@/lib/leadForms";
import { PublicLeadForm } from "@/components/PublicLeadForm";
import { turnstileSiteKey } from "@/lib/turnstile";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ studio: string; form: string }> }) {
  const { studio: studioSlug, form: formSlug } = await params;
  const studio = await db.studio.findUnique({ where: { slug: studioSlug }, select: { id: true, name: true } });
  const form = studio ? await db.leadForm.findFirst({ where: { studioId: studio.id, slug: formSlug }, select: { name: true } }) : null;
  return { title: { absolute: studio && form ? `${form.name} · ${studio.name}` : "Form" }, robots: { index: false } };
}

export default async function PublicFormPage({ params, searchParams }: { params: Promise<{ studio: string; form: string }>; searchParams: Promise<{ embed?: string; ref?: string; r?: string }> }) {
  const { studio: studioSlug, form: formSlug } = await params;
  const sp = await searchParams;
  const embedded = Boolean(sp.embed);
  const studio = await db.studio.findUnique({ where: { slug: studioSlug } });
  const form = studio ? await db.leadForm.findFirst({ where: { studioId: studio.id, slug: formSlug } }) : null;
  if (!studio || !form) notFound();

  const body = form.active ? (
    <PublicLeadForm formId={form.id} fields={parseFields(form.fields)} embedded={embedded} attribution={{ ref: sp.ref?.slice(0, 60), referral: sp.r?.slice(0, 20) }} turnstileSiteKey={turnstileSiteKey()} />
  ) : (
    <p className="text-center text-gray-600">This form isn&apos;t accepting submissions right now. Email {studio.email ?? studio.name} instead.</p>
  );
  if (embedded) return <main className="bg-transparent p-1">{form.description && <p className="mb-4 text-sm text-gray-600">{form.description}</p>}{body}</main>;
  return (
    <main className="min-h-screen bg-page px-4 py-10">
      <div className="mx-auto max-w-xl">
        <h1 className="text-3xl">{studio.name}</h1>
        {form.description && <p className="mb-6 mt-1 text-sm text-gray-500">{form.description}</p>}
        <div className="card p-6">{body}</div>
      </div>
    </main>
  );
}
