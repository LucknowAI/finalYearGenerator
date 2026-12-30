import {
  buildProgress, createProject, deleteProject, getProject, isBuildUnlocked,
  learningProgress, listProjects, toggleTask, updateProject,
} from "./projects";

export const SAMPLE_PLAN = {
  summary: "Build a crop disease detector.",
  skill_gap: [
    { skill: "Python", status: "have", why: "", learning_tasks: [] },
    {
      skill: "PyTorch", status: "new", why: "Train the model",
      learning_tasks: [
        { task: "Train an MNIST classifier", resource_type: "video", search_query: "pytorch mnist" },
        { task: "Fine-tune ResNet", resource_type: "docs", search_query: "pytorch transfer learning" },
      ],
    },
  ],
  architecture: {
    overview: "Images go to a CNN.", tech_stack: { frontend: ["React"], backend: ["FastAPI"] },
    components: [{ name: "Model service", responsibility: "Predicts", tech: ["PyTorch"] }],
    data_flow: ["Upload", "Predict"], folder_structure: "app/", datasets: ["PlantVillage"],
  },
  roadmap: [
    { weeks: "1-2", title: "Setup", goal: "Ready", tasks: ["Install tools", "Collect data"], deliverable: "Repo" },
    { weeks: "3-14", title: "Build", goal: "", tasks: ["Train model"], deliverable: "" },
  ],
};

beforeEach(() => window.localStorage.clear());

test("create assigns ids to every task and starts in the learn stage", () => {
  const p = createProject({ title: "Crop Doctor", ideaMarkdown: "# x", sourceResultId: "r1", plan: SAMPLE_PLAN });
  expect(p.stage).toBe("learn");
  expect(p.plan.skill_gap[1].learning_tasks.map((t) => t.id)).toEqual(["l-1-0", "l-1-1"]);
  expect(p.plan.roadmap[0].tasks[0]).toEqual({ id: "r-0-0", text: "Install tools" });
  expect(getProject(p.id).title).toBe("Crop Doctor");
  expect(JSON.stringify(listProjects())).not.toMatch(/api_key|"key"/);
});

test("learning progress unlocks the build stage", () => {
  const p = createProject({ title: "A", plan: SAMPLE_PLAN });
  expect(isBuildUnlocked(p)).toBe(false);
  toggleTask(p.id, "l-1-0");
  expect(learningProgress(getProject(p.id))).toEqual({ completed: 1, total: 2, percent: 50 });
  const done = toggleTask(p.id, "l-1-1");
  expect(isBuildUnlocked(done)).toBe(true);
  // un-ticking works too
  expect(learningProgress(toggleTask(p.id, "l-1-1")).completed).toBe(1);
});

test("skipping learning also unlocks build", () => {
  const p = createProject({ title: "A", plan: SAMPLE_PLAN });
  expect(isBuildUnlocked(updateProject(p.id, { skippedLearning: true }))).toBe(true);
});

test("build progress and delete", () => {
  const p = createProject({ title: "A", plan: SAMPLE_PLAN });
  toggleTask(p.id, "r-0-0");
  expect(buildProgress(getProject(p.id))).toEqual({ completed: 1, total: 3, percent: 33 });
  deleteProject(p.id);
  expect(getProject(p.id)).toBeNull();
});

// ---------------------------------------------------------------- GitHub
import { normalizeRepoUrl, pushedProgress, togglePushed, unpushedDoneCount } from "./projects";

test("tasks can be marked as pushed to GitHub, separately from done", () => {
  const p = createProject({ title: "X", plan: SAMPLE_PLAN });
  const [first, second] = p.plan.roadmap.flatMap((ph) => ph.tasks).map((t) => t.id);
  toggleTask(p.id, first);
  toggleTask(p.id, second);
  expect(unpushedDoneCount(getProject(p.id))).toBe(2);

  togglePushed(p.id, first);
  const updated = getProject(p.id);
  expect(updated.pushed).toEqual({ [first]: true });
  expect(pushedProgress(updated).completed).toBe(1);
  expect(unpushedDoneCount(updated)).toBe(1);

  togglePushed(p.id, first);
  expect(getProject(p.id).pushed).toEqual({});
});

