// Browser storage helpers. The API key is NEVER saved here.

const DRAFT_KEY = "fyg.formDraft";
const HISTORY_KEY = "fyg.history";
const THEME_KEY = "fyg.theme";
export const MAX_HISTORY = 20;

const read = (key, fallback) => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const write = (key, value) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    // Storage full or disabled (private mode) - the app still works.
    return false;
  }
};

/** Remove secrets before anything is persisted. */
export const withoutSecrets = (formData) => {
  if (!formData) return {};
  const { key, ...rest } = formData;
  return rest;
};

// ---- Form draft ----
export const loadDraft = () => read(DRAFT_KEY, null);
export const saveDraft = (formData) => write(DRAFT_KEY, withoutSecrets(formData));

// ---- History ----
export const getHistory = () => {
  const list = read(HISTORY_KEY, []);
  return Array.isArray(list) ? list : [];
};

/** First Markdown heading that is not a generic one, used as the entry title. */
export const titleFromMarkdown = (markdown) => {
  const generic = /^(project recommendation|project options|1\.\s*project title)$/i;
  const headings = (markdown || "")
    .split("\n")
    .map((l) => l.match(/^#{1,3}\s+(.*)$/))
    .filter(Boolean)
    .map((m) => m[1].replace(/[*_`]/g, "").trim());
  const useful = headings.find((h) => h && !generic.test(h));
  return (useful || headings[0] || "Project ideas").replace(/^option\s*\d+:\s*/i, "").slice(0, 120);
};

export const addHistoryEntry = ({ markdown, settings, model }) => {
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
    title: titleFromMarkdown(markdown),
    settings: settings || "",
    model: model || "",
    markdown,
  };
  const list = [entry, ...getHistory()].slice(0, MAX_HISTORY);
  // If storage is full, drop the oldest entries until it fits.
  let saved = write(HISTORY_KEY, list);
  while (!saved && list.length > 1) {
    list.pop();
    saved = write(HISTORY_KEY, list);
  }
  return entry;
};

export const getHistoryEntry = (id) => getHistory().find((e) => e.id === id) || null;

export const deleteHistoryEntry = (id) =>
  write(HISTORY_KEY, getHistory().filter((e) => e.id !== id));

export const clearHistory = () => write(HISTORY_KEY, []);

/** Replace the whole list (used by "Undo delete"). */
export const replaceHistory = (list) => write(HISTORY_KEY, Array.isArray(list) ? list : []);

// ---- Theme ----
export const loadTheme = () => read(THEME_KEY, null);
export const saveTheme = (theme) => write(THEME_KEY, theme);
