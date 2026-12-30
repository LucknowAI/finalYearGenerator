import {
  dailyActivity, findTaggedTasks, heatLevel, loadRepoActivity, parseRepo, suggestMatches, taskTag, tokens,
} from "./github";

const project = (extra = {}) => ({
  startedAt: "2026-01-05T00:00:00", // a Monday, local time
  createdAt: "2026-01-01T00:00:00",
  durationWeeks: 4,
  repoUrl: "https://github.com/asha/crop",
  done: {},
  plan: { roadmap: [
    { title: "Setup", tasks: [{ id: "r-0-0", text: "Install tools" }, { id: "r-0-1", text: "Collect leaf images" }] },
    { title: "Build", tasks: [{ id: "r-1-0", text: "Setup FastAPI server" }, { id: "r-1-1", text: "Build login API endpoint" }] },
  ] },
  ...extra,
});

test("parseRepo variants", () => {
  expect(parseRepo("https://github.com/asha/crop")).toEqual({ owner: "asha", repo: "crop" });
  expect(parseRepo("github.com/asha/crop.git")).toEqual({ owner: "asha", repo: "crop" });
  expect(parseRepo("https://github.com/asha/crop/")).toEqual({ owner: "asha", repo: "crop" });
  expect(parseRepo("https://gitlab.com/asha/crop")).toBeNull();
  expect(parseRepo("")).toBeNull();
});

test("task tags come from current positions and match on word boundaries", () => {
  const p = project();
  expect(taskTag("r-1-1", p)).toBe("#T2-2");
  expect(findTaggedTasks("#T2-1 setup FastAPI, also #t1-2", p)).toEqual(["r-1-0", "r-0-1"]);
  expect(findTaggedTasks("#T2-11 nope", p)).toEqual([]);
  expect(findTaggedTasks("#T9-9", p)).toEqual([]);
  // after a re-plan the tag follows the position, not the id
  const replanned = project({ plan: { roadmap: [{ title: "New", tasks: [{ id: "r-x-abc-1", text: "Fresh" }] }] } });
  expect(taskTag("r-x-abc-1", replanned)).toBe("#T1-1");
  expect(findTaggedTasks("#T1-1 done", replanned)).toEqual(["r-x-abc-1"]);
});

test("suggestMatches: positive, negative, threshold, dismissed, one per task", () => {
  expect(tokens("Building the login APIs")).toEqual(["build", "login", "api"]);
  const commits = [
    { sha: "aaa1111", message: "add login api endpoint", url: "https://github.com/x/y/commit/a" },
    { sha: "bbb2222", message: "login api endpoint tests and build", url: "https://github.com/x/y/commit/b" },
    { sha: "ccc3333", message: "readme typo", url: "https://github.com/x/y/commit/c" },
    { sha: "ddd4444", message: "#T1-2 leaf images", url: "https://github.com/x/y/commit/d" },
  ];
  const s = suggestMatches(commits, project());
  expect(s).toHaveLength(1);
  expect(s[0]).toMatchObject({ taskId: "r-1-1", commit: { sha: "bbb2222" } }); // best score wins
  const dismissed = suggestMatches(commits, project({ dismissedMatches: { "r-1-1": ["bbb2222"] } }));
  expect(dismissed[0].commit.sha).toBe("aaa1111");
  // one shared token is not enough
  expect(suggestMatches([{ sha: "e", message: "login page" }], project())).toEqual([]);
  // tasks with evidence get no suggestion
  expect(suggestMatches(commits, project({ pushEvidence: { "r-1-1": { sha: "zzz" } } }))).toEqual([]);
});

test("dailyActivity buckets by local date, numbers weeks and counts the streak", () => {
  const p = project();
  const commits = [
    { sha: "1", date: "2026-01-04T10:00:00" },             // before start: ignored
    { sha: "2", date: "2026-01-05T23:30:00" },             // late night stays on Monday locally
    { sha: "3", date: "2026-01-05T08:00:00" },
    { sha: "4", date: "2026-01-14T12:00:00" },             // week 2, Wednesday
    { sha: "5", date: new Date(2026, 0, 21, 9).toISOString() }, // week 3
  ];
  const a = dailyActivity(commits, p, { now: new Date(2026, 0, 22).getTime() });
  expect(a.total).toBe(4);
  expect(a.days[0]).toEqual({ date: "2026-01-05", count: 2, week: 1, weekday: 0 });
  expect(a.days.find((d) => d.date === "2026-01-14")).toMatchObject({ count: 1, week: 2, weekday: 2 });
  expect(a.days).toHaveLength(28);
  expect(a.streakWeeks).toBe(3);
  expect(a.lastCommitAt).toBe(commits[4].date);
  // running past the planned weeks extends the range to today
  expect(dailyActivity([], p, { now: new Date(2026, 1, 20).getTime() }).days.length).toBeGreaterThan(28);
});

