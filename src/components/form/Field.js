import React, { createContext, useContext } from "react";
import { LuCircleAlert } from "react-icons/lu";

/**
 * Lets the form page publish validation errors ({ fieldName: message })
 * without passing an `error` prop to every field.
 */
export const FormErrorsContext = createContext({});
export const useFieldError = (name) => useContext(FormErrorsContext)[name] || "";

export const RequiredMark = () => (
  <>
    <span aria-hidden="true" className="ml-0.5 text-destructive">*</span>
    <span className="sr-only"> (required)</span>
  </>
);

/** Helper text and error message shown under a field. */
export const FieldMessages = ({ id, helpText, error }) => (
  <>
    {helpText && (
      <p id={`${id}-help`} className="mt-1.5 text-sm text-muted-foreground">
        {helpText}
      </p>
    )}
    {error && (
      <p id={`${id}-error`} className="mt-1.5 flex items-center gap-1.5 text-sm font-medium text-destructive">
        <LuCircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
        {error}
      </p>
    )}
  </>
);

export const describedBy = (id, helpText, error) =>
  [helpText && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;

export const inputClass = (error) =>
  `block w-full rounded-xl border bg-card px-3.5 text-base text-foreground placeholder:text-muted-foreground/70 shadow-sm transition-colors duration-150 focus:outline-none focus:ring-2 ${
    error
      ? "border-destructive focus:border-destructive focus:ring-destructive/30"
      : "border-input hover:border-primary/60 focus:border-primary focus:ring-primary/25"
  }`;

export const labelClass = "mb-1.5 block text-sm font-semibold text-foreground";
