# Shared rules for every feature prompt

Read this whole file before you start any feature prompt in this folder. The rules apply to every feature.

## What the app does

Final Year Project Generator: a student fills a profile form, then the AI suggests personalised final year project ideas. The student picks one, and the AI builds a plan: skill gap with learning tasks, architecture, and a week-by-week roadmap. The student tracks the plan in the browser: ticks tasks, marks tasks pushed to GitHub, and asks an AI mentor about any task. Students bring their own LLM API key (BYOK).

## Stack

- **Frontend:** React 18 on Create React App (`react-scripts` 5), `react-router-dom` 6, Tailwind CSS (theme tokens in `tailwind.config.js`), icons from `react-icons/lu`. AI Markdown is rendered with `renderMarkdown` in `src/services/markdown.js`, which escapes raw HTML.
- **Backend:** FastAPI + Pydantic v2 in `project/`. LLM calls go through `UnifiedLLMModel` in `project/scripts/gemini_agent.py` (a LiteLLM wrapper). `requests` is already installed.

## Files you will touch most

| File | What it holds |
|---|---|
| `project/main.py` | Request models, endpoints, the helpers `error_response`, `llm_failure`, `wants_stream`, `stream_reply`, and `DEFAULT_MODEL` |
| `project/plan_builder.py` | Pattern for structured-JSON features: `extract_json`, `_text`, `_text_list`, `URL_RE`, normalizers, `PlanParseError` |
| `project/chat_builder.py` | Pattern for chat-style prompts |
| `project/prompt_builder.py` | `LANGUAGE_TEXT` (english / hindi / hinglish), `build_profile`, `duration_weeks` |
| `project/prompt/*.txt` | Prompt templates with `<<PLACEHOLDER>>`s |
| `project/tests/test_api.py` | `FakeModel` pattern for endpoint tests |
| `src/services/api.js` | `API_ENDPOINTS` |
| `src/services/generate.js` | Internal `post(url, payload, onDelta)` helper; `requestProjectPlan`, `requestProjectChat` |
| `src/services/session.js` | `getApiKey()`. The key lives in memory only and is never saved. |
| `src/services/projects.js` | localStorage store: `createProject`, `updateProject`, `toggleTask`, `withTaskIds`, `exportProjects`, `importProjects`, `cleanProject` |
| `src/services/team.js`, `src/services/supabase.js` | Team projects (optional): one function per SQL function, the GitHub login, and `toProject` |
| `supabase/migrations/*.sql` | Team tables and functions. All access rules live here |
| `src/pages/ProjectPage.js` | Tracker UI: `LearnStage`, `Architecture`, `Roadmap`, `RoadmapTask`, `StageTab` |
| `src/components/project/ChatPanel.js` | Mentor chat, including the "paste your API key" UI |
| `src/pages/ResultPage.js` | `primaryBtn` / `secondaryBtn` class strings; the ideas view |

The saved project shape (see `createProject`):

```js
{ id, createdAt, title, ideaMarkdown, sourceResultId, model, durationWeeks, language,
  plan: { summary, skill_gap: [{ skill, status, why, learning_tasks: [{ id: "l-s-t", task, resource_type, search_query }] }],
          architecture: { overview, tech_stack: { frontend, backend, ai_ml, database, tools }, components: [{ name, responsibility, tech }],
                          data_flow: [], folder_structure, datasets: [] },
          roadmap: [{ weeks: "1-2" /* free text from the LLM */, title, goal,
                      tasks: [{ id: "r-p-t", text, how: [], changes: [], done_when }] }] },
  done: { [taskId]: true }, stage: "learn" | "build", skippedLearning, chats: { [threadId]: [{ role, content }] },
  pushed: { [taskId]: true }, repoUrl }
```

## Backend conventions

1. Endpoints are plain `def`, not `async`. FastAPI runs them in a worker thread.
2. Always use `DEFAULT_MODEL`. Never accept a model name from the client.
3. Every LLM request model has `api_key: str`. Check it first: if it is blank, `return error_response(400, "API key is required")`. Inside the function, run `from scripts.gemini_agent import UnifiedLLMModel` (tests monkeypatch it), then `UnifiedLLMModel(model_name=model_name, api_key=data.api_key.strip())`.
4. Return any LLM exception as `return llm_failure(exc, "<endpoint-name>")`. Never put `str(exc)` in a response.
5. Log with `logger`, and log only settings and counts. Never log the API key, profile answers, chat text or student answers.
6. For free text the student watches being written, support streaming as `/project-chat` does: `if wants_stream(request): return stream_reply(user_model, messages, model_name, "<name>")`.
7. For structured JSON answers, follow `/project-plan`:
   - Put the prompt template in `project/prompt/<name>_prompt_v1.txt` and fill it in a `project/<name>_builder.py`.
   - Parse the answer with `extract_json`, then normalize it:
     - keep known keys only;
     - cap every string and list;
     - strip URLs with `URL_RE`;
     - raise a `ValueError` subclass when an essential part is missing.
   - If parsing fails, retry once with "Your previous answer was not valid JSON. Return ONLY the JSON object."
   - If the retry also fails, return `error_response(502, "...")`.
