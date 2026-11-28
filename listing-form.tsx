"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/client";

export interface ListingDraftForm {
  title: string;
  price: string;
  category: string;
  condition: string;
  description: string;
  brand: string;
  model: string;
  year: string;
  quantity: string;
  city: string;
  region: string;
  postalCode: string;
  url: string;
  source: string;
  sellerType: string;
  attributes: Record<string, string | number | boolean>;
}

export const emptyDraft = (source = "manual"): ListingDraftForm => ({ title: "", price: "", category: "", condition: "", description: "", brand: "", model: "", year: "", quantity: "1", city: "", region: "", postalCode: "", url: "", source, sellerType: "private", attributes: {} });

/** Shared listing editor used by the screenshot analyzer, research page and manual import. */
export function ListingForm({ draft, setDraft, categories, comps = [], submitLabel = "Analyze opportunity" }: { draft: ListingDraftForm; setDraft: (d: ListingDraftForm) => void; categories: { slug: string; name: string }[]; comps?: { title: string; price: number; evidence: string; observedAt: string; source: string }[]; submitLabel?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof ListingDraftForm, v: string) => setDraft({ ...draft, [k]: v });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const listing = {
        source: draft.source || "manual",
        title: draft.title,
        price: draft.price,
        ...(draft.category && { category: draft.category }),
        ...(draft.condition && { condition: draft.condition }),
        ...(draft.description && { description: draft.description }),
        ...(draft.brand && { brand: draft.brand }),
        ...(draft.model && { model: draft.model }),
        ...(draft.year && { year: Number(draft.year) }),
        quantity: Number(draft.quantity) || 1,
        ...(draft.city && { city: draft.city }),
        ...(draft.region && { region: draft.region }),
        ...(draft.postalCode && { postalCode: draft.postalCode }),
        ...(draft.url && { url: draft.url }),
        sellerType: draft.sellerType,
        attributes: { ...draft.attributes, ...(draft.brand && { brand: draft.brand, make: draft.brand }), ...(draft.model && { model: draft.model }), ...(draft.year && { year: Number(draft.year) }) },
      };
      const r = await api<{ id: string }>("/api/listings", { kind: "single", listing, comps });
      router.push(`/deals/${r.id}`);
    } catch (e2) {
      setError((e2 as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label="Title" htmlFor="lf-title">
        <Input id="lf-title" required minLength={2} value={draft.title} onChange={(e) => set("title", e.target.value)} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Asking price ($)" htmlFor="lf-price">
          <Input id="lf-price" required inputMode="decimal" value={draft.price} onChange={(e) => set("price", e.target.value)} />
        </Field>
        <Field label="Category" htmlFor="lf-cat" hint="Auto-detected if blank">
          <Select id="lf-cat" value={draft.category} onChange={(e) => set("category", e.target.value)}>
            <option value="">Auto-detect</option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Condition" htmlFor="lf-cond">
          <Select id="lf-cond" value={draft.condition} onChange={(e) => set("condition", e.target.value)}>
            <option value="">Infer from text</option>
            {["new", "like_new", "excellent", "good", "fair", "poor", "for_parts"].map((c) => (
              <option key={c} value={c}>
                {c.replace("_", " ")}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Brand / make">
          <Input value={draft.brand} onChange={(e) => set("brand", e.target.value)} />
        </Field>
        <Field label="Model">
          <Input value={draft.model} onChange={(e) => set("model", e.target.value)} />
        </Field>
        <Field label="Year">
          <Input inputMode="numeric" value={draft.year} onChange={(e) => set("year", e.target.value)} />
        </Field>
        <Field label="Quantity">
          <Input type="number" min={1} value={draft.quantity} onChange={(e) => set("quantity", e.target.value)} />
        </Field>
        <Field label="City">
          <Input value={draft.city} onChange={(e) => set("city", e.target.value)} />
        </Field>
        <Field label="State / ZIP">
          <div className="flex gap-2">
            <Input aria-label="State" value={draft.region} onChange={(e) => set("region", e.target.value)} />
            <Input aria-label="ZIP" value={draft.postalCode} onChange={(e) => set("postalCode", e.target.value)} />
          </div>
        </Field>
      </div>
      <Field label="Description">
        <Textarea rows={4} value={draft.description} onChange={(e) => set("description", e.target.value)} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Original listing URL (reference only — not fetched)">
          <Input type="url" value={draft.url} onChange={(e) => set("url", e.target.value)} />
        </Field>
        <Field label="Seller type">
          <Select value={draft.sellerType} onChange={(e) => set("sellerType", e.target.value)}>
            {["private", "dealer", "business", "auction", "government", "wholesale"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </Field>
      </div>
      {Object.keys(draft.attributes).length > 0 && (
        <div className="rounded-lg border border-border p-3 text-xs">
          <p className="mb-2 font-medium">Extracted attributes</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {Object.entries(draft.attributes).map(([k, v]) => (
              <Field key={k} label={k}>
                <Input value={String(v)} onChange={(e) => setDraft({ ...draft, attributes: { ...draft.attributes, [k]: e.target.value } })} />
              </Field>
            ))}
          </div>
        </div>
      )}
      {error && <Alert tone="danger">{error}</Alert>}
      <Button type="submit" loading={busy} className="w-full sm:w-auto">
        {submitLabel}
      </Button>
    </form>
  );
}
