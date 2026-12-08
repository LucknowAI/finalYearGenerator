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
