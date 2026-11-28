import "server-only";
/**
 * Route-handler wrapper: session → authorization → plan entitlement →
 * rate limit → input validation → handler → uniform JSON errors.
 */
import { z } from "zod";
import { getStore, syncCategories } from "./data";
import type { Session, Store } from "./data/types";
import { rateLimit, type LIMITS } from "./security/rateLimit";
import { hasFeature, minimumPlanFor, PLANS, type Feature } from "./core/plans";
import { can, type Permission } from "./core/permissions";

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

interface Ctx<T> {
  body: T;
  store: Store;
  session: Session;
  req: Request;
  url: URL;
}

export function route<S extends z.ZodTypeAny = z.ZodUndefined>(
  opts: { schema?: S; bucket?: keyof typeof LIMITS; feature?: Feature; permission?: Permission; admin?: boolean; maxBytes?: number },
  fn: (ctx: Ctx<z.infer<S>>) => Promise<unknown>,
) {
  return async (req: Request): Promise<Response> => {
    try {
      const store = await getStore();
      const session = await store.session();
      if (!session) throw new HttpError(401, "Please sign in.");
      await syncCategories();
      if (opts.admin && !session.isPlatformAdmin) throw new HttpError(403, "Administrator access required.");
      if (opts.permission && !can(session.role, opts.permission)) throw new HttpError(403, `Your role (${session.role}) can't perform this action.`);
      if (opts.feature && !hasFeature(session.plan, opts.feature)) {
        const need = minimumPlanFor(opts.feature);
        throw new HttpError(402, `This feature requires the ${PLANS[need].name} plan or higher.`, { requiredPlan: need });
      }
      const rl = await rateLimit(`${session.userId}`, opts.bucket ?? "default");
      if (!rl.ok) throw new HttpError(429, `Too many requests. Try again in ${rl.resetSec}s.`);

      const url = new URL(req.url);
      let body: unknown = undefined;
      if (req.method !== "GET" && req.method !== "HEAD") {
        const len = Number(req.headers.get("content-length") ?? 0);
        if (len > (opts.maxBytes ?? 1_000_000)) throw new HttpError(413, "Request too large.");
        const text = await req.text();
        if (text.length > (opts.maxBytes ?? 1_000_000)) throw new HttpError(413, "Request too large.");
        body = text ? JSON.parse(text) : {};
      }
      const parsed = opts.schema ? opts.schema.safeParse(body ?? {}) : { success: true as const, data: undefined };
      if (!parsed.success) throw new HttpError(400, "Invalid input.", parsed.error.flatten());
      const result = await fn({ body: parsed.data, store, session, req, url });
      if (result instanceof Response) return result;
      return Response.json(result ?? { ok: true });
    } catch (e) {
      const err = e as Error & { status?: number; details?: unknown };
      const raw = typeof err.status === "number" ? err.status : 0;
      const status = e instanceof HttpError ? e.status : raw >= 400 && raw < 600 ? raw : e instanceof SyntaxError ? 400 : 500;
      if (status >= 500) console.error("[api]", req.method, req.url, e);
      return Response.json({ error: status >= 500 ? "Something went wrong. Please try again." : err.message, details: e instanceof HttpError ? e.details : undefined }, { status });
    }
  };
}

/** Base64 image payload validation for uploads (type + size). */
export const imageSchema = z.object({
  mediaType: z.enum(["image/png", "image/jpeg", "image/webp", "image/gif"]),
  data: z.string().max(7_000_000).regex(/^[A-Za-z0-9+/=]+$/, "Invalid base64"),
});

export function toImageBlocks(images: z.infer<typeof imageSchema>[]) {
  return images.map((i) => {
    const bytes = Buffer.from(i.data, "base64");
    const sig = bytes.subarray(0, 12).toString("hex");
    const ok = (i.mediaType === "image/png" && sig.startsWith("89504e47")) || (i.mediaType === "image/jpeg" && sig.startsWith("ffd8ff")) || (i.mediaType === "image/webp" && sig.startsWith("52494646")) || (i.mediaType === "image/gif" && sig.startsWith("47494638"));
    if (!ok) throw new HttpError(400, "File content doesn't match its image type.");
    if (bytes.length > 5 * 1024 * 1024) throw new HttpError(413, "Each image must be under 5 MB.");
    return { type: "image" as const, source: { type: "base64" as const, media_type: i.mediaType, data: i.data } };
  });
}

export function csvResponse(filename: string, rows: Record<string, unknown>[]) {
  const headers = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    // Neutralize spreadsheet formula injection
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const body = [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"` } });
}
