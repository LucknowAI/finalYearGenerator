import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import TeamPage from "./TeamPage";
import useSession from "../hooks/useSession";
import { loadRepoActivity } from "../services/github";
import { requestReplan } from "../services/generate";
import { createProject, getTeamCopy, listProjects, MAX_PROJECTS } from "../services/projects";
import { setSessionKey } from "../services/session";
import { signIn } from "../services/supabase";
import * as team from "../services/team";

jest.mock("../hooks/useSession");
jest.mock("../services/supabase", () => ({ isTeamEnabled: () => true, signIn: jest.fn() }));
jest.mock("../services/generate", () => ({ ...jest.requireActual("../services/generate"), requestReplan: jest.fn() }));
jest.mock("../services/github", () => ({ ...jest.requireActual("../services/github"), loadRepoActivity: jest.fn() }));
// The server calls are mocked; the pure helpers (toProject, memberStats...) are real.
jest.mock("../services/team", () => {
  const actual = jest.requireActual("../services/team");
  const calls = [
    "getTeam", "createInvite", "revokeInvite", "setMember", "approveMember", "removeMember", "leaveTeam", "setWorkRoles",
    "updateTeam", "savePlan", "setTask", "setTaskDone", "linkCommits", "unlinkCommit", "taskComments", "addComment",
    "deleteComment", "deleteTeam",
  ];
  return { ...actual, ...Object.fromEntries(calls.map((name) => [name, jest.fn()])) };
});

const TEAM = "11111111-1111-4111-8111-111111111111";
const REPO = "https://github.com/me/crop";
const DAY = 24 * 60 * 60 * 1000;
const iso = (daysAgo) => new Date(Date.now() - daysAgo * DAY).toISOString();
const ok = (data = null) => ({ ok: true, data });
const fail = (code, error) => ({ ok: false, code, error });

const PLAN = {
  summary: "", skill_gap: [], architecture: { data_flow: [], components: [], datasets: [] },
  roadmap: [
    { weeks: "1-2", title: "Prepare", goal: "", deliverable: "", tasks: [{ id: "a", text: "Collect leaf images" }, { id: "b", text: "Build login API endpoint" }] },
    { weeks: "3-6", title: "Build", goal: "", deliverable: "", tasks: [{ id: "c", text: "Train the model", how: ["Load the data"] }] },
  ],
};
const member = (id, name, access = "member", more = {}) => ({
  user_id: id, access, status: "active", work_role: "", github_id: `gh-${id}`, github_login: name.toLowerCase(), name, avatar_url: "", joined_at: iso(20), ...more,
});
const row = (taskId, more) => ({ task_id: taskId, assignee: null, due_on: null, done_at: null, done_by: null, commit_sha: null, commit_source: null, ...more });

const makeSnapshot = (access = "admin", more = {}) => ({
  team: {
    id: TEAM, title: "Crop Doctor", plan: PLAN, duration_weeks: 6, started_at: iso(15), repo_url: "https://github.com/me/crop",
    work_roles: ["Frontend", "ML"], plan_version: 3, tags_valid_from: null,
  },
  me: { user_id: "u1", access, status: "active" },
  members: [
    member("u1", "Asha", access, { work_role: "ML" }), member("u2", "Ravi", access === "admin" ? "member" : "admin", { work_role: "Frontend" }), member("u3", "Guide", "viewer"),
  ],
  tasks: [
    row("a", { assignee: "u2", done_at: iso(9), done_by: "u2" }),
    row("c", { assignee: "u1", due_on: "2020-01-05" }),
  ],
  comment_counts: { b: 2 },
  invites: [],
  ...more,
});

const COMMITS = [
  { sha: "ccccccc", message: "fix typo", date: iso(1), url: "u", authorId: "gh-u1", authorLogin: "asha", authorName: "Asha" },
  { sha: "bbbbbbb", message: "login api endpoint", date: iso(2), url: "u", authorId: "gh-u2", authorLogin: "ravi", authorName: "Ravi" },
  { sha: "aaaaaaa", message: "stranger", date: iso(3), url: "u", authorId: "", authorLogin: "", authorName: "PC" },
];