test("old projects without pushed data still work", () => {
  const p = createProject({ title: "X", plan: SAMPLE_PLAN });
  const old = updateProject(p.id, { pushed: undefined });
  expect(pushedProgress(old).completed).toBe(0);
  expect(unpushedDoneCount(old)).toBe(0);
});

test.each([
  ["https://github.com/avi/crop-doctor", "https://github.com/avi/crop-doctor"],
  ["github.com/avi/crop-doctor.git", "https://github.com/avi/crop-doctor"],
  ["http://www.github.com/avi/crop-doctor/", "https://github.com/avi/crop-doctor"],
  ["", ""],
  ["https://gitlab.com/avi/crop", null],
  ["https://github.com/avi", null],
  ["javascript:alert(1)", null],
])("normalizeRepoUrl(%p)", (input, expected) => {
  expect(normalizeRepoUrl(input)).toBe(expected);
});

import { exportProjects, importProjects, MAX_PROJECTS } from "./projects";

test("export then import restores progress on a fresh browser", () => {
  const p = createProject({ title: "Crop", plan: SAMPLE_PLAN });
  toggleTask(p.id, "l-1-0");
  togglePushed(p.id, "r-0-0");
  updateProject(p.id, { repoUrl: "https://github.com/me/crop" });
  const backup = exportProjects();

  window.localStorage.clear();
  expect(importProjects(backup)).toEqual({ ok: true, imported: 1, replaced: 0 });
  const restored = getProject(p.id);
  expect(restored.done).toEqual({ "l-1-0": true });
  expect(restored.pushed).toEqual({ "r-0-0": true });
  expect(restored.repoUrl).toBe("https://github.com/me/crop");

  // importing again replaces by id instead of duplicating
  expect(importProjects(backup)).toEqual({ ok: true, imported: 1, replaced: 1 });
  expect(listProjects()).toHaveLength(1);
});

test("import rejects bad files without touching saved projects", () => {
  createProject({ title: "Keep me", plan: SAMPLE_PLAN });
  expect(importProjects("not json").ok).toBe(false);
  expect(importProjects(JSON.stringify({ projects: [] })).error).toMatch(/not a project backup/);
  expect(importProjects(JSON.stringify({ format: "fyg.projects", version: 99, projects: [] })).error).toMatch(/newer version/);
  expect(importProjects(JSON.stringify({ format: "fyg.projects", version: 1, projects: [{ id: "x" }] })).error).toMatch(/No projects/);
  expect(listProjects().map((p) => p.title)).toEqual(["Keep me"]);
});

test("import drops unsafe links and refuses to go over the project limit", () => {
  const evil = { id: "e", title: "E", plan: SAMPLE_PLAN, repoUrl: "javascript:alert(1)", done: { a: true, b: "yes" } };
  importProjects(JSON.stringify({ format: "fyg.projects", version: 1, projects: [evil] }));
  expect(getProject("e").repoUrl).toBe("");
  expect(getProject("e").done).toEqual({ a: true });

  const many = Array.from({ length: MAX_PROJECTS }, (_, i) => ({ id: `n${i}`, plan: SAMPLE_PLAN }));
  const r = importProjects(JSON.stringify({ format: "fyg.projects", version: 1, projects: many }));
  expect(r.ok).toBe(false);
  expect(r.error).toMatch(/Delete 1/);
  expect(listProjects()).toHaveLength(1);
});

import { applyReplan, getChat, mergeReplan, newTaskId, saveChat, undoReplan, withTaskIds } from "./projects";

