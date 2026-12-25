import React, { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { LuArrowLeft, LuClipboardCopy, LuDownload, LuNotebookPen, LuPrinter, LuShare2, LuSparkles } from "react-icons/lu";
import ApiKeyForm from "../components/common/ApiKeyForm";
import PrintableReport, { toViewData } from "../components/report/PrintableReport";
import { requestProgressReport } from "../services/generate";
import { getProject, REPORT_INFO_KEYS, saveReport, updateProject } from "../services/projects";
import { buildReport, buildReportPayload, reportToMarkdown, reportToText, suggestBlockers } from "../services/report";
import { getApiKey } from "../services/session";
import { compactReport, encodeReport, validateCompact } from "../services/shareLink";
import { primaryBtn, secondaryBtn } from "./ResultPage";
import "./ResultPage.css";
import "./ReportPage.css";

const DAY = 24 * 60 * 60 * 1000;
const INFO_LABELS = {
  studentNames: "Student name(s)",
  rollNumbers: "Roll number(s)",
  guideName: "Guide",
  college: "College",
  department: "Department",
  projectTitle: "Project title",
};
const dateInput = (ms) => new Date(ms).toISOString().slice(0, 10);
const inputClass = "block h-11 w-full rounded-xl border border-input bg-card px-3 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25";

const download = (text, name, type) => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
};

