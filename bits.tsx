import Link from "next/link";
import { Lock, FlaskConical, ExternalLink } from "lucide-react";
import { Badge, Card, buttonVariants } from "@/components/ui";
import { cn, scoreColor, usd, pct, relTime } from "@/lib/utils";
import { EVIDENCE_LABELS, type EvidenceType, type RiskLevel } from "@/lib/core/types";
import { PLANS, minimumPlanFor, type Feature } from "@/lib/core/plans";

export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: string; actions?: React.ReactNode; eyebrow?: string }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">{eyebrow}</p>}
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function DemoBadge({ className }: { className?: string }) {
  return (
    <Badge tone="warn" className={className} title="Demonstration data — not a real listing">
      <FlaskConical className="h-3 w-3" aria-hidden /> DEMO
    </Badge>
  );
}

export function ScoreRing({ score, size = 52, label }: { score: number; size?: number; label?: string }) {
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  const color = score >= 80 ? "var(--color-accent)" : score >= 65 ? "#a6f56b" : score >= 50 ? "var(--color-warn)" : "var(--color-muted)";
  return (
    <div className="relative inline-grid place-items-center" style={{ width: size, height: size }} role="img" aria-label={`Deal score ${score} of 100${label ? `, ${label}` : ""}`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--color-border)" strokeWidth="4" fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth="4" fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} />
      </svg>
      <span className={cn("num absolute text-sm font-semibold", scoreColor(score))}>{score}</span>
    </div>
  );
}

export function EvidenceBadge({ type }: { type: EvidenceType }) {
  const tone = type === "verified_sale" ? "accent" : type === "reported_sale" ? "info" : type === "active_listing" ? "warn" : "neutral";
  return <Badge tone={tone}>{EVIDENCE_LABELS[type]}</Badge>;
}

export function RiskBadge({ level }: { level: RiskLevel }) {
  const tone = level === "low" ? "accent" : level === "medium" ? "warn" : "danger";
  return <Badge tone={tone}>{level} risk</Badge>;
}

export function ConfidenceBadge({ value }: { value: number }) {
  const tone = value >= 75 ? "accent" : value >= 50 ? "info" : value >= 25 ? "warn" : "danger";
  return <Badge tone={tone}>{value}/100 confidence</Badge>;
}

export function LockedFeature({ feature, children }: { feature: Feature; children?: React.ReactNode }) {
  const plan = PLANS[minimumPlanFor(feature)];
  return (
    <Card className="grid place-items-center px-6 py-16 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-full bg-accent/10 ring-1 ring-accent/30">
        <Lock className="h-5 w-5 text-accent" />
      </div>
      <p className="mt-4 text-sm font-semibold">Available on {plan.name} and above</p>
      <p className="mt-1 max-w-md text-xs text-muted">{children ?? "Upgrade your subscription to unlock this feature."}</p>
      <Link href="/billing" className={cn(buttonVariants({ size: "sm" }), "mt-5")}>
        See plans
      </Link>
    </Card>
  );
}

export interface OpportunityRow {
  id: string;
  isDemo: boolean;
  title: string;
  categoryName: string;
  askingPrice: number;
  expectedResale: number | null;
  netProfit: number | null;
  roiPct: number | null;
  score: number;
  label: string;
  confidence: number;
  risk: RiskLevel;
  source: string;
  url?: string | null;
  lastCheckedAt?: string;
}

export function OpportunityCard({ o }: { o: OpportunityRow }) {
  return (
    <Card className="group relative flex flex-col gap-3 p-4 transition-colors hover:border-accent/40">
      <div className="flex items-start gap-3">
        <ScoreRing score={o.score} label={o.label} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {o.isDemo && <DemoBadge />}
            <Badge>{o.categoryName}</Badge>
          </div>
          <Link href={`/deals/${o.id}`} className="mt-1 line-clamp-2 block text-sm font-medium after:absolute after:inset-0">
            {o.title}
          </Link>
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-xs">
        <div>
          <dt className="text-muted">Asking</dt>
          <dd className="num font-medium">{usd(o.askingPrice)}</dd>
        </div>
        <div>
          <dt className="text-muted">Est. profit</dt>
          <dd className={cn("num font-medium", (o.netProfit ?? 0) > 0 ? "text-accent" : "text-danger")}>{usd(o.netProfit)}</dd>
        </div>
        <div>
          <dt className="text-muted">ROI</dt>
          <dd className="num font-medium">{pct(o.roiPct)}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
        <ConfidenceBadge value={o.confidence} />
        <RiskBadge level={o.risk} />
        <span className="ml-auto">
          {o.source}
          {o.lastCheckedAt ? ` · checked ${relTime(o.lastCheckedAt)}` : ""}
        </span>
        {o.url && (
          <a href={o.url} target="_blank" rel="noopener noreferrer nofollow" className="relative z-10 inline-flex items-center gap-0.5 text-accent hover:underline">
            Original <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
    </Card>
  );
}