const open = async (snapshot, search = "") => {
  team.getTeam.mockResolvedValue(snapshot.ok === undefined ? ok(snapshot) : snapshot);
  const view = render(
    <MemoryRouter initialEntries={[`/team/${TEAM}${search}`]}>
      <Routes>
        <Route path="/team/:teamId" element={<TeamPage />} />
        <Route path="/projects" element={<p>Project list</p>} />
      </Routes>
    </MemoryRouter>
  );
  await act(async () => {});
  return view;
};
const click = async (element) => { await act(async () => { fireEvent.click(element); }); };
const button = (name, scope = screen) => scope.getByRole("button", { name });
const task = (text) => screen.getByRole("checkbox", { name: new RegExp(text) }).closest("li");

beforeEach(() => {
  window.localStorage.clear();
  Object.values(team).forEach((fn) => fn.mockReset && fn.mockReset().mockResolvedValue(ok()));
  useSession.mockReturnValue({ enabled: true, loading: false, session: { user: { id: "u1" } } });
  signIn.mockReset().mockResolvedValue({ ok: true });
  loadRepoActivity.mockReset().mockResolvedValue({ ok: true, commits: COMMITS, fetchedAt: new Date().toISOString(), repo: "me/crop" });
  team.taskComments.mockResolvedValue(ok([]));
  team.linkCommits.mockResolvedValue(ok(1));
});

describe("page states", () => {
  test("feature off", async () => {
    useSession.mockReturnValue({ enabled: false, loading: false, session: null });
    await open(makeSnapshot());
    expect(screen.getByRole("heading", { name: "Team projects are off" })).toBeInTheDocument();
    expect(team.getTeam).not.toHaveBeenCalled();
  });

  test("signed out: logs in and returns to the same task, without an old login error in the address", async () => {
    useSession.mockReturnValue({ enabled: true, loading: false, session: null });
    signIn.mockResolvedValue({ ok: false, error: "Could not open the GitHub login." });
    await open(makeSnapshot(), "?focus=b&error=access_denied");
    expect(screen.getByRole("alert")).toHaveTextContent("was not completed");
    await click(button("Log in with GitHub"));
    expect(signIn).toHaveBeenCalledWith(`/team/${TEAM}?focus=b`);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not open the GitHub login.");
    expect(team.getTeam).not.toHaveBeenCalled();
  });

  test("pending: waits, checks again, and can withdraw", async () => {
    await open({ team: { id: TEAM, title: "Crop Doctor" }, me: { user_id: "u1", access: "member", status: "pending" } });
    expect(screen.getByText(/waiting for an admin to approve you/i)).toBeInTheDocument();
    expect(getTeamCopy(TEAM)).toBeNull();
    await click(button("Check again"));
    expect(screen.getByText("Still waiting.")).toBeInTheDocument();
    await click(button("Withdraw request"));
    expect(team.leaveTeam).not.toHaveBeenCalled();
    await click(button("Yes, withdraw my request"));
    expect(team.leaveTeam).toHaveBeenCalledWith(TEAM);
    expect(screen.getByText("Project list")).toBeInTheDocument();
  });

  test.each([
    ["not_found", "Team not found"],
    ["removed", "You are not in this team"],
  ])("%s", async (code, title) => {
    await open(fail(code, "x"));
    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
  });

  test("an ended session shows the log in button", async () => {
    await open(fail("not_signed_in", "x"));
    expect(button("Log in with GitHub")).toBeInTheDocument();
  });

  test("error with retry", async () => {
    await open(fail("network", "Could not reach the team server."));
    expect(screen.getByText("Could not reach the team server.")).toBeInTheDocument();
    team.getTeam.mockResolvedValue(ok(makeSnapshot()));
    await click(button("Try again"));
    expect(screen.getByRole("heading", { name: "Crop Doctor" })).toBeInTheDocument();
  });
});

