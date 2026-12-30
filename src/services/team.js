// Team projects. Every read and write is one SQL function in Supabase, which
// also decides who may do what (supabase/migrations). Nothing here throws.
import { getClient, isTeamEnabled } from "./supabase";
import { findTaggedTasks, parseRepo, TASK_TAG } from "./github";
import { normalizeRepoUrl, projectStart, projectWeeks, roadmapTaskIds, withTaskIds } from "./projects";

const DAY = 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SHA = /^[0-9a-f]{7,40}$/i;
const MAX_LINKS = 200; // per link_commits call

const MESSAGES = {
  disabled: "Team projects are not set up on this site.",
  network: "Could not reach the team server. Check your internet connection and try again.",
  unknown: "Something went wrong on the team server. Try again in a minute.",
  not_signed_in: "Log in with GitHub to continue.",
  no_github: "Your account has no GitHub profile. Log out, then log in with GitHub.",
  not_found: "This was not found, or you do not have access to it.",
  not_allowed: "You do not have access to do this. Ask a team admin.",
  last_admin: "A team needs at least one admin. Make someone else an admin first.",
  stale_plan: "Someone else changed the plan or finished a task in it. The latest plan has been loaded, so make your change again.",
  invalid: "Some of these details are not valid. Check them and try again.",
  limit: "You have reached the limit for this.",
  invite_invalid: "This invite link is not valid. Check that you copied all of it, or ask for a new one.",
  invite_expired: "This invite link has expired. Ask the team admin for a new one.",
  invite_revoked: "This invite link was cancelled. Ask the team admin for a new one.",
  invite_full: "This invite link has been used by the maximum number of people. Ask the team admin for a new one.",
  removed: "You left this team, or an admin removed you or declined your request. Ask a team admin to restore you.",
};

// clearer sentences where the function says what the limit or problem is
const FN_MESSAGES = {
  create_team: {
    limit: "You are already the admin of 20 teams. Delete one you no longer need first.",
    invalid: "This project cannot be shared. Check that it has a title and a roadmap.",
  },
  create_invite: { limit: "This team already has 20 working invite links. Cancel one first." },
  save_plan: { invalid: "This plan cannot be saved. It needs at least one phase, and it may be too large." },
  set_work_roles: { stale_plan: "Someone else changed the work roles. The latest list has been loaded, so make your change again." },
  set_task: { invalid: "This task cannot be assigned like that. Viewers cannot hold tasks." },
  add_comment: { invalid: "Write a comment of up to 2000 characters." },
};

const fail = (code, fn) => ({ ok: false, code, error: (FN_MESSAGES[fn] || {})[code] || MESSAGES[code] });

const errorCode = (error, status) => {
  if (error.code === "P0001" && MESSAGES[error.message]) return error.message;
  // the login ran out, or a logged-out visitor called a function for members
  if (status === 401 || error.code === "42501" || /^PGRST30[1-3]$/.test(error.code || "")) return "not_signed_in";
  if (/^2[23]/.test(error.code || "")) return "invalid"; // a value of the wrong type or shape
  if (status === 0) return "network";
  return "unknown";
};

const call = async (fn, args) => {
  if (!isTeamEnabled()) return fail("disabled", fn);
  try {
    const client = await getClient();
    const { data, error, status } = await client.rpc(fn, args);
    return error ? fail(errorCode(error, status), fn) : { ok: true, data };
  } catch {
    return fail("network", fn);
  }
};

// ---- teams ----

/** Shares only the title, plan, dates, repo link and finished roadmap tasks of a saved project. */
export const createTeam = async (project) => {
  const start = Date.parse(projectStart(project));
  const done = project.done || {};
  const doneAt = project.doneAt || {};
  return call("create_team", {
    p_title: String(project.title || "").trim().slice(0, 200),
    p_plan: withTaskIds(project.plan),
    p_duration_weeks: projectWeeks(project),
    // midnight, like the start date in Settings, so every screen counts the same weeks
    p_started_at: new Date(localDay(Number.isNaN(start) ? Date.now() : start)).toISOString(),
    p_repo_url: normalizeRepoUrl(project.repoUrl) || "",
    p_done: Object.fromEntries(roadmapTaskIds(project).filter((id) => done[id]).map((id) => [id, doneAt[id] || null])),
  });
};

