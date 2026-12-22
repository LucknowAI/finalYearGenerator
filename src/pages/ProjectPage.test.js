import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ProjectPage from "./ProjectPage";
import { createProject, getProject, learningProgress, updateProject } from "../services/projects";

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

  // Stage 2: one screen at a time
  fireEvent.click(screen.getByRole("button", { name: /start building/i }));
  expect(screen.getByText(/project architecture/i)).toBeInTheDocument();
  expect(screen.getByText("Model service")).toBeInTheDocument();
  expect(screen.queryByText("Upload image")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Next: Data flow" }));
  expect(screen.getByText("Upload image")).toBeInTheDocument();
  expect(screen.queryByText("Model service")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Next: Folders" }));
  expect(screen.getByRole("heading", { name: /suggested folder structure/i })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Next: Datasets" }));
  expect(screen.getByRole("link", { name: /plantvillage/i })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(screen.getByText("app/")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Tracker" }));
  expect(screen.queryByRole("button", { name: /^next/i })).not.toBeInTheDocument();
  const tracker = screen.getByRole("progressbar", { name: /project progress/i });
  expect(tracker).toHaveAttribute("aria-valuenow", "0");
  fireEvent.click(screen.getByLabelText("Train model"));
  expect(tracker).toHaveAttribute("aria-valuenow", "50");

  // From the tracker, the stepper jumps straight back to an earlier screen.
  fireEvent.click(screen.getByRole("button", { name: "Datasets" }));
  expect(screen.getByRole("link", { name: /plantvillage/i })).toBeInTheDocument();
});

test("student can skip learning", () => {
  const p = createProject({ title: "Crop Doctor", plan: PLAN });
  renderProject(p.id);
  fireEvent.click(screen.getByRole("button", { name: /skip/i }));
  expect(screen.getByRole("heading", { name: /project architecture/i })).toBeInTheDocument();
  // Skipping counts every learning task as done.
  const saved = getProject(p.id);
  expect(learningProgress(saved).percent).toBe(100);
  expect(saved.doneAt).toEqual({});
});

test("reopens the last screen and leaves out screens the plan has no data for", () => {
  const plan = { ...PLAN, architecture: { ...PLAN.architecture, folder_structure: "", datasets: [] } };
  const p = createProject({ title: "Crop Doctor", plan });
  updateProject(p.id, { skippedLearning: true, stage: "build", buildStep: "flow" });
  renderProject(p.id);
  expect(screen.getByRole("button", { name: "Data flow" })).toHaveAttribute("aria-current", "step");
  expect(screen.getByRole("button", { name: "Next: Research" })).toBeInTheDocument();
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

// ---------------------------------------------------------------- duration, briefs, chatbot
import { waitFor } from "@testing-library/react";
import { setSessionKey } from "../services/session";

const BRIEF_PLAN = {
  ...PLAN,
  roadmap: [{
    weeks: "1-6", title: "Build it", goal: "",
    tasks: [{
      text: "Build the upload API",
      how: ["Create a FastAPI app", "Add POST /upload"],
      changes: ["Use Flask if you know it better"],
      done_when: "Uploading an image returns 200",
    }],
    deliverable: "Demo",
  }],
};

const openTracker = () => {
  fireEvent.click(screen.getByRole("button", { name: /skip/i }));
  fireEvent.click(screen.getByRole("button", { name: "Tracker" }));
};

test("tracker uses the chosen duration and shows each task's brief", () => {
  const p = createProject({ title: "Crop Doctor", plan: BRIEF_PLAN, durationWeeks: 6 });
  renderProject(p.id);
  expect(screen.getByText(/planned for 6 weeks/i)).toBeInTheDocument();
  openTracker();
  expect(screen.getByText(/6-week project tracker/i)).toBeInTheDocument();
  expect(screen.getByText("How to do it")).toBeInTheDocument();
  expect(screen.getByText("Add POST /upload")).toBeInTheDocument();
  expect(screen.getByText("Use Flask if you know it better")).toBeInTheDocument();
  expect(screen.getByText("Uploading an image returns 200")).toBeInTheDocument();
});

test("ask the AI mentor about a task", async () => {
  setSessionKey("test-key");
  const fetchMock = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ success: true, reply: "First run **pip install fastapi**." }),
  });
  global.fetch = fetchMock;

  const p = createProject({ title: "Crop Doctor", plan: BRIEF_PLAN, durationWeeks: 6, language: "hinglish" });
  renderProject(p.id);
  openTracker();
  fireEvent.click(screen.getByRole("button", { name: /ask ai about: build the upload api/i }));

  const dialog = screen.getByRole("dialog", { name: /ai mentor/i });
  fireEvent.change(within(dialog).getByLabelText(/your question/i), { target: { value: "Kaise start karu?" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Send" }));

  expect(await within(dialog).findByText("pip install fastapi")).toBeInTheDocument();
  const body = JSON.parse(fetchMock.mock.calls[0][1].body);
  expect(body).toMatchObject({
    api_key: "test-key", language: "hinglish", duration_weeks: 6,
    project_title: "Crop Doctor", task: "Build the upload API",
    messages: [{ role: "user", content: "Kaise start karu?" }],
  });
  expect(body.task_context).toContain("Add POST /upload");

  // The conversation is saved with the project.
  fireEvent.click(within(dialog).getByRole("button", { name: /close chat/i }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(screen.getByRole("button", { name: /about: build the upload api/i })).toHaveTextContent("1");
  setSessionKey("");
});

test("failed chat gives the question back", async () => {
  setSessionKey("test-key");
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ success: false, error: "quota exceeded" }) });
  const p = createProject({ title: "Crop Doctor", plan: BRIEF_PLAN });
  renderProject(p.id);
  fireEvent.click(screen.getByRole("button", { name: /ask ai mentor/i }));
  const dialog = screen.getByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: /where should i start/i }));
  expect(await within(dialog).findByRole("alert")).toHaveTextContent(/usage limit/i);
  expect(within(dialog).getByLabelText(/your question/i)).toHaveValue("Where should I start this week?");
  setSessionKey("");
});

