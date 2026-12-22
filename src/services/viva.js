// Practice viva / project review: pure helpers (no storage, no network).
// Sessions are saved on the project (projects.saveViva) after every turn.

export const MAX_VIVAS = 5;
export const MAX_ANSWER = 2000;
export const REVIEW_TYPES = {
  review1: "Review 1 — idea",
  review2: "Review 2 — design",
  review3: "Review 3 — implementation",
  final: "Final viva",
};
export const TOPICS = ["problem", "literature", "design", "implementation", "data", "evaluation",
  "testing", "limitations", "future_scope", "concepts"];
export const DONT_KNOW = "I don't know.";

const cap = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const strList = (v, items, n) => (Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, items).map((x) => x.slice(0, n)) : []);

/** Project facts the examiner may use: architecture text, task lists and valid ids (all capped). */
export const vivaContext = (project) => {
  const plan = project.plan || {};
  const arch = plan.architecture || {};
  const done = project.done || {};
  const parts = [];
  if (arch.overview) parts.push(`Overview: ${arch.overview}`);
  (arch.components || []).forEach((c) => {
    parts.push(`Component ${c.name}: ${c.responsibility || ""}${(c.tech || []).length ? ` (${c.tech.join(", ")})` : ""}`);
  });
  (arch.data_flow || []).forEach((step, i) => parts.push(`Data flow ${i + 1}: ${step}`));
  if ((arch.datasets || []).length) parts.push(`Datasets: ${arch.datasets.join(", ")}`);

  const roadmap = (plan.roadmap || []).flatMap((ph) => ph.tasks || []);
  const learning = (plan.skill_gap || []).flatMap((s) => s.learning_tasks || []);
  const known = [
    ...learning.map((t) => `${t.id}: ${cap(t.task, 120)}`),
    ...roadmap.map((t) => `${t.id}: ${cap(t.text, 120)}`),
  ];
  return {
    architecture: parts.join("\n").slice(0, 4000),
    done_tasks: roadmap.filter((t) => done[t.id]).map((t) => cap(t.text, 240)).slice(0, 60),
    pending_tasks: roadmap.filter((t) => !done[t.id]).map((t) => cap(t.text, 240)).slice(0, 60),
    known_ids: known.slice(0, 120).map((k) => k.slice(0, 200)),
  };
};

/** The /project-viva request for the next turn of `session`. */
export const buildVivaPayload = (project, session, apiKey) => {
  const plan = project.plan || {};
  const stack = Object.values((plan.architecture && plan.architecture.tech_stack) || {}).flat().join(", ");
  return {
    api_key: apiKey,
    language: project.language || "english",
    review_type: session.reviewType,
    style: session.style,
    total_questions: session.total,
    project_title: cap(project.title, 200),
    project_summary: cap(plan.summary, 2000),
    tech_stack: stack.slice(0, 1000),
    ...vivaContext(project),
    focus_topics: strList(session.focusTopics, 5, 200),
    history: session.turns
      .filter((t) => t.answer !== null && t.answer !== undefined)
      .slice(-10)
      .map((t) => ({
        question: cap(t.question, 600),
        topic: cap(t.topic, 40),
        answer: cap(t.answer, MAX_ANSWER),
        ...(typeof t.score === "number" ? { score: t.score } : {}),
      })),
  };
};

/** A new, empty session. */
export const newViva = ({ reviewType = "review2", style = "friendly", total = 5, focusTopics = [] } = {}) => ({
  id: `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
  startedAt: new Date().toISOString(),
  reviewType,
  style,
  total,
  focusTopics,
  turns: [],      // { question, topic, isFollowUp, answer (null = not answered yet), score, good, missing, modelAnswer }
  summary: null,
  average: null,
});

export const averageScore = (turns) => {
  const scored = (turns || []).filter((t) => typeof t.score === "number");
  if (!scored.length) return null;
  return Math.round((scored.reduce((a, t) => a + t.score, 0) / scored.length) * 10) / 10;
};

export const isFinished = (session) => Boolean(session && session.summary);

/** The session after a server turn: score the last answer, then add the next question or the summary. */
export const applyTurn = (session, turn) => {
  const turns = session.turns.map((t) => ({ ...t }));
  const last = turns[turns.length - 1];
  if (turn.evaluation && last && last.answer !== null) {
    Object.assign(last, {
      score: turn.evaluation.score,
      good: turn.evaluation.good || [],
      missing: turn.evaluation.missing || [],
      modelAnswer: turn.evaluation.model_answer || "",
    });
  }
  if (turn.next) {
    turns.push({ question: turn.next.question, topic: turn.next.topic, isFollowUp: Boolean(turn.next.is_follow_up), answer: null });
  }
  return { ...session, turns, summary: turn.summary || null, average: averageScore(turns) };
};

/** Record the student's answer to the open question. */
export const answerTurn = (session, answer) => {
  const turns = session.turns.map((t, i) =>
    i === session.turns.length - 1 ? { ...t, answer: (answer || "").slice(0, MAX_ANSWER) } : t
  );
  return { ...session, turns };
};

// ---- import sanitizing ----
const cleanTurn = (t) => {
  if (!isObject(t) || typeof t.question !== "string" || !t.question) return null;
  const score = Number.isInteger(t.score) && t.score >= 0 && t.score <= 10 ? t.score : undefined;
  return {
    question: t.question.slice(0, 600),
    topic: TOPICS.includes(t.topic) ? t.topic : "concepts",
    isFollowUp: t.isFollowUp === true,
    answer: typeof t.answer === "string" ? t.answer.slice(0, MAX_ANSWER) : null,
    ...(score !== undefined ? { score } : {}),
    good: strList(t.good, 5, 240),
    missing: strList(t.missing, 5, 240),
    modelAnswer: cap(t.modelAnswer, 1200),
  };
};

const cleanSummary = (s) => {
  if (!isObject(s)) return null;
  return {
    strengths: strList(s.strengths, 5, 200),
    weak_topics: strList(s.weak_topics, 5, 200),
    revise: (Array.isArray(s.revise) ? s.revise : [])
      .filter((r) => isObject(r) && typeof r.point === "string")
      .slice(0, 3)
      .map((r) => ({ point: r.point.slice(0, 240), related_id: typeof r.related_id === "string" ? r.related_id.slice(0, 60) : null })),
  };
};

export const cleanVivas = (v) =>
  (Array.isArray(v) ? v : [])
    .filter((s) => isObject(s) && typeof s.id === "string" && REVIEW_TYPES[s.reviewType] && !Number.isNaN(Date.parse(s.startedAt)))
    .map((s) => {
      const turns = (Array.isArray(s.turns) ? s.turns : []).slice(0, 10).map(cleanTurn).filter(Boolean);
      const total = Number.isInteger(s.total) && s.total >= 3 && s.total <= 10 ? s.total : 5;
      return {
        id: s.id.slice(0, 40),
        startedAt: s.startedAt,
        reviewType: s.reviewType,
        style: s.style === "strict" ? "strict" : "friendly",
        total,
        focusTopics: strList(s.focusTopics, 5, 200),
        turns,
        summary: cleanSummary(s.summary),
        average: averageScore(turns),
      };
    })
    .slice(-MAX_VIVAS);
