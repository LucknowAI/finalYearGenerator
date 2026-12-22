// "Started" projects: the chosen idea, its plan, and the student's progress.
// Saved in this browser only. The API key is never saved.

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

/** When the student started (or plans to start) the project. */
export const projectStart = (project) => project.startedAt || project.createdAt;

export const listProjects = () => read();
export const getProject = (id) => read().find((p) => p.id === id) || null;

export const createProject = ({ title, ideaMarkdown, sourceResultId, plan, model, durationWeeks, language }) => {
  const createdAt = new Date().toISOString();
  const project = {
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
  };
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
  if (pushed[taskId]) delete pushed[taskId];
  else pushed[taskId] = true;
  return updateProject(id, { pushed });
};

export const pushedProgress = (project) => progress(roadmapTaskIds(project), project.pushed || {});

/** Tasks marked done that are not on GitHub yet. */
export const unpushedDoneTasks = (project) =>
  (project.plan.roadmap || [])
    .flatMap((ph) => ph.tasks)
    .filter((t) => project.done[t.id] && !(project.pushed || {})[t.id]);

export const unpushedDoneCount = (project) => unpushedDoneTasks(project).length;

export const deleteProject = (id) => write(read().filter((p) => p.id !== id));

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
const isDate = (v) => typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v));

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