8. Give every request-model string and list a `max_length`, as `ChatRequest` does. Use `language: Literal["english", "hindi", "hinglish"]`. Put `LANGUAGE_TEXT[language]` in the prompt with the rule "Write in X. Keep technical terms, code and JSON keys in English."
9. Every prompt must forbid invented URLs, dataset names, papers, results and metrics. Use search phrases instead of links.

## Frontend conventions

1. Add the endpoint URL to `API_ENDPOINTS` in `src/services/api.js`.
2. Add the request function to `src/services/generate.js` on top of `post()`. It must resolve to `{ ok: true, ... }` or `{ ok: false, error }` and never throw. Copy the style of `requestProjectPlan` / `requestProjectChat`.
3. Get the API key with `getApiKey()`. If it is missing, show the same "paste your key" UI that `ChatPanel` uses. If you need it in a second place, extract it into a shared component rather than copying it.
4. Project data lives in localStorage, through `src/services/projects.js`. The one exception is a team project (`project.teamId`): its title, plan, dates, repo link, finished tasks, people, comments and invites live in Supabase, through `src/services/team.js`, and the local project is a copy. A new field stays local unless the team needs it. When you add a project field:
   - set its default in `createProject`;
   - read it defensively (`project.x || {}`), because old projects do not have it;
   - sanitize it in `cleanProject`, which Import uses. `cleanProject` drops unknown fields, and `trueKeys` keeps only values that are exactly `true`, so a non-boolean map needs its own sanitizer;
   - cap its size: localStorage is about 5 MB shared by up to `MAX_PROJECTS` = 10 projects;
   - add `projects.test.js` tests, including an export → import round trip.
5. Task ids are currently positional (`r-<phase>-<task>`), assigned by `withTaskIds`. Anything keyed by task id (`done`, `pushed`, `chats`) breaks if roadmap tasks are reordered, unless ids are kept stable (see feature 01).
6. UI:
   - Use `primaryBtn` / `secondaryBtn` and Tailwind theme tokens (`bg-card`, `bg-muted`, `text-heading`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-primary`, `text-success`, `text-destructive`) so dark mode works. Do not hard-code colours.
   - Make it mobile first; it must work at 360 px wide.
7. Accessibility, matching the existing code:
   - real `<button>` and `<label>` elements;
   - `min-h-[44px]` touch targets;
   - `role="alert"` on errors and `aria-live="polite"` on streamed or generated text;
   - `sr-only` text on icon-only buttons;
   - everything works by keyboard, and `Escape` closes panels.
8. Give UI that must not print the `no-print` class.
9. Render AI Markdown only through `renderMarkdown` or the `Markdown` component in `src/components/result/IdeaViews.js`. Open external links in a new tab with `rel="noopener noreferrer"`, and accept only `https://` URLs.

## Privacy

- Only the LLM provider, called with the student's own key, may receive profile or project content.
- Any other external service (GitHub, paper search and so on) gets the minimum it needs: search keywords or a public repo name. Never send the student's name, university, GPA, chat text or answers.
- Supabase receives data only for team projects, and only after the student chooses to share. Chats, viva answers, reports, `reportInfo`, `ideaMarkdown`, learning progress and API keys are never sent there.
- Teammates' names, GitHub usernames and comments never go to the AI.
- Use a generic User-Agent such as `fyp-generator/1.0`, with no personal details.
- Add no analytics or trackers.

## Dependencies

Do not add npm or pip packages unless the feature prompt explicitly allows one. If it does, lazy-load it with `import()` so the main bundle does not grow.

## Working method and done criteria

1. Read the files the feature touches, post a short plan (files, data shape, endpoint contract), then build it.
2. Backend tests: `cd project`, then `venv\Scripts\python -m pytest -q` on Windows (`venv/bin/python` elsewhere). Global Python does not have `litellm`. No network calls in tests: use `FakeModel` and monkeypatch `requests`.
3. Frontend tests: `$env:CI="true"; npx react-scripts test --watchAll=false` in PowerShell (`CI=true npx react-scripts test --watchAll=false` in bash). Mock `fetch` as `src/services/generate.test.js` does.
4. All existing tests must still pass. Add tests for every new pure function, normalizer, storage field and endpoint.
5. Try the feature in the real app when you can: backend `uvicorn main:app --port 5000 --reload` inside `project/`, frontend `npm start`.
6. Do not commit unless asked. Finish with:
   - the files you changed;
   - how to try the feature;
   - the test counts;
   - anything you left out or are unsure about.
