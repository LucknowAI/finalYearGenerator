import React from "react";
import {
	describedBy,
	FieldMessages,
	inputClass,
	labelClass,
	RequiredMark,
	useFieldError,
} from "./Field";

const TextAreaField = ({
	label,
	id,
	name,
	rows = 3,
	value,
	onChange,
	required,
	placeholder,
	helpText,
}) => {
	const error = useFieldError(name);
	return (
		<div className="mb-5">
			<label htmlFor={id} className={labelClass}>
				{label}
				{required && <RequiredMark />}
			</label>
			<textarea
				id={id}
				name={name}
				rows={rows}
				required={required}
				value={value ?? ""}
				onChange={onChange}
				placeholder={placeholder}
				aria-invalid={error ? true : undefined}
				aria-describedby={describedBy(id, helpText, error)}
				className={`${inputClass(error)} min-h-[96px] resize-y py-3 leading-relaxed`}
			/>
			<FieldMessages id={id} helpText={helpText} error={error} />
		</div>
	);
};

export default TextAreaField;
