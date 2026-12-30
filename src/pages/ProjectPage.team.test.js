// ProjectPage with team projects switched on. ProjectPage.test.js covers it switched off.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import ProjectPage from "./ProjectPage";
import { createProject, getProject, toggleTask, updateProject } from "../services/projects";
import { isTeamEnabled, onSession, signIn } from "../services/supabase";
import { createTeam, getTeam, linkCommits } from "../services/team";

jest.mock("../services/supabase");
jest.mock("../services/team", () => ({
  ...jest.requireActual("../services/team"), createTeam: jest.fn(), getTeam: jest.fn(), linkCommits: jest.fn(),
}));

const TEAM_ID = "11111111-1111-4111-8111-111111111111";
const PLAN = {
  summary: "", skill_gap: [],
  architecture: { overview: "", tech_stack: {}, components: [], data_flow: [], folder_structure: "", datasets: [] },
  roadmap: [{ weeks: "1-4", title: "Build it", goal: "", tasks: ["Train model", "Write report"], deliverable: "" }],
};
const SESSION = { access_token: "a", user: { id: "u1", user_metadata: { user_name: "riya" } } };

const Address = () => {
  const { pathname, search } = useLocation();
  return <p data-testid="address">{pathname + search}</p>;
};
const address = () => screen.getByTestId("address").textContent;

const open = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Address />
      <Routes>
        <Route path="/project/:id" element={<ProjectPage />} />
        <Route path="/team/:teamId" element={<p>team page</p>} />
      </Routes>
    </MemoryRouter>
  );

const logIn = (session) => onSession.mockImplementation((cb) => { cb(session); return () => {}; });
const newProject = (changes) => {
  const p = createProject({ title: "Crop Doctor", plan: PLAN });
  return updateProject(p.id, { stage: "build", buildStep: "tracker", ...changes });
};
const SHARE = "Work on this with a team";

beforeEach(() => {
  window.localStorage.clear();
  isTeamEnabled.mockReturnValue(true);
  logIn(null);
});

test("sharing: says what is shared, then asks to log in and comes back here", async () => {
  signIn.mockResolvedValue({ ok: false, error: "No internet." });
  const p = newProject();
  open(`/project/${p.id}`);
  expect(onSession).not.toHaveBeenCalled(); // Supabase is not downloaded just to look at a project
  const opener = screen.getByRole("button", { name: SHARE });
  opener.focus();
  fireEvent.click(opener);
  const dialog = screen.getByRole("dialog", { name: SHARE });
  expect(dialog).toHaveFocus();
  expect(dialog).toHaveTextContent(/skill list, architecture and roadmap/i);
  expect(dialog).toHaveTextContent(/api key/i);
  expect(within(dialog).queryByRole("button", { name: "Create team" })).not.toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Log in with GitHub" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("No internet.");
  expect(signIn).toHaveBeenCalledWith(`/project/${p.id}?share=1`);

  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(opener).toHaveFocus();
});

test("Tab stays inside the dialog", () => {
  logIn(SESSION);
  const p = newProject();
  open(`/project/${p.id}`);
  fireEvent.click(screen.getByRole("button", { name: SHARE }));
  const close = screen.getByRole("button", { name: "Close" });
  const create = screen.getByRole("button", { name: "Create team" });
  fireEvent.keyDown(window, { key: "Tab" });
  expect(close).toHaveFocus();
  fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
  expect(create).toHaveFocus();
  fireEvent.keyDown(window, { key: "Tab" });
  expect(close).toHaveFocus();
});

test("after the login the dialog is open again, and closing it cleans the address", () => {
  logIn(SESSION);
  const p = newProject();
  open(`/project/${p.id}?share=1`);
  expect(screen.getByRole("dialog", { name: SHARE })).toBeInTheDocument();
  expect(createTeam).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(address()).toBe(`/project/${p.id}`);
});

test("creates the team from the newest saved project and opens it", async () => {
  logIn(SESSION);
  createTeam
    .mockResolvedValueOnce({ ok: false, code: "limit", error: "Too many teams." })
    .mockResolvedValueOnce({ ok: true, data: TEAM_ID });
  const p = newProject();
  open(`/project/${p.id}`);
  toggleTask(p.id, "r-0-0"); // ticked in another tab
  fireEvent.click(screen.getByRole("button", { name: SHARE }));
  fireEvent.click(screen.getByRole("button", { name: "Create team" }));
  expect(screen.getByRole("button", { name: /creating team/i })).toBeDisabled();
  expect(await screen.findByRole("alert")).toHaveTextContent("Too many teams.");
  expect(getProject(p.id).teamId).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Create team" }));
  expect(await screen.findByText("team page")).toBeInTheDocument();
  expect(address()).toBe(`/team/${TEAM_ID}`);
  expect(getProject(p.id).teamId).toBe(TEAM_ID);
  expect(createTeam.mock.calls[1][0].done).toEqual({ "r-0-0": true });
});

