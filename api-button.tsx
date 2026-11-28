"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, type ButtonProps } from "@/components/ui";
import { api } from "@/lib/client";

/** Button that POSTs a body to an API route, shows errors inline, then refreshes server data. */
export function ApiButton({ path, body, method, confirm, children, onDone, ...props }: ButtonProps & { path: string; body?: unknown; method?: string; confirm?: string; onDone?: (r: unknown) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col">
      <Button
        {...props}
        loading={busy}
        onClick={async () => {
          if (confirm && !window.confirm(confirm)) return;
          setBusy(true);
          setErr(null);
          try {
            const r = await api(path, body ?? {}, method);
            onDone?.(r);
            router.refresh();
          } catch (e) {
            setErr((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {children}
      </Button>
      {err && (
        <span role="alert" className="mt-1 max-w-xs text-[11px] text-danger">
          {err}
        </span>
      )}
    </span>
  );
}
