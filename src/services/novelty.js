// Novelty check results: labels, sanitizing (for imports) and table exports.

export const NOVELTY_LABELS = { 1: "Very common", 2: "Common", 3: "Somewhat novel", 4: "Novel", 5: "Highly novel" };
const DOMAINS = ["semanticscholar.org", "arxiv.org", "github.com"];
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
const intOrNull = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
const noUrls = (t) => t.replace(/https?:\/\/\S+|www\.\S+/gi, "").replace(/\s+/g, " ").trim();

/** Only https:// links on the search sources' own domains. */
export const safeSourceUrl = (url) => {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    return u.protocol === "https:" && DOMAINS.some((d) => host === d || host.endsWith(`.${d}`)) ? u.href : null;
  } catch {
    return null;
  }
};

const cleanSources = (v) =>
  (Array.isArray(v) ? v : [])
    .filter((s) => isObj(s) && typeof s.id === "string" && /^[SAG][0-9]{1,2}$/.test(s.id) && typeof s.title === "string" && safeSourceUrl(s.url))
    .slice(0, 20)
    .map((s) => ({
      id: s.id,
      kind: s.kind === "repo" ? "repo" : "paper",
      title: s.title.slice(0, 300),
      year: intOrNull(s.year, 1900, 2100),
      url: safeSourceUrl(s.url),
      venue: str(s.venue, 120) || null,
      citations: intOrNull(s.citations, 0, 10000000),
      stars: intOrNull(s.stars, 0, 10000000),
      snippet: str(s.snippet, 500),
    }));

const cleanAnalysis = (a, ids) => {
  if (!isObj(a)) return null;
  const score = intOrNull(a.novelty_score, 1, 5);
  if (!score) return null;
  const rows = (list, fields, max) => {
    const used = new Set();
    return (Array.isArray(list) ? list : [])
      .filter((r) => isObj(r) && ids.has(r.ref) && !used.has(r.ref) && used.add(r.ref))
      .slice(0, max)
      .map((r) => ({ ref: r.ref, ...Object.fromEntries(fields.map((f) => [f, noUrls(str(r[f], 300))])) }));
  };
  return {
    novelty_score: score,
    verdict: noUrls(str(a.verdict, 400)),
    closest: rows(a.closest, ["overlap"], 5),
    differentiators: (Array.isArray(a.differentiators) ? a.differentiators : []).filter((d) => typeof d === "string").slice(0, 5).map((d) => noUrls(d.slice(0, 300))),
    literature_table: rows(a.literature_table, ["approach", "gap"], 10),
  };
};

/** The saved novelty result, sanitized (it may come from an imported file). */
export const cleanNovelty = (v) => {
  if (!isObj(v) || Number.isNaN(Date.parse(v.checkedAt))) return null;
  const sources = cleanSources(v.sources);
  const ids = new Set(sources.map((s) => s.id));
  return {
    checkedAt: v.checkedAt,
    queries: (Array.isArray(v.queries) ? v.queries : []).filter((q) => typeof q === "string").slice(0, 3).map((q) => q.slice(0, 100)),
    sources,
    sourcesUnavailable: (Array.isArray(v.sourcesUnavailable) ? v.sourcesUnavailable : []).filter((s) => ["semantic_scholar", "arxiv", "github"].includes(s)),
    analysis: cleanAnalysis(v.analysis, ids),
    message: str(v.message, 300),
  };
};

/** Literature table rows joined with their sources. */
export const tableRows = (result) => {
  const byId = Object.fromEntries(result.sources.map((s) => [s.id, s]));
  return ((result.analysis && result.analysis.literature_table) || [])
    .filter((r) => byId[r.ref])
    .map((r) => ({ source: byId[r.ref], approach: r.approach, gap: r.gap }));
};

const mdCell = (t) => String(t == null ? "" : t).replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();

export const tableToMarkdown = (result) =>
  [
    "| Paper / repo | Year | Approach | Gap |",
    "| --- | --- | --- | --- |",
    ...tableRows(result).map((r) => `| ${mdCell(r.source.title)} | ${r.source.year || ""} | ${mdCell(r.approach)} | ${mdCell(r.gap)} |`),
  ].join("\n");

/** One CSV cell: quotes escaped, and a leading = + - @ neutralised (formula injection). */
export const csvCell = (value) => {
  let t = String(value == null ? "" : value);
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[",\n\r]/.test(t) || t !== t.trim() ? `"${t.replace(/"/g, '""')}"` : t;
};

export const tableToCsv = (result) =>
  [["Title", "Year", "Link", "Approach", "Gap"], ...tableRows(result).map((r) => [r.source.title, r.source.year || "", r.source.url, r.approach, r.gap])]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
