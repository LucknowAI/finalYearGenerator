// Career kit (resume bullets, LinkedIn post, interview questions): pure helpers.
// Built only from roadmap tasks the student completed. Saved on the project.

export const MIN_QUESTIONS = 25; // same as project/career_builder.py
const MAX_QUESTIONS = 40;
const MAX_TASKS = 100;

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isText = (v) => typeof v === "string" && v.trim() !== "";
const list = (v) => (Array.isArray(v) ? v : []);

/** Roadmap tasks ticked as done. Learning tasks are left out: watching a tutorial is not project work. */
export const completedTasks = (project) =>
  list(project.plan && project.plan.roadmap)
    .flatMap((ph) => list(ph.tasks))
    .filter((t) => (project.done || {})[t.id])
    .slice(0, MAX_TASKS);

/** The /career-kit request: title and completed tasks only, never names or planned work. */
export const buildCareerPayload = (project, tasks, finished, apiKey) => ({
  api_key: apiKey,
  language: project.language || "english",
  project_title: (project.title || "").slice(0, 200),
  completed: tasks.map((t) => t.text.slice(0, 240)),
  finished,
});

/** The server's kit as saved on the project: its task numbers (1-based) become task ids. */
export const toCareerKit = (kit, tasks, repoUrl) => {
  const ids = (numbers) => list(numbers).map((n) => tasks[n - 1] && tasks[n - 1].id).filter(Boolean);
  return {
    createdAt: new Date().toISOString(),
    taskIds: tasks.map((t) => t.id),
    bullets: kit.resume_bullets.map((b) => ({ text: b.text, taskIds: ids(b.tasks) })),
    post: repoUrl ? `${kit.linkedin_post}\n\nCode: ${repoUrl}` : kit.linkedin_post,
    questions: kit.interview_questions.map((q) => ({ question: q.question, points: list(q.points), taskIds: ids(q.tasks) })),
  };
};

/** True when tasks were ticked or unticked after the kit was made. */
export const isCareerKitStale = (kit, tasks) => {
  const used = new Set(kit.taskIds);
  return used.size !== tasks.length || tasks.some((t) => !used.has(t.id));
};

/** A kit from a backup file, with only known fields of the right type; null if unusable. */
export const cleanCareerKit = (v) => {
  if (!isObject(v)) return null;
  const ids = (x) => list(x).filter((id) => typeof id === "string").slice(0, MAX_TASKS);
  const bullets = list(v.bullets)
    .filter((b) => isObject(b) && isText(b.text))
    .slice(0, 5)
    .map((b) => ({ text: b.text.slice(0, 300), taskIds: ids(b.taskIds) }));
  const questions = list(v.questions)
    .filter((q) => isObject(q) && isText(q.question))
    .slice(0, MAX_QUESTIONS)
    .map((q) => ({
      question: q.question.slice(0, 400),
      points: list(q.points).filter(isText).slice(0, 3).map((p) => p.slice(0, 240)),
      taskIds: ids(q.taskIds),
    }));
  if (!bullets.length || !questions.length || !isText(v.post)) return null;
  return {
    createdAt: typeof v.createdAt === "string" && !Number.isNaN(Date.parse(v.createdAt)) ? v.createdAt : new Date().toISOString(),
    taskIds: ids(v.taskIds),
    bullets,
    post: v.post.slice(0, 2500),
    questions,
  };
};
