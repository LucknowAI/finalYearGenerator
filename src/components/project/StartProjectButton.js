import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LuArrowRight, LuCircleAlert, LuRocket, LuX } from "react-icons/lu";
import GeneratingOverlay from "../common/GeneratingOverlay";
import { buildPayload } from "../../services/buildPayload";
import { requestProjectPlan } from "../../services/generate";
import { createProject } from "../../services/projects";
import { getLastPayload } from "../../services/session";
import { loadDraft } from "../../services/storage";

const PLAN_STAGES = [
  "Comparing the project with your skills",
  "Finding your skill gaps",
  "Creating learning tasks",
  "Designing the architecture",
  "Planning your week-by-week roadmap",
  "Writing a how-to brief for every task",
];

const btn =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50";

/**
 * "Start this project" for one idea: asks the backend for a learn-and-build
 * plan, saves it as a project and opens the project workspace.
 * If the API key is not in memory (e.g. after a page refresh) it asks for it.
 */
const StartProjectButton = ({ idea, resultId, existingProjectId }) => {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [askKey, setAskKey] = useState(false);
  const [key, setKey] = useState("");
  const keyInputRef = useRef(null);

  useEffect(() => {
    if (askKey && keyInputRef.current) keyInputRef.current.focus();
  }, [askKey]);

  useEffect(() => {
    if (!askKey) return undefined;
    const onKey = (e) => e.key === "Escape" && setAskKey(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [askKey]);

  if (existingProjectId) {
    return (
      <Link to={`/project/${existingProjectId}`} className={`${btn} border border-primary/40 bg-primary/10 text-primary dark:text-heading hover:bg-primary/15`}>
        Continue this project
        <LuArrowRight aria-hidden="true" className="h-4 w-4" />
      </Link>
    );
  }

  const start = async (apiKey) => {
    const base = getLastPayload() || buildPayload({ ...(loadDraft() || {}), key: apiKey });
    if (!base.api_key) {
      setAskKey(true);
      return;
    }
    setAskKey(false);
    setError("");
    setBusy(true);
    const result = await requestProjectPlan({
      ...base,
      idea_title: idea.title,
      idea_markdown: idea.markdown,
    });
    setBusy(false);
    if (result.ok) {
      const project = createProject({
        title: idea.title,
        ideaMarkdown: idea.markdown,
        sourceResultId: resultId,
        plan: result.plan,
        model: result.model,
        durationWeeks: base.duration_weeks,
        language: base.language,
      });
      navigate(`/project/${project.id}`);
    } else {
      setError(result.error);
    }
  };

  return (
    <>
      <GeneratingOverlay open={busy} title={`Planning “${idea.title}”`} stages={PLAN_STAGES} />
      <button
        type="button"
        onClick={() => start("")}
        disabled={busy}
        className={`${btn} bg-primary text-primary-foreground shadow-sm hover:bg-primary-hover`}
      >
        <LuRocket aria-hidden="true" className="h-4 w-4" />
        Start this project
      </button>
      {error && (
        <p role="alert" className="mt-2 flex items-start gap-1.5 text-sm font-medium text-destructive">
          <LuCircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      )}

      {askKey && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 px-4 backdrop-blur-sm dark:bg-black/60">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="start-key-title"
            onSubmit={(e) => {
              e.preventDefault();
              if (key.trim()) start(key.trim());
            }}
            className="w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-2xl"
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <h2 id="start-key-title" className="text-lg font-bold text-heading">Enter your API key</h2>
              <button
                type="button"
                onClick={() => setAskKey(false)}
                aria-label="Close"
                className="-mr-2 -mt-2 grid h-11 w-11 place-items-center rounded-xl text-muted-foreground hover:bg-muted"
              >
                <LuX aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>
            <p className="mb-4 text-sm text-muted-foreground">
              We need your key once more to plan “{idea.title}”. It is used only for this request and is not saved.
            </p>
            <label htmlFor="start-key" className="mb-1.5 block text-sm font-semibold">API key</label>
            <input
              ref={keyInputRef}
              id="start-key"
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              className="mb-5 block h-12 w-full rounded-xl border border-input bg-card px-3.5 text-base focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAskKey(false)} className={`${btn} border border-input bg-card hover:bg-muted`}>
                Cancel
              </button>
              <button type="submit" disabled={!key.trim()} className={`${btn} bg-primary text-primary-foreground hover:bg-primary-hover`}>
                <LuRocket aria-hidden="true" className="h-4 w-4" />
                Create my plan
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};

export default StartProjectButton;
