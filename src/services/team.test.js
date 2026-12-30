import * as team from "./team";
import { getClient, isTeamEnabled } from "./supabase";
import { suggestMatches } from "./github";
import { scheduleStatus } from "./schedule";

jest.mock("./supabase", () => ({ getClient: jest.fn(), isTeamEnabled: jest.fn() }));

const TEAM = "11111111-2222-4333-8444-555555555555";
const REPO = "https://github.com/asha/crop";
const rpc = jest.fn();
beforeEach(() => {
  isTeamEnabled.mockReturnValue(true);
  getClient.mockResolvedValue({ rpc });
  rpc.mockResolvedValue({ data: null, error: null, status: 200 });
});

const PLAN = {
  summary: "s",
  skill_gap: [{ skill: "X", learning_tasks: [{ id: "l-0-0", task: "Learn" }] }],
  roadmap: [
    { title: "Setup", weeks: "1-2", tasks: [{ id: "a", text: "Install tools" }, { id: "b", text: "Collect leaf images" }] },
    { title: "Build", weeks: "3-4", tasks: [{ id: "c", text: "Build login API" }] },
  ],
};
const row = (taskId, extra = {}) => ({
  task_id: taskId, assignee: null, due_on: null, done_at: null, done_by: null, commit_sha: null, commit_source: null, ...extra,
});
const member = (id, extra = {}) => ({ user_id: id, access: "member", status: "active", work_role: "", github_id: "", github_login: id, ...extra });
const snapshot = ({ team: t = {}, ...extra } = {}) => ({
  team: { id: TEAM, title: "Crop", plan: PLAN, duration_weeks: 4, started_at: "2026-01-05T00:00:00", repo_url: REPO,
    work_roles: [], plan_version: 1, tags_valid_from: null, ...t },
  me: { user_id: "u1", access: "admin", status: "active" },
  members: [], tasks: [], comment_counts: {}, invites: [], ...extra,
});

// ---------------------------------------------------------------- calls
test.each([
  ["myTeams", [], "my_teams", undefined],
  ["getTeam", [TEAM], "get_team", { p_team: TEAM }],
  ["invitePreview", ["tok"], "invite_preview", { p_token: "tok" }],
  ["joinTeam", ["tok"], "join_team", { p_token: "tok" }],
  ["createInvite", [TEAM, { access: "member", workRole: "ML", days: 7, maxUses: 4, needsApproval: false }], "create_invite",
    { p_team: TEAM, p_access: "member", p_work_role: "ML", p_days: 7, p_max_uses: 4, p_needs_approval: false }],
  ["createInvite", [TEAM, { access: "viewer", days: 7, maxUses: 4 }], "create_invite",
    { p_team: TEAM, p_access: "viewer", p_work_role: "", p_days: 7, p_max_uses: 4, p_needs_approval: true }],
  ["revokeInvite", ["i"], "revoke_invite", { p_invite: "i" }],
  ["setMember", [TEAM, "u", { access: "admin", workRole: "" }], "set_member", { p_team: TEAM, p_user: "u", p_access: "admin", p_work_role: "" }],
  ["approveMember", [TEAM, "u"], "approve_member", { p_team: TEAM, p_user: "u" }],
  ["removeMember", [TEAM, "u"], "remove_member", { p_team: TEAM, p_user: "u" }],
  ["leaveTeam", [TEAM], "leave_team", { p_team: TEAM }],
  ["setMember", [TEAM, "u", { workRole: "ML" }], "set_member", { p_team: TEAM, p_user: "u", p_access: null, p_work_role: "ML" }],
  ["setWorkRoles", [TEAM, ["ML"], ["Docs"]], "set_work_roles", { p_team: TEAM, p_roles: ["ML"], p_from: ["Docs"] }],
  ["updateTeam", [TEAM, { title: "T" }], "update_team", { p_team: TEAM, p_title: "T", p_repo_url: null, p_started_at: null }],
  ["updateTeam", [TEAM, { repoUrl: "github.com/asha/crop.git" }], "update_team", { p_team: TEAM, p_title: null, p_repo_url: REPO, p_started_at: null }],
  ["updateTeam", [TEAM, { repoUrl: "" }], "update_team", { p_team: TEAM, p_title: null, p_repo_url: "", p_started_at: null }],
  ["savePlan", [TEAM, PLAN, 3], "save_plan", { p_team: TEAM, p_plan: PLAN, p_version: 3, p_drop_finished: [] }],
  ["savePlan", [TEAM, PLAN, 3, ["z"]], "save_plan", { p_team: TEAM, p_plan: PLAN, p_version: 3, p_drop_finished: ["z"] }],
  ["setTask", [TEAM, "a", { assignee: "", dueOn: "" }], "set_task",
    { p_team: TEAM, p_task: "a", p_assignee: null, p_due: null, p_set_assignee: true, p_set_due: true }],
  ["setTask", [TEAM, "a", { dueOn: "2026-12-30" }], "set_task",
    { p_team: TEAM, p_task: "a", p_assignee: null, p_due: "2026-12-30", p_set_assignee: false, p_set_due: true }],
  ["setTaskDone", [TEAM, "a", true], "set_task_done", { p_team: TEAM, p_task: "a", p_done: true }],
  ["unlinkCommit", [TEAM, "a"], "unlink_commit", { p_team: TEAM, p_task: "a" }],
  ["taskComments", [TEAM, "a"], "task_comments", { p_team: TEAM, p_task: "a" }],
  ["addComment", [TEAM, "a", " hi "], "add_comment", { p_team: TEAM, p_task: "a", p_body: "hi" }],
  ["deleteComment", ["c"], "delete_comment", { p_comment: "c" }],
  ["deleteTeam", [TEAM], "delete_team", { p_team: TEAM }],
])("%s(%j) calls %s", async (name, args, fn, params) => {
  expect((await team[name](...args)).ok).toBe(true);
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenCalledWith(fn, params);
});

