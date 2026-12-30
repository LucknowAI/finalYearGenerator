import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ProjectsPage from "./ProjectsPage";
import { createProject, updateProject } from "../services/projects";
import { isTeamEnabled, onSession } from "../services/supabase";
import { myTeams } from "../services/team";

jest.mock("../services/supabase");
jest.mock("../services/team", () => ({ ...jest.requireActual("../services/team"), myTeams: jest.fn() }));

const TEAM_ID = "11111111-1111-4111-8111-111111111111";
const PLAN = { skill_gap: [], architecture: {}, roadmap: [{ weeks: "1-4", title: "Build", tasks: ["Train model"] }] };
const session = (id) => ({ access_token: id, user: { id, user_metadata: { user_name: id } } });
let setSession;

const open = () => render(<MemoryRouter><ProjectsPage /></MemoryRouter>);

beforeEach(() => {
  window.localStorage.clear();
  isTeamEnabled.mockReturnValue(true);
  onSession.mockImplementation((cb) => { setSession = cb; cb(null); return () => {}; });
});

test("nothing about teams when the feature is off", () => {
  isTeamEnabled.mockReturnValue(false);
  const p = createProject({ title: "Crop Doctor", plan: PLAN });
  updateProject(p.id, { teamId: TEAM_ID });
  open();
  expect(screen.getByRole("link", { name: /crop doctor/i })).toBeInTheDocument();
  expect(screen.getByText(/saved in this browser only/i)).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent(/team/i);
  expect(onSession).not.toHaveBeenCalled();
});

test("signed out: asks to log in, and marks the project that has a team", () => {
  const p = createProject({ title: "Crop Doctor", plan: PLAN });
  updateProject(p.id, { teamId: TEAM_ID });
  open();
  expect(screen.getByRole("button", { name: "Log in with GitHub" })).toBeInTheDocument();
  expect(screen.getByText("Building with a team")).toBeInTheDocument();
  expect(screen.queryByText(/this browser only/i)).not.toBeInTheDocument();
  expect(myTeams).not.toHaveBeenCalled();
});

test("lists my teams, with waiting ones marked", async () => {
  myTeams.mockResolvedValue({ ok: true, data: [
    { id: "t1", title: "Crop Doctor", access: "admin", status: "active", members: 1, done: 2, total: 9 },
    { id: "t2", title: "Bus Tracker", access: "member", status: "pending" },
  ] });
  open();
  act(() => setSession(session("riya")));
  const section = within(screen.getByRole("region", { name: "Team projects" }));
  const first = await section.findByRole("link", { name: /crop doctor/i });
  expect(first).toHaveAttribute("href", "/team/t1");
  expect(first).toHaveTextContent("Admin");
  expect(first).toHaveTextContent("1 person");
  expect(first).toHaveTextContent("2 of 9 tasks done");
  const second = section.getByRole("link", { name: /bus tracker/i });
  expect(second).toHaveTextContent("Waiting for an admin to approve you");
  expect(second).not.toHaveTextContent("undefined");
  expect(section.getByText("@riya")).toBeInTheDocument();
});

test("another account never sees the teams of the one before", async () => {
  let answer;
  myTeams.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; })).mockResolvedValueOnce({ ok: true, data: [] });
  open();
  act(() => setSession(session("riya")));
  act(() => setSession(session("aman")));
  await act(async () => answer({ ok: true, data: [{ id: "t1", title: "Secret", access: "admin", status: "active", members: 1, done: 0, total: 1 }] }));
  expect(await screen.findByText(/you are not in a team yet/i)).toBeInTheDocument();
  expect(screen.queryByText("Secret")).not.toBeInTheDocument();
});

test("a failed load can be tried again", async () => {
  myTeams.mockResolvedValueOnce({ ok: false, code: "network", error: "No internet." }).mockResolvedValueOnce({ ok: true, data: [] });
  open();
  act(() => setSession(session("riya")));
  expect(await screen.findByRole("alert")).toHaveTextContent("No internet.");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText(/you are not in a team yet/i)).toBeInTheDocument();
});
