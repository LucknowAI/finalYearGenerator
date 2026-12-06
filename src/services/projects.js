// "Started" projects: the chosen idea, its plan, and the student's progress.
// Saved in this browser only. The API key is never saved.

const PROJECTS_KEY = "fyg.projects";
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

export const createProject = ({ title, ideaMarkdown, sourceResultId, plan, model }) => {
  const project = {
    id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    title: title || "My project",
    ideaMarkdown: ideaMarkdown || "",
    sourceResultId: sourceResultId || null,
    model: model || "",
    plan: withTaskIds(plan),
    done: {},            // { taskId: true }
    stage: "learn",      // "learn" -> "build"
    skippedLearning: false,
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