test("withTaskIds keeps existing ids; new plans still get positional ids", () => {
  const once = withTaskIds(SAMPLE_PLAN);
  expect(once.roadmap[0].tasks[0].id).toBe("r-0-0");
  const moved = { ...once, roadmap: [...once.roadmap].reverse() };
  expect(withTaskIds(moved).roadmap.flatMap((ph) => ph.tasks.map((t) => t.id))).toEqual(
    moved.roadmap.flatMap((ph) => ph.tasks.map((t) => t.id))
  );
  expect(withTaskIds(once)).toEqual(once);
});

test("newTaskId is unique within the project", () => {
  const p = createProject({ title: "X", plan: SAMPLE_PLAN });
  const a = newTaskId(p);
  const b = newTaskId(p);
  expect(a).toMatch(/^r-x-/);
  expect(a).not.toBe(b);
});

test("ticking records doneAt; unticking removes it", () => {
  const p = createProject({ title: "X", plan: SAMPLE_PLAN });
  expect(p.startedAt).toBe(p.createdAt);
  const ticked = toggleTask(p.id, "r-0-0");
  expect(Date.parse(ticked.doneAt["r-0-0"])).not.toBeNaN();
  expect(toggleTask(p.id, "r-0-0").doneAt).toEqual({});
});

test("re-plan keeps done work, ids, pushed marks and chats; undo restores", () => {
  const p = createProject({ title: "X", plan: SAMPLE_PLAN });
  toggleTask(p.id, "r-0-0");
  togglePushed(p.id, "r-0-0");
  togglePushed(p.id, "r-0-1");
  saveChat(p.id, "r-0-1", [{ role: "user", content: "how?" }]);
  const before = getProject(p.id);

  const replan = {
    summary: "s",
    phases: [{ weeks: "7-14", title: "Rest", goal: "", tasks: [
      { keep_id: "r-0-1", text: "Simpler collect", how: [], changes: [], done_when: "" },
      { keep_id: null, text: "Brand new", how: [], changes: [], done_when: "" },
    ] }],
    dropped: [],
  };
  const merged = mergeReplan(before, replan);
  expect(merged[0].tasks.map((t) => t.id)).toEqual(["r-0-0"]); // only done tasks of old phases
  expect(merged[1].tasks[0].id).toBe("r-0-1");
  expect(merged[1].tasks[1].id).toMatch(/^r-x-/);

  const after = applyReplan(p.id, replan);
  expect(after.planHistory).toHaveLength(1);
  expect(buildProgress(after)).toEqual({ completed: 1, total: 3, percent: 33 });
  expect(after.pushed["r-0-1"]).toBe(true);
  expect(getChat(after, "r-0-1")).toHaveLength(1);

  const undone = undoReplan(p.id);
  expect(undone.plan.roadmap).toEqual(before.plan.roadmap);
  expect(undone.planHistory).toEqual([]);
});

test("export/import keeps doneAt, startedAt, planHistory and re-plan ids", () => {
  const p = createProject({ title: "X", plan: SAMPLE_PLAN });
  toggleTask(p.id, "r-0-0");
  updateProject(p.id, { startedAt: "2026-01-05T00:00:00.000Z" });
  applyReplan(p.id, { phases: [{ weeks: "2", title: "New", tasks: [{ keep_id: null, text: "Fresh" }] }] });
  const before = getProject(p.id);
  const backup = exportProjects();
  window.localStorage.clear();
  importProjects(backup);
  const after = getProject(p.id);
  expect(after.startedAt).toBe("2026-01-05T00:00:00.000Z");
  expect(after.doneAt).toEqual(before.doneAt);
  expect(after.planHistory).toHaveLength(1);
  expect(after.plan.roadmap.flatMap((ph) => ph.tasks.map((t) => t.id))).toEqual(
    before.plan.roadmap.flatMap((ph) => ph.tasks.map((t) => t.id))
  );
});

