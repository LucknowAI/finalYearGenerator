import {
  addHistoryEntry,
  clearHistory,
  deleteHistoryEntry,
  getHistory,
  getHistoryEntry,
  loadDraft,
  MAX_HISTORY,
  saveDraft,
  titleFromMarkdown,
} from "./storage";

beforeEach(() => window.localStorage.clear());

test("draft never stores the API key", () => {
  saveDraft({ key: "secret", name: "Asha" });
  expect(loadDraft()).toEqual({ name: "Asha" });
  expect(window.localStorage.getItem("fyg.formDraft")).not.toContain("secret");
});

test("history add, get, delete, clear", () => {
  const a = addHistoryEntry({ markdown: "# Project Recommendation\n## 1. Project Title\nSmart Farm", settings: "s" });
  const b = addHistoryEntry({ markdown: "# Project Options\n## Option 1: Crop Doctor" });
  expect(getHistory().map((e) => e.id)).toEqual([b.id, a.id]);
  expect(getHistoryEntry(b.id).title).toBe("Crop Doctor");
  deleteHistoryEntry(a.id);
  expect(getHistory()).toHaveLength(1);
  clearHistory();
  expect(getHistory()).toEqual([]);
});

test("history is capped", () => {
  for (let i = 0; i < MAX_HISTORY + 5; i += 1) addHistoryEntry({ markdown: `# Idea ${i}` });
  expect(getHistory()).toHaveLength(MAX_HISTORY);
});

test("corrupted storage does not crash", () => {
  window.localStorage.setItem("fyg.history", "{not json");
  expect(getHistory()).toEqual([]);
});

test("titleFromMarkdown skips generic headings", () => {
  expect(titleFromMarkdown("# Project Recommendation\n## 1. Project Title\n## **AI Tutor**")).toBe("AI Tutor");
  expect(titleFromMarkdown("no headings")).toBe("Project ideas");
});