describe("local copy", () => {
  test("is saved on load, with the commits", async () => {
    await open(makeSnapshot());
    const copy = getTeamCopy(TEAM);
    expect(copy.title).toBe("Crop Doctor");
    expect(copy.done).toEqual({ a: true });
    expect(copy.githubCache.commits).toHaveLength(3);
    expect(listProjects()).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Practice viva" })).toHaveAttribute("href", `/project/${copy.id}/viva`);
  });

  test("says so when there is no room, and still works", async () => {
    for (let i = 0; i < MAX_PROJECTS; i += 1) createProject({ title: `P${i}`, plan: PLAN });
    await open(makeSnapshot());
    expect(screen.getByText(/no room to save its own copy/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Practice viva" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /ask ai/i })).not.toBeInTheDocument();
    expect(listProjects()).toHaveLength(MAX_PROJECTS);
    expect(screen.getByText(/last commit yesterday by asha/i)).toBeInTheDocument();
  });
});

describe("tasks", () => {
  test("a member ticks only their own tasks, and the rule is stated", async () => {
    await open(makeSnapshot("member"));
    const other = screen.getByRole("checkbox", { name: "Build login API endpoint" });
    expect(other).toBeDisabled();
    expect(other).toHaveAccessibleDescription(/tick the tasks assigned to you/i);
    expect(within(task("Collect leaf")).getByText("Assigned to Ravi")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Settings" })).not.toBeInTheDocument();
    await click(screen.getByRole("checkbox", { name: /train the model/i }));
    expect(team.setTaskDone).toHaveBeenCalledWith(TEAM, "c", true);
  });

  test("a viewer can change nothing", async () => {
    await open(makeSnapshot("viewer"));
    screen.getAllByRole("checkbox").forEach((box) => expect(box).toBeDisabled());
    expect(screen.queryByRole("button", { name: /my tasks/i })).not.toBeInTheDocument();
    await click(button(/2 comments on build login/i));
    expect(screen.queryByLabelText("Add a comment")).not.toBeInTheDocument();
    expect(team.linkCommits).not.toHaveBeenCalled();
  });

  test("a refused tick goes back and says why", async () => {
    await open(makeSnapshot());
    team.setTaskDone.mockResolvedValue(fail("not_allowed", "You do not have access to do this."));
    await click(screen.getByRole("checkbox", { name: /build login/i }));
    expect(within(task("Build login")).getByRole("alert")).toHaveTextContent("You do not have access");
    expect(screen.getByRole("checkbox", { name: /build login/i })).not.toBeChecked();
  });

  test("overdue shows only on unfinished tasks", async () => {
    await open(makeSnapshot());
    expect(within(task("Train the model")).getByText("Overdue")).toBeInTheDocument();
    expect(screen.getAllByText("Overdue")).toHaveLength(1);
  });

  test("filters; a task being edited stays listed until the focus leaves it", async () => {
    await open(makeSnapshot());
    await click(button(/my tasks \(1\)/i));
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    await click(button(/unassigned \(1\)/i));
    const select = screen.getByLabelText(/assigned to: build login/i);
    act(() => select.focus());
    const after = makeSnapshot();
    after.tasks.push(row("b", { assignee: "u2" }));
    team.getTeam.mockResolvedValue(ok(after));
    await act(async () => { fireEvent.change(select, { target: { value: "u2" } }); });
    expect(team.setTask).toHaveBeenCalledWith(TEAM, "b", { assignee: "u2" });
    expect(select).toHaveFocus();
    act(() => button(/^all/i).focus());
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByText("Every task has someone on it.")).toBeInTheDocument();
  });

  test("viewers cannot be picked, and only the changed field is sent", async () => {
    await open(makeSnapshot());
    const select = screen.getByLabelText(/assigned to: train the model/i);
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Nobody", "Asha, ML", "Ravi, Frontend"]);
    const due = screen.getByLabelText(/due date: train the model/i);
    await act(async () => { fireEvent.change(due, { target: { value: "0002-02-01" } }); });
    expect(team.setTask).not.toHaveBeenCalled(); // the year is still being typed
    await act(async () => { fireEvent.change(due, { target: { value: "2027-02-01" } }); });
    expect(team.setTask).toHaveBeenCalledTimes(1);
    expect(team.setTask).toHaveBeenCalledWith(TEAM, "c", { dueOn: "2027-02-01" });
  });

  test("a credited viewer is not shown as someone who left", async () => {
    const snapshot = makeSnapshot();
    snapshot.members[1].access = "viewer";
    await open(snapshot);
    const names = () => within(screen.getByLabelText(/assigned to: collect leaf/i)).getAllByRole("option").map((o) => o.textContent);
    expect(names()).toContain("Ravi (viewer)");
    const left = makeSnapshot();
    left.members[1].status = "removed";
    team.getTeam.mockResolvedValue(ok(left));
    await act(async () => { fireEvent(window, new Event("focus")); });
    expect(names()).toContain("Ravi (left)");
  });

  test("quick changes to both fields are both sent", async () => {
    await open(makeSnapshot());
    await act(async () => {
      fireEvent.change(screen.getByLabelText(/assigned to: build login/i), { target: { value: "u2" } });
      fireEvent.change(screen.getByLabelText(/due date: build login/i), { target: { value: "2027-02-01" } });
    });
    expect(Object.assign({}, ...team.setTask.mock.calls.map(([, , part]) => part))).toEqual({ assignee: "u2", dueOn: "2027-02-01" });
  });

  test("comments: read, add and delete", async () => {
    team.taskComments.mockResolvedValue(ok([{ id: "k1", user_id: "u2", body: "Which <b>endpoint</b>?", created_at: iso(1), name: "Ravi", github_login: "ravi" }]));
    team.addComment.mockResolvedValue(ok({ id: "k2", user_id: "u1", body: "The login one", created_at: iso(0), name: "Asha", github_login: "asha" }));
    await open(makeSnapshot());
    await click(button(/2 comments on build login/i));
    expect(screen.getByText("Which <b>endpoint</b>?")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Add a comment"), { target: { value: "The login one" } });
    await click(button("Add comment"));
    expect(team.addComment).toHaveBeenCalledWith(TEAM, "b", "The login one");
    expect(screen.getByText("The login one")).toBeInTheDocument();
    await click(button("Delete by Ravi"));
    await click(button("Delete comment? by Ravi"));
    expect(team.deleteComment).toHaveBeenCalledWith("k1");
    expect(screen.queryByText("Which <b>endpoint</b>?")).not.toBeInTheDocument();
  });

  test("?focus opens the task; a deleted one is explained", async () => {
    jest.useFakeTimers();
    await open(makeSnapshot(), "?tab=team&focus=b");
    act(() => { jest.runOnlyPendingTimers(); });
    expect(task("Build login")).toHaveFocus();
    jest.useRealTimers();
  });
  test("?focus on a deleted task explains it", async () => {
    await open(makeSnapshot(), "?focus=gone");
    expect(await screen.findByText(/no longer in the plan/i)).toBeInTheDocument();
  });
});

describe("commits", () => {
  test("tags are linked after loading, and a similar commit can be confirmed or dismissed", async () => {
    loadRepoActivity.mockResolvedValue({
      ok: true, fetchedAt: new Date().toISOString(), repo: "me/crop",
      commits: [{ ...COMMITS[0], sha: "ddddddd", message: "#T2-1 train" }, ...COMMITS],
    });
    await open(makeSnapshot());
    expect(team.linkCommits).toHaveBeenCalledWith(TEAM, [{ task_id: "c", sha: "ddddddd", source: "tag" }], REPO);
    expect(screen.getByText("Linked 1 task to commits by their tags.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Commits refreshed" })).toBeDisabled();

    await click(button("Link commit bbbbbbb to Build login API endpoint"));
    expect(team.linkCommits).toHaveBeenLastCalledWith(TEAM, [{ task_id: "b", sha: "bbbbbbb", source: "confirmed" }], REPO);
    const no = button("Not this for Build login API endpoint");
    act(() => no.focus());
    await click(no);
    expect(document.body).not.toHaveFocus();
    expect(screen.queryByText(/do these commits belong/i)).not.toBeInTheDocument();
    expect(getTeamCopy(TEAM).dismissedMatches).toEqual({ b: ["bbbbbbb"] });
  });

  test("members get suggestions only for their own tasks", async () => {
    await open(makeSnapshot("member"));
    expect(screen.queryByText(/do these commits belong/i)).not.toBeInTheDocument();
  });

  test("a GitHub error is shown and not retried in a loop", async () => {
    loadRepoActivity.mockResolvedValue({ ok: false, error: "GitHub limit reached, try again later." });
    await open(makeSnapshot());
    expect(screen.getByRole("alert")).toHaveTextContent("GitHub limit reached");
    expect(loadRepoActivity).toHaveBeenCalledTimes(1);
    await click(button("Refresh commits"));
    expect(loadRepoActivity).toHaveBeenCalledTimes(2);
  });

  test("no repo: nothing is loaded", async () => {
    const snapshot = makeSnapshot();
    snapshot.team.repo_url = "";
    await open(snapshot);
    expect(loadRepoActivity).not.toHaveBeenCalled();
    expect(screen.getByText(/no github repository is linked yet/i)).toBeInTheDocument();
  });

  test("a linked commit can be opened and unlinked", async () => {
    await open(makeSnapshot("admin", { tasks: [row("b", { commit_sha: "bbbbbbb1234", commit_source: "tag" })] }));
    expect(screen.getByRole("link", { name: /commit bbbbbbb for build login/i })).toHaveAttribute("href", "https://github.com/me/crop/commit/bbbbbbb1234");
    await click(button("Unlink commit from Build login API endpoint"));
    expect(team.unlinkCommit).toHaveBeenCalledWith(TEAM, "b");
  });
});

describe("team tab", () => {
  test("tabs follow the arrow keys", async () => {
    await open(makeSnapshot());
    const tasks = screen.getByRole("tab", { name: "Tasks" });
    tasks.focus();
    await act(async () => { fireEvent.keyDown(tasks, { key: "ArrowRight" }); });
    expect(screen.getByRole("tab", { name: "Team" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Team" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: "Team" })).toBeInTheDocument();
  });

  test("the register: a column per week, ticks and commits in words, blank weeks, no viewers", async () => {
    await open(makeSnapshot(), "?tab=team");
    const table = screen.getByRole("table", { name: /tasks finished and commits/i });
    expect(within(table).getAllByRole("columnheader", { name: /^week \d/i })).toHaveLength(6);
    expect(within(table).getByRole("columnheader", { name: /^week 3 ?, this week$/i })).toBeInTheDocument();
    const ravi = within(table).getByRole("rowheader", { name: /ravi/i }).closest("tr");
    // his task was finished 9 days ago, his commit was 2 days ago, and the project is 15 days old
    const cells = within(ravi).getAllByRole("cell").slice(1).map((c) => (c.querySelector(".sr-only") || c).textContent);
    expect(cells).toEqual(["1 task finished", "1 commit", "", "", "", ""]);
    expect(within(ravi).queryByText(/absent|none/i)).not.toBeInTheDocument();
    expect(within(table).queryByRole("rowheader", { name: /guide/i })).not.toBeInTheDocument();
    expect(screen.getByText("1 commit is not connected to any GitHub account.")).toBeInTheDocument();
    expect(screen.getByText(/default branch/i)).toBeInTheDocument();
    expect(screen.getByText("1 task finished, 1 assigned. 1 commit, the last one 2 days ago.")).toBeInTheDocument();
  });

  test("someone removed keeps their row for finished work", async () => {
    const snapshot = makeSnapshot();
    snapshot.members[1].status = "removed";
    await open(snapshot, "?tab=team");
    expect(screen.getByRole("rowheader", { name: "Ravi No longer in the team" })).toBeInTheDocument();
    await click(button("Restore Ravi"));
    expect(team.approveMember).toHaveBeenCalledWith(TEAM, "u2");
  });

  test("approve and decline requests", async () => {
    const snapshot = makeSnapshot();
    snapshot.members.push(member("u9", "Neha", "member", { status: "pending" }));
    await open(snapshot, "?tab=team");
    expect(screen.getByRole("tab", { name: "Team (1 waiting)" })).toBeInTheDocument();
    await click(button("Approve Neha"));
    expect(team.approveMember).toHaveBeenCalledWith(TEAM, "u9");
    expect(screen.getByText("Approved Neha.")).toBeInTheDocument();
    await click(button("Decline Neha"));
    await click(button("Decline request? Neha"));
    expect(team.removeMember).toHaveBeenCalledWith(TEAM, "u9");
  });

  test("access changes are saved with a button and send only what changed", async () => {
    await open(makeSnapshot(), "?tab=team");
    fireEvent.change(screen.getByLabelText("Access of Ravi"), { target: { value: "viewer" } });
    expect(team.setMember).not.toHaveBeenCalled();
    await click(button("Save changes to Ravi"));
    expect(team.setMember).toHaveBeenCalledWith(TEAM, "u2", { access: "viewer", workRole: undefined });
  });

  test("a member sees no controls and can leave", async () => {
    await open(makeSnapshot("member"), "?tab=team");
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^remove/i })).not.toBeInTheDocument();
    await click(button("Leave team"));
    await click(button("Yes, leave this team"));
    expect(team.leaveTeam).toHaveBeenCalledWith(TEAM);
    expect(screen.getByText("Project list")).toBeInTheDocument();
  });

  test("someone with credit is told an admin must restore them, also as a viewer", async () => {
    const snapshot = makeSnapshot("viewer");
    snapshot.tasks[0].done_by = "u1";
    const view = await open(snapshot, "?tab=team");
    expect(screen.getByText(/an admin has to restore you before/i)).toBeInTheDocument();
    view.unmount();
    await open(makeSnapshot("viewer"), "?tab=team");
    expect(screen.getByText(/need a working invite link/i)).toBeInTheDocument();
  });

  test("a failed change is explained in that member's row; Cancel keeps the focus there", async () => {
    await open(makeSnapshot(), "?tab=team");
    team.setMember.mockResolvedValueOnce(fail("last_admin", "A team needs at least one admin."));
    const access = screen.getByLabelText("Access of Asha");
    fireEvent.change(access, { target: { value: "member" } });
    await click(button("Save changes to Asha"));
    expect(within(access.closest("li")).getByRole("alert")).toHaveTextContent("at least one admin");
    await click(button("Cancel"));
    expect(access).toHaveFocus();
  });

  test("two approvals in a row both happen, and a failed one keeps its error", async () => {
    const snapshot = makeSnapshot();
    snapshot.members.push(member("u8", "Vee", "member", { status: "pending" }), member("u9", "Wee", "member", { status: "pending" }));
    await open(snapshot, "?tab=team");
    team.approveMember.mockResolvedValueOnce(fail("network", "Could not reach the team server."));
    const [vee, wee] = [button("Approve Vee"), button("Approve Wee")];
    await act(async () => { fireEvent.click(vee); fireEvent.click(vee); fireEvent.click(wee); });
    expect(team.approveMember.mock.calls.map(([, id]) => id)).toEqual(["u8", "u9"]);
    expect(within(vee.closest("li")).getByRole("alert")).toHaveTextContent("Could not reach");
    expect(screen.getByText("Approved Wee.")).toBeInTheDocument();
  });

  test("commits by people outside the team are named, without the email advice", async () => {
    loadRepoActivity.mockResolvedValue({ ok: true, fetchedAt: new Date().toISOString(), repo: "me/crop",
      commits: [{ ...COMMITS[0], authorId: "999", authorLogin: "notjoined" }] });
    await open(makeSnapshot(), "?tab=team");
    expect(screen.getByText(/1 commit is from GitHub accounts that are not in this team: notjoined/)).toBeInTheDocument();
    expect(screen.queryByText(/user\.email/)).not.toBeInTheDocument();
    expect(screen.queryByText(/only the newest/i)).not.toBeInTheDocument();
  });

  test("says when older commits are left out", async () => {
    loadRepoActivity.mockResolvedValue({ ok: true, fetchedAt: new Date().toISOString(), repo: "me/crop",
      commits: Array.from({ length: 300 }, (_, i) => ({ ...COMMITS[0], sha: (0xa000000 + i).toString(16) })) });
    await open(makeSnapshot(), "?tab=team");
    expect(screen.getByText(/only the newest 300 commits are counted/i)).toBeInTheDocument();
  });

  test("the only admin is told what to do instead of leaving", async () => {
    await open(makeSnapshot(), "?tab=team");
    expect(screen.getByText(/you are the only admin/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Leave team" })).not.toBeInTheDocument();
  });
});

describe("settings", () => {
  const invite = (more) => ({
    id: "i1", team_id: TEAM, token: "a".repeat(32), access: "member", work_role: "ML", needs_approval: true, max_uses: 5, uses: 1,
    expires_at: iso(-3), revoked_at: null, created_by: "u1", created_at: iso(1), ...more,
  });

  test("others cannot open Settings by its address", async () => {
    await open(makeSnapshot("member"), "?tab=settings");
    expect(screen.getByRole("tab", { name: "Tasks" })).toHaveAttribute("aria-selected", "true");
  });

  test("creates an invite with approval on by default", async () => {
    await open(makeSnapshot(), "?tab=settings");
    expect(screen.getByRole("checkbox", { name: /approve each person/i })).toBeChecked();
    fireEvent.change(screen.getByLabelText("Work role"), { target: { value: "ML" } });
    fireEvent.change(screen.getByLabelText("Expires in"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("How many people can use it"), { target: { value: "2" } });
    await click(button("Create invite link"));
    expect(team.createInvite).toHaveBeenCalledWith(TEAM, { access: "member", workRole: "ML", days: 3, maxUses: 2, needsApproval: true });
  });

  test("lists, copies and cancels working links; old ones are apart", async () => {
    const writeText = jest.fn().mockResolvedValue();
    Object.assign(navigator, { clipboard: { writeText } });
    await open(makeSnapshot("admin", { invites: [invite(), invite({ id: "i2", expires_at: iso(1) })] }), "?tab=settings");
    expect(screen.getByText("Links that no longer work (1)")).toBeInTheDocument();
    await click(button("Copy link"));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/join#${"a".repeat(32)}`);
    await click(button("Cancel link"));
    await click(button("Cancel this link?"));
    expect(team.revokeInvite).toHaveBeenCalledWith("i1");
  });

  test("work roles: add, refuse a duplicate, delete", async () => {
    await open(makeSnapshot(), "?tab=settings");
    fireEvent.change(screen.getByLabelText("New work role"), { target: { value: "ml" } });
    await click(button("Add role"));
    expect(screen.getByText("“ml” is already in the list.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("New work role"), { target: { value: "Testing" } });
    await click(button("Add role"));
    expect(team.setWorkRoles).toHaveBeenCalledWith(TEAM, ["Frontend", "ML", "Testing"], ["Frontend", "ML"]);
    await click(button("Delete ML"));
    await click(button("Delete role? ML"));
    expect(team.setWorkRoles).toHaveBeenLastCalledWith(TEAM, ["Frontend"], ["Frontend", "ML"]);
  });

  test("plan: add, edit and delete a task", async () => {
    await open(makeSnapshot(), "?tab=settings");
    await click(button("Add a task to Build"));
    fireEvent.change(screen.getByLabelText("New task"), { target: { value: "Test the model" } });
    await click(button("Save task"));
    let [, plan, version] = team.savePlan.mock.calls[0];
    expect(version).toBe(3);
    expect(plan.roadmap[1].tasks.map((t) => t.text)).toEqual(["Train the model", "Test the model"]);
    expect(plan.roadmap[1].tasks[1].id).toBeTruthy();

    await click(button("Edit Collect leaf images"));
    fireEvent.change(screen.getByLabelText("Edit task"), { target: { value: "Collect 500 images" } });
    await click(button("Save task"));
    [, plan] = team.savePlan.mock.calls[1];
    expect(plan.roadmap[0].tasks[0]).toEqual({ id: "a", text: "Collect 500 images" });

    await click(button("Delete Train the model"));
    await click(button("Delete task? Train the model"));
    [, plan] = team.savePlan.mock.calls[2];
    expect(plan.roadmap[1].tasks).toEqual([]);
  });

  test("a plan changed by someone else: says so, keeps the text, then saves on the new plan", async () => {
    await open(makeSnapshot(), "?tab=settings");
    await click(button("Edit Collect leaf images"));
    fireEvent.change(screen.getByLabelText("Edit task"), { target: { value: "Collect 500 images" } });
    const newer = makeSnapshot();
    newer.team = { ...newer.team, plan_version: 4 };
    team.getTeam.mockResolvedValue(ok(newer));
    await act(async () => { fireEvent(window, new Event("focus")); });
    team.savePlan.mockResolvedValueOnce(fail("stale_plan", "Someone else changed the plan."));
    await click(button("Save task"));
    expect(team.savePlan.mock.calls[0][2]).toBe(3); // the version it was opened on
    expect(screen.getByRole("alert")).toHaveTextContent("Someone else changed the plan.");
    expect(screen.getByLabelText("Edit task")).toHaveValue("Collect 500 images");
    await click(button("Save task"));
    expect(team.savePlan.mock.calls[1][2]).toBe(4);
  });

  test("re-plan goes through the dialog and drops a task finished meanwhile", async () => {
    setSessionKey("k");
    requestReplan.mockResolvedValue({ ok: true, replan: { summary: "", dropped: [{ id: "b", reason: "No time" }], phases: [
      { weeks: "3-6", title: "Rest", tasks: [{ keep_id: "a", text: "Collect leaf images" }, { keep_id: "c", text: "Train the model" }] },
    ] } });
    await open(makeSnapshot(), "?tab=settings");
    await click(button("Re-plan remaining weeks"));
    await click(button("Re-plan"));
    await click(button("Apply new plan"));
    const [, plan] = team.savePlan.mock.calls[0];
    expect(plan.roadmap.map((ph) => ph.tasks.map((t) => t.id))).toEqual([["a"], ["c"]]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  const replanTo = async (replan) => {
    setSessionKey("k");
    requestReplan.mockResolvedValue({ ok: true, replan });
    await click(button("Re-plan remaining weeks"));
    await click(button("Re-plan"));
  };

  test("a re-plan that was not saved stays in the dialog", async () => {
    await open(makeSnapshot(), "?tab=settings");
    await replanTo({ summary: "", dropped: [{ id: "b", reason: "x" }], phases: [{ weeks: "3-6", title: "Rest", tasks: [{ keep_id: "c", text: "Train the model" }] }] });
    team.savePlan.mockResolvedValueOnce(fail("network", "Could not reach the team server."));
    await click(button("Apply new plan"));
    expect(within(screen.getByRole("dialog")).getByRole("alert")).toHaveTextContent("Could not reach");
    await click(button("Apply new plan"));
    expect(team.savePlan).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("New plan saved.")).toBeInTheDocument();
  });

  test("a task finished or reopened during a re-plan is not lost", async () => {
    await open(makeSnapshot(), "?tab=settings");
    // "a" was finished, so the AI never saw it, and it dropped "b"
    await replanTo({ summary: "", dropped: [{ id: "b", reason: "x" }], phases: [{ weeks: "3-6", title: "Rest", tasks: [{ keep_id: "c", text: "Train the model" }] }] });
    const now = makeSnapshot();
    now.tasks = [row("b", { assignee: "u2", done_at: iso(0), done_by: "u2" })];
    team.getTeam.mockResolvedValue(ok(now));
    team.savePlan.mockResolvedValueOnce(fail("stale_plan", "Someone finished a task."));
    await click(button("Apply new plan"));
    await click(button("Apply new plan"));
    const [, plan] = team.savePlan.mock.calls[1];
    expect(plan.roadmap.map((ph) => ph.tasks.map((t) => t.id))).toEqual([["b"], ["c", "a"]]);
  });

  test("the plan: errors show in the form, focus returns to its button, and finished tasks are dropped knowingly", async () => {
    await open(makeSnapshot(), "?tab=settings");
    team.savePlan.mockResolvedValueOnce(fail("network", "Could not reach the team server."));
    await click(button("Edit Train the model"));
    await click(button("Save task"));
    expect(within(screen.getByLabelText("Edit task").closest("form")).getByRole("alert")).toHaveTextContent("Could not reach");
    fireEvent.keyDown(screen.getByLabelText("Edit task"), { key: "Escape" });
    expect(button("Edit Train the model")).toHaveFocus();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await click(button("Add a task to Build"));
    await click(button("Cancel"));
    expect(button("Add a task to Build")).toHaveFocus();
    await click(button("Delete Collect leaf images"));
    await click(button("Delete task? Collect leaf images"));
    expect(team.savePlan).toHaveBeenLastCalledWith(TEAM, expect.anything(), 3, ["a"]);
  });

  test("details: sends only what changed", async () => {
    await open(makeSnapshot(), "?tab=settings");
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Crop Doctor 2" } });
    await click(button("Save changes"));
    expect(team.updateTeam).toHaveBeenCalledWith(TEAM, { title: "Crop Doctor 2", repoUrl: undefined, startedAt: undefined });
  });

  test("delete needs the title, as the browser shows it", async () => {
    const snapshot = makeSnapshot();
    snapshot.team.title = "Crop  Doctor";
    await open(snapshot, "?tab=settings");
    expect(button("Delete team")).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/type the team title/i), { target: { value: "Crop Doctor" } });
    await click(button("Delete team"));
    expect(team.deleteTeam).toHaveBeenCalledWith(TEAM);
    await waitFor(() => expect(screen.getByText("Project list")).toBeInTheDocument());
  });
});
