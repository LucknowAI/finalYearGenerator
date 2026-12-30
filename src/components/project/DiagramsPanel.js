import React, { useEffect, useRef, useState } from "react";
import { LuClipboardCopy, LuDownload, LuRefreshCw, LuUsers } from "react-icons/lu";
import ApiKeyForm from "../common/ApiKeyForm";
import { renderDiagram, svgToPngBlob } from "../../services/diagramRenderer";
import { diagramsFor, diagramText } from "../../services/diagrams";
import { requestUseCases } from "../../services/generate";
import { cleanUseCases, updateProject } from "../../services/projects";
import { getApiKey } from "../../services/session";
import { primaryBtn, secondaryBtn } from "../../pages/ResultPage";

const TAB_ORDER = [
  { key: "architecture", title: "Architecture" },
  { key: "dataflow", title: "Data flow" },
  { key: "usecase", title: "Use case" },
  { key: "gantt", title: "Timeline (Gantt)" },
];

export const slugify = (text) =>
  String(text || "project").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "project";

const download = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
};

let renderCount = 0;

/** One rendered diagram with its download / copy buttons. */
const DiagramView = ({ diagram, fileBase, textLines }) => {
  const [state, setState] = useState({ status: "loading" });
  const [asText, setAsText] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    setState({ status: "loading" });
    renderCount += 1;
    renderDiagram(`mmd-${diagram.key}-${renderCount}`, diagram.code).then((r) => {
      if (alive) setState(r.ok ? { status: "ok", svg: r.svg } : { status: "error", error: r.error });
    });
    return () => {
      alive = false;
    };
  }, [diagram.key, diagram.code]);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(diagram.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div>
      {state.status === "loading" && <p aria-live="polite" className="p-6 text-sm text-muted-foreground">Drawing the diagram…</p>}
      {state.status === "ok" && (
        <div
          role="img"
          aria-label={diagram.label}
          className="overflow-x-auto rounded-2xl border border-border bg-white p-4 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-none"
          // SVG from mermaid with securityLevel "strict"; every label was escaped by diagrams.js
          dangerouslySetInnerHTML={{ __html: state.svg }}
        />
      )}
      {state.status === "error" && (
        <div>
          <p role="alert" className="mb-2 text-sm font-medium text-destructive">
            This diagram could not be drawn. You can still copy its Mermaid code below.
          </p>
          <pre className="overflow-x-auto rounded-xl bg-muted p-3 text-xs"><code>{diagram.code}</code></pre>
        </div>
      )}

      <div className="no-print mt-3 flex flex-wrap gap-2">
        <button type="button" className={secondaryBtn} disabled={state.status !== "ok"}
          onClick={() => svgToPngBlob(state.svg, 2).then((b) => download(b, `${fileBase}-${diagram.key}.png`)).catch(() => {})}>
          <LuDownload aria-hidden="true" className="h-4 w-4" /> Download PNG
        </button>
        <button type="button" className={secondaryBtn} disabled={state.status !== "ok"}
          onClick={() => download(new Blob([state.svg], { type: "image/svg+xml" }), `${fileBase}-${diagram.key}.svg`)}>
          <LuDownload aria-hidden="true" className="h-4 w-4" /> Download SVG
        </button>
        <button type="button" className={secondaryBtn} onClick={copyCode}>
          <LuClipboardCopy aria-hidden="true" className="h-4 w-4" /> {copied ? "Copied" : "Copy Mermaid code"}
        </button>
        <button type="button" className={secondaryBtn} aria-pressed={asText} onClick={() => setAsText((v) => !v)}>
          {asText ? "Hide text" : "Show as text"}
        </button>
      </div>
      <p className="no-print mt-2 text-xs text-muted-foreground">
        Tip: paste the Mermaid code into mermaid.live to edit it, or import it into draw.io (Arrange → Insert → Mermaid).
      </p>
      {asText && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
          {textLines.map((line, i) => <li key={i}>{line}</li>)}
        </ul>
      )}
    </div>
  );
};

