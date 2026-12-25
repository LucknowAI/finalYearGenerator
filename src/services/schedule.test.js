import { buildReplanPayload, currentWeek, parseWeeks, phaseWeekRanges, replanTaskKind, scheduleStatus } from "./schedule";

const DAY = 24 * 60 * 60 * 1000;
const START = "2026-01-05T00:00:00.000Z";
const at = (days) => Date.parse(START) + days * DAY;

/** 14 weeks, 4 phases x 3 tasks = 12 roadmap tasks, plus learning tasks that must not count. */
const make = ({ weeks = ["1-3", "4-7", "8-11", "12-14"], duration = 14, done = [] } = {}) => ({
  createdAt: START,
  startedAt: START,
  durationWeeks: duration,
  done: Object.fromEntries(done.map((id) => [id, true])),
  plan: {
    skill_gap: [{ skill: "X", learning_tasks: [{ id: "l-0-0", task: "learn" }] }],
    roadmap: weeks.map((w, p) => ({
      weeks: w,
      title: `P${p}`,
      tasks: [0, 1, 2].map((t) => ({ id: `r-${p}-${t}`, text: `Task ${p}.${t}` })),
    })),
  },
});

test("parseWeeks reads the LLM's free text", () => {
  expect(parseWeeks("1-2")).toEqual({ from: 1, to: 2 });
  expect(parseWeeks("Week 3 - 4")).toEqual({ from: 3, to: 4 });
  expect(parseWeeks("Weeks 9–10")).toEqual({ from: 9, to: 10 });
  expect(parseWeeks("5")).toEqual({ from: 5, to: 5 });
  expect(parseWeeks("")).toBeNull();
  expect(parseWeeks("soon")).toBeNull();
});

test("unparseable weeks are spread evenly, clamped and ordered", () => {
  expect(phaseWeekRanges(make({ weeks: ["", "?", "x", ""] }))).toEqual([
    { from: 1, to: 3 }, { from: 4, to: 7 }, { from: 8, to: 10 }, { from: 11, to: 14 },
  ]);
  expect(phaseWeekRanges(make({ weeks: ["1-2", "40-60", "3", "1"] }))).toEqual([
    { from: 1, to: 2 }, { from: 14, to: 14 }, { from: 14, to: 14 }, { from: 14, to: 14 },
  ]);
});

test("currentWeek: week 1, middle, last, overdue", () => {
  const p = make();
  expect(currentWeek(p, at(0))).toEqual({ week: 1, overdue: false });
  expect(currentWeek(p, at(-3))).toEqual({ week: 1, overdue: false }); // start date in the future
  expect(currentWeek(p, at(6 * 7 + 1))).toEqual({ week: 7, overdue: false });
  expect(currentWeek(p, at(13 * 7 + 6))).toEqual({ week: 14, overdue: false });
  expect(currentWeek(p, at(14 * 7 + 1))).toEqual({ week: 14, overdue: true });
});

test("week 1 with nothing done is on track", () => {
  const s = scheduleStatus(make(), at(1));
  expect(s).toMatchObject({ currentWeek: 1, totalWeeks: 14, weeksLeft: 14, actualDone: 0, status: "on_track" });
});

test("acceptance: week 7 of 14 with 3 of 12 done is behind", () => {
  const s = scheduleStatus(make({ done: ["r-0-0", "r-0-1", "r-0-2", "l-0-0"] }), at(6 * 7 + 3));
  expect(s.currentWeek).toBe(7);
  expect(s.weeksLeft).toBe(8);
  expect(s.actualDone).toBe(3); // learning task not counted
  expect(s.expectedDone).toBe(6); // phase 1 (3) + phase 2 prorated 3.43/4 of 3 = 5.57
  expect(s.behindBy).toBe(3);
  expect(s.status).toBe("behind");
});

test("far behind, ahead and overdue", () => {
  expect(scheduleStatus(make(), at(10 * 7)).status).toBe("far_behind");
  const allPhase1And2 = ["r-0-0", "r-0-1", "r-0-2", "r-1-0", "r-1-1", "r-1-2"];
  expect(scheduleStatus(make({ done: allPhase1And2 }), at(2 * 7)).status).toBe("ahead");
  const over = scheduleStatus(make(), at(20 * 7));
  expect(over).toMatchObject({ overdue: true, weeksLeft: 0, expectedDone: 12, behindBy: 12 });
});

test("2-week and 52-week projects", () => {
  const short = make({ weeks: ["1", "2", "", ""], duration: 2 });
  expect(phaseWeekRanges(short).every((r) => r.to <= 2)).toBe(true);
  expect(scheduleStatus(short, at(8)).currentWeek).toBe(2);

  const long = make({ weeks: ["1-13", "14-26", "27-39", "40-52"], duration: 52 });
  const s = scheduleStatus(long, at(26 * 7));
  expect(s).toMatchObject({ currentWeek: 27, totalWeeks: 52, weeksLeft: 26 });
  expect(s.expectedDone).toBe(6);
});

test("replan payload: only unfinished tasks and no profile", () => {
  const p = { ...make({ done: ["r-0-0"] }), title: "Crop", language: "hindi", profile: { full_name: "Asha" } };
  const body = buildReplanPayload(p, { apiKey: "k", note: " exams ", now: at(6 * 7) });
  expect(body.current_week).toBe(7);
  expect(body.done_tasks).toEqual(["Task 0.0"]);
  expect(body.remaining_phases[0].tasks.map((t) => t.id)).toEqual(["r-0-1", "r-0-2"]);
  expect(body.student_note).toBe("exams");
  expect(JSON.stringify(body)).not.toMatch(/Asha/);
});

test("replanTaskKind", () => {
  const p = make();
  expect(replanTaskKind(p, { keep_id: null, text: "x" })).toBe("new");
  expect(replanTaskKind(p, { keep_id: "r-1-0", text: "Task 1.0" })).toBe("kept");
  expect(replanTaskKind(p, { keep_id: "r-1-0", text: "Simpler 1.0" })).toBe("changed");
});