test("createTeam sends the plan and finished roadmap tasks, and nothing personal", async () => {
  rpc.mockResolvedValue({ data: TEAM, error: null, status: 200 });
  const result = await team.createTeam({
    title: " Crop ", plan: PLAN, durationWeeks: 6, startedAt: new Date(2026, 0, 5, 18).toISOString(), createdAt: "2026-01-01T00:00:00.000Z",
    repoUrl: `${REPO}/`, done: { a: true, c: true, "l-0-0": true, gone: true }, doneAt: { a: "2026-01-06T00:00:00.000Z" },
    chats: { x: [{ role: "user", content: "SECRET" }] }, reportInfo: { studentNames: "SECRET" }, reports: [{ text: "SECRET" }],
    ideaMarkdown: "SECRET", vivas: ["SECRET"],
  });
  expect(result).toEqual({ ok: true, data: TEAM });
  expect(rpc).toHaveBeenCalledWith("create_team", {
    p_title: "Crop", p_plan: PLAN, p_duration_weeks: 6, p_started_at: new Date(2026, 0, 5).toISOString(), p_repo_url: REPO,
    p_done: { a: "2026-01-06T00:00:00.000Z", c: null },
  });
  expect(JSON.stringify(rpc.mock.calls)).not.toContain("SECRET");
});

const CODES = ["not_signed_in", "no_github", "not_found", "not_allowed", "last_admin", "stale_plan", "invalid", "limit",
  "invite_invalid", "invite_expired", "invite_revoked", "invite_full", "removed"];
test("every database code has its own sentence", async () => {
  const seen = new Set();
  for (const code of CODES) {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: code }, status: 400 });
    const r = await team.joinTeam("t"); // eslint-disable-line no-await-in-loop
    expect(r).toEqual({ ok: false, code, error: expect.stringMatching(/^[A-Z].*\.$/) });
    seen.add(r.error);
  }
  expect(seen.size).toBe(CODES.length);
});

test.each([
  [{ code: "PGRST303", message: "JWT expired" }, 401, "not_signed_in"],
  [{ code: "42501", message: "permission denied for function my_teams" }, 401, "not_signed_in"],
  [{ code: "22P02", message: "invalid input syntax for type uuid" }, 400, "invalid"],
  [{ code: "", message: "TypeError: Failed to fetch" }, 0, "network"],
  [{ code: "PGRST202", message: "Could not find the function" }, 404, "unknown"],
  [{ code: "P0001", message: "something else" }, 400, "unknown"],
  [{ message: "toString" }, 500, "unknown"],
])("other error %j (HTTP %p) becomes %s, without the raw message", async (error, status, code) => {
  rpc.mockResolvedValue({ data: null, error, status });
  const r = await team.myTeams();
  expect(r).toMatchObject({ ok: false, code });
  expect(r.error).not.toContain(error.message);
});

