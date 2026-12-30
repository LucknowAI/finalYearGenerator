// "Started" projects: the chosen idea, its plan, and the student's progress.
// Saved in this browser only. The API key is never saved.
import { cleanVivas, MAX_VIVAS } from "./viva";
import { validateCompact } from "./shareLink";
import { cleanNovelty } from "./novelty";
import { cleanCareerKit } from "./career";
import { removeShots } from "./screenshots";

const PROJECTS_KEY = "fyg.projects";
const DEFAULT_WEEKS = 14;
export const MAX_CHAT_MESSAGES = 30; // per thread, oldest are dropped
export const MAX_PROJECTS = 10;

const read = () => {
  try {
    const list = JSON.parse(window.localStorage.getItem(PROJECTS_KEY));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

const write = (list) => {
  try {
    window.localStorage.setItem(PROJECTS_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
};

const hasId = (task) => task && typeof task.id === "string" && task.id !== "";

/**
 * Give every checklist item an id so progress (done, pushed, chats) can be
 * stored by id. An existing id is kept, so a re-planned roadmap keeps its
 * ticks; only tasks without one get a positional id (l-s-t / r-p-t).
 */
export const withTaskIds = (plan) => ({
  ...plan,
  skill_gap: (plan.skill_gap || []).map((skill, s) => ({
    ...skill,
    learning_tasks: (skill.learning_tasks || []).map((task, t) => (hasId(task) ? task : { ...task, id: `l-${s}-${t}` })),
  })),
  roadmap: (plan.roadmap || []).map((phase, p) => ({
    ...phase,
    tasks: (phase.tasks || []).map((task, t) => {
      if (typeof task === "string") return { id: `r-${p}-${t}`, text: task };
      return hasId(task) ? task : { ...task, id: `r-${p}-${t}` };
    }),
  })),
});

let idCounter = 0;
/** An id for a task created after the plan (e.g. by a re-plan), unique within the project. */
export const newTaskId = (project) => {
  const taken = new Set([...roadmapTaskIds(project), ...learningTaskIds(project)]);
  let id;
  do {
    idCounter += 1;
    id = `r-x-${Date.now().toString(36)}-${idCounter}`;
  } while (taken.has(id));
  return id;
};

/** When the student started (or plans to start) the project. */
export const projectStart = (project) => project.startedAt || project.createdAt;

export const listProjects = () => read();
export const getProject = (id) => read().find((p) => p.id === id) || null;

const newProject = ({ title, ideaMarkdown, sourceResultId, plan, model, durationWeeks, language }) => {
  const createdAt = new Date().toISOString();
  return {
    id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt,
    startedAt: createdAt, // the student can move it (e.g. to the semester start)
    title: title || "My project",
    ideaMarkdown: ideaMarkdown || "",
    sourceResultId: sourceResultId || null,
    model: model || "",
    durationWeeks: durationWeeks || DEFAULT_WEEKS,
    language: language || "english",
    plan: withTaskIds(plan),
    done: {},            // { taskId: true }
    doneAt: {},          // { taskId: ISO date } - when it was ticked (unknown for old projects)
    stage: "learn",      // "learn" -> "build"
    skippedLearning: false,
    chats: {},           // { threadId: [{ role, content }] } - mentor chatbot
    pushed: {},          // { taskId: true } - the student pushed this task to GitHub
    repoUrl: "",         // the student's GitHub repository, optional
    planHistory: [],     // [{ savedAt, roadmap }] - roadmaps before a re-plan, newest last
    vivas: [],           // practice viva sessions, newest last (see viva.js)
    useCases: null,      // { createdAt, actors, use_cases, links } for the use-case diagram
    githubCache: null,   // { repo, fetchedAt, commits } - refetchable, dropped on import
    pushEvidence: {},    // { taskId: { sha, url, source: "tag" | "confirmed" } }
    dismissedMatches: {}, // { taskId: [sha] } - suggestions the student rejected
    reportInfo: {},      // header of the weekly report: names, roll numbers, guide... (never sent to the AI)
    reports: [],         // logbook: [{ id, createdAt, from, to, text, aiSummary }], newest last
    novelty: null,       // { checkedAt, queries, sources, sourcesUnavailable, analysis, message }
    careerKit: null,     // { createdAt, taskIds, bullets, post, questions } from completed tasks (see career.js)
    presentation: null,  // answers for the final PPT (see presentation.js)
    teamId: null,        // the shared team this project belongs to (see team.js)
  };
};

export const createProject = (fields) => {
  const project = newProject(fields);
  const list = [project, ...read()].slice(0, MAX_PROJECTS);
  let saved = write(list);
  while (!saved && list.length > 1) {
    list.pop();
    saved = write(list);
  }
  return project;
};

export const updateProject = (id, changes) => {
  const list = read();
  const index = list.findIndex((p) => p.id === id);
  if (index === -1) return null;
  const updated = { ...list[index], ...changes, updatedAt: new Date().toISOString() };
  list[index] = updated;
  write(list);
  return updated;
};

export const toggleTask = (id, taskId) => {
  const project = getProject(id);
  if (!project) return null;
  const done = { ...project.done };
  const doneAt = { ...(project.doneAt || {}) };
  if (done[taskId]) {
    delete done[taskId];
    delete doneAt[taskId];
  } else {
    done[taskId] = true;
    doneAt[taskId] = new Date().toISOString();
  }
  return updateProject(id, { done, doneAt });
};

/** "I already know these": tick every learning task and open the build stage.
 *  No doneAt for them: they were known before, not finished now, so the weekly report leaves them out. */
export const skipLearning = (id) => {
  const project = getProject(id);
  if (!project) return null;
  const done = { ...project.done };
  learningTaskIds(project).forEach((taskId) => { done[taskId] = true; });
  return updateProject(id, { done, skippedLearning: true, stage: "build" });
};

/** Weeks the project was planned for (older projects were always 14). */
export const projectWeeks = (project) => (project && project.durationWeeks) || DEFAULT_WEEKS;

export const getChat = (project, threadId) => ((project && project.chats) || {})[threadId] || [];

/** Save one chat thread (the general project chat or one task's chat). */
export const saveChat = (id, threadId, messages) => {
  const project = getProject(id);
  if (!project) return null;
  const chats = { ...(project.chats || {}), [threadId]: messages.slice(-MAX_CHAT_MESSAGES) };
  return updateProject(id, { chats });
};

// ---- GitHub ----
const GITHUB_REPO = /^https:\/\/github\.com\/[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}\/?$/;

/** Accepts "https://github.com/owner/repo" (also without https:// or with .git). */
export const normalizeRepoUrl = (value) => {
  let url = String(value || "").trim().replace(/\.git$/, "");
  if (!url) return "";
  if (/^(www\.)?github\.com\//i.test(url)) url = `https://${url.replace(/^www\./i, "")}`;
  url = url.replace(/^http:\/\//i, "https://").replace(/^https:\/\/www\.github\.com\//i, "https://github.com/");
  return GITHUB_REPO.test(url) ? url.replace(/\/$/, "") : null; // null = not a repo link
};

export const togglePushed = (id, taskId) => {
  const project = getProject(id);
  if (!project) return null;
  const pushed = { ...(project.pushed || {}) };
  const pushEvidence = { ...(project.pushEvidence || {}) };
  if (pushed[taskId]) {
    delete pushed[taskId];
    delete pushEvidence[taskId]; // unticking by hand also drops the commit link
  } else pushed[taskId] = true;
  return updateProject(id, { pushed, pushEvidence });
};

/** Change the repo link; the commit cache belongs to the old repo, so it is cleared. */
export const setRepoUrl = (id, repoUrl) => {
  const project = getProject(id);
  if (!project) return null;
  return updateProject(id, repoUrl === project.repoUrl ? { repoUrl } : { repoUrl, githubCache: null });
};

const MAX_CACHED_COMMITS = 300;
const MAX_DISMISSED = 20;

/**
 * Store fetched commits, and link every task whose tag (#T3-2) is in a commit
 * message as pushed, with that commit as evidence. Never changes `done`.
 */
export const saveRepoActivity = (id, { repo, fetchedAt, commits }, findTaggedTasks) => {
  const project = getProject(id);
  if (!project) return null;
  const pushed = { ...(project.pushed || {}) };
  const pushEvidence = { ...(project.pushEvidence || {}) };
  // oldest first, so a task keeps the first commit that tagged it
  [...commits].reverse().forEach((c) => {
    findTaggedTasks(c.message, project).forEach((taskId) => {
      if (pushEvidence[taskId] || !c.url) return;
      pushed[taskId] = true;
      pushEvidence[taskId] = { sha: c.sha, url: c.url, source: "tag" };
    });
  });
  return updateProject(id, {
    githubCache: { repo, fetchedAt, commits: commits.slice(0, MAX_CACHED_COMMITS) },
    pushed,
    pushEvidence,
  });
};

/** The student confirmed a suggested commit for a task. */
export const confirmMatch = (id, taskId, commit) => {
  const project = getProject(id);
  if (!project || !commit.url) return project;
  return updateProject(id, {
    pushed: { ...(project.pushed || {}), [taskId]: true },
    pushEvidence: { ...(project.pushEvidence || {}), [taskId]: { sha: commit.sha, url: commit.url, source: "confirmed" } },
  });
};

/** "Not this": never suggest this commit for this task again. */
export const dismissMatch = (id, taskId, sha) => {
  const project = getProject(id);
  if (!project) return null;
  const dismissed = { ...(project.dismissedMatches || {}) };
  dismissed[taskId] = [...(dismissed[taskId] || []), sha].slice(-MAX_DISMISSED);
  return updateProject(id, { dismissedMatches: dismissed });
};

export const pushedProgress = (project) => progress(roadmapTaskIds(project), project.pushed || {});

/** Tasks marked done that are not on GitHub yet. */
/** Done tasks with neither a "pushed" mark nor commit evidence. */
export const unpushedDoneTasks = (project) =>
  (project.plan.roadmap || [])
    .flatMap((ph) => ph.tasks)
    .filter((t) => project.done[t.id] && !(project.pushed || {})[t.id] && !(project.pushEvidence || {})[t.id]);

export const unpushedDoneCount = (project) => unpushedDoneTasks(project).length;

/** Insert or replace a viva session (by id), keeping the newest MAX_VIVAS. */
export const saveViva = (id, session) => {
  const project = getProject(id);
  if (!project) return null;
  const others = (project.vivas || []).filter((v) => v.id !== session.id);
  return updateProject(id, { vivas: [...others, session].slice(-MAX_VIVAS) });
};

/** Add a weekly report to the logbook, keeping the newest MAX_REPORTS. */
export const saveReport = (id, entry) => {
  const project = getProject(id);
  if (!project) return null;
  const report = { id: `rep-${Date.now().toString(36)}`, createdAt: new Date().toISOString(), aiSummary: "", ...entry };
  return updateProject(id, { reports: [...(project.reports || []), report].slice(-MAX_REPORTS) });
};

// ---- re-plan ----
const MAX_HISTORY = 3;

/**
 * The roadmap after a re-plan (pure):
 * 1. old phases that have done tasks stay, with only their done tasks;
 * 2. the new phases follow;
 * kept tasks reuse their old id (so pushed marks and chats stay attached),
 * new tasks get a fresh id.
 */
export const mergeReplan = (project, replan) => {
  const done = project.done || {};
  const finished = (project.plan.roadmap || [])
    .map((ph) => ({ ...ph, tasks: ph.tasks.filter((t) => done[t.id]) }))
    .filter((ph) => ph.tasks.length > 0);
  const added = replan.phases.map((ph) => ({
    weeks: ph.weeks || "",
    title: ph.title,
    goal: ph.goal || "",
    deliverable: ph.deliverable || "",
    tasks: ph.tasks.map(({ keep_id: keepId, ...task }) => ({
      ...task,
      id: keepId || newTaskId(project),
    })),
  }));
  return [...finished, ...added];
};

/** Apply a re-plan, saving the old roadmap so it can be undone. */
export const applyReplan = (id, replan) => {
  const project = getProject(id);
  if (!project) return null;
  const planHistory = [...(project.planHistory || []), { savedAt: new Date().toISOString(), roadmap: project.plan.roadmap }].slice(-MAX_HISTORY);
  return updateProject(id, { plan: { ...project.plan, roadmap: mergeReplan(project, replan) }, planHistory });
};

/** Put back the roadmap from before the latest re-plan. */
export const undoReplan = (id) => {
  const project = getProject(id);
  if (!project || !(project.planHistory || []).length) return project;
  const history = project.planHistory.slice(0, -1);
  const { roadmap } = project.planHistory[project.planHistory.length - 1];
  return updateProject(id, { plan: { ...project.plan, roadmap }, planHistory: history });
};

// ---- team projects ----
/** This browser's copy of a team project, or null. */
export const getTeamCopy = (teamId) => (teamId && read().find((p) => p.teamId === teamId)) || null;

/**
 * Save the shared part of a team project (see toProject in team.js) here.
 * Learning ticks, "Pushed" marks made by hand, chats, vivas and reports are
 * personal and stay as they are.
 * Returns the copy, or null if there is no room: another project is never dropped.
 */
export const saveTeamCopy = (teamId, teamProject) => {
  const list = read();
  const index = list.findIndex((p) => p.teamId === teamId);
  if (index === -1 && list.length >= MAX_PROJECTS) return null;
  const old = index === -1 ? newProject(teamProject) : list[index];
  const plan = withTaskIds(teamProject.plan);
  const learning = new Set(learningTaskIds({ plan }));
  const personal = (map) => Object.fromEntries(Object.entries(map || {}).filter(([taskId]) => learning.has(taskId)));
  const markedByHand = Object.fromEntries(Object.entries(old.pushed || {})
    .filter(([taskId]) => !(old.pushEvidence || {})[taskId]));
  const copy = {
    ...old,
    teamId,
    title: teamProject.title,
    plan,
    startedAt: teamProject.startedAt,
    durationWeeks: teamProject.durationWeeks,
    done: { ...teamProject.done, ...personal(old.done) },
    doneAt: { ...teamProject.doneAt, ...personal(old.doneAt) },
    pushed: { ...markedByHand, ...teamProject.pushed },
    pushEvidence: teamProject.pushEvidence || {},
    repoUrl: teamProject.repoUrl || "",
    githubCache: teamProject.githubCache || (old.repoUrl === teamProject.repoUrl ? old.githubCache : null) || null,
    updatedAt: new Date().toISOString(),
  };
  if (index === -1) list.unshift(copy);
  else list[index] = copy;
  return write(list) ? copy : null;
};

/** Keep a team project as a normal project of one's own. */
export const detachTeam = (id) => updateProject(id, { teamId: null });

export const deleteProject = (id) => {
  removeShots(id); // its presentation screenshots are stored apart (screenshots.js)
  return write(read().filter((p) => p.id !== id));
};

// ---- progress helpers ----
const countDone = (ids, done) => ids.filter((id) => done && done[id]).length;

export const learningTaskIds = (project) =>
  (project.plan.skill_gap || []).flatMap((s) => (s.learning_tasks || []).map((t) => t.id));

export const roadmapTaskIds = (project) =>
  (project.plan.roadmap || []).flatMap((p) => (p.tasks || []).map((t) => t.id));

const progress = (ids, done) => {
  const total = ids.length;
  const completed = countDone(ids, done);
  return { completed, total, percent: total ? Math.round((completed / total) * 100) : 100 };
};

export const learningProgress = (project) => progress(learningTaskIds(project), project.done);
export const buildProgress = (project) => progress(roadmapTaskIds(project), project.done);

/** The project tracker unlocks once the skill gap is filled (or skipped). */
export const isBuildUnlocked = (project) =>
  project.skippedLearning || learningProgress(project).percent === 100;

// ------------------------------------------------------------ backup file
// Progress lives only in this browser, so students can download it as a JSON
// file and load it back (after clearing the browser or on another laptop).
const EXPORT_FORMAT = "fyg.projects";
const EXPORT_VERSION = 1;

/** Every saved project as a JSON backup file's text. */
export const exportProjects = () =>
  JSON.stringify(
    { format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt: new Date().toISOString(), projects: read() },
    null,
    2
  );

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isDate = (v) => typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v));
const MAX_PLAN_HISTORY = 3;

/** Only real roadmaps: phases with a title and tasks that each have an id and text. */
const cleanRoadmap = (roadmap) => {
  if (!Array.isArray(roadmap)) return null;
  const phases = roadmap.slice(0, 30).filter((ph) => isObject(ph) && Array.isArray(ph.tasks)).map((ph) => ({
    weeks: typeof ph.weeks === "string" ? ph.weeks.slice(0, 20) : "",
    title: typeof ph.title === "string" ? ph.title.slice(0, 100) : "",
    goal: typeof ph.goal === "string" ? ph.goal.slice(0, 300) : "",
    deliverable: typeof ph.deliverable === "string" ? ph.deliverable.slice(0, 200) : "",
    tasks: ph.tasks.slice(0, 20).filter((t) => isObject(t) && hasId(t) && typeof t.text === "string").map((t) => ({
      id: t.id.slice(0, 60),
      text: t.text.slice(0, 240),
      how: Array.isArray(t.how) ? t.how.filter((x) => typeof x === "string").slice(0, 5) : [],
      changes: Array.isArray(t.changes) ? t.changes.filter((x) => typeof x === "string").slice(0, 3) : [],
      done_when: typeof t.done_when === "string" ? t.done_when.slice(0, 240) : "",
    })),
  }));
  return phases.length ? phases : null;
};

const cleanPlanHistory = (v) =>
  (Array.isArray(v) ? v : [])
    .filter((h) => isObject(h) && isDate(h.savedAt))
    .map((h) => ({ savedAt: h.savedAt, roadmap: cleanRoadmap(h.roadmap) }))
    .filter((h) => h.roadmap)
    .slice(-MAX_PLAN_HISTORY);

/** Same rules as project/usecase_builder.py: well-formed ids, no duplicates, consistent links. */
export const cleanUseCases = (v) => {
  if (!isObject(v)) return null;
  const key = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const noUrls = (t) => t.replace(/https?:\/\/\S+|www\.\S+/gi, "").replace(/\s+/g, " ").trim();
  const pick = (list, idRe, max, extra) => {
    const ids = new Set();
    const names = new Set();
    const out = [];
    (Array.isArray(list) ? list : []).forEach((x) => {
      if (!isObject(x) || out.length >= max || typeof x.id !== "string" || !idRe.test(x.id) || typeof x.name !== "string") return;
      const name = noUrls(x.name).slice(0, 50);
      if (!name || ids.has(x.id) || names.has(key(name))) return;
      ids.add(x.id);
      names.add(key(name));
      out.push({ id: x.id, name, ...extra(x) });
    });
    return out;
  };
  const actors = pick(v.actors, /^a[0-9]{1,2}$/, 4, (a) => ({ kind: a.kind === "secondary" ? "secondary" : "primary" }));
  const useCases = pick(v.use_cases, /^u[0-9]{1,2}$/, 10, () => ({}));
  if (!actors.length || !useCases.length) return null;
  const aIds = new Set(actors.map((a) => a.id));
  const uIds = new Set(useCases.map((u) => u.id));
  const seen = new Set();
  const links = (Array.isArray(v.links) ? v.links : []).filter((l) => {
    if (!isObject(l) || !aIds.has(l.actor) || !uIds.has(l.use_case) || seen.has(`${l.actor}|${l.use_case}`)) return false;
    seen.add(`${l.actor}|${l.use_case}`);
    return true;
  }).map((l) => ({ actor: l.actor, use_case: l.use_case }));
  const primary = (actors.find((a) => a.kind === "primary") || actors[0]).id;
  useCases.forEach((u) => {
    if (!links.some((l) => l.use_case === u.id)) links.push({ actor: primary, use_case: u.id });
  });
  return { createdAt: isDate(v.createdAt) ? v.createdAt : new Date().toISOString(), actors, use_cases: useCases, links };
};

const cleanEvidence = (v, plan) => {
  if (!isObject(v)) return {};
  const ids = new Set((plan.roadmap || []).flatMap((ph) => (Array.isArray(ph.tasks) ? ph.tasks : []).map((t) => t && t.id)));
  return Object.fromEntries(
    Object.entries(v)
      .filter(([taskId, e]) => ids.has(taskId) && isObject(e) && typeof e.sha === "string" && /^[0-9a-f]{4,40}$/i.test(e.sha)
        && typeof e.url === "string" && e.url.startsWith("https://github.com/") && e.url.length <= 300)
      .map(([taskId, e]) => [taskId, { sha: e.sha.slice(0, 7), url: e.url, source: e.source === "confirmed" ? "confirmed" : "tag" }])
  );
};

const cleanDismissed = (v) =>
  isObject(v)
    ? Object.fromEntries(
        Object.entries(v)
          .slice(0, 200)
          .filter(([, shas]) => Array.isArray(shas))
          .map(([taskId, shas]) => [taskId.slice(0, 60), shas.filter((x) => typeof x === "string").slice(-20).map((x) => x.slice(0, 40))])
      )
    : {};

export const REPORT_INFO_KEYS = ["studentNames", "rollNumbers", "guideName", "college", "department", "projectTitle"];
export const MAX_REPORTS = 20;
/** The student's own answers for the final presentation, with the longest each may be. */
export const PRESENTATION_LIMITS = {
  session: 20, why: 600, users: 300, gap: 600, novelty: 600, features: 1500,
  testing: 900, results: 400, challenge: 900, limitations: 600, future: 600, team: 900,
};

// empty strings stay: an answer the student cleared must not be filled in again
const cleanPresentation = (v) =>
  isObject(v)
    ? Object.fromEntries(Object.entries(PRESENTATION_LIMITS)
      .filter(([k]) => typeof v[k] === "string")
      .map(([k, max]) => [k, v[k].slice(0, max)]))
    : null;

const cleanReportInfo = (v) =>
  isObject(v)
    ? Object.fromEntries(REPORT_INFO_KEYS.filter((k) => typeof v[k] === "string" && v[k]).map((k) => [k, v[k].slice(0, 200)]))
    : {};

const cleanReports = (v) =>
  (Array.isArray(v) ? v : [])
    .filter((r) => isObject(r) && typeof r.id === "string" && isDate(r.createdAt) && isDate(r.from) && isDate(r.to) && typeof r.text === "string")
    .map((r) => ({
      id: r.id.slice(0, 40),
      createdAt: r.createdAt,
      from: r.from,
      to: r.to,
      text: r.text.slice(0, 4000),
      aiSummary: typeof r.aiSummary === "string" ? r.aiSummary.slice(0, 3000) : "",
      ...(validateCompact(r.view).ok ? { view: r.view } : {}),
    }))
    .slice(-MAX_REPORTS);

const cleanDoneAt = (v, done) =>
  isObject(v) ? Object.fromEntries(Object.entries(v).filter(([k, d]) => done[k] && isDate(d))) : {};
const trueKeys = (v) =>
  isObject(v) ? Object.fromEntries(Object.keys(v).filter((k) => v[k] === true).map((k) => [k, true])) : {};
const chatsOf = (v) =>
  isObject(v)
    ? Object.fromEntries(
        Object.entries(v)
          .filter(([, msgs]) => Array.isArray(msgs))
          .map(([thread, msgs]) => [
            thread,
            msgs
              .filter((m) => isObject(m) && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
              .map(({ role, content }) => ({ role, content }))
              .slice(-MAX_CHAT_MESSAGES),
          ])
      )
    : {};

/** One project from a backup file, with only known fields of the right type; null if unusable. */
const cleanProject = (p) => {
  if (!isObject(p) || typeof p.id !== "string" || !p.id || !isObject(p.plan)) return null;
  if (!Array.isArray(p.plan.skill_gap) || !Array.isArray(p.plan.roadmap)) return null;
  const str = (v, fallback = "") => (typeof v === "string" ? v : fallback);
  const weeks = Number(p.durationWeeks);
  const done = trueKeys(p.done);
  const plan = withTaskIds(p.plan);
  const createdAt = isDate(p.createdAt) ? p.createdAt : new Date().toISOString();
  return {
    id: p.id,
    createdAt,
    startedAt: isDate(p.startedAt) ? p.startedAt : createdAt,
    ...(typeof p.updatedAt === "string" ? { updatedAt: p.updatedAt } : {}),
    title: str(p.title, "My project") || "My project",
    ideaMarkdown: str(p.ideaMarkdown),
    sourceResultId: typeof p.sourceResultId === "string" ? p.sourceResultId : null,
    model: str(p.model),
    durationWeeks: Number.isInteger(weeks) && weeks >= 2 && weeks <= 52 ? weeks : DEFAULT_WEEKS,
    language: ["english", "hindi", "hinglish"].includes(p.language) ? p.language : "english",
    plan,
    done,
    doneAt: cleanDoneAt(p.doneAt, done),
    stage: p.stage === "build" ? "build" : "learn",
    skippedLearning: p.skippedLearning === true,
    chats: chatsOf(p.chats),
    pushed: trueKeys(p.pushed),
    // shown as a link, so only accept a GitHub address (no javascript: URLs)
    repoUrl: /^https:\/\/github\.com\//.test(str(p.repoUrl)) ? p.repoUrl : "",
    planHistory: cleanPlanHistory(p.planHistory),
    vivas: cleanVivas(p.vivas),
    useCases: cleanUseCases(p.useCases),
    // githubCache is only a cache: dropped on import, refetched on Refresh
    pushEvidence: cleanEvidence(p.pushEvidence, plan),
    dismissedMatches: cleanDismissed(p.dismissedMatches),
    reportInfo: cleanReportInfo(p.reportInfo),
    presentation: cleanPresentation(p.presentation),
    reports: cleanReports(p.reports),
    novelty: cleanNovelty(p.novelty),
    careerKit: cleanCareerKit(p.careerKit),
    teamId: UUID.test(str(p.teamId)) ? p.teamId : null,
  };
};

/**
 * Load a backup file's text. Projects with the same id are replaced by the
 * file's copy; others are added. Returns { ok: true, imported, replaced }
 * or { ok: false, error } - nothing is changed on error.
 */
export const importProjects = (text) => {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "This file is not a valid backup (it is not JSON)." };
  }
  if (!isObject(data) || data.format !== EXPORT_FORMAT || !Array.isArray(data.projects)) {
    return { ok: false, error: "This file is not a project backup from this app." };
  }
  if (data.version > EXPORT_VERSION) {
    return { ok: false, error: "This backup was made by a newer version of the app. Please update and try again." };
  }
  const incoming = data.projects.map(cleanProject).filter(Boolean);
  if (incoming.length === 0) return { ok: false, error: "No projects were found in this file." };

  const ids = new Set(incoming.map((p) => p.id));
  const existing = read();
  const kept = existing.filter((p) => !ids.has(p.id));
  const merged = [...incoming, ...kept];
  if (merged.length > MAX_PROJECTS) {
    return {
      ok: false,
      error: `You can keep at most ${MAX_PROJECTS} projects. Delete ${merged.length - MAX_PROJECTS} before importing this file.`,
    };
  }
  if (!write(merged)) return { ok: false, error: "Not enough browser storage to import this file." };
  return { ok: true, imported: incoming.length, replaced: existing.length - kept.length };
};
