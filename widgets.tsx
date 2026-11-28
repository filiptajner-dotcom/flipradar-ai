"use client";
import { useEffect, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button, Card, Switch } from "@/components/ui";

/** Client-side dashboard customization (per browser). Server renders every widget; hidden ones are filtered here. */
export function DashboardWidgets({ widgets }: { widgets: { id: string; label: string; node: React.ReactNode; wide?: boolean }[] }) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    try {
      setHidden(JSON.parse(localStorage.getItem("fr.dashboard.hidden") ?? "[]"));
    } catch {
      /* storage unavailable */
    }
  }, []);
  const toggle = (id: string) => {
    const next = hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id];
    setHidden(next);
    try {
      localStorage.setItem("fr.dashboard.hidden", JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };
  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button variant="ghost" size="sm" onClick={() => setEditing((e) => !e)} aria-expanded={editing}>
          <SlidersHorizontal className="h-3.5 w-3.5" /> Customize
        </Button>
      </div>
      {editing && (
        <Card className="mb-4 grid gap-3 p-4 sm:grid-cols-3 lg:grid-cols-5">
          {widgets.map((w) => (
            <label key={w.id} className="flex items-center justify-between gap-2 text-xs">
              {w.label}
              <Switch checked={!hidden.includes(w.id)} onChange={() => toggle(w.id)} label={`Show ${w.label}`} />
            </label>
          ))}
        </Card>
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        {widgets
          .filter((w) => !hidden.includes(w.id))
          .map((w) => (
            <div key={w.id} className={w.wide ? "lg:col-span-2" : ""}>
              {w.node}
            </div>
          ))}
      </div>
    </div>
  );
}
