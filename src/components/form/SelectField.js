import React from "react";
import { LuChevronDown } from "react-icons/lu";
import {
	describedBy,
	FieldMessages,
	inputClass,
	labelClass,
	RequiredMark,
	useFieldError,
} from "./Field";

const SelectField = ({
	label,
	id,
	name,
	options,
	value,
	onChange,
	required,
	helpText,
}) => {
	const error = useFieldError(name);
	return (
		<div className="mb-5">
			<label htmlFor={id} className={labelClass}>
				{label}
				{required && <RequiredMark />}
			</label>
			<div className="relative">
				<select
					id={id}
					name={name}
					required={required}
					onChange={onChange}
					value={value ?? ""}
					aria-invalid={error ? true : undefined}
					aria-describedby={describedBy(id, helpText, error)}
					className={`${inputClass(error)} h-12 cursor-pointer appearance-none pr-10`}
				>
					<option value="">Select an option</option>
					{options.map((option) => (
						<option key={option.value} value={option.value}>
							{option.label}
						</option>
					))}
				</select>
				<LuChevronDown
					aria-hidden="true"
					className="pointer-events-none absolute right-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
				/>
			</div>
			<FieldMessages id={id} helpText={helpText} error={error} />
		</div>
	);
};

export default SelectField;