/** The commits a saved project already has on its tasks, as links for its new team. */
export const savedLinks = (project) => {
  const base = `${normalizeRepoUrl(project.repoUrl)}/commit/`.toLowerCase();
  const evidence = project.pushEvidence || {};
  return roadmapTaskIds(project)
    // a commit may be from a repo that was linked before
    .filter((id) => evidence[id] && SHA.test(evidence[id].sha || "") && String(evidence[id].url).toLowerCase().startsWith(base))
    .map((id) => ({ task_id: id, sha: evidence[id].sha.toLowerCase(), source: evidence[id].source === "confirmed" ? "confirmed" : "tag" }));
};

export const myTeams = async () => {
  const result = await call("my_teams");
  return result.ok ? { ok: true, data: result.data || [] } : result;
};

export const getTeam = async (id) =>
  // a mistyped address is "not found", not a database error
  (UUID.test(id || "") ? call("get_team", { p_team: id }) : fail("not_found"));

export const updateTeam = async (teamId, { title, repoUrl, startedAt } = {}) => {
  const repo = repoUrl === undefined || repoUrl === null ? undefined : normalizeRepoUrl(repoUrl);
  if (repo === null) {
    return { ok: false, code: "invalid", error: "Use a GitHub repository link, like https://github.com/name/project." };
  }
  return call("update_team", { p_team: teamId, p_title: title ?? null, p_repo_url: repo ?? null, p_started_at: startedAt ?? null });
};

/** oldRoles is the list that was changed: if it is no longer the current one, nothing is saved. */
export const setWorkRoles = async (teamId, roles, oldRoles) =>
  call("set_work_roles", { p_team: teamId, p_roles: roles, p_from: oldRoles });
/** Resolves to the new plan version. droppedFinished: finished tasks that are meant to go. */
export const savePlan = async (teamId, plan, version, droppedFinished = []) =>
  call("save_plan", { p_team: teamId, p_plan: plan, p_version: version, p_drop_finished: droppedFinished });
export const deleteTeam = async (teamId) => call("delete_team", { p_team: teamId });

// ---- invites ----
export const invitePreview = async (token) => call("invite_preview", { p_token: token });
export const joinTeam = async (token) => call("join_team", { p_token: token });
export const createInvite = async (teamId, { access, workRole, days, maxUses, needsApproval }) =>
  call("create_invite", {
    p_team: teamId,
    p_access: access,
    p_work_role: workRole || "",
    p_days: days,
    p_max_uses: maxUses,
    p_needs_approval: needsApproval !== false,
  });
export const revokeInvite = async (id) => call("revoke_invite", { p_invite: id });

// ---- members ----
/** A field left out stays as it is on the server. */
export const setMember = async (teamId, userId, { access, workRole }) =>
  call("set_member", { p_team: teamId, p_user: userId, p_access: access ?? null, p_work_role: workRole ?? null });
export const approveMember = async (teamId, userId) => call("approve_member", { p_team: teamId, p_user: userId });
export const removeMember = async (teamId, userId) => call("remove_member", { p_team: teamId, p_user: userId });
export const leaveTeam = async (teamId) => call("leave_team", { p_team: teamId });

// ---- tasks ----
/** A field left out stays as it is on the server. */
export const setTask = async (teamId, taskId, { assignee, dueOn }) =>
  call("set_task", {
    p_team: teamId,
    p_task: taskId,
    p_assignee: assignee || null,
    p_due: dueOn || null,
    p_set_assignee: assignee !== undefined,
    p_set_due: dueOn !== undefined,
  });
export const setTaskDone = async (teamId, taskId, done) =>
  call("set_task_done", { p_team: teamId, p_task: taskId, p_done: Boolean(done) });

/**
 * links: [{ task_id, sha, source: "tag" | "confirmed" }], repoUrl: the repo they
 * were read from. Resolves to how many were saved.
 */
export const linkCommits = async (teamId, links, repoUrl) => {
  let saved = 0;
  for (let i = 0; i < links.length; i += MAX_LINKS) {
    const result = await call("link_commits", { p_team: teamId, p_links: links.slice(i, i + MAX_LINKS), p_repo_url: repoUrl });
    if (!result.ok) return result;
    saved += Number(result.data) || 0;
  }
  return { ok: true, data: saved };
};
export const unlinkCommit = async (teamId, taskId) => call("unlink_commit", { p_team: teamId, p_task: taskId });

