import React from "react";
import { renderMarkdown } from "../../services/markdown";
import { statusText } from "../../services/report";

const SECTIONS = [
  ["completed", (d) => (d.hasDates ? "Completed this week" : "Completed so far")],
  ["inProgress", () => "In progress"],
  ["nextWeek", () => "Plan for next week"],
  ["overdue", () => "Overdue"],
];

const fmt = (iso) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** View data (the decodeReport shape) from a live report. */
export const toViewData = (report, info, aiSummary) => ({
  period: { ...report.period, totalWeeks: report.totalWeeks },
  progress: report.progress,
  hasDates: report.hasDates,
  completed: report.completed.map((t) => t.text),
  inProgress: report.inProgress.map((t) => t.text),
  nextWeek: report.nextWeek.map((t) => t.text),
  overdue: report.overdue.map((t) => t.text),
  more: {},
  github: report.github ? report.github.commits : null,
  viva: report.viva,
  blockers: report.blockers,
  notes: report.notes,
  aiSummary: aiSummary || "",
  info: info || {},
});

/** The A4 logbook page. Every value is rendered as React text (or escaped Markdown). */
const PrintableReport = ({ data }) => {
  const { info, period, progress } = data;
  const rows = [
    ["College", info.college],
    ["Department", info.department],
    ["Project title", info.projectTitle],
    ["Students", info.studentNames],
    ["Roll numbers", info.rollNumbers],
    ["Guide", info.guideName],
    ["Week", `${period.weekNumber} of ${period.totalWeeks}`],
    ["Period", `${fmt(period.from)} – ${fmt(period.to)}`],
  ].filter(([, v]) => v);
  return (
    <article className="report-page rounded-2xl border border-border bg-card p-5 text-foreground sm:p-8">
      <h2 className="mb-4 text-center text-xl font-bold">Weekly Project Progress Report</h2>
      <table className="report-table mb-5 w-full border-collapse text-sm">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <th scope="row" className="w-1/3 border border-border px-3 py-1.5 text-left font-semibold">{k}</th>
              <td className="border border-border px-3 py-1.5">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="report-section mb-4">
        <h3 className="mb-1 font-bold">Progress</h3>
        <p className="text-sm">
          Learning {progress.learnPercent}% · Build {progress.buildPercent}% · On GitHub {progress.pushedPercent}%
          {progress.status ? ` · ${statusText(progress)}` : ""}
        </p>
      </section>

      {data.aiSummary && (
        <section className="report-section mb-4">
          <h3 className="mb-1 font-bold">Summary</h3>
          <div className="markdown-body text-sm" dangerouslySetInnerHTML={{ __html: renderMarkdown(data.aiSummary) }} />
        </section>
      )}

      {SECTIONS.map(([key, title]) =>
        data[key].length ? (
          <section key={key} className="report-section mb-4">
            <h3 className="mb-1 font-bold">{title(data)}</h3>
            <ul className="list-disc pl-6 text-sm">
              {data[key].map((t, i) => <li key={i}>{t}</li>)}
              {data.more[key] > 0 && <li className="list-none text-muted-foreground">+{data.more[key]} more</li>}
            </ul>
            {key === "completed" && !data.hasDates && (
              <p className="mt-1 text-xs text-muted-foreground">Completion dates are tracked from now on.</p>
            )}
          </section>
        ) : null
      )}

      {(data.github !== null || data.viva) && (
        <section className="report-section mb-4 text-sm">
          {data.github !== null && <p><strong>GitHub:</strong> {data.github} commits this period</p>}
          {data.viva && <p><strong>Practice viva:</strong> {data.viva.sessions} sessions, last average {data.viva.lastAverage}/10</p>}
        </section>
      )}
      {data.blockers && (
        <section className="report-section mb-4">
          <h3 className="mb-1 font-bold">Blockers / help needed</h3>
          <p className="whitespace-pre-wrap text-sm">{data.blockers}</p>
        </section>
      )}
      {data.notes && (
        <section className="report-section mb-4">
          <h3 className="mb-1 font-bold">Notes</h3>
          <p className="whitespace-pre-wrap text-sm">{data.notes}</p>
        </section>
      )}
      <p className="mt-10 text-sm">Guide's signature: ____________________ &nbsp;&nbsp; Date: ____________</p>
    </article>
  );
};

export default PrintableReport;
