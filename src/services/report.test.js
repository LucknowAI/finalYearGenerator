import { buildReport, buildReportPayload, reportToMarkdown, reportToText, TEXT_LIMIT } from "./report";

const DAY = 24 * 60 * 60 * 1000;
const START = new Date(2026, 0, 5).getTime(); // Monday
const at = (days) => new Date(START + days * DAY).toISOString();

const make = (extra = {}) => ({
  startedAt: at(0),
  createdAt: at(0),
  durationWeeks: 8,
  done: {},
  doneAt: {},
  pushed: {},
  plan: {
    skill_gap: [{ skill: "X", learning_tasks: [{ id: "l-0-0", task: "learn" }] }],
    roadmap: [
      { weeks: "1-2", title: "Setup", tasks: [{ id: "r-0-0", text: "Install" }, { id: "r-0-1", text: "Collect data" }] },
      { weeks: "3-4", title: "Model", tasks: [{ id: "r-1-0", text: "Train" }, { id: "r-1-1", text: "Evaluate" }] },
      { weeks: "5-8", title: "Ship", tasks: [{ id: "r-2-0", text: "API" }, { id: "r-2-1", text: "UI" }, { id: "r-2-2", text: "Report" }, { id: "r-2-3", text: "Slides" }] },
    ],
  },
  ...extra,
});

const week3 = { from: at(14), to: at(21), now: Date.parse(at(21)) };

test("completed this week is filtered by doneAt", () => {
  const p = make({ done: { "r-0-0": true, "r-0-1": true, "r-1-0": true }, doneAt: { "r-0-0": at(2), "r-0-1": at(15), "r-1-0": at(20) } });
  const r = buildReport(p, week3);
  expect(r.hasDates).toBe(true);
  expect(r.completed.map((t) => t.id)).toEqual(["r-0-1", "r-1-0"]);
  expect(r.period.weekNumber).toBe(4);
});

test("old projects without doneAt list completed so far", () => {
  const r = buildReport(make({ done: { "r-0-0": true }, doneAt: undefined }), week3);
  expect(r.hasDates).toBe(false);
  expect(r.completed).toEqual([{ id: "r-0-0", text: "Install", phaseTitle: "Setup", doneAt: null }]);
  expect(reportToText(r, {})).toContain("*Completed so far*");
});

test("next week runs current phase then the next; overdue only for past phases", () => {
  const p = make({ done: { "r-1-0": true }, doneAt: { "r-1-0": at(15) } });
  const r = buildReport(p, week3); // week 4: phase "Model"
  expect(r.inProgress.map((t) => t.id)).toEqual(["r-1-1"]);
  expect(r.nextWeek.map((t) => t.id)).toEqual(["r-1-1", "r-2-0", "r-2-1", "r-2-2", "r-2-3"]);
  expect(r.overdue.map((t) => t.id)).toEqual(["r-0-0", "r-0-1"]);
});

test("GitHub and viva sections are present only with data", () => {
  let r = buildReport(make(), week3);
  expect(r.github).toBeNull();
  expect(r.viva).toBeNull();
  r = buildReport(make({
    githubCache: { commits: [{ date: at(15) }, { date: at(16) }, { date: at(2) }] },
    vivas: [{ summary: {}, average: 6 }, { summary: {}, average: 7.5 }, { summary: null, average: 9 }],
  }), week3);
  expect(r.github).toEqual({ commits: 2, lastCommitAt: at(16) });
  expect(r.viva).toEqual({ sessions: 2, bestAverage: 7.5, lastAverage: 7.5 });
});

test("WhatsApp text uses *bold*, stays under the limit and cuts lists with +N more", () => {
  const many = Array.from({ length: 80 }, (_, i) => ({ id: `r-0-${i}`, text: `A fairly long task description number ${i} for the cap` }));
  const p = make({ plan: { skill_gap: [], roadmap: [{ weeks: "1-8", title: "All", tasks: many }] } });
  const text = reportToText({ ...buildReport(p, week3), blockers: "GPU" }, { projectTitle: "Crop", studentNames: "Asha" });
  expect(text.length).toBeLessThanOrEqual(TEXT_LIMIT);
  expect(text).toMatch(/^\*📋 Weekly progress report\*/);
  expect(text).toMatch(/\+\d+ more/);
  expect(text).toContain("*Help needed:* GPU");
  expect(text).toContain("Students: Asha");
});

test("Markdown output has sections and the signature line", () => {
  const md = reportToMarkdown(buildReport(make({ done: { "r-0-0": true }, doneAt: { "r-0-0": at(15) } }), week3), { college: "ABC" });
  expect(md).toMatch(/^# Weekly progress report — week 4/);
  expect(md).toContain("## Completed this week\n\n- Install");
  expect(md).toContain("Guide's signature:");
});

test("AI payload never carries header info", () => {
  const r = buildReport(make(), week3);
  const body = buildReportPayload({ ...make(), title: "Crop", reportInfo: { studentNames: "Asha", college: "IIT" } }, r, "k");
  expect(JSON.stringify(body)).not.toMatch(/Asha|IIT/);
  expect(body).toMatchObject({ week_number: 4, total_weeks: 8, project_title: "Crop" });
});