test("import drops bad doneAt and planHistory entries", () => {
  const p = { id: "z", plan: SAMPLE_PLAN, done: { a: true }, doneAt: { a: "2026-01-01", b: "2026-01-01", c: "nope" },
    planHistory: [{ savedAt: "x", roadmap: [] }, ...Array.from({ length: 5 }, () => ({ savedAt: "2026-01-01", roadmap: [{ title: "t", tasks: [{ id: "r", text: "t" }] }] }))] };
  importProjects(JSON.stringify({ format: "fyg.projects", version: 1, projects: [p] }));
  expect(getProject("z").doneAt).toEqual({ a: "2026-01-01" });
  expect(getProject("z").planHistory).toHaveLength(3);
});

test("useCases are sanitized on import", () => {
  const p = { id: "u", plan: SAMPLE_PLAN, useCases: {
    actors: [{ id: "a1", name: "Farmer" }, { id: "evil", name: "X" }, { id: "a2", name: "FARMER" }],
    use_cases: [{ id: "u1", name: "Upload http://x.y image" }, { id: "u2", name: 5 }],
    links: [{ actor: "a9", use_case: "u1" }],
  } };
  importProjects(JSON.stringify({ format: "fyg.projects", version: 1, projects: [p, { ...p, id: "v", useCases: { actors: [], use_cases: [] } }] }));
  const uc = getProject("u").useCases;
  expect(uc.actors.map((a) => a.id)).toEqual(["a1"]);
  expect(uc.use_cases).toEqual([{ id: "u1", name: "Upload image" }]);
  expect(uc.links).toEqual([{ actor: "a1", use_case: "u1" }]);
  expect(getProject("v").useCases).toBeNull();
});

import { confirmMatch, dismissMatch, saveRepoActivity, setRepoUrl } from "./projects";
import { findTaggedTasks } from "./github";

test("tagged commits mark tasks pushed with evidence, without touching done", () => {
  const p = createProject({ title: "X", plan: SAMPLE_PLAN });
  const after = saveRepoActivity(p.id, { repo: "a/b", fetchedAt: "2026-01-10T00:00:00Z",
    commits: [{ sha: "1a2b3c4", message: "#T1-1 install", date: "2026-01-09", url: "https://github.com/a/b/commit/1a2b3c4" }] }, findTaggedTasks);
  expect(after.pushed["r-0-0"]).toBe(true);
  expect(after.pushEvidence["r-0-0"]).toEqual({ sha: "1a2b3c4", url: "https://github.com/a/b/commit/1a2b3c4", source: "tag" });
  expect(after.done).toEqual({});

  const unticked = togglePushed(p.id, "r-0-0");
  expect(unticked.pushEvidence).toEqual({});

  const linked = confirmMatch(p.id, "r-0-1", { sha: "9f9f9f9", url: "https://github.com/a/b/commit/9" });
  expect(linked.pushEvidence["r-0-1"].source).toBe("confirmed");
  expect(dismissMatch(p.id, "r-0-1", "abc").dismissedMatches).toEqual({ "r-0-1": ["abc"] });
});

test("changing the repo clears the cache; import drops cache and unsafe evidence", () => {
  const p = createProject({ title: "X", plan: SAMPLE_PLAN });
  updateProject(p.id, { repoUrl: "https://github.com/a/b", githubCache: { repo: "a/b", fetchedAt: "2026-01-01", commits: [] } });
  expect(setRepoUrl(p.id, "https://github.com/a/b").githubCache).not.toBeNull();
  expect(setRepoUrl(p.id, "https://github.com/a/c").githubCache).toBeNull();

  const bad = { id: "g", plan: SAMPLE_PLAN, githubCache: { repo: "a/b", commits: [] },
    pushEvidence: { "r-0-0": { sha: "abc1234", url: "javascript:alert(1)" }, "r-0-1": { sha: "abc1234", url: "https://github.com/a/b/commit/1" }, ghost: { sha: "abc1234", url: "https://github.com/x" } } };
  importProjects(JSON.stringify({ format: "fyg.projects", version: 1, projects: [bad] }));
  const g = getProject("g");
  expect(g.githubCache).toBeUndefined();
  expect(Object.keys(g.pushEvidence)).toEqual(["r-0-1"]);
});

import { MAX_REPORTS, saveReport } from "./projects";

