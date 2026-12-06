import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ProjectPage from "./ProjectPage";
import { createProject } from "../services/projects";

const PLAN = {
  summary: "Build a crop disease detector.",
  skill_gap: [
    { skill: "Python", status: "have", why: "", learning_tasks: [] },
    {
      skill: "PyTorch", status: "new", why: "Train the model",
      learning_tasks: [
        { task: "Train an MNIST classifier", resource_type: "video", search_query: "pytorch mnist" },
        { task: "Fine-tune ResNet", resource_type: "docs", search_query: "pytorch transfer" },
      ],
    },
  ],
  architecture: {
    overview: "Images go to a CNN.", tech_stack: { frontend: ["React"] },
    components: [{ name: "Model service", responsibility: "Predicts", tech: ["PyTorch"] }],
    data_flow: ["Upload image", "Predict"], folder_structure: "app/", datasets: ["PlantVillage"],
  },
  roadmap: [{ weeks: "1-14", title: "Build it", goal: "", tasks: ["Train model", "Write report"], deliverable: "Demo" }],
};

const renderProject = (id) =>
  render(
    <MemoryRouter initialEntries={[`/project/${id}`]}>
      <Routes>
        <Route path="/project/:id" element={<ProjectPage />} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => window.localStorage.clear());

test("learn first: skill gap todo list, then the tracker unlocks", () => {
  const p = createProject({ title: "Crop Doctor", plan: PLAN });
  renderProject(p.id);

  // Stage 1: skill gap
  expect(screen.getByRole("heading", { name: "Crop Doctor" })).toBeInTheDocument();
  expect(screen.getByText("Python")).toBeInTheDocument(); // "already have"
  const buildTab = screen.getByRole("button", { name: /build the project/i });
  expect(buildTab).toHaveAttribute("aria-disabled", "true");
  expect(screen.queryByRole("heading", { name: /project architecture/i })).not.toBeInTheDocument();

  // Resource links are generated, not taken from the AI
  expect(screen.getByRole("link", { name: /watch video/i })).toHaveAttribute(
    "href", "https://www.youtube.com/results?search_query=pytorch%20mnist"
  );
  expect(screen.getByRole("link", { name: /official docs/i })).toHaveAttribute("href", "https://pytorch.org/tutorials/");

  fireEvent.click(screen.getByLabelText("Train an MNIST classifier"));
  fireEvent.click(screen.getByLabelText("Fine-tune ResNet"));
  expect(screen.getByText(/skill gap filled/i)).toBeInTheDocument();

  // Stage 2: architecture + tracker
  fireEvent.click(screen.getByRole("button", { name: /go to project tracker/i }));
  expect(screen.getByText(/project architecture/i)).toBeInTheDocument();
  expect(screen.getByText("Model service")).toBeInTheDocument();
  expect(screen.getByText("Upload image")).toBeInTheDocument();

  const tracker = screen.getByRole("progressbar", { name: /project progress/i });
  expect(tracker).toHaveAttribute("aria-valuenow", "0");
  fireEvent.click(screen.getByLabelText("Train model"));
  expect(tracker).toHaveAttribute("aria-valuenow", "50");
});

test("student can skip learning", () => {
  const p = createProject({ title: "Crop Doctor", plan: PLAN });
  renderProject(p.id);
  fireEvent.click(screen.getByRole("button", { name: /skip/i }));
  expect(screen.getByText(/14-week project tracker/i)).toBeInTheDocument();
});

test("progress survives a reload", () => {
  const p = createProject({ title: "Crop Doctor", plan: PLAN });
  const { unmount } = renderProject(p.id);
  fireEvent.click(screen.getByLabelText("Train an MNIST classifier"));
  unmount();
  renderProject(p.id);
  expect(screen.getByLabelText("Train an MNIST classifier")).toBeChecked();
});

test("unknown project id", () => {
  renderProject("nope");
  expect(screen.getByText(/project not found/i)).toBeInTheDocument();
  expect(within(document.body).getByRole("link", { name: /see my projects/i })).toBeInTheDocument();
});
