import type { Probabilities } from "../types/analysis";

interface ProbabilityChartProps {
  probabilities: Probabilities;
}

const rows: {
  key: keyof Probabilities;
  conditionLabel: string;
  actionLabel: string;
  barClass: string;
}[] = [
  {
    key: "GOOD",
    conditionLabel: "Good Condition",
    actionLabel: "DONATE",
    barClass: "bg-donate",
  },
  {
    key: "MINOR_DAMAGE",
    conditionLabel: "Minor Damage",
    actionLabel: "REPAIR",
    barClass: "bg-repair",
  },
  {
    key: "SEVERE_DAMAGE",
    conditionLabel: "Severe Damage",
    actionLabel: "RECYCLE",
    barClass: "bg-recycle",
  },
];

export default function ProbabilityChart({
  probabilities,
}: ProbabilityChartProps) {
  return (
    <div className="space-y-3.5" aria-label="Class probability distribution">
      {rows.map((row) => {
        const value = probabilities[row.key];
        const percent = Math.max(0, Math.min(100, value * 100));
        return (
          <div key={row.key}>
            <div className="mb-1.5 flex items-center justify-between gap-2 text-xs sm:text-sm">
              <span className="min-w-0 font-medium text-charcoal">
                {row.conditionLabel}{" "}
                <span className="text-[11px] text-muted sm:text-xs">(&rarr; {row.actionLabel})</span>
              </span>
              <span className="shrink-0 font-heading font-semibold text-charcoal">
                {percent.toFixed(1)}%
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-offwhite">
              <div
                className={`h-full rounded-full transition-all duration-300 ${row.barClass}`}
                style={{ width: `${percent}%` }}
                role="progressbar"
                aria-valuenow={Math.round(percent)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${row.conditionLabel} probability`}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
