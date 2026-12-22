# Feature 02: Viva / Review simulator

Read `docs/feature-prompts/00-shared-rules.md` first.

## Goal

Every final year student faces project reviews (Review 1/2/3) and a final viva, where an examiner asks about *their* project. Build a mock examiner that:

- asks questions based on the student's real plan (architecture, data flow, datasets, tech stack) and on what they have actually finished;
- scores each answer and explains what was missing;
- ends with a short report on what to revise.

## User flow

1. On `ProjectPage`, a "Practice viva" button opens a new route `/project/:id/viva`. Add the route in `src/App.js`, with a "Back to project" link.
2. **Setup screen.** The student chooses:

   | Setting | Options | Question focus |
   |---|---|---|
   | Review type | Review 1 — idea | problem, motivation, objectives, existing solutions / literature, novelty |
   | | Review 2 — design | architecture, components, data flow, dataset, tech choices and alternatives |
   | | Review 3 — implementation | finished tasks, how things work, testing, challenges faced |
   | | Final viva | everything, including results, limitations, future scope and core CS concepts behind the stack |
   | Number of questions | 5, 8 or 10 | |
   | Examiner style | Friendly or Strict | Strict asks more cross-questions and marks harder |

   The language defaults to `project.language`.
3. **One question at a time.** Show the question in large text. The student answers in a textarea with a character counter (max 2000), then chooses "Submit answer", "I don't know" or "End viva".
   - Optional, as progressive enhancement: a mic button that uses the Web Speech API (`window.SpeechRecognition || window.webkitSpeechRecognition`), with language `en-IN` or `hi-IN` to match the project language. Hide the button when the API is unsupported. Speech only fills the textarea; the student still submits.
   - Optional: show elapsed time per question (a viva answer is usually 1–2 minutes). No hard limit.
4. **Evaluation card** after each answer:
   - a score from 0 to 10, as a bar with the number in text;
   - "What was good" and "What was missing", as bullets;
   - a collapsible "A strong answer would be…";
   - then the next question. When the answer was vague, the examiner can ask a follow-up; label it "Follow-up". A follow-up counts toward the question total.
5. **Summary screen:**
   - total and average score;
   - strengths and weak topics;
   - the top 3 things to revise. Each links to the related skill or roadmap task when the AI names a valid id from the plan: a learning task scrolls to the Learn stage, a roadmap task to that task;
   - "Practice again (focus on weak topics)";
   - "Ask the mentor about this", which opens the existing `ChatPanel` with a prefilled question.
6. **History.** The setup screen lists past sessions (date, review type, average score) with a simple trend, using CSS bars and no chart library.

## Backend: `POST /project-viva`

One endpoint per turn, with structured JSON and one retry on bad JSON (see the shared rules).

### Request

All fields are capped.

| Field | Type / limit |
|---|---|
| `api_key` | string |
| `language` | english / hindi / hinglish |
| `review_type` | `review1 \| review2 \| review3 \| final` |
| `style` | `friendly \| strict` |
| `total_questions` | 3–10 |
| `project_title` | ≤ 200 |
| `project_summary` | ≤ 2000 |
| `tech_stack` | ≤ 1000 |
| `architecture` | ≤ 4000. A compact text built by the frontend: components with responsibility, data flow steps, datasets |
| `done_tasks` | ≤ 60 × 240 |
| `pending_tasks` | ≤ 60 × 240 |
| `known_ids` | ≤ 120. The valid skill and task ids the AI may reference, as `id: short label` |
| `focus_topics` | ≤ 5. Used for "practice again" |
| `history` | ≤ 10 turns of `{ question, topic, answer (≤ 2000), score }` |

### Response

The model returns JSON. The server normalizes it to:

```json
{
  "evaluation": {
    "score": 0,
    "good": ["..."],
    "missing": ["..."],
    "model_answer": "..."
  },
  "next": { "question": "...", "topic": "design", "is_follow_up": false },
  "summary": {
    "strengths": ["..."],
    "weak_topics": ["..."],
    "revise": [{ "point": "...", "related_id": "l-2-0 | r-1-3 | null" }]
  }
}
```

- **`evaluation`** is null on the first turn, when there is no answer yet.
- **`next`** is null once `len(history) == total_questions`; then **`summary`** is required. Otherwise `summary` is null.

### Prompt rules

Template: `project/prompt/viva_prompt_v1.txt`. Builder: `project/viva_builder.py`.

- Act like a real Indian university review panel. Ask about:
  - why this approach, and the alternatives;
  - the dataset and its size and bias;
  - evaluation metrics;
  - limitations and future scope;
  - novelty;
  - "explain component X", "what happens if Y fails";
  - core concepts of the stack.
- Ask one short question at a time, and don't repeat earlier questions.
- **Only ask about results for finished tasks.** For pending work, ask about the design and plan. Never assume metrics or results the student has not stated.
- Mark fairly. An "I don't know" scores 0 and gets a helpful model answer. A model answer is specific to this project and at most about 120 words.
- Strict style: more follow-ups and harder marking.
- Write in the chosen language (technical terms in English). No URLs.

### Normalizer

- `score`: an integer clamped to 0–10.
- `topic`: from the fixed list `problem, literature, design, implementation, data, evaluation, testing, limitations, future_scope, concepts`, otherwise `concepts`.
- `related_id`: must be in `known_ids`, otherwise null.
- Cap every string and list, and strip URLs.
- If `next` is missing before the end, raise a parse error. That triggers the retry.

## Frontend

- `src/services/viva.js` (pure, unit tested):
  - `vivaContext(project)` builds the architecture text, done and pending task lists, and `known_ids`, all capped;
  - `buildVivaPayload(...)`;
  - `averageScore`;
  - storage helpers.
- `requestVivaTurn(payload)` in `generate.js`.
- Add `vivas: [{ id, startedAt, reviewType, style, turns: [{ question, topic, isFollowUp, answer, score, good, missing, modelAnswer }], summary, average }]` to the project, keeping the **last 5 sessions**. Sanitize it in `cleanProject`: types, caps, and score range.
- Save after every turn, so a refresh doesn't lose the session. Resume an unfinished session from the setup screen.
- Handle a missing API key with the shared key UI, and handle errors with `role="alert"` and a "Try again" that resends the same turn.
- Accessibility:
  - each new question gets focus or is announced (`aria-live`);
  - the score is in text, not only a bar;
  - all controls work by keyboard.

## Tests

- **Backend:**
  - normalizer: score clamping, unknown topic, unknown `related_id`, missing `next` mid-session → retry, summary only at the end;
  - the prompt contains finished and pending tasks and **no** profile data (name, university, GPA);
  - 400 without a key; `FakeModel` round trip.
- **Frontend:**
  - `viva.js` helpers and caps;
  - session cap of 5;
  - import sanitization;
  - `VivaPage` flow with mocked fetch: setup → question → answer → evaluation → next → summary;
  - "I don't know"; resume after remount.

## Acceptance

A student with half the roadmap done chooses "Review 2, 5 questions, Strict" and gets 5 project-specific questions, including at least one follow-up when an answer is vague. Each answer gets a score and feedback. The summary links weak points to real tasks in the plan, and the session appears in the history after a page reload.

## Out of scope

Voice output (text-to-speech), video, and group or panel modes.