test("chat asks for the key when it is not in memory", () => {
  const p = createProject({ title: "Crop Doctor", plan: BRIEF_PLAN });
  renderProject(p.id);
  fireEvent.click(screen.getByRole("button", { name: /ask ai mentor/i }));
  expect(screen.getByLabelText(/enter your api key to chat/i)).toBeInTheDocument();
});

test("mark a task as pushed to GitHub and save the repo link", () => {
  const p = createProject({ title: "Crop Doctor", plan: BRIEF_PLAN });
  renderProject(p.id);
  openTracker();

  fireEvent.click(screen.getByLabelText("Build the upload API"));
  expect(screen.getByText(/1 finished task is not on github yet/i)).toBeInTheDocument();

  const pushBtn = screen.getByRole("button", { name: /not pushed to github: build the upload api/i });
  expect(pushBtn).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(pushBtn);
  expect(screen.getByRole("button", { name: /pushed to github: build the upload api/i })).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByText(/not on github yet/i)).not.toBeInTheDocument();
  expect(screen.getByText("1 / 1 tasks pushed")).toBeInTheDocument();

  const input = screen.getByLabelText(/github repository link/i);
  fireEvent.change(input, { target: { value: "https://gitlab.com/x/y" } });
  fireEvent.click(screen.getByRole("button", { name: /save link/i }));
  expect(screen.getByRole("alert")).toHaveTextContent(/repository link/i);

  fireEvent.change(input, { target: { value: "github.com/avi/crop-doctor" } });
  fireEvent.click(screen.getByRole("button", { name: /save link/i }));
  expect(screen.getByRole("link", { name: /avi\/crop-doctor/i })).toHaveAttribute("href", "https://github.com/avi/crop-doctor");
});
