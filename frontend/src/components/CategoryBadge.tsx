import {
  AlertCircle,
  HeartHandshake,
  HelpCircle,
  Recycle,
  Wrench,
} from "lucide-react";
import type { Category } from "../types/analysis";

export type BadgeVariant = Category | "MODEL_UNAVAILABLE";

interface CategoryBadgeProps {
  category: BadgeVariant;
  size?: "sm" | "lg";
}

const badgeConfig: Record<
  BadgeVariant,
  {
    label: string;
    classes: string;
    Icon: typeof HeartHandshake;
  }
> = {
  DONATE: {
    label: "DONATE",
    classes: "bg-donate/10 text-donate border-donate/25",
    Icon: HeartHandshake,
  },
  REPAIR: {
    label: "REPAIR",
    classes: "bg-repair/10 text-repair border-repair/30",
    Icon: Wrench,
  },
  RECYCLE: {
    label: "RECYCLE",
    classes: "bg-recycle/10 text-recycle border-recycle/25",
    Icon: Recycle,
  },
  NEEDS_MANUAL_REVIEW: {
    label: "NEEDS MANUAL REVIEW",
    classes: "bg-charcoal/10 text-charcoal border-charcoal/20",
    Icon: HelpCircle,
  },
  MODEL_UNAVAILABLE: {
    label: "MODEL UNAVAILABLE",
    classes: "bg-beige/30 text-charcoal border-beige",
    Icon: AlertCircle,
  },
};

export default function CategoryBadge({
  category,
  size = "sm",
}: CategoryBadgeProps) {
  const { label, classes, Icon } = badgeConfig[category];

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border font-heading font-semibold tracking-wide ${classes} ${
        size === "lg" ? "px-3.5 py-1.5 text-xs sm:px-4 sm:text-sm" : "px-2.5 py-1 text-[11px] sm:px-3 sm:text-xs"
      }`}
    >
      <Icon
        className={size === "lg" ? "h-4 w-4" : "h-3.5 w-3.5"}
        aria-hidden="true"
      />
      <span>{label}</span>
    </span>
  );
}
