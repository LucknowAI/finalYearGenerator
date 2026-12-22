import React, { useEffect, useState } from "react";
import { LuClipboardCopy, LuDownload, LuExternalLink, LuMessageCircleQuestion, LuSearch, LuStar } from "react-icons/lu";
import ApiKeyForm from "../common/ApiKeyForm";
import { requestNoveltyCheck } from "../../services/generate";
import { cleanNovelty, NOVELTY_LABELS, tableRows, tableToCsv, tableToMarkdown } from "../../services/novelty";
import { getApiKey } from "../../services/session";
import { primaryBtn, secondaryBtn } from "../../pages/ResultPage";

const SOURCE_NAMES = { semantic_scholar: "Semantic Scholar", arxiv: "arXiv", github: "GitHub" };

const copy = (text) => (navigator.clipboard ? navigator.clipboard.writeText(text).catch(() => {}) : Promise.resolve());

const SourceLink = ({ source }) => (
  <a href={source.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline dark:text-heading">
    {source.title}
    <LuExternalLink aria-hidden="true" className="ml-1 inline h-3.5 w-3.5" />
    <span className="sr-only"> (opens in a new tab)</span>
  </a>
);

const Meta = ({ source }) => (
  <span className="text-xs text-muted-foreground">
    {[source.year, source.venue, source.citations !== null && `${source.citations} citations`].filter(Boolean).join(" · ")}
    {source.stars !== null && (
      <span className="ml-1"><LuStar aria-hidden="true" className="inline h-3 w-3" /> {source.stars}<span className="sr-only"> stars</span></span>
    )}
  </span>
);

/** The novelty check result (shared by the ideas page and the project page). */
export const NoveltyResult = ({ result, onAskMentor }) => {
  const a = result.analysis;
  const byId = Object.fromEntries(result.sources.map((s) => [s.id, s]));
  const rows = tableRows(result);
  const [copied, setCopied] = useState("");
  const flash = (key) => {
    setCopied(key);
    setTimeout(() => setCopied(""), 1500);
  };
  const searched = Object.keys(SOURCE_NAMES).filter((k) => !result.sourcesUnavailable.includes(k)).map((k) => SOURCE_NAMES[k]);

  return (
    <div className="space-y-5">
      {result.message && <p role="status" className="rounded-xl bg-muted p-3 text-sm">{result.message}</p>}
      {a && (
        <>
          <div>
            <p className="mb-1 text-sm font-semibold">Novelty: {a.novelty_score} / 5 — {NOVELTY_LABELS[a.novelty_score]}</p>
            <div className="flex gap-1" aria-hidden="true">
              {[1, 2, 3, 4, 5].map((n) => (
                <span key={n} className={`h-2.5 flex-1 rounded-full ${n <= a.novelty_score ? "bg-primary" : "bg-muted"}`} />
              ))}
            </div>
            <p className="mt-2 text-sm text-foreground">{a.verdict}</p>
          </div>

          {a.closest.length > 0 && (
            <section>
              <h4 className="mb-2 font-semibold">Closest existing work</h4>
              <ul className="space-y-2 text-sm">
                {a.closest.map((c) => (
                  <li key={c.ref}>
                    <SourceLink source={byId[c.ref]} /> <Meta source={byId[c.ref]} />
                    {c.overlap && <p className="text-muted-foreground">{c.overlap}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {a.differentiators.length > 0 && (
            <section>
              <h4 className="mb-2 font-semibold">Make it more unique</h4>
              <ul className="space-y-2 text-sm">
                {a.differentiators.map((d, i) => (
                  <li key={i} className="flex flex-wrap items-start gap-2 rounded-xl border border-border p-2">
                    <span className="min-w-0 flex-1">{d}</span>
                    <button type="button" className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-semibold hover:bg-muted"
                      onClick={() => copy(d).then(() => flash(`d${i}`))}>
                      <LuClipboardCopy aria-hidden="true" className="h-3.5 w-3.5" /> {copied === `d${i}` ? "Copied" : "Copy"}
                    </button>
                    {onAskMentor && (
                      <button type="button" className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-primary hover:bg-primary/10 dark:text-heading"
                        onClick={() => onAskMentor(`How could I add this to my project: ${d}`)}>
                        <LuMessageCircleQuestion aria-hidden="true" className="h-3.5 w-3.5" /> Ask the mentor about this
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {rows.length > 0 && (
            <section>
              <h4 className="mb-2 font-semibold">Literature survey starter</h4>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] border-collapse text-sm">
                  <thead>
                    <tr className="bg-muted text-left">
                      <th scope="col" className="border border-border p-2">Paper / repo</th>
                      <th scope="col" className="border border-border p-2">Year</th>
                      <th scope="col" className="border border-border p-2">Approach</th>
                      <th scope="col" className="border border-border p-2">Gap</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.source.id}>
                        <td className="border border-border p-2"><SourceLink source={r.source} /></td>
                        <td className="border border-border p-2">{r.source.year || ""}</td>
                        <td className="border border-border p-2">{r.approach}</td>
                        <td className="border border-border p-2">{r.gap}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="no-print mt-2 flex flex-wrap gap-2">
                <button type="button" className={secondaryBtn} onClick={() => copy(tableToMarkdown(result)).then(() => flash("md"))}>
                  <LuClipboardCopy aria-hidden="true" className="h-4 w-4" /> {copied === "md" ? "Copied" : "Copy as Markdown table"}
                </button>
                <button type="button" className={secondaryBtn} onClick={() => {
                  const url = URL.createObjectURL(new Blob(["\ufeff" + tableToCsv(result)], { type: "text/csv;charset=utf-8" }));
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = "literature-survey.csv";
                  link.click();
                  URL.revokeObjectURL(url);
                }}>
                  <LuDownload aria-hidden="true" className="h-4 w-4" /> Download CSV
                </button>
              </div>
            </section>
          )}
        </>
      )}

      {!a && result.sources.length > 0 && (
        <section>
          <h4 className="mb-2 font-semibold">Existing work found</h4>
          <ul className="space-y-2 text-sm">
            {result.sources.map((s) => <li key={s.id}><SourceLink source={s} /> <Meta source={s} /></li>)}
          </ul>
        </section>
      )}

      <p className="text-xs text-muted-foreground">
        Searched: {searched.join(", ") || "none"}
        {result.sourcesUnavailable.length > 0 && ` · Unavailable right now: ${result.sourcesUnavailable.map((k) => SOURCE_NAMES[k]).join(", ")}`}
        {" · "}Results are from public search APIs and may miss work.
      </p>
    </div>
  );
};

/** "Check novelty" button + progress + result. onSaved(result) persists it (project page only). */
const NoveltyPanel = ({ title, ideaMarkdown, language = "english", saved = null, onSaved, onAskMentor }) => {
  const [result, setResult] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const [needKey, setNeedKey] = useState(false);

  useEffect(() => {
    if (!busy) return undefined;
    const t = setTimeout(() => setStage("Comparing with your idea…"), 4000);
    return () => clearTimeout(t);
  }, [busy]);

  const run = async () => {
    if (!getApiKey()) {
      setNeedKey(true);
      return;
    }
    setNeedKey(false);
    setBusy(true);
    setStage("Searching papers and GitHub…");
    setError("");
    const r = await requestNoveltyCheck({
      api_key: getApiKey(),
      language,
      idea_title: (title || "").slice(0, 200),
      idea_markdown: (ideaMarkdown || title || "").slice(0, 6000),
    });
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    const clean = cleanNovelty({ ...r.result, checkedAt: new Date().toISOString() });
    setResult(clean);
    if (onSaved) onSaved(clean);
  };

  return (
    <div>
      {result && (
        <p className="mb-3 text-xs text-muted-foreground">
          Checked on {new Date(result.checkedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
        </p>
      )}
      <button type="button" className={result ? secondaryBtn : primaryBtn} onClick={run} disabled={busy}>
        <LuSearch aria-hidden="true" className="h-4 w-4" /> {busy ? "Checking…" : result ? "Check again" : "Check novelty"}
      </button>
      {needKey && <ApiKeyForm id="novelty-key" label="Enter your API key to check novelty" className="mt-3" onSaved={run} buttonText="Check" />}
      <div aria-live="polite" className="mt-2 min-h-[1.25rem] text-sm text-muted-foreground">
        {busy && (
          <span className="inline-flex items-center gap-2">
            <span className="h-3 w-3 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-hidden="true" />
            {stage}
          </span>
        )}
      </div>
      {error && <p role="alert" className="mb-3 text-sm font-medium text-destructive">{error}</p>}
      {result && !busy && <NoveltyResult result={result} onAskMentor={onAskMentor} />}
    </div>
  );
};

export default NoveltyPanel;
