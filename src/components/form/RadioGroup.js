import React from "react";
import { FieldMessages, RequiredMark, useFieldError } from "./Field";

/**
 * Radio buttons shown as selectable cards (whole card is clickable, >= 44px).
 * `layout="inline"` puts short options (e.g. 1-5 ratings) on one row.
 */
const RadioGroup = ({ label, name, options, onChange, value, required, helpText, layout }) => {
	const error = useFieldError(name);
	const id = `radio-${name}`;
	const grid =
		layout === "inline"
			? "grid grid-cols-5 gap-2"
			: options.length === 3
			? "grid gap-2 sm:grid-cols-3"
			: "grid gap-2 sm:grid-cols-2";

	return (
		<fieldset
			className="mb-5 min-w-0"
			aria-describedby={[helpText && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined}
			aria-invalid={error ? true : undefined}
		>
			<legend className="mb-2 text-sm font-semibold text-foreground">
				{label}
				{required && <RequiredMark />}
			</legend>
			<div className={grid}>
				{options.map((option) => {
					const checked = value === option.value;
					return (
						<label
							key={option.value}
							className={`flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border focus-within:ring-2 focus-within:ring-primary/40 px-3.5 py-2.5 text-sm font-medium transition-colors duration-150 ${
								layout === "inline" ? "justify-center px-2" : ""
							} ${
								checked
									? "border-primary bg-primary/10 text-foreground ring-1 ring-primary"
									: error
									? "border-destructive/70 bg-card hover:border-destructive"
									: "border-input bg-card text-foreground hover:border-primary/60 hover:bg-primary/5"
							}`}
						>
							<input
								type="radio"
								name={name}
								value={option.value}
								checked={checked}
								required={required}
								onChange={onChange}
								className={`h-4 w-4 shrink-0 accent-[rgb(var(--c-primary))] ${layout === "inline" ? "sr-only" : ""}`}
							/>
							<span>{option.label}</span>
						</label>
					);
				})}
			</div>
			<FieldMessages id={id} helpText={helpText} error={error} />
		</fieldset>
	);
};

export default RadioGroup;