test("logbook keeps 20 reports; import sanitizes reports and reportInfo", () => {
  const p = createProject({ title: "X", plan: SAMPLE_PLAN });
  for (let i = 0; i < 25; i += 1) saveReport(p.id, { from: "2026-01-01T00:00:00Z", to: "2026-01-08T00:00:00Z", text: `r${i}` });
  expect(getProject(p.id).reports).toHaveLength(MAX_REPORTS);
  expect(getProject(p.id).reports[19].text).toBe("r24");

  const bad = { id: "q", plan: SAMPLE_PLAN, reportInfo: { studentNames: "Asha", evil: "x", college: 5 },
    reports: [{ id: "a", createdAt: "2026-01-01", from: "2026-01-01", to: "bad", text: "t" },
      { id: "b", createdAt: "2026-01-01", from: "2026-01-01", to: "2026-01-08", text: "ok", view: { v: 9 } }] };
  importProjects(JSON.stringify({ format: "fyg.projects", version: 1, projects: [bad] }));
  const q = getProject("q");
  expect(q.reportInfo).toEqual({ studentNames: "Asha" });
  expect(q.reports).toHaveLength(1);
  expect(q.reports[0].view).toBeUndefined();
});

test("novelty is sanitized on import", () => {
  const p = { id: "n", plan: SAMPLE_PLAN, novelty: { checkedAt: "2026-01-01", queries: ["q"],
    sources: [{ id: "S1", title: "Ok", url: "https://arxiv.org/abs/1" }, { id: "S2", title: "Bad", url: "javascript:alert(1)" }],
    analysis: { novelty_score: 3, verdict: "v", closest: [{ ref: "S2", overlap: "x" }], differentiators: [], literature_table: [] } } };
  importProjects(JSON.stringify({ format: "fyg.projects", version: 1, projects: [p] }));
  const n = getProject("n").novelty;
  expect(n.sources.map((s) => s.id)).toEqual(["S1"]);
  expect(n.analysis.closest).toEqual([]);
});

// ---------------------------------------------------------------- team projects
import { detachTeam, getTeamCopy, saveTeamCopy } from "./projects";

const TEAM_ID = "11111111-2222-4333-8444-555555555555";
const teamProject = (extra = {}) => ({
  id: "team-x", title: "Team crop", plan: withTaskIds(SAMPLE_PLAN), startedAt: "2026-01-05T00:00:00Z", durationWeeks: 8,
  done: { "r-0-1": true }, doneAt: { "r-0-1": "2026-01-06T00:00:00Z" }, pushed: { "r-0-1": true },
  pushEvidence: { "r-0-1": { sha: "abcdef0", url: "https://github.com/a/b/commit/abcdef0", source: "tag" } },
  repoUrl: "https://github.com/a/b", githubCache: null, ...extra,
});

test("teamId starts empty, survives a backup, and only a uuid is imported", () => {
  const p = createProject({ title: "X", plan: SAMPLE_PLAN });
  expect(p.teamId).toBeNull();
  updateProject(p.id, { teamId: TEAM_ID });
  const backup = exportProjects();
  window.localStorage.clear();
  importProjects(backup);
  expect(getProject(p.id).teamId).toBe(TEAM_ID);
  importProjects(backup.replace(TEAM_ID, "../../evil"));
  expect(getProject(p.id).teamId).toBeNull();
});