test("commits already linked to tasks go to the new team", async () => {
  logIn(SESSION);
  createTeam.mockResolvedValue({ ok: true, data: TEAM_ID });
  linkCommits.mockResolvedValue({ ok: true, data: 1 });
  const repoUrl = "https://github.com/riya/crop";
  const p = newProject({ repoUrl, pushed: { "r-0-0": true }, pushEvidence: { "r-0-0": { sha: "abcdef0", url: `${repoUrl}/commit/abcdef0`, source: "confirmed" } } });
  open(`/project/${p.id}`);
  fireEvent.click(screen.getByRole("button", { name: SHARE }));
  fireEvent.click(screen.getByRole("button", { name: "Create team" }));
  expect(await screen.findByText("team page")).toBeInTheDocument();
  expect(linkCommits).toHaveBeenCalledWith(TEAM_ID, [{ task_id: "r-0-0", sha: "abcdef0", source: "confirmed" }], repoUrl);
});

test("full browser storage: says so, and trying again does not make a second team", async () => {
  logIn(SESSION);
  createTeam.mockReset().mockResolvedValue({ ok: true, data: TEAM_ID });
  const p = newProject();
  open(`/project/${p.id}`);
  fireEvent.click(screen.getByRole("button", { name: SHARE }));
  const full = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
  fireEvent.click(screen.getByRole("button", { name: "Create team" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/storage is full/);
  full.mockRestore();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.click(screen.getByRole("button", { name: SHARE }));
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("team page")).toBeInTheDocument();
  expect(getProject(p.id).teamId).toBe(TEAM_ID);
  expect(createTeam).toHaveBeenCalledTimes(1);
});

test("a project another tab already shared does not get a second team", async () => {
  logIn(SESSION);
  const p = newProject();
  open(`/project/${p.id}`);
  updateProject(p.id, { teamId: TEAM_ID });
  fireEvent.click(screen.getByRole("button", { name: SHARE }));
  fireEvent.click(screen.getByRole("button", { name: "Create team" }));
  expect(await screen.findByText("team page")).toBeInTheDocument();
  expect(createTeam).not.toHaveBeenCalled();
});

test("a team project shows the shared progress and no second tracker", async () => {
  logIn(SESSION);
  getTeam.mockResolvedValue({ ok: true, data: {
    team: { id: TEAM_ID, title: "Crop Doctor", plan: getPlanWithIds(), duration_weeks: 4, started_at: "2026-12-01T00:00:00Z", repo_url: "" },
    me: { user_id: "u1" }, members: [],
    tasks: [{ task_id: "r-0-0", done_at: "2026-12-02T00:00:00Z", done_by: "u1" }],
  } });
  const p = newProject({ teamId: TEAM_ID });
  open(`/project/${p.id}`);
  expect(await screen.findByText("1 of 2 tasks done")).toBeInTheDocument();
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: SHARE })).not.toBeInTheDocument();
  screen.getAllByRole("link", { name: "Open team tracker" })
    .forEach((link) => expect(link).toHaveAttribute("href", `/team/${TEAM_ID}`));
});

const getPlanWithIds = () => ({
  ...PLAN, roadmap: [{ ...PLAN.roadmap[0], tasks: [{ id: "r-0-0", text: "Train model" }, { id: "r-0-1", text: "Write report" }] }],
});

test("when the team is gone, the project can become my own again", async () => {
  logIn(SESSION);
  getTeam.mockResolvedValue({ ok: false, code: "not_found", error: "Not found." });
  const p = newProject({ teamId: TEAM_ID });
  open(`/project/${p.id}`);
  fireEvent.click(await screen.findByRole("button", { name: "Keep as my own project" }));
  expect(await screen.findByLabelText("Train model")).toBeInTheDocument();
  expect(getProject(p.id).teamId).toBeNull();
});

test("a network problem does not offer to leave the team", async () => {
  logIn(SESSION);
  getTeam.mockResolvedValue({ ok: false, code: "network", error: "No internet." });
  const p = newProject({ teamId: TEAM_ID });
  open(`/project/${p.id}`);
  expect(await screen.findByRole("alert")).toHaveTextContent("No internet.");
  expect(screen.queryByRole("button", { name: "Keep as my own project" })).not.toBeInTheDocument();
});

test("a link to a build task goes to the team tracker, a learning task stays here", async () => {
  const p = newProject({ teamId: TEAM_ID });
  const { unmount } = open(`/project/${p.id}?focus=r-0-1`);
  await waitFor(() => expect(address()).toBe(`/team/${TEAM_ID}?focus=r-0-1`));
  unmount();
  open(`/project/${p.id}?focus=l-0-0`);
  expect(address()).toBe(`/project/${p.id}?focus=l-0-0`);
});

test("with teams switched off, a team project keeps its local tracker", () => {
  isTeamEnabled.mockReturnValue(false);
  const p = newProject({ teamId: TEAM_ID });
  open(`/project/${p.id}`);
  expect(screen.getByLabelText("Train model")).toBeInTheDocument();
  expect(screen.queryByText(/team/i)).not.toBeInTheDocument();
});
