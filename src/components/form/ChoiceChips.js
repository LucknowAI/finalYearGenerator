import React from "react";
import { LuCheck } from "react-icons/lu";
import { FieldMessages, RequiredMark, useFieldError } from "./Field";

/**
 * Single-choice question shown as tappable chips (a radio group underneath,
 * so keyboard and screen readers work as usual). Clicking the chosen chip
 * again clears an optional answer.
 */
const ChoiceChips = ({ label, name, options, value, onChange, required, helpText, size = "md", clearable = !required }) => {
  const error = useFieldError(name);
  const id = `chips-${name}`;
  const pad = size === "lg" ? "min-h-[52px] px-5 text-base" : "min-h-[44px] px-4 text-sm";

  const clear = (optionValue) => {
    if (clearable && value === optionValue) onChange({ target: { name, value: "" } });
  };

  return (
    <fieldset
      className="mb-6 min-w-0"
      aria-describedby={[helpText && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined}
      aria-invalid={error ? true : undefined}
    >
      <legend className="mb-2.5 text-sm font-semibold text-foreground">
        {label}
        {required && <RequiredMark />}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const checked = value === option.value;
          return (
            <label
              key={option.value}
              onClick={(e) => {
                if (checked && clearable) {
                  e.preventDefault();
                  clear(option.value);
                }
              }}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-full border font-medium transition-colors duration-150 focus-within:ring-2 focus-within:ring-primary/40 focus-within:ring-offset-2 ${pad} ${
                checked
                  ? "border-primary bg-primary text-primary-foreground shadow-sm"
                  : error
                  ? "border-destructive/70 bg-card text-foreground hover:border-destructive"
                  : "border-input bg-card text-foreground hover:border-primary/60 hover:bg-primary/5"
              }`}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={checked}
                onChange={onChange}
                className="sr-only"
              />
              {checked && <LuCheck aria-hidden="true" className="h-4 w-4" />}
              {option.label}
            </label>
          );
        })}
      </div>
      <FieldMessages id={id} helpText={helpText} error={error} />
    </fieldset>
  );
};

export default ChoiceChips;