test("saveTeamCopy updates the shared part and keeps what is personal", () => {
  const p = createProject({ title: "Mine", plan: SAMPLE_PLAN, ideaMarkdown: "idea" });
  toggleTask(p.id, "l-1-0");
  toggleTask(p.id, "r-0-0"); // the team says this one is not done
  saveChat(p.id, "project", [{ role: "user", content: "hi" }]);
  updateProject(p.id, { teamId: TEAM_ID, reports: [{ id: "r" }], vivas: [{ id: "v" }] });
  const copy = saveTeamCopy(TEAM_ID, teamProject());
  expect(copy).toEqual(getProject(p.id));
  expect(copy).toMatchObject({
    id: p.id, title: "Team crop", ideaMarkdown: "idea", durationWeeks: 8, startedAt: "2026-01-05T00:00:00Z",
    pushed: { "r-0-1": true }, reports: [{ id: "r" }], vivas: [{ id: "v" }], chats: { project: [{ role: "user", content: "hi" }] },
  });
  expect(copy.done).toEqual({ "l-1-0": true, "r-0-1": true });
  expect(Object.keys(copy.doneAt).sort()).toEqual(["l-1-0", "r-0-1"]);
  expect(listProjects()).toHaveLength(1);
});

test("saveTeamCopy keeps marks made by hand, and drops a commit the team unlinked", () => {
  const p = createProject({ title: "Mine", plan: SAMPLE_PLAN });
  updateProject(p.id, { teamId: TEAM_ID, pushed: { "r-0-0": true, "r-0-1": true }, pushEvidence: teamProject().pushEvidence });
  const copy = saveTeamCopy(TEAM_ID, teamProject({ pushed: {}, pushEvidence: {} }));
  expect(copy).toMatchObject({ pushed: { "r-0-0": true }, pushEvidence: {} });
  expect(copy.pushed["r-0-1"]).toBeUndefined();
});

test("saveTeamCopy keeps fetched commits unless the repo changed", () => {
  const cache = { repo: "a/b", fetchedAt: "2026-01-06T00:00:00Z", commits: [] };
  saveTeamCopy(TEAM_ID, teamProject({ githubCache: cache }));
  expect(saveTeamCopy(TEAM_ID, teamProject()).githubCache).toEqual(cache);
  expect(saveTeamCopy(TEAM_ID, teamProject({ repoUrl: "https://github.com/a/c" })).githubCache).toBeNull();
});

test("saveTeamCopy adds a copy when there is room, and never drops a project", () => {
  const first = saveTeamCopy(TEAM_ID, teamProject());
  expect(first).toMatchObject({ teamId: TEAM_ID, title: "Team crop", stage: "learn", chats: {} });
  expect(getTeamCopy(TEAM_ID)).toEqual(first);
  expect(getTeamCopy(null)).toBeNull();

  window.localStorage.clear();
  for (let i = 0; i < MAX_PROJECTS; i += 1) createProject({ title: `P${i}`, plan: SAMPLE_PLAN });
  const before = window.localStorage.getItem("fyg.projects");
  expect(saveTeamCopy(TEAM_ID, teamProject())).toBeNull();
  expect(window.localStorage.getItem("fyg.projects")).toBe(before);
});

test("saveTeamCopy drops nothing when the browser storage is full", () => {
  createProject({ title: "Keep me", plan: SAMPLE_PLAN });
  const spy = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
  expect(saveTeamCopy(TEAM_ID, teamProject())).toBeNull();
  spy.mockRestore();
  expect(listProjects().map((p) => p.title)).toEqual(["Keep me"]);
});

test("detachTeam turns the copy into a normal project", () => {
  const copy = saveTeamCopy(TEAM_ID, teamProject());
  expect(detachTeam(copy.id).teamId).toBeNull();
  expect(getTeamCopy(TEAM_ID)).toBeNull();
  expect(getProject(copy.id).done).toEqual({ "r-0-1": true });
});

test("presentation answers survive a backup, and nothing else gets in with them", () => {
  window.localStorage.clear();
  const answered = createProject({ title: "Crop", plan: SAMPLE_PLAN });
  const fresh = createProject({ title: "New", plan: SAMPLE_PLAN });
  updateProject(answered.id, { presentation: { why: "x".repeat(700), features: "", session: 5, extra: "no" } });
  const backup = exportProjects();
  window.localStorage.clear();
  importProjects(backup);
  // an answer the student cleared stays cleared
  expect(getProject(answered.id).presentation).toEqual({ why: "x".repeat(600), features: "" });
  expect(getProject(fresh.id).presentation).toBeNull();
});
