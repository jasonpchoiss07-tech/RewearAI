import {
  Camera,
  CheckCircle2,
  HelpCircle,
  PackageCheck,
  Send,
  XCircle,
} from "lucide-react";

interface ItemStatusBadgeProps {
  status: string;
}

const STATUS_STYLES: Record<
  string,
  { label: string; classes: string; Icon: typeof Camera }
> = {
  pending: {
    label: "SCANNED",
    classes: "bg-beige/30 text-charcoal border-beige",
    Icon: Camera,
  },
  scanned: {
    label: "SCANNED",
    classes: "bg-beige/30 text-charcoal border-beige",
    Icon: Camera,
  },
  submitted: {
    label: "SUBMITTED",
    classes: "bg-repair/15 text-repair border-repair/30",
    Icon: Send,
  },
  verified: {
    label: "VERIFIED",
    classes: "bg-forest/15 text-forest border-forest/30",
    Icon: CheckCircle2,
  },
  processed: {
    label: "PROCESSED",
    classes: "bg-donate/15 text-donate border-donate/30",
    Icon: PackageCheck,
  },
  rejected: {
    label: "REJECTED",
    classes: "bg-recycle/15 text-recycle border-recycle/30",
    Icon: XCircle,
  },
  needs_manual_review: {
    label: "MANUAL REVIEW",
    classes: "bg-charcoal/10 text-charcoal border-charcoal/20",
    Icon: HelpCircle,
  },
};

export default function ItemStatusBadge({ status }: ItemStatusBadgeProps) {
  const key = (status || "pending").toLowerCase();
  const cfg = STATUS_STYLES[key] ?? STATUS_STYLES.pending;
  const Icon = cfg.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-heading text-[11px] font-bold tracking-wide ${cfg.classes}`}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}
