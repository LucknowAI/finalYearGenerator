// Weekly progress report / logbook entry built from the tracker (pure).
// Works with any project: every optional data source (doneAt, schedule,
// GitHub, vivas) is detected and its section skipped when missing.
import { buildProgress, learningProgress, pushedProgress, projectWeeks } from "./projects";
import { currentWeek, phaseWeekRanges, scheduleStatus } from "./schedule";

const DAY = 24 * 60 * 60 * 1000;
export const TEXT_LIMIT = 2000;

const roadmapItems = (project) =>
  ((project.plan && project.plan.roadmap) || []).flatMap((ph, p) =>
    (ph.tasks || []).map((t) => ({ id: t.id, text: t.text, phaseTitle: ph.title || `Phase ${p + 1}`, phase: p }))
  );

/** The report data for [from, to] (ISO strings or ms). */
export const buildReport = (project, { from, to, now = Date.now() } = {}) => {
  const toMs = to ? Date.parse(new Date(to).toISOString()) : now;
  const fromMs = from ? Date.parse(new Date(from).toISOString()) : toMs - 7 * DAY;
  const done = project.done || {};
  const doneAt = project.doneAt || {};
  const hasDates = Object.keys(doneAt).length > 0;
  const items = roadmapItems(project);
  const strip = ({ id, text, phaseTitle }) => ({ id, text, phaseTitle });

  const status = scheduleStatus(project, toMs);
  const ranges = phaseWeekRanges(project);
  const week = currentWeek(project, toMs);

  const completed = hasDates
    ? items.filter((t) => done[t.id] && doneAt[t.id] && Date.parse(doneAt[t.id]) >= fromMs && Date.parse(doneAt[t.id]) <= toMs)
        .map((t) => ({ ...strip(t), doneAt: doneAt[t.id] }))
        .sort((a, b) => Date.parse(a.doneAt) - Date.parse(b.doneAt))
    : items.filter((t) => done[t.id]).map((t) => ({ ...strip(t), doneAt: null }));

  const open = items.filter((t) => !done[t.id]);
  const current = status.currentPhase;
  const inProgress = open.filter((t) => t.phase === current).map(strip);
  const nextWeek = [...open.filter((t) => t.phase === current), ...open.filter((t) => t.phase > current)].slice(0, 5).map(strip);
  const overdue = open.filter((t) => status.overdue || ranges[t.phase].to < week.week).map(strip);

  const cache = project.githubCache;
  let github = null;
  if (cache && Array.isArray(cache.commits)) {
    const inRange = cache.commits.filter((c) => {
      const t = Date.parse(c.date);
      return t >= fromMs && t <= toMs;
    });
    const last = cache.commits.map((c) => c.date).filter(Boolean).sort().pop() || null;
    github = { commits: inRange.length, lastCommitAt: last };
  }

  const finished = (project.vivas || []).filter((v) => v.summary && typeof v.average === "number");
  const viva = finished.length
    ? { sessions: finished.length, bestAverage: Math.max(...finished.map((v) => v.average)), lastAverage: finished[finished.length - 1].average }
    : null;

  return {
    period: { from: new Date(fromMs).toISOString(), to: new Date(toMs).toISOString(), weekNumber: week.week },
    totalWeeks: projectWeeks(project),
    hasDates,
    progress: {
      learnPercent: learningProgress(project).percent,
      buildPercent: buildProgress(project).percent,
      pushedPercent: pushedProgress(project).percent,
      status: status.overdue ? "overdue" : status.status,
      behindBy: status.behindBy,
    },
    completed,
    inProgress,
    nextWeek,
    overdue,
    github,
    viva,
    blockers: "",
    notes: "",
  };
};

/** Suggested text for the "Blockers / help needed" box. */
export const suggestBlockers = (report) =>
  report.overdue.length ? `Overdue: ${report.overdue.slice(0, 3).map((t) => t.text).join("; ")}` : "";

const fmtDate = (iso) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const STATUS_TEXT = { ahead: "Ahead of plan", on_track: "On track", behind: "Behind", far_behind: "Far behind", overdue: "Project period over" };
export const statusText = (p) =>
  p.status === "behind" || p.status === "far_behind" ? `${STATUS_TEXT[p.status]} by ${p.behindBy} tasks` : STATUS_TEXT[p.status] || "";

/** Section titles and items in display order (shared by text, Markdown and the page). */
export const reportSections = (report) => [
  { key: "completed", title: report.hasDates ? "Completed this week" : "Completed so far", items: report.completed.map((t) => t.text) },
  { key: "inProgress", title: "In progress", items: report.inProgress.map((t) => t.text) },
  { key: "nextWeek", title: "Plan for next week", items: report.nextWeek.map((t) => t.text) },
  { key: "overdue", title: "Overdue", items: report.overdue.map((t) => t.text) },
];