test("limits say what the limit is", async () => {
  rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "limit" }, status: 400 });
  expect((await team.createTeam({ title: "x", plan: PLAN })).error).toMatch(/20 teams/);
  expect((await team.createInvite(TEAM, {})).error).toMatch(/20 working invite links/);
});

test("nothing is called when the feature is off, the id is not one, or the repo link is wrong", async () => {
  expect(await team.getTeam("nope")).toMatchObject({ ok: false, code: "not_found" });
  expect(await team.updateTeam(TEAM, { repoUrl: "https://gitlab.com/a/b" })).toMatchObject({ ok: false, code: "invalid", error: expect.stringMatching(/GitHub/) });
  isTeamEnabled.mockReturnValue(false);
  expect(await team.myTeams()).toMatchObject({ ok: false, code: "disabled" });
  expect(rpc).not.toHaveBeenCalled();
});

test("a client that cannot load is a network error, not a crash", async () => {
  getClient.mockRejectedValue(new Error("ChunkLoadError"));
  expect(await team.myTeams()).toMatchObject({ ok: false, code: "network" });
});

test("linkCommits sends at most 200 links per call and adds up the results", async () => {
  expect(await team.linkCommits(TEAM, [])).toEqual({ ok: true, data: 0 });
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValueOnce({ data: 200, error: null }).mockResolvedValueOnce({ data: 3, error: null });
  const links = Array.from({ length: 205 }, (_, i) => ({ task_id: `t${i}`, sha: "abcdef0", source: "tag" }));
  expect(await team.linkCommits(TEAM, links, REPO)).toEqual({ ok: true, data: 203 });
  expect(rpc.mock.calls[1][1].p_repo_url).toBe(REPO);
  expect(rpc.mock.calls.map(([, a]) => a.p_links.length)).toEqual([200, 5]);
});

// ---------------------------------------------------------------- pure helpers
test("invite links keep the token after the #", () => {
  const token = "0123456789abcdef0123456789abcdef";
  const link = team.inviteLink(token);
  expect(link).toBe(`${window.location.origin}/join#${token}`);
  expect(new URL(link).pathname).toBe("/join");
  expect(team.tokenFromHash(new URL(link).hash)).toBe(token);
  ["", "#", null, undefined, "#error=access_denied", `#${token}0`, `#${token.slice(1)}`].forEach((h) => expect(team.tokenFromHash(h)).toBe(""));
});

test("toProject gives the tracker's code a normal project", () => {
  const sha = "abcdef0123456789abcdef0123456789abcdef01";
  const s = snapshot({ tasks: [
    row("a", { done_at: "2026-01-06T10:00:00Z", done_by: "u1", commit_sha: sha, commit_source: "confirmed" }),
    row("b", { done_by: "u1" }), // done before the team existed, date unknown
    row("c", { commit_sha: "1234567", commit_source: "tag" }),
    row("deleted", { done_at: "2026-01-06T10:00:00Z", done_by: "u1" }),
  ] });
  const p = team.toProject(s);
  expect(p).toMatchObject({
    id: `team-${TEAM}`, teamId: TEAM, title: "Crop", durationWeeks: 4, repoUrl: REPO, githubCache: null,
    done: { a: true, b: true }, doneAt: { a: "2026-01-06T10:00:00Z" }, pushed: { a: true, c: true },
  });
  expect(Object.keys(p.done)).toEqual(["a", "b"]);
  expect(p.pushEvidence).toEqual({
    a: { sha: "abcdef0", url: `${REPO}/commit/${sha}`, source: "confirmed" },
    c: { sha: "1234567", url: `${REPO}/commit/1234567`, source: "tag" },
  });
  expect(scheduleStatus(p, new Date(2026, 0, 6).getTime()).actualDone).toBe(2);
  expect(suggestMatches([{ sha: "9999999", message: "collect leaf images" }], p)).toHaveLength(1);
});

