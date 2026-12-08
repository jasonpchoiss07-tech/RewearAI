import { Check } from "lucide-react";

interface StepIndicatorProps {
  currentStep: 1 | 2 | 3;
}

const steps = [
  { number: 1, label: "Pickup Information", shortLabel: "Pickup Info" },
  { number: 2, label: "Upload & Analyze", shortLabel: "Upload" },
  { number: 3, label: "Assessment Result", shortLabel: "Result" },
] as const;

export default function StepIndicator({ currentStep }: StepIndicatorProps) {
  return (
    <nav aria-label="Assessment progress" className="mb-6 sm:mb-8">
      <ol className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-center sm:gap-6">
        {steps.map((step, index) => {
          const isCompleted = step.number < currentStep;
          const isCurrent = step.number === currentStep;
          return (
            <li
              key={step.number}
              className="flex flex-col items-center gap-1.5 text-center sm:flex-row sm:gap-2.5 sm:text-left"
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors ${
                  isCompleted
                    ? "bg-forest text-offwhite"
                    : isCurrent
                      ? "bg-forest text-offwhite ring-4 ring-forest/15"
                      : "border border-charcoal/20 bg-white text-muted"
                }`}
                aria-current={isCurrent ? "step" : undefined}
              >
                {isCompleted ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  step.number
                )}
              </span>
              <span
                className={`text-xs leading-tight sm:text-sm ${
                  isCurrent
                    ? "font-semibold text-charcoal"
                    : isCompleted
                      ? "font-medium text-forest"
                      : "text-muted"
                }`}
              >
                <span className="sm:hidden">{step.shortLabel}</span>
                <span className="hidden sm:inline">{step.label}</span>
              </span>
              {index < steps.length - 1 && (
                <span
                  aria-hidden="true"
                  className="ml-1 hidden h-px w-8 bg-charcoal/15 sm:inline-block"
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
