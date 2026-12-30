// Evidence from the student's PUBLIC GitHub repo: commits, task tags, activity.
// Browser fetch, no token. Only owner/repo is ever sent to GitHub.
import { normalizeRepoUrl, projectStart, projectWeeks } from "./projects";

const API = "https://api.github.com";
const DAY = 24 * 60 * 60 * 1000;
export const MAX_COMMITS = 300;
export const REFRESH_COOLDOWN_MS = 2 * 60 * 1000;
export const TASK_TAG = /#T(\d{1,2})-(\d{1,2})(?!\d)/gi;

/** { owner, repo } from a GitHub link, or null. */
export const parseRepo = (repoUrl) => {
  const url = normalizeRepoUrl(repoUrl);
  if (!url) return null;
  const [, , , owner, repo] = url.split("/");
  return owner && repo ? { owner, repo } : null;
};

// ---- task tags ----

/** "#T<phase>-<task>" (1-based) from the task's current position in the roadmap. */
export const taskTag = (taskId, project) => {
  const roadmap = (project.plan && project.plan.roadmap) || [];
  for (let p = 0; p < roadmap.length; p += 1) {
    const t = (roadmap[p].tasks || []).findIndex((task) => task.id === taskId);
    if (t >= 0) return `#T${p + 1}-${t + 1}`;
  }
  return null;
};

/** Task ids whose tag appears in a commit message (#T3-2 does not match #T3-21). */
export const findTaggedTasks = (message, project) => {
  const found = [];
  const re = new RegExp(TASK_TAG);
  const roadmap = (project.plan && project.plan.roadmap) || [];
  let m;
  while ((m = re.exec(message || "")) !== null) {
    const phase = roadmap[Number(m[1]) - 1];
    const task = phase && (phase.tasks || [])[Number(m[2]) - 1];
    if (task && !found.includes(task.id)) found.push(task.id);
  }
  return found;
};

// ---- fuzzy suggestions ----
const STOP = new Set(["the", "and", "for", "with", "from", "into", "this", "that", "add", "update", "fix", "use", "using",
  "make", "set", "get", "new", "your", "our", "its", "are", "was", "will", "can", "all", "via", "per"]);

const stem = (w) => w.replace(/ing$/, "").replace(/ed$/, "").replace(/s$/, "");

export const tokens = (text) => [
  ...new Set(
    String(text || "")
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((w) => w.length >= 3 && !STOP.has(w))
      .map(stem)
      .filter((w) => w.length >= 3)
  ),
];

/**
 * Best untagged commit for each unpushed task: score = shared / task tokens,
 * needs score >= 0.5 and >= 2 shared tokens. Skips dismissed pairs.
 */
export const suggestMatches = (commits, project, dismissed = project.dismissedMatches || {}) => {
  const tasks = ((project.plan && project.plan.roadmap) || []).flatMap((ph) => ph.tasks || []);
  const evidence = project.pushEvidence || {};
  const used = new Set(Object.values(evidence).map((e) => e.sha));
  const untagged = commits.filter((c) => !findTaggedTasks(c.message, project).length && !used.has(c.sha));
  const out = [];
  tasks.forEach((task) => {
    if (evidence[task.id]) return;
    const taskTokens = tokens(task.text);
    if (!taskTokens.length) return;
    let best = null;
    untagged.forEach((c) => {
      if ((dismissed[task.id] || []).includes(c.sha)) return;
      const commitTokens = new Set(tokens(c.message));
      const shared = taskTokens.filter((t) => commitTokens.has(t)).length;
      const score = shared / taskTokens.length;
      if (shared >= 2 && score >= 0.5 && (!best || score > best.score)) best = { taskId: task.id, taskText: task.text, commit: c, score };
    });
    if (best) out.push(best);
  });
  return out;
};