test("late-night IST commit lands on the local day", () => {
  // 2026-01-05 18:30 UTC == 2026-01-06 00:00 IST. TZ is set for the test run.
  const a = dailyActivity([{ sha: "x", date: "2026-01-05T18:30:00Z" }], project(), { now: new Date(2026, 0, 7).getTime() });
  const expected = new Date("2026-01-05T18:30:00Z");
  const key = `${expected.getFullYear()}-${String(expected.getMonth() + 1).padStart(2, "0")}-${String(expected.getDate()).padStart(2, "0")}`;
  expect(a.days.find((d) => d.count === 1).date).toBe(key);
  if (process.env.TZ === "Asia/Kolkata") expect(key).toBe("2026-01-06");
});

test("heatLevel thresholds", () => {
  expect(heatLevel(0, 8)).toBe(0);
  expect(heatLevel(1, 8)).toBe(1);
  expect(heatLevel(3, 8)).toBe(2);
  expect(heatLevel(5, 8)).toBe(3);
  expect(heatLevel(8, 8)).toBe(4);
});

const res = (status, body, headers = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (k) => headers[k.toLowerCase()] ?? null },
  json: async () => body,
});
const commit = (i) => ({ sha: `abcdef${i}0000`, html_url: `https://github.com/asha/crop/commit/${i}`, commit: { message: `msg ${i}\nbody`, author: { date: "2026-01-06T10:00:00Z" } } });

test("loadRepoActivity: paging, trimming and request privacy", async () => {
  const fetchImpl = jest.fn()
    .mockResolvedValueOnce(res(200, { default_branch: "main" }))
    .mockResolvedValueOnce(res(200, Array.from({ length: 100 }, (_, i) => commit(i))))
    .mockResolvedValueOnce(res(200, [commit(200)]));
  const r = await loadRepoActivity(project(), { force: true, fetchImpl });
  expect(r.ok).toBe(true);
  expect(r.commits).toHaveLength(101);
  expect(r.commits[0]).toEqual({ sha: "abcdef0", message: "msg 0", date: "2026-01-06T10:00:00Z", url: "https://github.com/asha/crop/commit/0", authorId: "", authorLogin: "", authorName: "" });
  expect(fetchImpl.mock.calls[1][0]).toMatch(/^https:\/\/api\.github\.com\/repos\/asha\/crop\/commits\?per_page=100&since=.*&page=1$/);
  expect(fetchImpl.mock.calls[0][1]).toEqual({ headers: { Accept: "application/vnd.github+json" } });
});

test("loadRepoActivity errors: 404, rate limit, empty repo, network, cooldown", async () => {
  let r = await loadRepoActivity(project(), { fetchImpl: async () => res(404, {}) });
  expect(r.error).toMatch(/not found or private/);

  r = await loadRepoActivity(project(), { fetchImpl: async () => res(403, {}, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1767700000" }) });
  expect(r.error).toMatch(/GitHub limit reached, try again after/);
  expect(r.rateLimitReset).toBe(1767700000000);

  const empty = jest.fn().mockResolvedValueOnce(res(200, {})).mockResolvedValueOnce(res(409, {}));
  r = await loadRepoActivity(project(), { fetchImpl: empty });
  expect(r).toMatchObject({ ok: true, commits: [] });

  r = await loadRepoActivity(project(), { fetchImpl: async () => { throw new TypeError("Failed to fetch"); } });
  expect(r.error).toMatch(/Could not reach GitHub/);

  const now = Date.parse("2026-01-10T10:00:00Z");
  const cached = project({ githubCache: { repo: "asha/crop", fetchedAt: "2026-01-10T09:59:00Z", commits: [{ sha: "c" }] } });
  const never = jest.fn();
  r = await loadRepoActivity(cached, { fetchImpl: never, now });
  expect(r).toMatchObject({ ok: true, cached: true, commits: [{ sha: "c" }] });
  expect(never).not.toHaveBeenCalled();
});

test("commits carry the GitHub account and the git name of their author", async () => {
  const linked = { ...commit(1), author: { id: 583231, login: "Asha-K" } };
  linked.commit = { ...linked.commit, author: { ...linked.commit.author, name: "Asha K" } };
  const unknown = { ...commit(2), author: null };
  const fetchImpl = jest.fn().mockResolvedValueOnce(res(200, {})).mockResolvedValueOnce(res(200, [linked, unknown]));
  const { commits } = await loadRepoActivity(project(), { force: true, fetchImpl });
  expect(commits[0]).toMatchObject({ authorId: "583231", authorLogin: "Asha-K", authorName: "Asha K" });
  expect(commits[1]).toMatchObject({ authorId: "", authorLogin: "", authorName: "" });
});
