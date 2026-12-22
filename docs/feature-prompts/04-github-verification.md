# Feature 04: Real GitHub evidence for the roadmap

Read `docs/feature-prompts/00-shared-rules.md` first.

## Goal

Today, "pushed to GitHub" is only a manual tick (`project.pushed`) next to `project.repoUrl` (see `GitHubRepoBox` and `normalizeRepoUrl`). Make it evidence-based by reading the student's **public** repo and:

1. showing their real commit activity across the project weeks;
2. linking commits to roadmap tasks (automatically when the commit message carries the task's tag; as a suggestion the student confirms otherwise);
3. flagging tasks marked done that have no matching commit.

This gives the student proof of work to show their guide. No backend change and no AI call are needed.

## GitHub API (browser `fetch`, no token)

- `GET https://api.github.com/repos/{owner}/{repo}`. It checks that the repo exists and is public, and gives `default_branch` and `html_url`.
- `GET https://api.github.com/repos/{owner}/{repo}/commits?per_page=100&since=<project start ISO>&page=N`, for up to 3 pages (300 commits).
- Send header `Accept: application/vnd.github+json`, and nothing personal.
- Do **not** ask for a personal access token. Private repos are out of scope.
- **Rate limit:** unauthenticated callers get 60 requests per hour per IP.
  - Read `x-ratelimit-remaining` and `x-ratelimit-reset`.
  - On a 403 or 429 caused by the rate limit, show "GitHub limit reached, try again after HH:MM".
  - Cache results and refresh only when the student clicks "Refresh". Disable the button for 2 minutes after a fetch.
- **Errors**, with friendly messages:
  - 404: "Repository not found or private — make it public, or keep using manual marks."
  - Network failure.
  - Empty repo (409 on commits): "No commits yet."
- Only the owner/repo the student entered is sent to GitHub.

## Pure logic: `src/services/github.js` (unit tested; `fetch` injected or mocked)

1. `parseRepo(repoUrl)` → `{ owner, repo }` or null. Reuse the rules in `normalizeRepoUrl`.
2. **`taskTag(taskId, project)`.** A short, human tag the student can put in commit messages: phase and task position, 1-based, for example `#T3-2` for the 2nd task of phase 3. Compute it from the task's **current position** in the roadmap, not by parsing the id: feature 01 may create non-positional ids.
   - `findTaggedTasks(message, project)` → the task ids whose tag appears in the message (case-insensitive, word boundary, so `#T3-2` does not match `#T3-21`).
3. **`suggestMatches(commits, project)`** for commits with no tag:
   - tokenize the commit's first line and the task text (lowercase, split on non-letters, drop stopwords and tokens shorter than 3 characters, light stemming that strips `-ing`, `-ed`, `-s`);
   - score = shared tokens / task tokens;
   - suggest a match when score ≥ 0.5 **and** at least 2 tokens are shared;
   - return at most 1 suggestion per task (the best score) and do not suggest dismissed pairs.
4. **`dailyActivity(commits, project, { now })`** → `{ days: [{ date: "YYYY-MM-DD", count, week, weekday }], total, lastCommitAt, streakWeeks }`, for the heatmap.
   - It runs from the project start (`startedAt || createdAt`) to the end of the planned weeks (`durationWeeks`), or to `now` when that is later.
   - Bucket by the student's **local** date, not UTC, so a commit at 11 pm IST lands on the right day.
   - `week` is the 1-based project week; `weekday` runs 0–6 from Monday.
   - Ignore commits from before the start date.
   - `streakWeeks` is the number of consecutive project weeks with at least one commit, counting back from the current week.
   - Also export `heatLevel(count, max)` → 0–4, with 0 only for no commits, using fixed thresholds relative to the busiest day.
5. **`loadRepoActivity(project, { force })`.** Fetches and returns `{ ok, commits, fetchedAt, rateLimitReset }` or `{ ok: false, error }`. Commits are trimmed to `{ sha: first 7, message: first line ≤ 120 chars, date, url }`. Never throw.

## Storage

These go in `projects.js`; sanitize them in `cleanProject`.

| Field | Shape | Notes |
|---|---|---|
| `githubCache` | `{ fetchedAt, repo, commits: [...] }` (≤ 300) | Fine to **drop on import**: it is a cache and refetchable. Clear it when `repoUrl` changes. |
| `pushEvidence` | `{ [taskId]: { sha, url, source: "tag" \| "confirmed" } }` | Sanitize: `url` must start with `https://github.com/`; keep only task ids that exist in the roadmap. |
| `dismissedMatches` | `{ [taskId]: [sha, ...] }` | Small cap |

- A tag match sets `pushed[taskId] = true` and `pushEvidence` with `source: "tag"`.
- A confirmed suggestion does the same with `"confirmed"`.
- Never change `done`: finishing a task stays the student's decision.
- Unticking "pushed" by hand removes the evidence too.

## UI

1. **`GitHubRepoBox`, extended into an activity card**, shown when `repoUrl` is set:
   - "Last commit 2 days ago · 37 commits since start · 3-week streak";
   - a **commit heatmap** in the style of GitHub's contribution graph, built with CSS grid and no chart library:
     - one column per project week and 7 rows (Mon–Sun);
     - 5 intensity levels from `heatLevel`, using theme color variables so it works in dark mode;
     - week numbers along the top, the current week and today outlined, and future days faded;
     - each cell has an accessible label such as "Tue 14 Jan, week 3: 2 commits" and a tooltip; cells are not focusable one by one, but a visually hidden summary lists commits per week for screen readers;
     - on small screens the grid scrolls horizontally;
     - a small legend: "Less ▢▢▢▢▢ More";
   - "Refresh" (with the cooldown), plus the rate-limit or error message in `role="alert"`.
2. **Task tags.** Each `RoadmapTask` shows its tag (`#T3-2`) with a "Copy" button, and a one-time hint: "Add this tag to your commit message, e.g. `git commit -m "#T3-2 add login API"`, and the task gets linked automatically."
3. **Evidence on tasks.** When evidence exists, show "✓ commit abc1234" as a link (`target="_blank" rel="noopener noreferrer"`) next to the pushed mark.
4. **Suggestions panel.** "Looks like these commits match your tasks", with one row per suggestion: commit message → task text, plus "Link" and "Not this" buttons.
5. **Warning.** The existing "N finished tasks are not on GitHub yet" message (`unpushedDoneCount`) now counts tasks that are done but have neither `pushed` nor evidence, and lists them, collapsed by default.

## Tests

- `parseRepo` variants (with and without `https://`, `.git`, trailing slash, non-GitHub URL).
- `taskTag` / `findTaggedTasks`: positions, word boundaries, several tags in one message, tags after a re-plan.
- `suggestMatches`: a positive pair, a negative pair, the threshold, dismissed pairs, one suggestion per task.
- `dailyActivity`: local-date bucketing (a late-night IST commit, set the timezone with `process.env.TZ` in the test), week and weekday numbers, the streak, commits before the start date ignored, a range that runs past the planned weeks.
- `heatLevel`: 0 only for no commits, and levels 1–4 at the thresholds.
- `loadRepoActivity` with mocked `fetch`: success with paging, 404, rate limit (403 with remaining 0), 409 empty repo, network error, cooldown.
- Storage: evidence sanitizing on import (a `javascript:` URL is dropped), the cache cleared on repo change, unticking removes evidence.
- Component: the heatmap renders one column per week with labelled cells and the screen-reader summary; Link and Not this update the state.

## Acceptance

A student with a public repo whose commit says `#T2-1 setup FastAPI` clicks Refresh. Task 1 of phase 2 shows "✓ commit 1a2b3c4" and is marked pushed, and the heatmap cells match the commit dates. A commit "add login api endpoint" is suggested for the task "Build login API endpoint". A private repo shows the 404 message and manual ticks still work.

## Out of scope

Private repos and OAuth, other git hosts, webhooks.
