import React from "react";
import { LuCheck } from "react-icons/lu";

/**
 * Step indicator for the multi-step form.
 * Mobile: "Step 2 of 4" + progress bar. Desktop: one labelled bar per step.
 * Completed steps are buttons so the student can jump back.
 */
const FormStepper = ({ steps, current, onStepClick }) => {
  const total = steps.length;
  const percent = Math.round(((current - 1) / (total - 1)) * 100);

  return (
    <nav aria-label="Form progress" className="mb-8">
      {/* Mobile */}
      <div className="sm:hidden">
        <div className="mb-2 flex items-baseline justify-between text-sm">
          <span className="font-semibold text-foreground">{steps[current - 1].label}</span>
          <span className="text-muted-foreground">Step {current} of {total}</span>
        </div>
        <div
          className="h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={current}
          aria-label={`Step ${current} of ${total}`}
        >
          <div className="h-full bg-primary transition-[width] duration-300" style={{ width: `${Math.max(percent, 6)}%` }} />
        </div>
      </div>

      {/* Tablet / desktop */}
      <ol className="hidden gap-2 sm:flex">
        {steps.map((step, i) => {
          const n = i + 1;
          const done = n < current;
          const active = n === current;
          const itemClass = `flex min-h-[44px] w-full items-center gap-1.5 border-t-4 pt-1 text-left text-sm transition-colors duration-200 ${
            done
              ? "border-primary font-medium text-foreground hover:text-primary dark:hover:text-heading"
              : active
              ? "border-primary font-bold text-heading"
              : "border-border text-muted-foreground"
          }`;
          return (
            <li key={step.label} className="flex-1">
              {done ? (
                <button
                  type="button"
                  onClick={() => onStepClick(n)}
                  className={itemClass}
                  aria-label={`Go back to step ${n}: ${step.label} (completed)`}
                >
                  <LuCheck aria-hidden="true" className="h-4 w-4 shrink-0" />
                  {step.label}
                </button>
              ) : (
                <span className={itemClass} aria-current={active ? "step" : undefined}>
                  <span aria-hidden="true">{n}. {step.label}</span>
                  <span className="sr-only">{`Step ${n}: ${step.label}${active ? " (current)" : ""}`}</span>
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

export default FormStepper;
