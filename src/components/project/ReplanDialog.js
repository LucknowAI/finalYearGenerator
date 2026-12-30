import React, { useEffect, useRef, useState } from "react";
import { LuCalendarSync, LuLoaderCircle, LuX } from "react-icons/lu";
import ApiKeyForm from "../common/ApiKeyForm";
import { requestReplan } from "../../services/generate";
import { getApiKey } from "../../services/session";
import { buildReplanPayload, replanTaskKind } from "../../services/schedule";
import { primaryBtn, secondaryBtn } from "../../pages/ResultPage";

const KIND = {
  kept: { label: "Kept", className: "bg-success/10 text-success" },
  changed: { label: "Changed", className: "bg-accent/10 text-accent" },
  new: { label: "New", className: "bg-primary/10 text-primary dark:text-heading" },
};

/**
 * Modal: optional note -> AI re-plan of the unfinished tasks -> preview -> apply.
 * onApply may return a promise of { ok, error }: a new plan that was not saved stays
 * here to be tried again. Escape closes it; focus moves in on open and back to the opener on close.
 */
const ReplanDialog = ({ project, weeksLeft, onApply, onClose }) => {
  const [note, setNote] = useState("");
  const [hasKey, setHasKey] = useState(() => Boolean(getApiKey()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [replan, setReplan] = useState(null);
  const dialogRef = useRef(null);

  useEffect(() => {
    const opener = document.activeElement;
    dialogRef.current && dialogRef.current.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (opener && opener.focus) opener.focus();
    };
  }, [onClose]);

  const apply = async () => {
    setBusy(true);
    setError("");
    const result = await onApply(replan);
    setBusy(false);
    if (result && !result.ok) setError(result.error || "");
  };

  const run = async () => {
    setBusy(true);
    setError("");
    const result = await requestReplan(buildReplanPayload(project, { apiKey: getApiKey(), note }));
    setBusy(false);
    if (result.ok) setReplan(result.replan);
    else setError(result.error);
  };

  const taskText = (id) => {
    const task = project.plan.roadmap.flatMap((ph) => ph.tasks).find((t) => t.id === id);
    return task ? task.text : id;
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="replan-title"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-card shadow-lg focus:outline-none sm:rounded-3xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border p-4">
          <h2 id="replan-title" className="flex items-center gap-2 text-lg font-bold text-heading">
            <LuCalendarSync aria-hidden="true" className="h-5 w-5" />
            {replan ? "Your new plan" : `Re-plan the remaining ${weeksLeft} ${weeksLeft === 1 ? "week" : "weeks"}`}
          </h2>
          <button type="button" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-xl hover:bg-muted">
            <LuX aria-hidden="true" className="h-5 w-5" />
            <span className="sr-only">Close</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4" aria-live="polite">
          {!replan && (
            <>
              <p className="mb-3 text-sm text-muted-foreground">
                The AI fits only your unfinished tasks into the weeks left. Finished work stays as it is, and you see
                the new plan before anything changes.
              </p>
              <label htmlFor="replan-note" className="mb-1.5 block text-sm font-semibold text-foreground">
                Anything the AI should know? <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <textarea
                id="replan-note"
                value={note}
                maxLength={500}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Exams in week 9, no GPU, teammate left…"
                className="mb-4 block min-h-[88px] w-full rounded-xl border border-input bg-card px-3.5 py-2.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
              />
              {!hasKey && (
                <ApiKeyForm id="replan-key" label="Enter your API key to re-plan" buttonText="Save key" onSaved={() => setHasKey(true)} className="mb-4" />
              )}
              {error && (
                <p role="alert" className="mb-4 rounded-xl bg-destructive/10 p-3 text-sm font-medium text-destructive">{error}</p>
              )}
              {busy && (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <LuLoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" /> Re-planning your remaining work…
                </p>
              )}
            </>
          )}

          {replan && (
            <>
              {replan.summary && <p className="mb-4 text-sm text-foreground">{replan.summary}</p>}
              <ol className="space-y-4">
                {replan.phases.map((phase, i) => (
                  <li key={i} className="rounded-2xl border border-border p-3">
                    <p className="mb-2 flex flex-wrap items-center gap-2">
                      {phase.weeks && (
                        <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary dark:text-heading">
                          Week {phase.weeks}
                        </span>
                      )}
                      <span className="font-bold text-foreground">{phase.title}</span>
                    </p>
                    <ul className="space-y-1.5">
                      {phase.tasks.map((task, t) => {
                        const kind = KIND[replanTaskKind(project, task)];
                        return (
                          <li key={t} className="flex items-start gap-2 text-sm">
                            <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${kind.className}`}>{kind.label}</span>
                            <span className="text-foreground">{task.text}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                ))}
              </ol>
              {replan.dropped.length > 0 && (
                <div className="mt-4">
                  <h3 className="mb-2 text-sm font-bold text-foreground">Dropped tasks</h3>
                  <ul className="space-y-1.5 text-sm">
                    {replan.dropped.map((d) => (
                      <li key={d.id}>
                        <span className="line-through decoration-muted-foreground/60">{taskText(d.id)}</span>
                        <span className="text-muted-foreground"> — {d.reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>

        {replan && error && (
          <p role="alert" className="mx-4 mb-4 rounded-xl bg-destructive/10 p-3 text-sm font-medium text-destructive">{error}</p>
        )}
        <div className="flex flex-wrap justify-end gap-2 border-t border-border p-4">
          <button type="button" className={secondaryBtn} onClick={onClose}>Cancel</button>
          {replan ? (
            <button type="button" className={primaryBtn} onClick={apply} disabled={busy}>{busy ? "Saving…" : "Apply new plan"}</button>
          ) : (
            <button type="button" className={primaryBtn} onClick={run} disabled={busy || !hasKey}>
              {error ? "Try again" : "Re-plan"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default ReplanDialog;