test("toProject: local copy, changed repo, unsafe repo, pending caller", () => {
  const cache = { repo: "asha/crop", fetchedAt: "x", commits: [] };
  const local = { id: "p-1", createdAt: "2026-01-01", language: "hindi", githubCache: cache, dismissedMatches: { b: ["x"] } };
  expect(team.toProject(snapshot(), local)).toMatchObject({ id: "p-1", createdAt: "2026-01-01", language: "hindi", githubCache: cache, dismissedMatches: { b: ["x"] } });
  expect(team.toProject(snapshot({ team: { repo_url: "https://github.com/asha/other" } }), local).githubCache).toBeNull();
  const evil = team.toProject(snapshot({ team: { repo_url: "javascript:alert(1)//" }, tasks: [row("a", { commit_sha: "1234567" })] }), local);
  expect(evil).toMatchObject({ repoUrl: "", pushEvidence: {}, githubCache: null });
  expect(team.toProject({ team: { id: TEAM, title: "Crop" }, me: { status: "pending" } })).toBeNull();
  expect(team.toProject(null)).toBeNull();
});

const commit = (sha, message, date = "2026-01-10T10:00:00Z", extra = {}) => ({ sha, message, date, url: "", ...extra });

test("newTagLinks links each task once, to its oldest tagged commit", () => {
  const commits = [ // newest first, like GitHub
    commit("ccccccc", "again #T1-2"),
    commit("bbbbbbb", "#T1-2 and #t2-1"),
    commit("aaaaaaa", "#T1-1 done"),
    commit("not-hex", "#T2-1"),
    commit("ddddddd", "no tag"),
  ];
  expect(team.newTagLinks(commits, snapshot({ tasks: [row("a", { commit_sha: "1111111" })] }))).toEqual([
    { task_id: "b", sha: "bbbbbbb", source: "tag" },
    { task_id: "c", sha: "bbbbbbb", source: "tag" },
  ]);
  expect(team.newTagLinks(null, snapshot())).toEqual([]);
  expect(team.newTagLinks(commits, { team: { id: TEAM, title: "x" } })).toEqual([]);
});

test("newTagLinks ignores commits from before the plan last moved", () => {
  const s = snapshot({ team: { tags_valid_from: "2026-01-10T12:00:00+00:00" } });
  const commits = [commit("bbbbbbb", "#T1-2", "2026-01-10T12:00:00Z"), commit("aaaaaaa", "#T1-1", "2026-01-10T11:59:59Z"), commit("eeeeeee", "#T2-1", "")];
  expect(team.newTagLinks(commits, s)).toEqual([{ task_id: "b", sha: "bbbbbbb", source: "tag" }]);
});

test("memberStats: tasks, commits and weeks for each member", () => {
  const s = snapshot({
    members: [member("u1", { github_id: "10", github_login: "Asha" }), member("u2", { github_id: "20", github_login: "ravi" }), member("u3", { access: "viewer" })],
    tasks: [
      row("a", { assignee: "u1", done_at: "2026-01-06T10:00:00", done_by: "u2" }), // ticked by an admin: still Asha's work
      row("b", { assignee: "u1", due_on: "2026-01-13" }),
      row("c", { done_by: "u2", done_at: "2026-01-15T10:00:00" }),
      row("deleted", { assignee: "u1", done_at: "2026-01-06T10:00:00", done_by: "u1", due_on: "2026-01-01" }),
    ],
  });
  const by = (authorId, authorLogin, date) => ({ sha: "x", message: "", date, authorId, authorLogin, authorName: "" });
  const commits = [
    by("10", "renamed", "2026-01-14T10:00:00"), // the numeric id survives a rename
    by("", "ASHA", "2026-01-07T10:00:00"),
    by("20", "asha", "2026-01-07T10:00:00"), // id wins over login
    by("99", "stranger", "2026-01-07T10:00:00"),
    { sha: "old", message: "", date: "2026-01-07T10:00:00" }, // cached before authors were kept
    by("10", "asha", "2026-01-01T10:00:00"), // before the start
    { sha: "bad" },
  ];
  const { members, unmatched, outsiders, currentWeek } = team.memberStats(s, commits, new Date(2026, 0, 14, 12).getTime());
  expect(members.map((m) => m.user_id)).toEqual(["u1", "u2", "u3"]);
  expect(members[0]).toEqual({
    user_id: "u1", assigned: 2, done: 1, overdue: 1, commits: 2, lastCommitAt: "2026-01-14T10:00:00",
    weeks: [{ week: 1, commits: 1, tasksDone: 1 }, { week: 2, commits: 1, tasksDone: 0 }, { week: 3, commits: 0, tasksDone: 0 }, { week: 4, commits: 0, tasksDone: 0 }],
  });
  expect(members[1]).toMatchObject({ assigned: 0, done: 1, overdue: 0, commits: 1 });
  expect(members[1].weeks[1]).toEqual({ week: 2, commits: 0, tasksDone: 1 });
  expect(members[2]).toMatchObject({ assigned: 0, done: 0, commits: 0, lastCommitAt: null });
  expect(unmatched).toBe(1);
  expect(outsiders).toEqual([{ name: "stranger", commits: 1 }]);
  expect(currentWeek).toBe(2);
});