const UseCaseGenerator = ({ project, onProjectChange, regenerate = false }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hasKey, setHasKey] = useState(() => Boolean(getApiKey()));

  const generate = async () => {
    const arch = project.plan.architecture || {};
    setBusy(true);
    setError("");
    const result = await requestUseCases({
      api_key: getApiKey(),
      idea_title: (project.title || "").slice(0, 200),
      overview: (arch.overview || "").slice(0, 1000),
      components: (arch.components || []).slice(0, 12).map((c) => `${c.name}: ${c.responsibility || ""}`.slice(0, 160)),
      data_flow: (arch.data_flow || []).slice(0, 12).map((s) => String(s).slice(0, 240)),
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const useCases = cleanUseCases({ ...result.use_cases, createdAt: new Date().toISOString() });
    if (!useCases) {
      setError("The AI did not return a usable diagram. Please try again.");
      return;
    }
    onProjectChange(updateProject(project.id, { useCases }));
  };

  if (!hasKey) {
    return <ApiKeyForm id="usecase-key" label="Enter your API key to generate the diagram" onSaved={() => setHasKey(true)} className="no-print mt-3" />;
  }
  return (
    <div className="no-print">
      {!regenerate && (
        <p className="mb-3 text-sm text-muted-foreground">
          The use-case diagram needs actors and use cases, which the plan does not hold, so it uses one AI call.
        </p>
      )}
      <button type="button" className={regenerate ? secondaryBtn : primaryBtn} onClick={generate} disabled={busy}>
        {regenerate ? <LuRefreshCw aria-hidden="true" className="h-4 w-4" /> : <LuUsers aria-hidden="true" className="h-4 w-4" />}
        {busy ? "Generating…" : regenerate ? "Regenerate" : "Generate use-case diagram"}
      </button>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-destructive">{error}</p>}
    </div>
  );
};

/** "Diagrams for your report": tabs of diagrams built from the plan. */
const DiagramsPanel = ({ project, onProjectChange }) => {
  const diagrams = diagramsFor(project);
  const tabs = TAB_ORDER.filter((t) => t.key === "usecase" || diagrams.some((d) => d.key === t.key));
  const [active, setActive] = useState(tabs[0] ? tabs[0].key : "usecase");
  const tabRefs = useRef({});
  const fileBase = slugify(project.title);
  const current = diagrams.find((d) => d.key === active);

  const onKeyDown = (e) => {
    const i = tabs.findIndex((t) => t.key === active);
    let next = null;
    if (e.key === "ArrowRight") next = tabs[(i + 1) % tabs.length];
    if (e.key === "ArrowLeft") next = tabs[(i - 1 + tabs.length) % tabs.length];
    if (e.key === "Home") next = tabs[0];
    if (e.key === "End") next = tabs[tabs.length - 1];
    if (next) {
      e.preventDefault();
      setActive(next.key);
      tabRefs.current[next.key] && tabRefs.current[next.key].focus();
    }
  };

  return (
    <div>
      <div role="tablist" aria-label="Diagrams" className="no-print mb-4 flex gap-1 overflow-x-auto border-b border-border" onKeyDown={onKeyDown}>
        {tabs.map((t) => (
          <button
            key={t.key}
            ref={(el) => (tabRefs.current[t.key] = el)}
            type="button"
            role="tab"
            id={`tab-${t.key}`}
            aria-selected={active === t.key}
            aria-controls={`panel-${t.key}`}
            tabIndex={active === t.key ? 0 : -1}
            onClick={() => setActive(t.key)}
            className={`min-h-[44px] whitespace-nowrap border-b-2 px-3 text-sm font-semibold ${
              active === t.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.title}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${active}`} aria-labelledby={`tab-${active}`}>
        {active === "usecase" && (
          <div className="mb-3">
            <UseCaseGenerator key={String(Boolean(project.useCases))} project={project} onProjectChange={onProjectChange} regenerate={Boolean(project.useCases)} />
          </div>
        )}
        {current && <DiagramView diagram={current} fileBase={fileBase} textLines={diagramText(current.key, project)} />}
      </div>
    </div>
  );
};

export default DiagramsPanel;
