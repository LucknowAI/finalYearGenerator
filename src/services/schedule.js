// Where the student is in the project calendar, and whether they are on track.
// Pure functions: every one takes `now` so tests can fix the date.
import { projectStart, projectWeeks } from "./projects";

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** "1-2", "Week 3 - 4", "Weeks 9–10", "5" -> { from, to }; null when there is no usable number. */
export const parseWeeks = (text) => {
  const nums = (String(text || "").match(/\d+/g) || []).map(Number);
  if (nums.length === 0) return null;
  const from = nums[0];
  const to = nums.length > 1 ? nums[nums.length - 1] : from;
  return from >= 1 && to >= from ? { from, to } : null;
};

/** An even share of the project for phase i of n. */
const evenRange = (i, n, total) => {
  const from = clamp(Math.floor((i * total) / n) + 1, 1, total);
  return { from, to: Math.max(from, Math.floor(((i + 1) * total) / n)) };
};

/**
 * { from, to } (1-based project weeks) for every roadmap phase. Phases whose
 * "weeks" text cannot be read get an even share; all are clamped to the
 * project length and kept in order.
 */
export const phaseWeekRanges = (project) => {
  const total = projectWeeks(project);
  const phases = project.plan.roadmap || [];
  let prevFrom = 1;
  return phases.map((phase, i) => {
    const parsed = parseWeeks(phase.weeks) || evenRange(i, phases.length, total);
    const from = clamp(Math.max(parsed.from, prevFrom), 1, total);
    const to = clamp(Math.max(parsed.to, from), from, total);
    prevFrom = from;
    return { from, to };
  });
};

/** Weeks since the start date as a decimal (0 = the start day, can be negative). */
const elapsedWeeks = (project, now) => {
  const start = Date.parse(projectStart(project));
  return Number.isNaN(start) ? 0 : (now - start) / WEEK;
};

/** { week, overdue }: the 1-based project week; overdue once the planned weeks are over. */
export const currentWeek = (project, now = Date.now()) => {
  const total = projectWeeks(project);
  const raw = Math.floor(elapsedWeeks(project, now)) + 1;
  return { week: clamp(raw, 1, total), overdue: raw > total };
};

/**
 * How the roadmap compares with the calendar. Only roadmap tasks count.
 * expectedDone = tasks of finished phases + the current phase prorated by
 * how far into it the student is.
 */
export const scheduleStatus = (project, now = Date.now()) => {
  const total = projectWeeks(project);
  const { week, overdue } = currentWeek(project, now);
  const ranges = phaseWeekRanges(project);
  const phases = project.plan.roadmap || [];
  const elapsed = Math.max(0, elapsedWeeks(project, now)); // weeks fully or partly gone
  const done = project.done || {};

  let expected = 0;
  let actualDone = 0;
  let totalTasks = 0;
  let currentPhase = -1;
  phases.forEach((phase, i) => {
    const { from, to } = ranges[i];
    const tasks = phase.tasks || [];
    totalTasks += tasks.length;
    actualDone += tasks.filter((t) => done[t.id]).length;
    const share = overdue ? 1 : clamp((elapsed - (from - 1)) / (to - from + 1), 0, 1);
    expected += tasks.length * share;
    if (currentPhase === -1 && week >= from && week <= to) currentPhase = i;
  });

  const expectedDone = Math.round(expected);
  const behindBy = Math.max(0, expectedDone - actualDone);
  let status;
  if (actualDone > expectedDone) status = "ahead";
  else if (behindBy <= 1) status = "on_track";
  else if (behindBy >= Math.max(4, Math.ceil(totalTasks * 0.2))) status = "far_behind";
  else status = "behind";

  return {
    currentWeek: week,
    totalWeeks: total,
    weeksLeft: overdue ? 0 : total - week + 1,
    overdue,
    currentPhase,
    expectedDone,
    actualDone,
    behindBy,
    status,
  };
};

// ------------------------------------------------------------ re-plan

const stackText = (plan) =>
  Object.values((plan.architecture && plan.architecture.tech_stack) || {}).flat().join(", ").slice(0, 1000);

/** The /project-replan request: project facts and unfinished tasks only (never the profile). */
export const buildReplanPayload = (project, { apiKey, note = "", now = Date.now() }) => {
  const done = project.done || {};
  const roadmap = project.plan.roadmap || [];
  const doneTasks = roadmap.flatMap((ph) => ph.tasks.filter((t) => done[t.id]).map((t) => t.text.slice(0, 240)));
  const remaining = roadmap
    .map((ph) => ({
      title: (ph.title || "").slice(0, 100),
      goal: (ph.goal || "").slice(0, 300),
      weeks: (ph.weeks || "").slice(0, 20),
      tasks: ph.tasks
        .filter((t) => !done[t.id])
        .slice(0, 8)
        .map((t) => ({ id: t.id, text: t.text.slice(0, 240), changes: (t.changes || []).slice(0, 3).map((c) => c.slice(0, 240)) })),
    }))
    .filter((ph) => ph.tasks.length > 0)
    .slice(-14);
  return {
    api_key: apiKey,
    language: project.language || "english",
    duration_weeks: projectWeeks(project),
    current_week: currentWeek(project, now).week,
    project_title: (project.title || "").slice(0, 200),
    project_summary: (project.plan.summary || "").slice(0, 2000),
    tech_stack: stackText(project.plan),
    done_tasks: doneTasks.slice(-60),
    remaining_phases: remaining,
    student_note: note.trim().slice(0, 500),
  };
};

/** "kept" | "changed" | "new" for a task in a re-plan preview. */
export const replanTaskKind = (project, task) => {
  if (!task.keep_id) return "new";
  const old = (project.plan.roadmap || []).flatMap((ph) => ph.tasks).find((t) => t.id === task.keep_id);
  return old && old.text.trim() === task.text.trim() ? "kept" : "changed";
};
