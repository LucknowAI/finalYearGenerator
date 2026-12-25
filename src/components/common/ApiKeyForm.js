import React, { useState } from "react";
import { LuKeyRound } from "react-icons/lu";
import { setSessionKey } from "../../services/session";

/**
 * "Paste your API key" form. The key is kept only in this tab's memory
 * (session.js) and never saved. Calls onSaved() once a key is entered.
 */
const ApiKeyForm = ({ id, label, onSaved, inputRef, className = "", buttonText = "Start" }) => {
  const [value, setValue] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!value.trim()) return;
        setSessionKey(value);
        setValue("");
        onSaved();
      }}
      className={className}
    >
      <label htmlFor={id} className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
        <LuKeyRound aria-hidden="true" className="h-4 w-4" /> {label}
      </label>
      <p className="mb-2 text-xs text-muted-foreground">Kept only in this tab's memory, never saved.</p>
      <div className="flex gap-2">
        <input
          ref={inputRef}
          id={id}
          type="password"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="block h-11 min-w-0 flex-1 rounded-xl border border-input bg-card px-3.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
        />
        <button
          type="submit"
          disabled={!value.trim()}
          className="inline-flex h-11 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {buttonText}
        </button>
      </div>
    </form>
  );
};

export default ApiKeyForm;
