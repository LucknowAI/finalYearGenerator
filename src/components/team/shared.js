// Small pieces every part of the team page uses.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { secondaryBtn } from "../../pages/ResultPage";

export const ACCESS = { admin: "Admin", member: "Member", viewer: "Viewer" };

export const inputClass =
  "block h-11 w-full rounded-xl border border-input bg-card px-3 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25";
export const quietBtn =
  "inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-primary hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-50 dark:text-heading";

export const personName = (member) => (member ? member.name || member.github_login || "Unnamed" : "Someone who left");
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** YYYY-MM-DD in local time, the format of due dates and date inputs. */
export const ymd = (ms = Date.now()) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** "12 Jan", with the year when it is not this one. Accepts a date or a full timestamp. */
export const dateText = (value) => {
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
  const year = d.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year });
};

export const agoText = (iso, now = Date.now()) => {
  const day = (ms) => new Date(ms).setHours(0, 0, 0, 0);
  const days = Math.round((day(now) - day(Date.parse(iso))) / (24 * 60 * 60 * 1000));
  if (days <= 0) return "today";
  return days === 1 ? "yesterday" : `${days} days ago`;
};

/**
 * Server actions one after another, with their error or success text. A click
 * while another action runs waits its turn; the same action twice runs once.
 * resultOf("row:") is what happened to the actions whose key starts like that,
 * so a long page can show it beside the button. boxRef goes on the container
 * (tabIndex -1): it takes the focus when the pressed button is gone afterwards,
 * so keyboard users keep their place.
 */
export const useAction = (run) => {
  const boxRef = useRef(null);
  const waiting = useRef(new Set());
  const queue = useRef(Promise.resolve());
  const [state, setState] = useState({ busy: "", results: [], count: 0 });

  const act = useCallback((key, action, doneText = "") => {
    if (waiting.current.has(key)) return Promise.resolve({ ok: false });
    const alone = waiting.current.size === 0;
    waiting.current.add(key);
    // Queued behind another action, this one must not wipe that one's error.
    const others = (results) => (alone ? [] : results.filter((r) => r.key !== key));
    queue.current = queue.current.then(async () => {
      setState((old) => ({ ...old, busy: key, results: others(old.results) }));
      const result = await run(action);
      waiting.current.delete(key);
      setState((old) => ({
        busy: "",
        results: [...others(old.results), { key, error: result.ok ? "" : result.error, done: result.ok ? doneText : "" }],
        count: old.count + 1,
      }));
      return result;
    });
    return queue.current;
  }, [run]);

  const clear = useCallback(() => setState((old) => ({ ...old, results: [] })), []);

  useEffect(() => {
    if (state.count && boxRef.current && document.activeElement === document.body) {
      boxRef.current.focus({ preventScroll: true });
    }
  }, [state.count]);

  const resultOf = (start) => {
    const found = state.results.filter((r) => r.key.startsWith(start)).reverse();
    const text = (field) => (found.find((r) => r[field]) || { [field]: "" })[field];
    return { error: text("error"), done: text("done") };
  };
  return { busy: state.busy, ...resultOf(""), resultOf, act, clear, boxRef };
};

/** The result of an action, read out by screen readers. */
export const Outcome = ({ error, done, className = "mt-3" }) => (
  <>
    {error && <p role="alert" className={`${className} text-sm font-medium text-destructive`}>{error}</p>}
    {done !== undefined && <p role="status" className={done ? `${className} text-sm font-medium text-success` : "sr-only"}>{done}</p>}
  </>
);

/** A heading with its icon in the margin, like the project screens. */
export const Section = ({ icon: Icon, title, intro, children }) => (
  <section aria-label={title} className="border-b border-border pb-8 pt-7 first:pt-0 last:border-b-0">
    <div className="relative mb-3">
      <span aria-hidden="true" className="in-margin top-1.5"><Icon className="h-5 w-5" /></span>
      <h2 className="text-2xl font-bold text-heading">{title}</h2>
    </div>
    {intro && <p className="mb-4 max-w-[72ch] text-sm text-muted-foreground">{intro}</p>}
    {children}
  </section>
);

/** Asks once more before it acts. Moving away from the button cancels. */
export const ConfirmButton = ({ label, confirmLabel, about, onConfirm, disabled, className = secondaryBtn }) => {
  const [asking, setAsking] = useState(false);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        setAsking(!asking);
        if (asking) onConfirm();
      }}
      onBlur={() => setAsking(false)}
      onKeyDown={(e) => e.key === "Escape" && setAsking(false)}
      className={`${className} ${asking ? "!border-destructive !bg-destructive !text-white dark:!text-background" : ""}`}
    >
      <span aria-live="polite">{asking ? confirmLabel : label}</span>
      {about && <span className="sr-only"> {about}</span>}
    </button>
  );
};
