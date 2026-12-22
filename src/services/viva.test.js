import {
  answerTurn, applyTurn, averageScore, buildVivaPayload, cleanVivas, MAX_VIVAS, newViva, vivaContext,
} from "./viva";

const project = {
  title: "Crop Doctor",
  language: "hindi",
  done: { "r-0-0": true },
  profile: { full_name: "Asha" },
  plan: {
    summary: "Detect leaf disease.",
    skill_gap: [{ skill: "PyTorch", learning_tasks: [{ id: "l-0-0", task: "Learn tensors" }] }],
    architecture: {
      overview: "CNN behind an API",
      tech_stack: { backend: ["FastAPI"], ai_ml: ["PyTorch"] },
      components: [{ name: "Model service", responsibility: "Predicts", tech: ["PyTorch"] }],
      data_flow: ["User uploads image", "Model predicts"],
      datasets: ["PlantVillage"],
    },
    roadmap: [{ title: "P1", tasks: [{ id: "r-0-0", text: "Collect data" }, { id: "r-0-1", text: "Train CNN" }] }],
  },
};

test("vivaContext builds architecture text, task lists and known ids", () => {
  const c = vivaContext(project);
  expect(c.architecture).toContain("Component Model service: Predicts (PyTorch)");
  expect(c.architecture).toContain("Data flow 2: Model predicts");
  expect(c.done_tasks).toEqual(["Collect data"]);
  expect(c.pending_tasks).toEqual(["Train CNN"]);
  expect(c.known_ids).toEqual(["l-0-0: Learn tensors", "r-0-0: Collect data", "r-0-1: Train CNN"]);
});

test("vivaContext caps sizes", () => {
  const big = { ...project, plan: { ...project.plan, architecture: { components: Array.from({ length: 200 }, (_, i) => ({ name: `C${i}`, responsibility: "x".repeat(100) })) },
    roadmap: [{ title: "P", tasks: Array.from({ length: 150 }, (_, i) => ({ id: `r-0-${i}`, text: "y".repeat(500) })) }] } };
  const c = vivaContext(big);
  expect(c.architecture.length).toBeLessThanOrEqual(4000);
  expect(c.pending_tasks).toHaveLength(60);
  expect(c.pending_tasks[0]).toHaveLength(240);
  expect(c.known_ids.length).toBeLessThanOrEqual(120);
});

test("payload carries settings and answered history, never the profile", () => {
  let s = newViva({ reviewType: "review3", style: "strict", total: 8 });
  s = applyTurn(s, { evaluation: null, next: { question: "Why CNN?", topic: "design", is_follow_up: false } });
  let body = buildVivaPayload(project, s, "k");
  expect(body).toMatchObject({ api_key: "k", language: "hindi", review_type: "review3", style: "strict", total_questions: 8, history: [] });
  s = answerTurn(s, "Because images");
  body = buildVivaPayload(project, s, "k");
  expect(body.history).toEqual([{ question: "Why CNN?", topic: "design", answer: "Because images" }]);
  expect(JSON.stringify(body)).not.toMatch(/Asha/);
});

test("applyTurn scores the last answer and adds the next question or summary", () => {
  let s = applyTurn(newViva(), { next: { question: "Q1", topic: "data" } });
  s = answerTurn(s, "a1");
  s = applyTurn(s, { evaluation: { score: 6, good: ["g"], missing: ["m"], model_answer: "ma" }, next: { question: "Q2", topic: "design", is_follow_up: true } });
  expect(s.turns[0]).toMatchObject({ score: 6, good: ["g"], modelAnswer: "ma" });
  expect(s.turns[1]).toMatchObject({ question: "Q2", isFollowUp: true, answer: null });
  expect(s.average).toBe(6);
  s = answerTurn(s, "a2");
  s = applyTurn(s, { evaluation: { score: 3 }, summary: { strengths: [], weak_topics: ["x"], revise: [] } });
  expect(s.summary.weak_topics).toEqual(["x"]);
  expect(averageScore(s.turns)).toBe(4.5);
});

test("cleanVivas sanitizes imports and caps sessions", () => {
  const good = { ...newViva(), turns: [{ question: "Q", topic: "astrology", answer: "a", score: 42 }, { question: "", answer: "x" }] };
  const out = cleanVivas([good, { id: "bad", reviewType: "review9", startedAt: "2026-01-01" }, "junk"]);
  expect(out).toHaveLength(1);
  expect(out[0].turns).toHaveLength(1);
  expect(out[0].turns[0].topic).toBe("concepts");
  expect(out[0].turns[0].score).toBeUndefined();
  const many = Array.from({ length: 8 }, () => newViva());
  expect(cleanVivas(many)).toHaveLength(MAX_VIVAS);
});
