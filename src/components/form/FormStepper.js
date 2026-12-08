import React from "react";
import { LuCheck } from "react-icons/lu";

/**
 * Step indicator for the multi-step form.
 * Mobile: "Step 2 of 7" + progress bar. Desktop: numbered steps.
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
          className="h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={current}
          aria-label={`Step ${current} of ${total}`}
        >
          <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${Math.max(percent, 6)}%` }} />
        </div>
      </div>

      {/* Tablet / desktop */}
      <ol className="hidden items-start sm:flex">
        {steps.map((step, i) => {
          const n = i + 1;
          const done = n < current;
          const active = n === current;
          const Icon = step.icon;
          const circle = (
            <span
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 text-sm font-bold transition-colors duration-200 ${
                done
                  ? "border-primary bg-primary text-primary-foreground"
                  : active
                  ? "border-primary bg-card text-primary dark:text-heading"
                  : "border-border bg-card text-muted-foreground"
              }`}
            >
              {done ? <LuCheck aria-hidden="true" className="h-5 w-5" /> : <Icon aria-hidden="true" className="h-5 w-5" />}
            </span>
          );
          return (
            <li key={step.label} className="relative flex flex-1 flex-col items-center text-center">
              {i > 0 && (
                <span
                  aria-hidden="true"
                  className={`absolute right-1/2 top-5 h-0.5 w-full -translate-y-1/2 ${n <= current ? "bg-primary" : "bg-border"}`}
                  style={{ marginRight: "1.25rem", width: "calc(100% - 2.5rem)" }}
                />
              )}
              {done ? (
                <button
                  type="button"
                  onClick={() => onStepClick(n)}
                  className="relative z-10 rounded-full"
                  aria-label={`Go back to step ${n}: ${step.label} (completed)`}
                >
                  {circle}
                </button>
              ) : (
                <span className="relative z-10" aria-current={active ? "step" : undefined}>
                  {circle}
                  <span className="sr-only">{`Step ${n}: ${step.label}${active ? " (current)" : ""}`}</span>
                </span>
              )}
              <span
                aria-hidden="true"
                className={`mt-2 hidden px-1 text-xs leading-tight md:block ${
                  active ? "font-semibold text-foreground" : "text-muted-foreground"
                }`}
              >
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

export default FormStepper;