const headerLines = (report, info) => [
  info.projectTitle && `Project: ${info.projectTitle}`,
  info.studentNames && `Students: ${info.studentNames}`,
  info.rollNumbers && `Roll no.: ${info.rollNumbers}`,
  info.guideName && `Guide: ${info.guideName}`,
  [info.department, info.college].filter(Boolean).join(", "),
  `Week ${report.period.weekNumber} of ${report.totalWeeks} · ${fmtDate(report.period.from)} – ${fmtDate(report.period.to)}`,
].filter(Boolean);

const progressLine = (p) =>
  `Learning ${p.learnPercent}% · Build ${p.buildPercent}% · On GitHub ${p.pushedPercent}%${p.status ? ` · ${statusText(p)}` : ""}`;

/** WhatsApp text: *bold*, emoji bullets, short lists cut with "+N more", under TEXT_LIMIT chars. */
export const reportToText = (report, info = {}, { aiSummary = "" } = {}) => {
  const build = (maxItems) => {
    const out = [`*📋 Weekly progress report*`, ...headerLines(report, info), "", `📊 ${progressLine(report.progress)}`];
    if (aiSummary) out.push("", aiSummary.trim());
    reportSections(report).forEach((s) => {
      if (!s.items.length) return;
      out.push("", `*${s.title}*`);
      s.items.slice(0, maxItems).forEach((i) => out.push(`${s.key === "completed" ? "✅" : s.key === "overdue" ? "⚠️" : "▫️"} ${i}`));
      if (s.items.length > maxItems) out.push(`+${s.items.length - maxItems} more`);
    });
    if (!report.hasDates && report.completed.length) out.push("_(Completion dates are tracked from now on.)_");
    if (report.github) out.push("", `*GitHub:* ${report.github.commits} commits this period`);
    if (report.viva) out.push(`*Practice viva:* ${report.viva.sessions} sessions, last average ${report.viva.lastAverage}/10`);
    if (report.blockers.trim()) out.push("", `*Help needed:* ${report.blockers.trim()}`);
    if (report.notes.trim()) out.push("", `*Notes:* ${report.notes.trim()}`);
    return out.join("\n");
  };
  for (let n = 8; n >= 1; n -= 1) {
    const text = build(n);
    if (text.length <= TEXT_LIMIT) return text;
  }
  return build(1).slice(0, TEXT_LIMIT - 1) + "…";
};

/** Markdown for download. */
export const reportToMarkdown = (report, info = {}, { aiSummary = "" } = {}) => {
  const out = [`# Weekly progress report — week ${report.period.weekNumber}`, ""];
  headerLines(report, info).forEach((l) => out.push(`- ${l}`));
  out.push("", `**Progress:** ${progressLine(report.progress)}`);
  if (aiSummary) out.push("", "## Summary", "", aiSummary.trim());
  reportSections(report).forEach((s) => {
    if (!s.items.length) return;
    out.push("", `## ${s.title}`, "", ...s.items.map((i) => `- ${i}`));
  });
  if (report.github) out.push("", `**GitHub:** ${report.github.commits} commits this period`);
  if (report.viva) out.push("", `**Practice viva:** ${report.viva.sessions} sessions, best average ${report.viva.bestAverage}/10`);
  if (report.blockers.trim()) out.push("", "## Blockers / help needed", "", report.blockers.trim());
  if (report.notes.trim()) out.push("", "## Notes", "", report.notes.trim());
  out.push("", "---", "", "Guide's signature: ____________  Date: ____________", "");
  return out.join("\n");
};

/** The /progress-report request: facts only, never names, roll numbers, college or guide. */
export const buildReportPayload = (project, report, apiKey) => ({
  api_key: apiKey,
  language: project.language || "english",
  project_title: (project.title || "").slice(0, 200),
  week_number: report.period.weekNumber,
  total_weeks: report.totalWeeks,
  completed: report.completed.slice(0, 30).map((t) => t.text.slice(0, 240)),
  in_progress: report.inProgress.slice(0, 15).map((t) => t.text.slice(0, 240)),
  next_week: report.nextWeek.slice(0, 15).map((t) => t.text.slice(0, 240)),
  overdue: report.overdue.slice(0, 15).map((t) => t.text.slice(0, 240)),
  progress: {
    learn_percent: report.progress.learnPercent,
    build_percent: report.progress.buildPercent,
    pushed_percent: report.progress.pushedPercent,
    behind_by: report.progress.behindBy,
  },
  ...(report.github ? { github_commits: report.github.commits } : {}),
  blockers: report.blockers.slice(0, 1000),
  notes: report.notes.slice(0, 1000),
});
