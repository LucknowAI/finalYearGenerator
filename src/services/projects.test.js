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
