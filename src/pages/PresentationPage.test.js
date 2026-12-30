import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import PresentationPage from "./PresentationPage";
import { downloadDeck } from "../services/presentation";
import { createProject, getProject, toggleTask, updateProject } from "../services/projects";
import { loadShots, readShot, saveShots } from "../services/screenshots";

jest.mock("../services/presentation", () => ({ ...jest.requireActual("../services/presentation"), downloadDeck: jest.fn() }));
jest.mock("../services/screenshots", () => ({
  MAX_SHOTS: 5, loadShots: jest.fn(), saveShots: jest.fn(), readShot: jest.fn(), removeShots: jest.fn(),
}));

const task = (text) => ({ text, how: [], changes: [], done_when: "" });
const PLAN = {
  summary: "Marks attendance from a photo.",
  skill_gap: [],
  architecture: { components: [{ name: "API", responsibility: "Stores records", tech: ["FastAPI"] }] },
  roadmap: [{ weeks: "1-14", title: "Build", goal: "", deliverable: "Demo", tasks: [task("A"), task("B")] }],
};

const project = (ticks = ["r-0-0", "r-0-1"]) => {
  const p = createProject({ title: "Roll Call", plan: PLAN });
  ticks.forEach((id) => toggleTask(p.id, id));
  return p;
};
const renderPage = (id) =>
  render(
    <MemoryRouter initialEntries={[`/project/${id}/ppt`]}>
      <Routes><Route path="/project/:id/ppt" element={<PresentationPage />} /></Routes>
    </MemoryRouter>
  );
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));
// the saved screenshots load just after the page shows; the download button waits for them
const loaded = () => waitFor(() => expect(screen.getByRole("button", { name: /download ppt/i })).toBeEnabled());
const download = async () => {
  await loaded();
  click(/download ppt/i);
  await screen.findByText(/ppt downloaded/i);
  return downloadDeck.mock.calls[downloadDeck.mock.calls.length - 1][0];
};

beforeEach(() => {
  window.localStorage.clear();
  downloadDeck.mockResolvedValue();
  loadShots.mockResolvedValue([]);
  saveShots.mockResolvedValue(true);
});

test("only a finished project gets the questions", () => {
  renderPage(project(["r-0-0"]).id);
  expect(screen.getByText(/you have completed 1 of 2 build tasks/i)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Next" })).not.toBeInTheDocument();
});

test("asks in three steps, keeps the answers and makes the PPT from them", async () => {
  const p = project();
  const view = renderPage(p.id);
  expect(screen.getByLabelText("Project title")).toHaveValue("Roll Call");
  type("Student name(s)", "Aman");
  type("Session", "2026-27");
  click("Next");
  expect(screen.getByLabelText("Modules you built")).toHaveValue("API: Stores records");
  type("Why did you choose this project?", "Roll call takes too long");
  click("Next");
  expect(screen.queryByLabelText("Who did what?")).not.toBeInTheDocument(); // not a team project
  type("Numbers you measured", "90% on 50 photos");

  const deck = await download();
  expect(deck.details).toEqual(["Presented by: Aman", "Session: 2026-27"]);
  expect(deck.slides.map((s) => s.title)).toEqual(expect.arrayContaining(["Problem statement", "Modules", "Testing and results"]));
  expect(deck.slides.map((s) => s.title)).not.toContain("Challenges and solutions");
  expect(getProject(p.id).reportInfo.studentNames).toBe("Aman");
  expect(getProject(p.id).presentation.why).toBe("Roll call takes too long");

  // coming back, nothing has to be typed again
  view.unmount();
  renderPage(p.id);
  expect(screen.getByLabelText("Student name(s)")).toHaveValue("Aman");
  click("2. Your project");
  expect(screen.getByLabelText("Why did you choose this project?")).toHaveValue("Roll call takes too long");
  click("3. Results");
  await loaded();
});

test("a team project is also asked who did what", async () => {
  const p = project();
  updateProject(p.id, { teamId: "9b2e4c1a-0000-4000-8000-000000000001" });
  renderPage(p.id);
  click("3. Results");
  expect(screen.getByLabelText("Who did what?")).toBeInTheDocument();
  await loaded();
});

test("screenshots get a caption and their own slide", async () => {
  readShot.mockImplementation(async (file) => {
    if (file.name === "notes.txt") throw new Error("not a picture");
    return { src: "data:image/jpeg;base64,AA", width: 800, height: 450, caption: "" };
  });
  const p = project();
  renderPage(p.id);
  click("Next");
  const input = screen.getByLabelText("Add screenshots");
  await waitFor(() => expect(input).toBeEnabled());
  fireEvent.change(input, { target: { files: [new File(["x"], "home.png"), new File(["x"], "notes.txt")] } });
  expect(await screen.findByRole("img", { name: "Screenshot 1" })).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("Could not open notes.txt");
  type("What screenshot 1 shows", "Home page");
  expect(saveShots).toHaveBeenLastCalledWith(p.id, [expect.objectContaining({ caption: "Home page" })]);

  click("Next");
  const deck = await download();
  expect(deck.slides).toContainEqual(expect.objectContaining({ kind: "image", title: "Home page" }));

  click("Back");
  click("Remove screenshot 1");
  expect(saveShots).toHaveBeenLastCalledWith(p.id, []);
});

test("says so when the file cannot be made", async () => {
  downloadDeck.mockRejectedValue(new Error("chunk failed"));
  renderPage(project().id);
  click("3. Results");
  await loaded();
  click(/download ppt/i);
  expect(await screen.findByRole("alert")).toHaveTextContent("could not be made");
});
