import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import CareerPage from "./CareerPage";
import { createProject, exportProjects, getProject, importProjects, toggleTask, updateProject } from "../services/projects";
import { setSessionKey } from "../services/session";

const task = (text) => ({ text, how: [], changes: [], done_when: "" });
const PLAN = {
  summary: "", skill_gap: [], architecture: {},
  roadmap: [{ weeks: "1-14", title: "Build", goal: "", deliverable: "", tasks: [task("Train CNN"), task("Build API"), task("Deploy to AWS")] }],
};
const KIT = {
  resume_bullets: [{ text: "Built a REST API", tasks: [2] }],
  linkedin_post: "I am building Crop.",
  interview_questions: [{ question: "Why a CNN?", points: ["Local features"], tasks: [1] }],
};

const renderPage = (id) =>
  render(
    <MemoryRouter initialEntries={[`/project/${id}/career`]}>
      <Routes><Route path="/project/:id/career" element={<CareerPage />} /></Routes>
    </MemoryRouter>
  );

const mockAnswer = (body, ok = true) => {
  global.fetch = jest.fn().mockResolvedValue({ ok, status: ok ? 200 : 502, headers: { get: () => "application/json" }, json: async () => body });
};

beforeEach(() => {
  window.localStorage.clear();
  setSessionKey("k");
});

test("nothing to generate until a build task is completed", () => {
  const p = createProject({ title: "Crop", plan: PLAN });
  renderPage(p.id);
  expect(screen.getByText(/no build tasks are completed yet/i)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /generate/i })).not.toBeInTheDocument();
});

test("sends only completed tasks, then saves, shows sources and copies", async () => {
  const p = createProject({ title: "Crop", plan: PLAN });
  toggleTask(p.id, "r-0-0");
  toggleTask(p.id, "r-0-1");
  updateProject(p.id, {
    repoUrl: "https://github.com/a/b", reportInfo: { studentNames: "Asha" },
    pushEvidence: { "r-0-1": { sha: "abc1234", url: "https://github.com/a/b/commit/abc1234", source: "tag" } },
  });
  mockAnswer({ success: true, kit: KIT, model: "m" });
  Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue() } });
  renderPage(p.id);
  expect(screen.getByText(/still in progress/i)).toBeInTheDocument();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Generate" })));

  const [url, request] = global.fetch.mock.calls[0];
  expect(url).toMatch(/\/career-kit$/);
  expect(JSON.parse(request.body)).toEqual({
    api_key: "k", language: "english", project_title: "Crop", completed: ["Train CNN", "Build API"], finished: false,
  });

  expect(getProject(p.id).careerKit.bullets).toEqual([{ text: "Built a REST API", taskIds: ["r-0-1"] }]);
  expect(screen.getByText("Built a REST API")).toBeInTheDocument();
  expect(screen.getByText(/generate again to get at least 25/i)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /commit abc1234/i })).toHaveAttribute("href", "https://github.com/a/b/commit/abc1234");

  await act(async () => fireEvent.click(screen.getByRole("button", { name: /copy linkedin post/i })));
  expect(navigator.clipboard.writeText).toHaveBeenCalledWith("I am building Crop.\n\nCode: https://github.com/a/b");
  expect(screen.getByText("LinkedIn post copied")).toBeInTheDocument();
});

test("warns when completed tasks changed; a failed retry keeps the saved kit", async () => {
  const p = createProject({ title: "Crop", plan: PLAN });
  toggleTask(p.id, "r-0-0");
  updateProject(p.id, { careerKit: { createdAt: "2026-01-01T00:00:00Z", taskIds: ["r-0-0", "r-0-1"], bullets: [{ text: "Old bullet", taskIds: ["r-0-1"] }], post: "Post", questions: [] } });
  mockAnswer({ success: false, error: "The AI could not write this." }, false);
  renderPage(p.id);
  expect(screen.getByText(/tasks have changed/i)).toBeInTheDocument();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: /generate again/i })));
  expect(screen.getByRole("alert")).toHaveTextContent("The AI could not write this.");
  expect(screen.getByText("Old bullet")).toBeInTheDocument();
});

test("kit survives export and import; broken kits are dropped", () => {
  const p = createProject({ title: "Crop", plan: PLAN });
  const careerKit = { createdAt: "2026-01-01T00:00:00Z", taskIds: ["r-0-0"], bullets: [{ text: "B", taskIds: ["r-0-0"] }], post: "Post", questions: Array.from({ length: 30 }, (_, i) => ({ question: `Q${i}?`, points: ["p"], taskIds: ["r-0-0"] })) };
  updateProject(p.id, { careerKit });
  const backup = exportProjects();
  window.localStorage.clear();
  importProjects(backup);
  expect(getProject(p.id).careerKit).toEqual(careerKit);

  const bad = { id: "q", plan: PLAN, careerKit: { ...careerKit, bullets: [{ text: 5 }] } };
  importProjects(JSON.stringify({ format: "fyg.projects", version: 1, projects: [bad] }));
  expect(getProject("q").careerKit).toBeNull();
});