test("memberStats: due today is not overdue, and no due date never is", () => {
  const s = snapshot({ members: [member("u1")], tasks: [row("a", { assignee: "u1", due_on: "2026-01-14" }), row("b", { assignee: "u1" })] });
  expect(team.memberStats(s, [], new Date(2026, 0, 14, 23, 59).getTime()).members[0].overdue).toBe(0);
  expect(team.memberStats(s, [], new Date(2026, 0, 15, 0, 1).getTime()).members[0].overdue).toBe(1);
});

test("memberStats: weeks grow only for late work, never for a wrong clock", () => {
  const s = snapshot({ members: [member("u1")] });
  const now = new Date(2026, 1, 20).getTime(); // week 7 of a 4 week project
  const at = (date) => ({ sha: "x", date, authorLogin: "u1" });
  expect(team.memberStats(s, [], now).members[0].weeks).toHaveLength(4);
  expect(team.memberStats(s, [at("2026-02-04T10:00:00")], now).members[0].weeks).toHaveLength(5);
  const future = team.memberStats(s, [at("2099-01-01T10:00:00")], now).members[0];
  expect(future.weeks).toHaveLength(4);
  expect(future.commits).toBe(1);
});

test("memberStats without a plan or members is empty", () => {
  expect(team.memberStats({ team: { id: TEAM } }, [])).toEqual({ members: [], unmatched: 0, outsiders: [], currentWeek: 1 });
  expect(team.memberStats(snapshot(), null).members).toEqual([]);
});

test("newTagLinks skips a commit that was unlinked from the task, not a later one", () => {
  const s = snapshot({ tasks: [row("a", { unlinked_shas: ["aaaaaaa"] })] });
  const old = commit("aaaaaaa", "#T1-1 #T1-2");
  expect(team.newTagLinks([old], s)).toEqual([{ task_id: "b", sha: "aaaaaaa", source: "tag" }]);
  expect(team.newTagLinks([commit("bbbbbbb", "#T1-1"), old], s)[1]).toEqual({ task_id: "a", sha: "bbbbbbb", source: "tag" });
});

test("a commit with an old or unlinked tag can be suggested again", () => {
  const suggested = (s) => suggestMatches(team.withoutDeadTags([commit("aaaaaaa", "#T1-1 build login API")], s), team.toProject(s)).map((m) => m.taskId);
  expect(suggested(snapshot())).toEqual([]);
  expect(suggested(snapshot({ team: { tags_valid_from: "2026-01-11T00:00:00Z" } }))).toEqual(["c"]);
  expect(suggested(snapshot({ tasks: [row("a", { unlinked_shas: ["aaaaaaa"] })] }))).toEqual(["c"]);
});

test("savedLinks takes the commits of the linked repo only", () => {
  const at = (repo, sha, source) => ({ sha, url: `${repo}/commit/${sha}`, source });
  expect(team.savedLinks({ plan: PLAN, repoUrl: REPO, pushEvidence: {
    a: at("https://github.com/Asha/Crop", "aaaaaaa", "confirmed"), b: at("https://github.com/old/repo", "bbbbbbb", "tag"), gone: at(REPO, "ccccccc", "tag"),
  } })).toEqual([{ task_id: "a", sha: "aaaaaaa", source: "confirmed" }]);
  expect(team.savedLinks({ plan: PLAN, repoUrl: "" })).toEqual([]);
});

test("a project started in the evening has the same week in the header and the register", async () => {
  await team.createTeam({ title: "x", plan: PLAN, startedAt: new Date(2026, 0, 5, 18).toISOString() });
  const s = snapshot({ team: { started_at: rpc.mock.calls[0][1].p_started_at } });
  const now = new Date(2026, 0, 12, 10).getTime();
  expect(team.memberStats(s, [], now).currentWeek).toBe(2);
  expect(scheduleStatus(team.toProject(s), now).currentWeek).toBe(2);
});
