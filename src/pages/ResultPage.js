import React, { useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  LuArrowLeft, LuArrowRight, LuCheck, LuCircleAlert, LuCopy, LuCrown, LuDownload, LuFileText,
  LuPrinter, LuRefreshCw, LuRocket, LuSparkles,
} from "react-icons/lu";
import {
  describeIdea, recommendedOption, splitIdeas, splitSections, withoutBoldFields,
} from "../services/ideas";
import {
  CompareCard, DifficultyBadge, Markdown, RecommendedBadge, SectionCard, TechChips, sectionId,
} from "../components/result/IdeaViews";
import { listProjects } from "../services/projects";
import StartProjectButton from "../components/project/StartProjectButton";
import NoveltyPanel from "../components/project/NoveltyPanel";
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

const StartHint = () => (
  <p className="mt-3 flex items-start gap-2 text-sm text-muted-foreground">
    <LuRocket aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
    Start it to get the skills to learn first, the architecture and a week-by-week checklist sized to your time.
  </p>
);

/** Title, badges, pitch, tech and the Start button for one idea. */
const IdeaHeader = ({ idea, meta, recommended, resultId, existingProjectId, numbered }) => (
  <div className="rounded-3xl border border-border bg-gradient-to-br from-primary/10 via-card to-card p-6 shadow-card sm:p-8">
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {numbered && (
            <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-foreground">
              Option {idea.number}
            </span>
          )}
          <DifficultyBadge value={meta.difficulty} />
          {recommended && <RecommendedBadge />}
        </div>
        <h2 className="text-balance text-2xl font-extrabold tracking-tight text-heading sm:text-3xl">{idea.title}</h2>
        {meta.pitch && <p className="mt-3 max-w-2xl text-base leading-relaxed text-foreground/80">{meta.pitch}</p>}
        {meta.tech.length > 0 && (
          <div className="mt-4">
            <TechChips items={meta.tech} />
          </div>
        )}
      </div>
      <div className="no-print shrink-0 lg:pt-1">
        <StartProjectButton idea={idea} resultId={resultId} existingProjectId={existingProjectId} />
      </div>
    </div>
    <div className="no-print">
      <StartHint />
      <details className="mt-4 rounded-2xl border border-border bg-card p-4">
        <summary className="cursor-pointer font-semibold">Check novelty: has this been done before?</summary>
        <div className="mt-3">
          <NoveltyPanel
            title={idea.title}
            ideaMarkdown={idea.markdown}
            language={(getLastPayload() || {}).language || "english"}
          />
        </div>
      </details>
    </div>
  </div>
);

/** One idea broken into section cards. */
const IdeaDetail = ({ idea, meta, prefix }) => (
  <div className="mt-6 grid gap-5 md:grid-flow-row-dense md:grid-cols-2">
    {meta.lead && (
      <Markdown source={meta.lead} className="markdown-compact rounded-2xl border border-border bg-card p-5 shadow-card md:col-span-2" />
    )}
    {meta.sections.map((section) => (
      <SectionCard key={section.title} id={sectionId(prefix, section.title)} title={section.title} body={section.body} />
    ))}
  </div>
);

