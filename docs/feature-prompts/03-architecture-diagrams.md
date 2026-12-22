# Feature 03: Report-ready diagrams from the plan

Read `docs/feature-prompts/00-shared-rules.md` first.

## Goal

Students must put a block diagram, a DFD, a use-case diagram and a Gantt chart in their synopsis, report and review slides, and most draw them by hand in draw.io the night before. The plan already holds most of this data as structured JSON (`plan.architecture.components`, `data_flow`, `tech_stack`, `datasets` and `plan.roadmap`).

- Generate the **architecture diagram, DFD and Gantt chart in the browser without an AI call**.
- The **use-case diagram** needs actors and use cases, which the plan does not hold, so it takes **one small AI call** (see its section below). Its result is saved and drawn with the same code.
- The student can download every diagram.

## Allowed dependency

You may add **`mermaid`** (latest major) to the frontend. Rules:

- Import it only from one module, `src/services/diagramRenderer.js`, with a dynamic `import("mermaid")`, so it loads only when the diagrams section opens and does not grow the main bundle.
- Initialize it with `startOnLoad: false`, `securityLevel: "strict"`, `theme: "default"` and `flowchart: { htmlLabels: false }`. Plain SVG text labels let PNG export work, because `foreignObject` taints the canvas.
- CRA's Jest cannot parse mermaid's ESM build. In every test, `jest.mock("../services/diagramRenderer")` (or the right relative path). Never import mermaid in a test.

## Pure generators: `src/services/diagrams.js`

These return Mermaid source strings and do not import mermaid. Unit test every function.

1. **`escapeLabel(text, max = 60)`.** All labels come from LLM text, so treat them as untrusted:
   - trim and cap the length (add `…`);
   - turn newlines into spaces;
   - replace `"` with `#quot;`;
   - remove or replace `<`, `>`, `` ` ``, `{`, `}`, `|`, `;`, `#` (except the entities you add), and `:` in gantt labels.
   - Use generated node ids (`c0`, `c1`…), never the text.
2. **`architectureDiagram(plan)`** → `flowchart LR`.
   - Add a `User` node, then one node per component, labelled `name` plus a second line with up to 2 `tech` items.
   - Edges come from `data_flow`. For each step, find which component names it mentions (case-insensitive, also matching the name without words like "module" or "service"). Connect consecutive mentions within a step, then link steps in order, without duplicate edges.
   - If fewer than `components.length - 1` edges result, fall back to layers: put components into Frontend / Backend / AI-ML / Database groups using their `tech` vs `tech_stack` keys, connect the layers in that order, and connect `User` to the first layer.
   - Draw datasets as a cylinder node (`[( )]`) feeding the AI/ML or backend layer.
   - Use `subgraph` per layer only when it helps readability.
3. **`dataFlowDiagram(plan)`** → `flowchart TD`.
   - Make a DFD-style chain of the `data_flow` steps, numbered `1.`, `2.`…, with `User` as the external entity at the start and a data store node for each dataset.
   - Wrap long steps at about 40 characters with line breaks in the label (escaped properly).
4. **`ganttChart(project, ranges)`** → `gantt` with `dateFormat YYYY-MM-DD` and `axisFormat %d %b`.
   - One `section` per phase, one bar per task, spread inside the phase's week range.
   - Mark tasks `done` from `project.done` and the current phase `active`.
   - Start at `project.startedAt || project.createdAt`.
   - Week ranges: use `phaseWeekRanges` from `src/services/schedule.js` if feature 01 exists; otherwise add a small local parser of `phase.weeks` ("1-2", "Week 3 - 4", "5") that spreads phases evenly when parsing fails.
5. **`useCaseDiagram(useCases, projectTitle)`** → `flowchart LR`. Mermaid has no native use-case diagram type, so draw the UML convention with a flowchart:
   - each use case is a stadium node `(["…"])` inside a `subgraph` labelled with the project title (the system boundary);
   - each actor is a node **outside** the subgraph, labelled `👤 <name>`; put primary actors on the left and secondary or external actors (for example "Payment Gateway") on the right;
   - each link is an undirected edge `---` from the actor to the use case;
   - use generated ids and `escapeLabel` exactly like the other diagrams.
6. **`diagramsFor(project)`** → `[{ key: "architecture" | "dataflow" | "usecase" | "gantt", title, code }]`. Skip a diagram when it lacks the data it needs, for example when there are no components. `usecase` is included only when `project.useCases` exists.

## Renderer: `src/services/diagramRenderer.js`

- `renderDiagram(id, code)` → `{ ok: true, svg }` or `{ ok: false, error }`, using `mermaid.render`. Catch syntax errors and never throw.
- `svgToPngBlob(svgString, scale = 2)`:
  - draw the SVG into a canvas via an `Image` and a Blob URL;
  - give it a white background, so it looks right in reports even when the app is in dark mode;
  - return a PNG blob.