// ---- activity heatmap ----
const localDay = (ms) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
const ymd = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Commits per local day from the project start to the end of the plan (or today, if later). */
export const dailyActivity = (commits, project, { now = Date.now() } = {}) => {
  const start = localDay(Date.parse(projectStart(project)));
  const planEnd = start + projectWeeks(project) * 7 * DAY - DAY;
  const lastDay = Math.max(planEnd, localDay(now));
  const counts = {};
  let lastCommitAt = null;
  let total = 0;
  commits.forEach((c) => {
    const t = Date.parse(c.date);
    if (Number.isNaN(t) || t < start) return;
    const key = ymd(t);
    counts[key] = (counts[key] || 0) + 1;
    total += 1;
    if (!lastCommitAt || t > Date.parse(lastCommitAt)) lastCommitAt = c.date;
  });
  const days = [];
  // step by calendar day (not +24h) so DST changes cannot skip or repeat a date
  for (let d = new Date(start), i = 0; d.getTime() <= lastDay; d.setDate(d.getDate() + 1), i += 1) {
    const key = ymd(d.getTime());
    days.push({ date: key, count: counts[key] || 0, week: Math.floor(i / 7) + 1, weekday: (d.getDay() + 6) % 7 });
  }
  const nowWeek = Math.max(1, Math.floor((localDay(now) - start) / (7 * DAY)) + 1);
  const weeksWithCommits = new Set(days.filter((d) => d.count > 0).map((d) => d.week));
  let streakWeeks = 0;
  for (let w = nowWeek; w >= 1 && weeksWithCommits.has(w); w -= 1) streakWeeks += 1;
  return { days, total, lastCommitAt, streakWeeks };
};

/** 0 (no commits) .. 4 (busiest), relative to the busiest day. */
export const heatLevel = (count, max) => {
  if (!count) return 0;
  const r = count / Math.max(max, 1);
  if (r > 0.75) return 4;
  if (r > 0.5) return 3;
  if (r > 0.25) return 2;
  return 1;
};

// ---- fetching ----
const fmtTime = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

const rateLimited = (res) =>
  (res.status === 403 || res.status === 429) && (res.headers.get("x-ratelimit-remaining") === "0" || res.status === 429);

const limitError = (res) => {
  const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
  return {
    ok: false,
    error: reset ? `GitHub limit reached, try again after ${fmtTime(reset)}.` : "GitHub limit reached, try again later.",
    rateLimitReset: reset || null,
  };
};

const trimCommit = (c) => ({
  sha: String(c.sha || "").slice(0, 7),
  message: String((c.commit && c.commit.message) || "").split("\n")[0].slice(0, 120),
  date: (c.commit && ((c.commit.author && c.commit.author.date) || (c.commit.committer && c.commit.committer.date))) || "",
  url: typeof c.html_url === "string" && c.html_url.startsWith("https://github.com/") ? c.html_url : "",
  // the GitHub account; empty when the commit email belongs to no account
  authorId: c.author && c.author.id ? String(c.author.id) : "",
  authorLogin: String((c.author && c.author.login) || "").slice(0, 60),
  authorName: String((c.commit && c.commit.author && c.commit.author.name) || "").slice(0, 100),
});

/**
 * { ok: true, commits, fetchedAt, repo } or { ok: false, error, rateLimitReset? }.
 * Respects the refresh cooldown unless force is set. Never throws.
 */
export const loadRepoActivity = async (project, { force = false, fetchImpl = (...a) => fetch(...a), now = Date.now() } = {}) => {
  const target = parseRepo(project.repoUrl);
  if (!target) return { ok: false, error: "Add your GitHub repository link first." };
  const cache = project.githubCache;
  const repoKey = `${target.owner}/${target.repo}`;
  if (!force && cache && cache.repo === repoKey && now - Date.parse(cache.fetchedAt) < REFRESH_COOLDOWN_MS) {
    return { ok: true, commits: cache.commits, fetchedAt: cache.fetchedAt, repo: repoKey, cached: true };
  }
  const headers = { Accept: "application/vnd.github+json" };
  const base = `${API}/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}`;
  try {
    const repoRes = await fetchImpl(base, { headers });
    if (rateLimited(repoRes)) return limitError(repoRes);
    if (repoRes.status === 404) return { ok: false, error: "Repository not found or private — make it public, or keep using manual marks." };
    if (!repoRes.ok) return { ok: false, error: `GitHub returned an error (HTTP ${repoRes.status}). Try again later.` };

    const since = new Date(Date.parse(projectStart(project))).toISOString();
    const commits = [];
    for (let page = 1; page <= 3; page += 1) {
      const res = await fetchImpl(`${base}/commits?per_page=100&since=${encodeURIComponent(since)}&page=${page}`, { headers });
      if (rateLimited(res)) return limitError(res);
      if (res.status === 409) break; // empty repository
      if (!res.ok) return { ok: false, error: `GitHub returned an error (HTTP ${res.status}). Try again later.` };
      const batch = await res.json();
      if (!Array.isArray(batch)) break;
      commits.push(...batch.map(trimCommit).filter((c) => c.sha && c.date));
      if (batch.length < 100) break;
    }
    return { ok: true, commits: commits.slice(0, MAX_COMMITS), fetchedAt: new Date(now).toISOString(), repo: repoKey };
  } catch {
    return { ok: false, error: "Could not reach GitHub. Check your internet connection and try again." };
  }
};