/** "3 options" answer: comparison cards, our pick, then the chosen idea's full plan. */
const CompareView = ({ intro, ideas, outro, resultId, existingFor }) => {
  const metas = ideas.map((idea) => describeIdea(idea.markdown, 3));
  const pick = recommendedOption(outro, ideas);
  const [selected, setSelected] = useState(
    pick && ideas.some((i) => i.number === pick) ? pick : ideas[0].number
  );
  const detailRef = useRef(null);
  const pickIdea = ideas.find((i) => i.number === pick);
  const recommendation = withoutBoldFields(
    splitSections(outro, 2).sections.map((s) => s.body).join("\n\n") || outro,
    ["Best pick"]
  );
  const introText = (intro || "").replace(/^#\s+.*$/m, "").trim();

  const choose = (number, scroll) => {
    setSelected(number);
    if (scroll && detailRef.current && detailRef.current.scrollIntoView) {
      const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      detailRef.current.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }
  };
  const index = ideas.findIndex((i) => i.number === selected);

  return (
    <div>
      {introText && <Markdown source={introText} className="markdown-compact mb-6 text-muted-foreground" />}

      <h2 className="mb-1 text-lg font-bold text-heading">Compare your options</h2>
      <p className="no-print mb-4 text-sm text-muted-foreground">Tap an idea to see its full plan.</p>
      <ol className="grid gap-4 md:grid-cols-3" aria-label="Project options">
        {ideas.map((idea, i) => (
          <CompareCard
            key={`${idea.number}-${idea.title}`}
            idea={idea}
            meta={metas[i]}
            selected={selected === idea.number}
            recommended={pick === idea.number}
            onSelect={() => choose(idea.number, true)}
          />
        ))}
      </ol>

      {recommendation && (
        <aside className="mt-6 flex gap-4 rounded-2xl border border-accent/30 bg-accent/5 p-5" aria-label="Our recommendation">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent">
            <LuCrown aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="font-bold text-foreground">
              Our recommendation{pickIdea ? `: ${pickIdea.title}` : ""}
            </p>
            <Markdown source={recommendation} className="markdown-compact mt-1 text-sm" />
          </div>
        </aside>
      )}

      <div ref={detailRef} className="scroll-mt-24 pt-10">
        {ideas.map((idea, i) => (
          <article key={`${idea.number}-${idea.title}`} hidden={selected !== idea.number} className="idea-detail">
            <IdeaHeader
              idea={idea}
              meta={metas[i]}
              recommended={pick === idea.number}
              resultId={resultId}
              existingProjectId={existingFor(idea)}
              numbered
            />
            <IdeaDetail idea={idea} meta={metas[i]} prefix={`idea-${idea.number}`} />
          </article>
        ))}

        <nav className="no-print mt-6 flex items-center justify-between gap-3" aria-label="Other options">
          {index > 0 ? (
            <button type="button" className={secondaryBtn} onClick={() => choose(ideas[index - 1].number, true)}>
              <LuArrowLeft aria-hidden="true" className="h-4 w-4" />
              Option {ideas[index - 1].number}
            </button>
          ) : <span />}
          {index < ideas.length - 1 && (
            <button type="button" className={secondaryBtn} onClick={() => choose(ideas[index + 1].number, true)}>
              Option {ideas[index + 1].number}
              <LuArrowRight aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
        </nav>
      </div>
    </div>
  );
};

/** "1 detailed plan" answer: a hero, a table of contents and section cards. */
const SinglePlanView = ({ idea, resultId, existingFor }) => {
  const meta = describeIdea(idea.markdown, 2);
  return (
    <div>
      <IdeaHeader idea={idea} meta={meta} resultId={resultId} existingProjectId={existingFor(idea)} />
      <div className="mt-6 lg:grid lg:grid-cols-[13rem_1fr] lg:gap-6">
        {meta.sections.length > 2 && (
          <nav aria-label="Sections" className="no-print hidden lg:block">
            <ol className="sticky top-36 space-y-1 border-l border-border text-sm">
              {meta.sections.map((section) => (
                <li key={section.title}>
                  <a
                    href={`#${sectionId("plan", section.title)}`}
                    className="-ml-px block border-l-2 border-transparent py-1.5 pl-3 text-muted-foreground hover:border-primary hover:text-foreground"
                  >
                    {section.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        )}
        <div className="-mt-6 min-w-0">
          <IdeaDetail idea={idea} meta={meta} prefix="plan" />
        </div>
      </div>
    </div>
  );
};

/** Picks the comparison view or the single-plan view. */
const IdeaList = ({ markdown, resultId }) => {
  const { intro, ideas, outro } = splitIdeas(markdown);
  const started = listProjects();
  const existingFor = (idea) => {
    const match = started.find((p) => p.sourceResultId === resultId && p.title === idea.title);
    return match ? match.id : null;
  };
  if (ideas.length > 1) {
    return <CompareView key={markdown} intro={intro} ideas={ideas} outro={outro} resultId={resultId} existingFor={existingFor} />;
  }
  return <SinglePlanView idea={ideas[0]} resultId={resultId} existingFor={existingFor} />;
};

const PageShell = ({ children, busy, preview }) => (
  <div className="mx-auto max-w-5xl px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
    <GeneratingOverlay open={busy} preview={preview} />
    {children}
  </div>
);

const ResultPage = () => {
  const { state } = useLocation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [streamed, setStreamed] = useState("");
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
    setStreamed("");
    setRegenerating(true);
    setRegenError("");
    const result = await generateProjects(payload, { onDelta: setStreamed });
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
      <PageShell busy={regenerating} preview={streamed}>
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
            <p role="alert" className="mb-4 text-sm font-medium text-destructive">
              {regenError === error ? "Tried again, but the same problem happened." : regenError}
            </p>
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
  const ideaCount = splitIdeas(markdown).ideas.length;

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
    <PageShell busy={regenerating} preview={streamed}>
      <header className="mb-6">
        <p className="no-print mb-2 inline-flex items-center gap-2 rounded-full bg-success/10 px-3 py-1 text-sm font-semibold text-success">
          <LuSparkles aria-hidden="true" className="h-4 w-4" />
          Your ideas are ready
        </p>
        <h1 className="text-balance text-3xl font-extrabold tracking-tight text-heading sm:text-4xl">
          {ideaCount > 1 ? `${ideaCount} project ideas picked for you` : "Your project plan"}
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
          <button type="button" className={secondaryBtn} onClick={handleDownload}>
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

      <IdeaList markdown={markdown} resultId={entry ? entry.id : null} />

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
