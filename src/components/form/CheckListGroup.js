import React from "react";
import { LuCheck } from "react-icons/lu";
import { FieldMessages, RequiredMark, useFieldError } from "./Field";

/** Multi-select shown as toggle chips. Keeps the original props API. */
const ChecklistGroup = ({
	label,
	name,
	options,
	required,
	formData,
	setFormData,
	helpText,
}) => {
	const error = useFieldError(name);
	const id = `check-${name}`;
	const selected = Array.isArray(formData[name]) ? formData[name] : [];

	const handleCheckboxChange = (value, isChecked) => {
		setFormData((prev) => {
			const current = Array.isArray(prev[name]) ? prev[name] : [];
			const updated = isChecked
				? [...current.filter((v) => v !== value), value]
				: current.filter((item) => item !== value);
			return { ...prev, [name]: updated };
		});
	};

	return (
		<fieldset
			className="mb-5 min-w-0"
			aria-describedby={[helpText && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined}
		>
			<legend className="mb-2 text-sm font-semibold text-foreground">
				{label}
				{required && <RequiredMark />}
				<span className="ml-2 font-normal text-muted-foreground">
					{required ? "(choose one or more)" : "(choose any)"}
				</span>
			</legend>
			<div className="flex flex-wrap gap-2">
				{options.map((option) => {
					const checked = selected.includes(option.value);
					return (
						<label
							key={option.value}
							className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border focus-within:ring-2 focus-within:ring-primary/40 focus-within:ring-offset-2 px-4 text-sm font-medium transition-colors duration-150 ${
								checked
									? "border-primary bg-primary text-primary-foreground"
									: error
									? "border-destructive/70 bg-card text-foreground hover:border-destructive"
									: "border-input bg-card text-foreground hover:border-primary/60 hover:bg-primary/5"
							}`}
						>
							<input
								type="checkbox"
								name={name}
								value={option.value}
								className="sr-only"
								checked={checked}
								onChange={(e) => handleCheckboxChange(e.target.value, e.target.checked)}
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

export default ChecklistGroup;
