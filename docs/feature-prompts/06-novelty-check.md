# Feature 06: Novelty check and literature survey starter

Read `docs/feature-prompts/00-shared-rules.md` first.

## Goal

Guides reject ideas that "already exist", and every report needs a literature survey. For a chosen idea, the app should:

1. find **real** existing work (papers and GitHub repos) through public search APIs;
2. have the AI judge how novel the idea is against those results, and suggest concrete ways to make it different;
3. produce a literature survey starter table (paper, year, approach, gap) built **only from the real search results**.

The AI must never invent papers, authors, years or links. Every item it mentions must come from the fetched results, referenced by id.

## Where it shows

- **On `ProjectPage`** (the idea / architecture area): a "Check novelty" button, with the result saved to the project.
- **On the ideas page:** each idea's detail view (see `src/components/result/IdeaViews.js` and `ResultPage.js`, near `StartProjectButton`) gets a "Check novelty" button too. The result stays in component state and is not saved, because there is no project yet.

## Backend: `POST /novelty-check`

### Request

| Field | Type / limit |
|---|---|
| `api_key` | string |
| `language` | english / hindi / hinglish |
| `idea_title` | ≤ 200 |
| `idea_markdown` | ≤ 6000. The server trims it further for prompts. |

No profile fields.

### Step 1: search queries (LLM call 1, JSON)

From the title and idea, return `{ "queries": ["...", "...", "..."] }`: 2–3 English queries of 3–8 words each, covering the core problem and the technique. Normalizer: cap at 3, cap each at 100 characters, strip URLs and quotes. Retry once on bad JSON. If it still fails, fall back to the idea title as the only query.

### Step 2: fetch sources

Server side, with `requests` (already installed). Run the sources in parallel with `concurrent.futures.ThreadPoolExecutor`. Use `timeout=8`, the header `User-Agent: fyp-generator/1.0`, and nothing about the student.

| Source | URL | Notes |
|---|---|---|
| Semantic Scholar | `https://api.semanticscholar.org/graph/v1/paper/search?query=<q>&limit=8&fields=title,year,abstract,url,venue,citationCount` | No key; shared rate limit, so 429 is common and must be handled |
| arXiv | `https://export.arxiv.org/api/query?search_query=all:<q>&max_results=5` | Atom XML. Parse it with `xml.etree.ElementTree` and the Atom namespace, **never** with regex on raw XML. Use the entry `id` as the URL. |
| GitHub | `https://api.github.com/search/repositories?q=<q>&sort=stars&order=desc&per_page=5` | Fields: `full_name`, `description`, `html_url`, `stargazers_count`, `pushed_at` |

Turn the results into:

```python
{"id": "S1" | "A1" | "G1", "kind": "paper" | "repo", "title", "year" | None, "url", "venue" | None,
 "citations" | None, "stars" | None, "snippet"}  # abstract or description, <= 500 chars, whitespace collapsed
```

- Remove duplicates by normalized title. Cap at 20 items in total.
- Accept only `https://` URLs, and only on the source's own domains (`semanticscholar.org`, `arxiv.org`, `github.com`).
- If a source fails (timeout, 429, bad data), log a warning and continue with the others. List the failed sources in `sources_unavailable`.
- **Cache:** a small in-memory TTL cache keyed by query and source (1 hour, max 200 entries, thread-safe with a `Lock`), to respect rate limits.

### Step 3: analysis (LLM call 2, JSON)

Only run this if at least 1 source item was found. The prompt (`project/prompt/novelty_prompt_v1.txt`) lists the items as `[S1] title (year) — snippet` and asks for:

```json
{
  "novelty_score": 3,
  "verdict": "1-2 sentences",
  "closest": [{ "ref": "S2", "overlap": "what is the same" }],
  "differentiators": ["3-5 concrete, doable twists that make the idea clearly different from the closest work"],
  "literature_table": [{ "ref": "A1", "approach": "...", "gap": "what it does not do that this project could" }]
}
```

- Rules:
  - use only the given refs;
  - never invent papers, authors, numbers or links;
  - stay honest when the results are thin ("few results found — novelty is uncertain");
  - differentiators must fit a student's time and hardware;
  - write in the chosen language, keeping technical terms and titles in English.
- **Normalizer:**
  - `novelty_score` clamped to an integer 1–5;
  - drop any `closest` or `literature_table` row whose `ref` is not a fetched id;
  - cap every list (closest ≤ 5, differentiators ≤ 5, table ≤ 10) and every string;
  - strip URLs from all model text. Links come only from the fetched items.
- Retry once on bad JSON. If it still fails, return the sources with `analysis: null` and a message, not a 502, because the sources alone are still useful.

### Response

```json
{ "success": true, "queries": [...], "sources": [...], "sources_unavailable": ["semantic_scholar"], "analysis": {...} | null, "model": "..." }
```

With zero sources, return `analysis: null` and the message "No similar work found in the searched sources — this does not prove the idea is new." No second LLM call is made.

## Frontend

- `requestNoveltyCheck(payload)` in `generate.js`, and a `NoveltyPanel` component in `src/components/project/`.
- **Loading:** a progress text, "Searching papers and GitHub…" then "Comparing with your idea…". A single request is fine; show an indeterminate indicator with `aria-live`.
- **Result:**
  - a novelty meter from 1 to 5, with a label (1 Very common … 5 Highly novel) and the number in text;
  - the verdict;
  - a "Closest existing work" list: title as a safe external link, year, venue / citations / ★ stars, and the overlap note;
  - "Make it more unique": each twist with "Copy" and "Ask the mentor about this", which opens `ChatPanel` with a prefilled question (ProjectPage only);
  - the literature table, with "Copy as Markdown table" and "Download CSV" (CSV-escape quotes and commas; prefix cells starting with `=`, `+`, `-` or `@` with `'` against formula injection);
  - a footnote with the sources searched, any unavailable sources, and "Results are from public search APIs and may miss work".
- **Storage (ProjectPage):** `project.novelty = { checkedAt, queries, sources, analysis }`. Sanitize it in `cleanProject`: URLs must be `https://` on the allowed domains, and refs must point to existing source ids; drop anything invalid. Show "Checked on <date> · Check again".

## Tests

- **Backend** (monkeypatch `requests.get`; no network):
  - each source parser with saved sample payloads as test fixtures (a Semantic Scholar JSON, a small arXiv Atom XML, a GitHub JSON);
  - timeout and 429 for one source → partial results plus `sources_unavailable`;
  - deduplication;
  - a URL on a foreign domain dropped;
  - cache hit;
  - `FakeModel` returning queries JSON, then analysis JSON (make the fake return responses in sequence);
  - an unknown ref dropped; URL text stripped from the verdict; bad analysis JSON twice → sources returned with `analysis: null`;
  - zero sources → no second LLM call;
  - 400 without a key; the prompt contains no profile data.
- **Frontend:**
  - the panel renders the meter, links with `rel="noopener noreferrer"`, the table, CSV escaping and the injection guard;
  - storage sanitizing (a `javascript:` URL dropped);
  - the empty-results state;
  - the mocked-fetch flow from both pages.

## Acceptance

Checking "Crop disease detection with CNN on PlantVillage" returns real papers and repos with working links, a low-to-medium novelty score, and 3–5 specific twists. The literature table copies cleanly into Word. With all sources down, the student sees a clear message and nothing invented.

## Out of scope

Paid APIs, full-text PDF reading, plagiarism checking.
