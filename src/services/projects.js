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

/** Give every checklist item a stable id so progress can be stored by id. */
export const withTaskIds = (plan) => ({
  ...plan,
  skill_gap: (plan.skill_gap || []).map((skill, s) => ({
    ...skill,
    learning_tasks: (skill.learning_tasks || []).map((task, t) => ({ ...task, id: `l-${s}-${t}` })),
  })),
  roadmap: (plan.roadmap || []).map((phase, p) => ({
    ...phase,
    tasks: (phase.tasks || []).map((task, t) =>
      typeof task === "string" ? { id: `r-${p}-${t}`, text: task } : { ...task, id: `r-${p}-${t}` }
    ),
  })),
});

export const listProjects = () => read();
export const getProject = (id) => read().find((p) => p.id === id) || null;

export const createProject = ({ title, ideaMarkdown, sourceResultId, plan, model, durationWeeks, language }) => {
  const project = {
    id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    title: title || "My project",
    ideaMarkdown: ideaMarkdown || "",
    sourceResultId: sourceResultId || null,
    model: model || "",
    durationWeeks: durationWeeks || DEFAULT_WEEKS,
    language: language || "english",
    plan: withTaskIds(plan),
    done: {},            // { taskId: true }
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
  if (done[taskId]) delete done[taskId];
  else done[taskId] = true;
  return updateProject(id, { done });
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
export const unpushedDoneCount = (project) =>
  roadmapTaskIds(project).filter((t) => project.done[t] && !(project.pushed || {})[t]).length;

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
