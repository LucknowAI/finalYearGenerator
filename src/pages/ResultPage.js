import React, { useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  LuArrowLeft, LuCheck, LuCircleAlert, LuCopy, LuDownload, LuFileText,
  LuPrinter, LuRefreshCw, LuSparkles,
} from "react-icons/lu";
import { renderMarkdown } from "../services/markdown";
import { addHistoryEntry, getHistoryEntry } from "../services/storage";
import { generateProjects } from "../services/generate";
import { describeSettings } from "../services/buildPayload";
import { getLastPayload } from "../services/session";
import GeneratingOverlay from "../components/common/GeneratingOverlay";
import "./ResultPage.css";

const btnBase =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50";
export const primaryBtn = `${btnBase} bg-primary text-primary-foreground shadow-sm hover:bg-primary-hover`;
export const secondaryBtn = `${btnBase} border border-input bg-card text-foreground hover:bg-muted`;

// Kept for backward compatibility: older code navigated with the raw
// backend response ({ success, data }) or a plain string.
export const getMarkdownText = (result) => {
  if (typeof result === "string") return result;
  if (result && typeof result.data === "string") return result.data;
  return "";
};

const slugify = (text) =>
  (text || "project-ideas")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "project-ideas";

const PageShell = ({ children, busy }) => (
  <div className="mx-auto max-w-4xl px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
    <GeneratingOverlay open={busy} />
    {children}
  </div>
);

const ResultPage = () => {
  const { state } = useLocation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [regenError, setRegenError] = useState("");

  const id = searchParams.get("id");
  const entry = useMemo(() => (id ? getHistoryEntry(id) : null), [id]);
  const legacyMarkdown = getMarkdownText(state && state.result);
  const markdown = entry ? entry.markdown : legacyMarkdown;
  const error =
    (state && state.error && String(state.error)) ||
    (state && state.result && state.result.error) ||
    "";
  const canRegenerate = Boolean(getLastPayload());

  const handleRegenerate = async () => {
    const payload = getLastPayload();
    if (!payload) return;
    setRegenerating(true);
    setRegenError("");
    const result = await generateProjects(payload);
    setRegenerating(false);
    if (result.ok) {
      const next = addHistoryEntry({
        markdown: result.markdown,
        settings: describeSettings(payload),
        model: result.model,
      });
      navigate(`/result?id=${next.id}`, { replace: true });
      window.scrollTo({ top: 0 });
    } else {
      setRegenError(result.error);
    }
  };

  // ---- Error / empty states ----
  if (!markdown) {
    const notFound = id && !entry;
    return (
      <PageShell busy={regenerating}>
        <div className="mx-auto max-w-xl rounded-3xl border border-border bg-card p-8 text-center shadow-card">
          <span
            className={`mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl ${
              error ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary dark:text-heading"
            }`}
          >
            {error ? <LuCircleAlert aria-hidden="true" className="h-7 w-7" /> : <LuFileText aria-hidden="true" className="h-7 w-7" />}
          </span>
          <h1 className="mb-2 text-2xl font-bold text-heading">
            {error ? "We couldn't generate your ideas" : "No results to display"}
          </h1>
          <p className="mb-6 text-muted-foreground">
            {error ||
              (notFound
                ? "This result is no longer saved in this browser."
                : "Fill in the form to get personalised project ideas.")}
          </p>
          {regenError && (
            <p role="alert" className="mb-4 text-sm font-medium text-destructive">{regenError}</p>
          )}
          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            {error && canRegenerate && (
              <button type="button" className={primaryBtn} onClick={handleRegenerate} disabled={regenerating}>
                <LuRefreshCw aria-hidden="true" className="h-4 w-4" />
                Try again
              </button>
            )}
            <Link to="/" className={error && canRegenerate ? secondaryBtn : primaryBtn}>
              <LuArrowLeft aria-hidden="true" className="h-4 w-4" />
              Go to the form
            </Link>
          </div>
        </div>
      </PageShell>
    );
  }

  // ---- Result ----
  const title = entry ? entry.title : "Project ideas";

  const handleDownload = () => {
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${slugify(title)}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Copy failed:", err);
    }
  };

  return (
    <PageShell busy={regenerating}>
      <header className="mb-6">
        <p className="no-print mb-2 inline-flex items-center gap-2 rounded-full bg-success/10 px-3 py-1 text-sm font-semibold text-success">
          <LuSparkles aria-hidden="true" className="h-4 w-4" />
          Your ideas are ready
        </p>
        <h1 className="text-balance text-3xl font-extrabold tracking-tight text-heading sm:text-4xl">
          Your project ideas
        </h1>
        {entry && (
          <p className="mt-2 text-sm text-muted-foreground">
            <time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString()}</time>
            {entry.settings && ` · ${entry.settings}`}
            {entry.model && ` · ${entry.model}`}
          </p>
        )}
      </header>

      <div className="no-print sticky top-[61px] z-20 -mx-4 mb-6 border-b border-border/60 bg-background/90 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border sm:px-3">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primaryBtn} onClick={handleDownload}>
            <LuDownload aria-hidden="true" className="h-4 w-4" />
            Download as Markdown
          </button>
          <button type="button" className={secondaryBtn} onClick={handleCopy}>
            {copied ? <LuCheck aria-hidden="true" className="h-4 w-4 text-success" /> : <LuCopy aria-hidden="true" className="h-4 w-4" />}
            {copied ? "Copied!" : "Copy to clipboard"}
          </button>
          <button type="button" className={secondaryBtn} onClick={() => window.print()}>
            <LuPrinter aria-hidden="true" className="h-4 w-4" />
            Print / Save as PDF
          </button>
          <button
            type="button"
            className={secondaryBtn}
            onClick={handleRegenerate}
            disabled={!canRegenerate || regenerating}
            title={canRegenerate ? "Generate new ideas with the same answers" : "Submit the form again to regenerate"}
          >
            <LuRefreshCw aria-hidden="true" className="h-4 w-4" />
            Regenerate
          </button>
        </div>
        <span className="sr-only" aria-live="polite">{copied ? "Copied to clipboard" : ""}</span>
      </div>

      {regenError && (
        <p role="alert" className="no-print mb-4 flex items-center gap-2 rounded-xl bg-destructive/10 p-3 text-sm font-medium text-destructive">
          <LuCircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
          {regenError}
        </p>
      )}

      <article
        className="markdown-body rounded-3xl border border-border bg-card p-6 shadow-card sm:p-10"
        dangerouslySetInnerHTML={{ __html: renderMarkdown(markdown) }}
      />

      <div className="no-print mt-8 text-center">
        <Link to="/" className={secondaryBtn}>
          <LuArrowLeft aria-hidden="true" className="h-4 w-4" />
          Edit my answers
        </Link>
      </div>
    </PageShell>
  );
};

export default ResultPage;