export const taskComments = async (teamId, taskId) => {
  const result = await call("task_comments", { p_team: teamId, p_task: taskId });
  return result.ok ? { ok: true, data: result.data || [] } : result;
};
export const addComment = async (teamId, taskId, body) =>
  call("add_comment", { p_team: teamId, p_task: taskId, p_body: String(body || "").trim() });
export const deleteComment = async (id) => call("delete_comment", { p_comment: id });

// ---- pure helpers ----

/** The token sits after "#", which browsers never send to a server. */
export const inviteLink = (token) => `${window.location.origin}/join#${token}`;

/** The invite token in "#<token>", or "". */
export const tokenFromHash = (hash) => {
  const match = /^#?([0-9a-f]{32})$/i.exec(hash || "");
  return match ? match[1].toLowerCase() : "";
};

const isDone = (row) => Boolean(row.done_at || row.done_by);

/** Task rows that are still in the plan; rows of deleted tasks stay in the database. */
const planTasks = (snapshot, project) => {
  const ids = new Set(roadmapTaskIds(project));
  return (snapshot.tasks || []).filter((row) => ids.has(row.task_id));
};

/**
 * The team as a normal project, so the tracker's own code works on it.
 * localCopy is this browser's copy, if any. null while the plan is not
 * visible (waiting for approval).
 */
export const toProject = (snapshot, localCopy = null) => {
  const team = snapshot && snapshot.team;
  if (!team || !team.plan) return null;
  const local = localCopy || {};
  const repoUrl = normalizeRepoUrl(team.repo_url) || "";
  const repo = parseRepo(repoUrl);
  const cache = local.githubCache;
  const project = {
    id: local.id || `team-${team.id}`,
    teamId: team.id,
    title: team.title,
    createdAt: local.createdAt || team.started_at,
    startedAt: team.started_at,
    durationWeeks: team.duration_weeks,
    language: local.language || "english",
    plan: withTaskIds(team.plan),
    done: {},
    doneAt: {},
    pushed: {},
    pushEvidence: {},
    dismissedMatches: local.dismissedMatches || {},
    repoUrl,
    // the admin may have changed the repo since these commits were fetched
    githubCache: cache && repo && cache.repo === `${repo.owner}/${repo.repo}` ? cache : null,
  };
  planTasks(snapshot, project).forEach((row) => {
    if (isDone(row)) project.done[row.task_id] = true;
    if (row.done_at) project.doneAt[row.task_id] = row.done_at;
    if (row.commit_sha && repoUrl) {
      project.pushed[row.task_id] = true;
      project.pushEvidence[row.task_id] = {
        sha: row.commit_sha.slice(0, 7), // same length as fetched commits, which are compared with it
        url: `${repoUrl}/commit/${row.commit_sha}`,
        source: row.commit_source === "confirmed" ? "confirmed" : "tag",
      };
    }
  });
  return project;
};

/** Tags are positions, so a tag from before the roadmap last moved names the wrong task. */
const hasOldTags = (commit, team) =>
  Boolean(team.tags_valid_from) && !(Date.parse(commit.date) >= Date.parse(team.tags_valid_from));

/**
 * Commits for suggestMatches, which skips tagged ones. A tag that is too old, or
 * whose link someone removed, is taken out, or the commit could never be linked.
 */
export const withoutDeadTags = (commits, snapshot) => {
  const unlinked = new Set((snapshot.tasks || []).flatMap((row) => row.unlinked_shas || []));
  return (commits || []).map((commit) => (hasOldTags(commit, snapshot.team) || unlinked.has(commit.sha)
    ? { ...commit, message: String(commit.message || "").replace(TASK_TAG, "").trim() }
    : commit));
};

/**
 * Links for tasks whose tag (#T3-2) is in a commit and that have no commit yet.
 * Old tags are ignored, and so is a commit that was unlinked from the task.
 */
