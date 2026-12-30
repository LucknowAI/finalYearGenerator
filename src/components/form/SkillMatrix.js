import React from "react";
import { FieldMessages, RequiredMark, useFieldError, FormErrorsContext } from "./Field";

/**
 * Several "skill level" questions as one compact grid: one row per skill,
 * one segmented control (radio group) per row.
 */
const SkillRow = ({ skill, levels, value, onChange }) => {
  const error = useFieldError(skill.name);
  return (
    <fieldset
      className="grid min-w-0 items-center gap-2 border-b border-border py-3 last:border-b-0 sm:grid-cols-[10rem_1fr]"
      aria-invalid={error ? true : undefined}
    >
      <legend className="sr-only">{skill.label}</legend>
      <span aria-hidden="true" className={`text-sm font-semibold ${error ? "text-destructive" : "text-foreground"}`}>
        {skill.label}
      </span>
      <div className={`grid grid-cols-3 gap-1 rounded-xl p-1 ${error ? "bg-destructive/10 ring-1 ring-destructive/60" : "bg-muted"}`}>
        {levels.map((level) => {
          const checked = value === level.value;
          return (
            <label
              key={level.value}
              className={`flex min-h-[40px] cursor-pointer items-center justify-center rounded-lg px-2 text-center text-sm font-medium transition-colors duration-150 focus-within:ring-2 focus-within:ring-primary/50 ${
                checked ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-card hover:text-foreground"
              }`}
            >
              <input
                type="radio"
                name={skill.name}
                value={level.value}
                checked={checked}
                onChange={onChange}
                className="sr-only"
                aria-label={`${skill.label}: ${level.label}`}
              />
              {level.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
};

const SkillMatrix = ({ label, skills, levels, values, onChange, required, helpText }) => {
  const errors = React.useContext(FormErrorsContext);
  const missing = skills.some((s) => errors[s.name]);
  return (
    <div className="mb-6">
      <p className="mb-1 text-sm font-semibold text-foreground">
        {label}
        {required && <RequiredMark />}
      </p>
      <div className="rounded-2xl border border-border bg-card px-4">
        {skills.map((skill) => (
          <SkillRow key={skill.name} skill={skill} levels={levels} value={values[skill.name]} onChange={onChange} />
        ))}
      </div>
      <FieldMessages id="skills" helpText={helpText} error={missing ? "Choose a level for every skill." : ""} />
    </div>
  );
};

export default SkillMatrix;
