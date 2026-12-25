# Feature 05: Weekly progress report and project logbook for the guide

Read `docs/feature-prompts/00-shared-rules.md` first.

## Goal

Many universities require a weekly project diary (logbook) signed by the guide, and guides keep asking "what did you do this week?" on WhatsApp. With one click, the student should get a weekly progress report built from their real tracker data that they can:

- **print to PDF**, in A4 logbook format;
- **copy as WhatsApp-friendly text**;
- **download as Markdown**;
- **share as a read-only link** that the guide can open on their phone. The link carries the report inside itself, so no server storage is needed (see "Share link" below).

It must work fully offline from local data. An optional AI step only polishes the wording.

## Works with other features, but must not need them

Detect each field and degrade gracefully:

| Data | From | When it is missing |
|---|---|---|
| `doneAt` | feature 01 | List "Completed so far" instead of "Completed this week", with a note that dates are tracked from now on |
| `scheduleStatus` / `phaseWeekRanges` | feature 01, `src/services/schedule.js` | Show only percentages |
| `githubCache` / `pushEvidence` | feature 04 | Skip the GitHub section |
| `vivas` | feature 02 | Skip the viva section |

## Data: `src/services/report.js` (pure, unit tested)

`buildReport(project, { from, to, now })` returns a structured object:

```js
{
  period: { from, to, weekNumber },          // project week of `to`
  progress: { learnPercent, buildPercent, pushedPercent, status /* if available */, behindBy },
  completed: [{ id, text, phaseTitle, doneAt }],      // doneAt within [from, to]
  inProgress: [{ id, text, phaseTitle }],             // unfinished tasks of the current phase
  nextWeek: [{ id, text, phaseTitle }],               // next unfinished tasks (current, then next phase), max 5
  overdue: [{ id, text, phaseTitle }],                // unfinished tasks of past phases, if ranges are known
  github: { commits, lastCommitAt } | null,           // commits within [from, to]
  viva: { sessions, bestAverage, lastAverage } | null,
  blockers: "",                                       // student-written
  notes: ""                                           // student-written
}
```

- `reportToText(report, info)` → WhatsApp text: emoji bullets, short lines, *bold* in WhatsApp's `*…*` syntax, under 2000 characters (cut the lists with "+N more").
- `reportToMarkdown(report, info)` → Markdown for download.
- `info` holds the student-entered header fields: `studentNames`, `rollNumbers`, `guideName`, `college`, `department`, `projectTitle`. They are stored in `project.reportInfo` and edited on the report page.
- **These fields are never sent to the AI.**

## Page: route `/project/:id/report`

Add the route in `src/App.js`, and a "Weekly report" button on `ProjectPage`.

