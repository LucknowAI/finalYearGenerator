import React from "react";
import { LuCheck, LuPlus } from "react-icons/lu";
import { describedBy, FieldMessages, inputClass, labelClass, RequiredMark, useFieldError } from "./Field";

const splitList = (value) =>
  String(value || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * A text answer with one-tap suggestions. Tapping a suggestion adds it to
 * (or removes it from) the comma-separated answer; typing still works.
 */
const SuggestionInput = ({ label, id, name, value, onChange, suggestions, placeholder, required, helpText }) => {
  const error = useFieldError(name);
  const items = splitList(value);
  const has = (s) => items.some((i) => i.toLowerCase() === s.toLowerCase());

  const toggle = (s) => {
    const next = has(s) ? items.filter((i) => i.toLowerCase() !== s.toLowerCase()) : [...items, s];
    onChange({ target: { name, value: next.join(", ") } });
  };

  return (
    <div className="mb-6">
      <label htmlFor={id} className={labelClass}>
        {label}
        {required && <RequiredMark />}
      </label>
      <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label={`Suggestions for ${label}`}>
        {suggestions.map((s) => {
          const on = has(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(s)}
              className={`inline-flex min-h-[36px] items-center gap-1 rounded-full border px-3 text-sm font-medium transition-colors duration-150 ${
                on
                  ? "border-primary bg-primary/10 text-primary dark:text-heading"
                  : "border-input bg-card text-muted-foreground hover:border-primary/60 hover:text-foreground"
              }`}
            >
              {on ? <LuCheck aria-hidden="true" className="h-3.5 w-3.5" /> : <LuPlus aria-hidden="true" className="h-3.5 w-3.5" />}
              {s}
            </button>
          );
        })}
      </div>
      <input
        id={id}
        name={name}
        value={value ?? ""}
        onChange={onChange}
        placeholder={placeholder || "Or type your own"}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, helpText, error)}
        className={`${inputClass(error)} h-11`}
      />
      <FieldMessages id={id} helpText={helpText} error={error} />
    </div>
  );
};

export default SuggestionInput;