## UI: a "Diagrams for your report" section

Put it on `ProjectPage`, next to the `Architecture` component. Open it with a button, so mermaid loads only then.

- Tabs: Architecture / Data flow / Use case / Timeline (Gantt). Each tab shows the rendered SVG in a white card that scrolls horizontally on small screens.
- The Use case tab, before it has data, shows a "Generate use-case diagram" button and a line explaining that it uses one AI call. Without an API key, ask for one the same way `ChatPanel` does. Once a diagram exists, show "Regenerate" next to it.
- Buttons per diagram:
  - "Download PNG" (2× scale, for Word and PPT);
  - "Download SVG";
  - "Copy Mermaid code", with a hint that students can edit it at mermaid.live or import it into draw.io.
  - File names: `<project-title-slug>-architecture.png` and so on.
- Accessibility:
  - each SVG gets `role="img"` and an `aria-label` describing the diagram (for example "Architecture diagram with 6 components");
  - there is a "Show as text" toggle listing the components and edges, or steps, for screen readers;
  - tabs use proper `role="tablist"` / `tab` / `tabpanel` and arrow-key navigation.
- If rendering fails, show the Mermaid code with a `role="alert"` message, so the student can still copy it.
- Print: diagrams print; buttons are `no-print`.

## Use-case diagram: one small AI call, `POST /use-cases`

Build this after the three no-AI diagrams work and are tested.

### Request

| Field | Type / limit |
|---|---|
| `api_key` | string |
| `idea_title` | ≤ 200 |
| `overview` | ≤ 1000 (from `plan.architecture.overview`) |
| `components` | ≤ 12 items × 160 (name and purpose) |
| `data_flow` | ≤ 12 items × 240 |

No profile fields and no student data.

### Prompt: `project/prompt/usecase_prompt_v1.txt`

Return only JSON:

```json
{
  "actors": [{ "id": "a1", "name": "Farmer", "kind": "primary" }],
  "use_cases": [{ "id": "u1", "name": "Upload leaf image" }],
  "links": [{ "actor": "a1", "use_case": "u1" }]
}
```

- Actors are **roles** (Student, Admin, Farmer) or **external systems** (Payment Gateway, Email Service), never internal modules. `kind` is `primary` or `secondary`.
- Use cases are verb + object, at most 6 words, and cover **only features present in the given components and data flow. Never invent features.**
- Diagram labels are always in English, because report diagrams are in English, whatever the student's language.

### Normalizer (`project/usecase_builder.py`)

- ids must match `^a[0-9]{1,2}$` for actors and `^u[0-9]{1,2}$` for use cases;
- at most 4 actors and 10 use cases; names at most 50 characters; strip URLs;
- remove duplicates by normalized name;
- links must point to known ids, without duplicate links;
- a use case with no link is linked to the first primary actor;
- with no actors or no use cases left, raise the parse error.

Retry once on bad JSON, then return 502 with a friendly message. The answer is not streamed. Follow the shared backend rules.

### Frontend

- Store the result as `project.useCases = { createdAt, actors, use_cases, links }`.
- Sanitize it in `cleanProject` with the same rules as the backend normalizer, because the data may come from an imported file.
- Draw it with `useCaseDiagram`.

## Tests

- `diagrams.js`:
  - escaping (quotes, brackets, `;`, `#`, `:`, `<script>`, very long text);
  - edge inference from `data_flow` and the layer fallback;
  - DFD numbering;
  - Gantt dates for a known start date, done and active markers, an unparseable `weeks`;
  - skipping a diagram when there are no components;
  - `useCaseDiagram`: actors outside the system subgraph, stadium use-case nodes, escaping.
- Backend `/use-cases` (with `FakeModel`):
  - the normalizer drops bad ids and unknown links, removes duplicates, links orphan use cases, and caps;
  - bad JSON twice → 502;
  - 400 without a key;
  - the prompt holds the components and no profile data.
- Storage: `useCases` sanitized on import.
- A component test with the renderer mocked:
  - tabs switch;
  - download and copy buttons call the right helpers;
  - the error state shows the code;
  - the Use case tab shows the generate button with no data and the diagram after a mocked request.
- The existing tests still pass, and mermaid is never imported by Jest.

## Acceptance

On a started project, opening "Diagrams for your report" shows three readable diagrams built from the plan within about a second on a normal laptop, with no AI call. "Generate use-case diagram" adds a fourth diagram with actors outside the system box, and it survives a reload. The PNG download opens cleanly in Word on a white background, and an LLM label containing quotes or `<script>` renders as plain text.
