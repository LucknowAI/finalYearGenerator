import React, { useState } from "react";
import { LuEye, LuEyeOff } from "react-icons/lu";
import {
	describedBy,
	FieldMessages,
	inputClass,
	labelClass,
	RequiredMark,
	useFieldError,
} from "./Field";

const InputField = ({
	label,
	type = "text",
	id,
	name,
	placeholder,
	required,
	value,
	onChange,
	helpText,
	autoComplete,
	inputMode,
}) => {
	const error = useFieldError(name);
	const [visible, setVisible] = useState(false);
	const isPassword = type === "password";

	return (
		<div className="mb-5">
			<label htmlFor={id} className={labelClass}>
				{label}
				{required && <RequiredMark />}
			</label>
			<div className="relative">
				<input
					type={isPassword && visible ? "text" : type}
					id={id}
					name={name}
					placeholder={placeholder}
					required={required}
					value={value ?? ""}
					onChange={onChange}
					autoComplete={autoComplete}
					inputMode={inputMode}
					spellCheck={isPassword ? false : undefined}
					aria-invalid={error ? true : undefined}
					aria-describedby={describedBy(id, helpText, error)}
					className={`${inputClass(error)} h-12 ${isPassword ? "pr-12" : ""}`}
				/>
				{isPassword && (
					<button
						type="button"
						onClick={() => setVisible((v) => !v)}
						aria-label={visible ? "Hide API key" : "Show API key"}
						aria-pressed={visible}
						className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-xl text-muted-foreground hover:text-foreground"
					>
						{visible ? <LuEyeOff aria-hidden="true" className="h-5 w-5" /> : <LuEye aria-hidden="true" className="h-5 w-5" />}
					</button>
				)}
			</div>
			<FieldMessages id={id} helpText={helpText} error={error} />
		</div>
	);
};

export default InputField;