- **Controls** (all `no-print`):
  - period: "This week" (last 7 days, the default), "Since last report" (from the last saved report's `to`), or "Custom" (two date inputs);
  - the header-info form;
  - "Blockers / help needed" and "Notes" textareas, prefilled with suggestions such as overdue tasks, which the student can edit;
  - buttons: "Polish with AI" (optional), "Print / Save as PDF", "Copy for WhatsApp", "Download .md", "Share link", "Save to logbook".
- **Printable report** (A4):
  - a header table: college, department, project title, students, guide, week number, dates;
  - sections in the order of the data object;
  - a signature line at the bottom: "Guide's signature: ____  Date: ____".
  - Add `@media print` styles to a new `ReportPage.css`: A4 margins, no shadows, black text, and no page break inside a section.
- **Logbook:**
  - "Save to logbook" stores `{ id, createdAt, from, to, text, aiSummary }` in `project.reports`, keeping the **last 20**;
  - a "Logbook" list shows past entries; open one to view or print it again;
  - "Print full logbook" prints every entry, one page each;
  - sanitize `reports` and `reportInfo` in `cleanProject`: types, caps, valid dates.

## Optional AI polish: `POST /progress-report` (streamed)

- **Request:** `api_key`, `language`, `project_title`, `week_number`, `total_weeks`, `completed` (≤ 30 × 240), `in_progress`, `next_week`, `overdue` (each ≤ 15 × 240), `progress` (numbers only), `github_commits` (int, optional), `blockers` (≤ 1000), `notes` (≤ 1000).
- **No names, roll numbers, college or guide.**
- **Prompt** (`project/prompt/report_prompt_v1.txt`): write a short, professional progress summary for a faculty guide. It has:
  - one paragraph of 3–5 sentences on this week;
  - a "Plan for next week" list;
  - a one-line "Support needed" when there are blockers.

  It must **use only the facts given and never invent progress, numbers or results**, keep the student's own words for blockers, write in the chosen language, and include no URLs.
- Streams through `wants_stream` / `stream_reply`, with JSON fallback like `/project-chat`. The frontend shows the text streaming into an editable textarea (`aria-live="polite"`); the student may edit it before printing or saving.

## Share link (no server storage)

The app has no database, and student data stays in the browser. The share link therefore carries the report **in the URL fragment** (`#…`). Browsers never send the fragment to any server, so nothing is uploaded, stored or logged.

### Encoding: `src/services/shareLink.js` (pure, unit tested)

- **`encodeReport({ report, info, aiSummary }, { includeIdentity })`**:
  - build a compact JSON `{ v: 1, … }` holding only what the printed report shows;
  - drop `info` names, roll numbers, college and guide unless `includeIdentity` is true;
  - UTF-8 encode it (`TextEncoder`), then base64url (`+` → `-`, `/` → `_`, no `=` padding);
  - return `<origin>/report/view#r=<data>`.
- **Length limit:** when the encoded data exceeds 6000 characters, shorten the lists from the end (keeping the "+N more" counts) and then the AI summary, until it fits. Return `{ url, trimmed: true }`, so the UI can say "Some items were shortened to fit the link".
- **`decodeReport(hash)`** → `{ ok: true, data }` or `{ ok: false }`.
  - Treat the hash as **untrusted input**: anyone can edit a URL.
  - Validate like `cleanProject`: `v === 1`, plain objects and arrays only, strings capped, numbers in range, dates parseable, list lengths capped.
  - Never throw.
- In Jest (jsdom), `TextEncoder` / `TextDecoder` may be missing. Polyfill them in `src/setupTests.js` from Node's `util` if needed.

### Read-only view: route `/report/view`

- Add the route in `src/App.js`. It reads `window.location.hash`, decodes it, and renders the same printable report layout read-only:
  - a banner: "Shared progress report · read only · generated <date>";
  - the Print button stays; nothing links to the student's local projects;
  - the page has no logbook or edit controls.
- Render every value as React text. If the AI summary is shown as Markdown, use `renderMarkdown` from `src/services/markdown.js`, which escapes HTML. Never use raw `dangerouslySetInnerHTML` on decoded data.
- A bad or missing hash shows: "This link is broken or incomplete. Ask the student to share it again."

### Share flow on the report page

- A checkbox, **off by default**: "Include names, roll numbers and college in the link".
- A clear note: "Anyone with this link can read this report."
- When `navigator.share` exists (mobile), use it with the title and URL; otherwise copy the URL to the clipboard and confirm with "Link copied" (`aria-live="polite"`).
- When the app runs on `localhost`, add a hint: "This link only opens on this computer. Deploy the app to share it with your guide."

## Tests

- `shareLink.js`:
  - an encode → decode round trip with Hindi and emoji text;
  - names left out by default and present with `includeIdentity`;
  - shortening when over the limit, with `trimmed: true`;
  - a tampered, garbage or oversized hash → `{ ok: false }`;
  - wrong types and extra keys dropped.
- `/report/view`: renders a valid link; a `<script>` string in a task renders as text; a broken link shows the message; the page has no edit controls.
- `report.js`:
  - completed-in-period filtering by `doneAt`;
  - the fallback without `doneAt`;
  - the next-week ordering across phases;
  - overdue only when ranges are known;
  - the GitHub and viva sections present or absent;
  - the text length cap with "+N more";
  - WhatsApp bold syntax;
  - Markdown output.
- Storage: the `reports` cap of 20 and import sanitizing.
- Backend:
  - the prompt contains the tasks and **does not** contain names or college, even if sent (the request model has no such fields; extra JSON keys are ignored);
  - 400 without a key; `FakeModel` streaming and JSON paths.
- Page:
  - renders with a minimal old project (no `doneAt`, no GitHub);
  - copy calls the clipboard with the text;
  - save adds a logbook entry;
  - print calls `window.print`.

## Acceptance

A student who ticked 3 tasks this week opens "Weekly report" and sees them under "Completed this week", next week's tasks, and progress percentages. "Copy for WhatsApp" gives clean text under 2000 characters. "Print" gives a one-page A4 logbook entry with a signature line, and the entry shows in the logbook after a reload. "Share link" opens the same report read-only in another browser of the deployed app, without the student's name unless they ticked the box. Without an API key, everything except "Polish with AI" works.

## Out of scope

Emailing the guide directly, storing reports on a server, short links, multi-user accounts.