export const newTagLinks = (commits, snapshot) => {
  const project = toProject(snapshot);
  if (!project) return [];
  const linked = new Set((snapshot.tasks || []).filter((row) => row.commit_sha).map((row) => row.task_id));
  const unlinked = new Map((snapshot.tasks || []).map((row) => [row.task_id, row.unlinked_shas || []]));
  const links = [];
  // oldest first, so a task gets the first commit that tagged it
  [...(commits || [])].reverse().forEach((commit) => {
    if (!SHA.test(commit.sha || "")) return;
    if (hasOldTags(commit, snapshot.team)) return;
    findTaggedTasks(commit.message, project).forEach((taskId) => {
      if (linked.has(taskId) || (unlinked.get(taskId) || []).includes(commit.sha.toLowerCase())) return;
      linked.add(taskId);
      links.push({ task_id: taskId, sha: commit.sha.toLowerCase(), source: "tag" });
    });
  });
  return links;
};

const localDay = (ms) => new Date(ms).setHours(0, 0, 0, 0);
const ymd = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * What each member did: { members: [{ user_id, assigned, done, overdue, commits,
 * lastCommitAt, weeks: [{ week, commits, tasksDone }] }], unmatched, outsiders, currentWeek }.
 * unmatched counts commits without a GitHub account; outsiders are
 * [{ name, commits }] for accounts that are not in the team.
 * A finished task counts for its assignee, or for whoever ticked it when it has
 * none. Members keep the snapshot's order: this is not a ranking.
 */
export const memberStats = (snapshot, commits, now = Date.now()) => {
  const project = toProject(snapshot);
  if (!project) return { members: [], unmatched: 0, outsiders: [], currentWeek: 1 };
  const start = localDay(Date.parse(projectStart(project)));
  // rounded, because a day is 23 or 25 hours long when the clocks change
  const weekOf = (ms) => Math.floor(Math.round((localDay(ms) - start) / DAY) / 7) + 1;
  const thisWeek = weekOf(now);
  const today = ymd(now);

  const stats = (snapshot.members || []).map((m) => ({
    user_id: m.user_id, assigned: 0, done: 0, overdue: 0, commits: 0, lastCommitAt: null, weeks: [],
  }));
  const byUser = new Map(stats.map((s) => [s.user_id, s]));
  const byGithubId = new Map();
  const byLogin = new Map();
  (snapshot.members || []).forEach((m) => {
    if (m.github_id) byGithubId.set(String(m.github_id), byUser.get(m.user_id));
    if (m.github_login) byLogin.set(m.github_login.toLowerCase(), byUser.get(m.user_id));
  });

  const events = []; // { stat, week, field }
  planTasks(snapshot, project).forEach((row) => {
    const owner = byUser.get(row.assignee);
    if (owner) {
      owner.assigned += 1;
      if (!isDone(row) && row.due_on && row.due_on < today) owner.overdue += 1;
    }
    const credited = isDone(row) && byUser.get(row.assignee || row.done_by);
    if (!credited) return;
    credited.done += 1;
    if (row.done_at) events.push({ stat: credited, week: weekOf(Date.parse(row.done_at)), field: "tasksDone" });
  });

  let unmatched = 0;
  const outsiders = new Map();
  (commits || []).forEach((commit) => {
    const time = Date.parse(commit.date);
    if (Number.isNaN(time) || time < start) return; // same rule as the activity heatmap
    const stat = byGithubId.get(String(commit.authorId || "")) || byLogin.get(String(commit.authorLogin || "").toLowerCase());
    if (!stat) {
      const name = commit.authorLogin || (commit.authorId && (commit.authorName || "an unknown account"));
      if (name) outsiders.set(name, (outsiders.get(name) || 0) + 1);
      else unmatched += 1;
      return;
    }
    stat.commits += 1;
    if (!stat.lastCommitAt || time > Date.parse(stat.lastCommitAt)) stat.lastCommitAt = commit.date;
    events.push({ stat, week: weekOf(time), field: "commits" });
  });

  // One column per planned week, and more only if work went on after that.
  // A commit from a computer with a wrong clock must not add years of columns.
  const inRange = events.filter((e) => e.week >= 1 && e.week <= Math.max(thisWeek, projectWeeks(project)));
  const total = Math.max(projectWeeks(project), ...inRange.map((e) => e.week));
  stats.forEach((s) => {
    s.weeks = Array.from({ length: total }, (_, i) => ({ week: i + 1, commits: 0, tasksDone: 0 }));
  });
  inRange.forEach((e) => { e.stat.weeks[e.week - 1][e.field] += 1; });
  return {
    members: stats, unmatched, outsiders: [...outsiders].map(([name, count]) => ({ name, commits: count })), currentWeek: thisWeek,
  };
};