const ReportPage = () => {
  const { id } = useParams();
  const [project, setProject] = useState(() => getProject(id));
  const [now] = useState(() => Date.now());
  const lastReport = project && (project.reports || []).length ? project.reports[project.reports.length - 1] : null;
  const [period, setPeriod] = useState("week");
  const [custom, setCustom] = useState({ from: dateInput(now - 7 * DAY), to: dateInput(now) });
  const [info, setInfo] = useState(() => ({ projectTitle: project ? project.title : "", ...((project && project.reportInfo) || {}) }));
  const [aiSummary, setAiSummary] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const [hasKey, setHasKey] = useState(() => Boolean(getApiKey()));
  const [askKey, setAskKey] = useState(false);
  const [includeIdentity, setIncludeIdentity] = useState(false);
  const [status, setStatus] = useState("");
  const [viewing, setViewing] = useState(null); // a logbook entry, or "all"

  const range = useMemo(() => {
    if (period === "since" && lastReport) return { from: lastReport.to, to: new Date(now).toISOString() };
    if (period === "custom") {
      return { from: new Date(`${custom.from}T00:00:00`).toISOString(), to: new Date(`${custom.to}T23:59:59`).toISOString() };
    }
    return { from: new Date(now - 7 * DAY).toISOString(), to: new Date(now).toISOString() };
  }, [period, custom, lastReport, now]);

  const base = useMemo(() => (project ? buildReport(project, { ...range, now }) : null), [project, range, now]);
  const [blockers, setBlockers] = useState(() => (base ? suggestBlockers(base) : ""));
  const [notes, setNotes] = useState("");

  if (!project) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="mb-6">Project not found.</p>
        <Link to="/projects" className={primaryBtn}>See my projects</Link>
      </div>
    );
  }

  const report = { ...base, blockers, notes };
  const view = toViewData(report, info, aiSummary);
  const fileBase = `week-${report.period.weekNumber}-report`;

  const setInfoField = (key, value) => {
    const next = { ...info, [key]: value.slice(0, 200) };
    setInfo(next);
    setProject(updateProject(project.id, { reportInfo: next }));
  };

  const polish = async () => {
    if (!getApiKey()) {
      setAskKey(true);
      return;
    }
    setAiBusy(true);
    setAiError("");
    setAiSummary("");
    const result = await requestProgressReport(buildReportPayload(project, report, getApiKey()), { onDelta: setAiSummary });
    setAiBusy(false);
    if (result.ok) setAiSummary(result.summary);
    else setAiError(result.error);
  };

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(reportToText(report, info, { aiSummary }));
      setStatus("Copied for WhatsApp");
    } catch {
      setStatus("Could not copy. Select the text and copy it yourself.");
    }
  };

  const share = async () => {
    const { url, trimmed } = encodeReport({ report, info, aiSummary }, { includeIdentity });
    const note = trimmed ? " Some items were shortened to fit the link." : "";
    if (navigator.share) {
      try {
        await navigator.share({ title: `Week ${report.period.weekNumber} progress report`, url });
        setStatus(`Link shared.${note}`);
        return;
      } catch {
        /* cancelled - fall back to copying */
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setStatus(`Link copied.${note}`);
    } catch {
      setStatus("Could not copy the link.");
    }
  };

  const saveToLogbook = () => {
    setProject(saveReport(project.id, {
      from: report.period.from,
      to: report.period.to,
      text: reportToText(report, info, { aiSummary }),
      aiSummary,
      view: compactReport({ report, info, aiSummary }),
    }));
    setStatus("Saved to logbook");
  };

  const entryView = (entry) => {
    const v = entry.view && validateCompact(entry.view);
    return v && v.ok ? v.data : null;
  };

  if (viewing) {
    const entries = viewing === "all" ? project.reports : [viewing];
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <div className="no-print mb-6 flex flex-wrap gap-2">
          <button type="button" className={secondaryBtn} onClick={() => setViewing(null)}>
            <LuArrowLeft aria-hidden="true" className="h-4 w-4" /> Back to report
          </button>
          <button type="button" className={primaryBtn} onClick={() => window.print()}>
            <LuPrinter aria-hidden="true" className="h-4 w-4" /> Print
          </button>
        </div>
        {entries.map((e) => (
          <div key={e.id} className="logbook-entry mb-6">
            {entryView(e) ? <PrintableReport data={entryView(e)} /> : <pre className="whitespace-pre-wrap rounded-2xl border border-border bg-card p-5 text-sm">{e.text}</pre>}
          </div>
        ))}
      </div>
    );
  }

  const isLocal = /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="no-print">
        <Link to={`/project/${project.id}`} className="mb-6 inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-primary dark:text-heading">
          <LuArrowLeft aria-hidden="true" className="h-4 w-4" /> Back to project
        </Link>
        <h1 className="mb-6 flex items-center gap-2 text-2xl font-bold text-heading">
          <LuNotebookPen aria-hidden="true" className="h-7 w-7" /> Weekly report
        </h1>

        <fieldset className="mb-5">
          <legend className="mb-2 font-semibold">Period</legend>
          <div className="flex flex-wrap gap-2">
            {[["week", "This week"], ["since", "Since last report"], ["custom", "Custom"]].map(([key, label]) => (
              <label key={key} className={`flex min-h-[44px] items-center gap-2 rounded-xl border border-border px-3 ${key === "since" && !lastReport ? "opacity-50" : "cursor-pointer hover:bg-muted/60"}`}>
                <input type="radio" name="period" value={key} checked={period === key} disabled={key === "since" && !lastReport} onChange={() => setPeriod(key)} />
                {label}
              </label>
            ))}
          </div>
          {period === "custom" && (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="text-sm">From<input type="date" className={inputClass} value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /></label>
              <label className="text-sm">To<input type="date" className={inputClass} value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></label>
            </div>
          )}
        </fieldset>

        <details className="mb-5 rounded-2xl border border-border bg-card p-4">
          <summary className="cursor-pointer font-semibold">Report header (names, college, guide)</summary>
          <p className="mt-1 text-xs text-muted-foreground">Saved in this browser only and never sent to the AI.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {REPORT_INFO_KEYS.map((key) => (
              <label key={key} className="text-sm">
                {INFO_LABELS[key]}
                <input className={inputClass} value={info[key] || ""} maxLength={200} onChange={(e) => setInfoField(key, e.target.value)} />
              </label>
            ))}
          </div>
        </details>

        <div className="mb-5 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold">
            Blockers / help needed
            <textarea rows={3} maxLength={1000} value={blockers} onChange={(e) => setBlockers(e.target.value)}
              className="mt-1 block w-full rounded-xl border border-input bg-card px-3 py-2 text-sm font-normal" />
          </label>
          <label className="text-sm font-semibold">
            Notes
            <textarea rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)}
              className="mt-1 block w-full rounded-xl border border-input bg-card px-3 py-2 text-sm font-normal" />
          </label>
        </div>

        {askKey && !hasKey && (
          <ApiKeyForm id="report-key" label="Enter your API key to polish with AI" className="mb-4"
            onSaved={() => { setHasKey(true); setAskKey(false); polish(); }} buttonText="Polish" />
        )}
        {(aiSummary || aiBusy) && (
          <label className="mb-4 block text-sm font-semibold">
            AI summary (you can edit it)
            <textarea aria-live="polite" rows={6} value={aiSummary} onChange={(e) => setAiSummary(e.target.value.slice(0, 3000))}
              className="mt-1 block w-full rounded-xl border border-input bg-card px-3 py-2 text-sm font-normal" />
          </label>
        )}
        {aiError && <p role="alert" className="mb-4 text-sm font-medium text-destructive">{aiError}</p>}

        <div className="mb-3 flex flex-wrap gap-2">
          <button type="button" className={secondaryBtn} onClick={polish} disabled={aiBusy}>
            <LuSparkles aria-hidden="true" className="h-4 w-4" /> {aiBusy ? "Polishing…" : "Polish with AI"}
          </button>
          <button type="button" className={secondaryBtn} onClick={() => window.print()}>
            <LuPrinter aria-hidden="true" className="h-4 w-4" /> Print / Save as PDF
          </button>
          <button type="button" className={secondaryBtn} onClick={copyText}>
            <LuClipboardCopy aria-hidden="true" className="h-4 w-4" /> Copy for WhatsApp
          </button>
          <button type="button" className={secondaryBtn} onClick={() => download(reportToMarkdown(report, info, { aiSummary }), `${fileBase}.md`, "text/markdown")}>
            <LuDownload aria-hidden="true" className="h-4 w-4" /> Download .md
          </button>
          <button type="button" className={secondaryBtn} onClick={share}>
            <LuShare2 aria-hidden="true" className="h-4 w-4" /> Share link
          </button>
          <button type="button" className={primaryBtn} onClick={saveToLogbook}>Save to logbook</button>
        </div>
        <label className="mb-1 flex min-h-[44px] items-center gap-2 text-sm">
          <input type="checkbox" checked={includeIdentity} onChange={(e) => setIncludeIdentity(e.target.checked)} />
          Include names, roll numbers and college in the link
        </label>
        <p className="text-xs text-muted-foreground">Anyone with this link can read this report.</p>
        {isLocal && <p className="text-xs text-muted-foreground">This link only opens on this computer. Deploy the app to share it with your guide.</p>}
        <p aria-live="polite" className="mb-6 mt-2 min-h-[1.25rem] text-sm font-semibold text-success">{status}</p>
      </div>

      <PrintableReport data={view} />

      {(project.reports || []).length > 0 && (
        <section aria-labelledby="logbook-title" className="no-print mt-8">
          <div className="mb-3 flex items-center gap-2">
            <h2 id="logbook-title" className="flex-1 text-lg font-bold text-heading">Logbook</h2>
            <button type="button" className={secondaryBtn} onClick={() => setViewing("all")}>Print full logbook</button>
          </div>
          <ul className="space-y-2">
            {[...project.reports].reverse().map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => setViewing(e)} className="flex min-h-[44px] w-full items-center rounded-xl border border-border bg-card px-3 text-left text-sm hover:bg-muted/60">
                  {new Date(e.from).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} – {new Date(e.to).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

export default ReportPage;
