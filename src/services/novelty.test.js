import { cleanNovelty, csvCell, safeSourceUrl, tableToCsv, tableToMarkdown } from "./novelty";

const RESULT = {
  checkedAt: "2026-01-01T00:00:00Z",
  queries: ["plant cnn"],
  sources: [
    { id: "S1", kind: "paper", title: "Plant | Disease CNN", year: 2019, url: "https://www.semanticscholar.org/paper/1", venue: "IEEE", citations: 5, stars: null, snippet: "" },
    { id: "G1", kind: "repo", title: "=cmd|' /C calc'!A0", year: 2023, url: "https://github.com/a/b", venue: null, citations: null, stars: 9, snippet: "" },
  ],
  sourcesUnavailable: ["arxiv"],
  analysis: {
    novelty_score: 2, verdict: "Common.", closest: [{ ref: "S1", overlap: "same" }], differentiators: ["Offline app"],
    literature_table: [{ ref: "S1", approach: "CNN, \"ResNet\"", gap: "no app" }, { ref: "G1", approach: "+SUM(1)", gap: "-x" }],
  },
};

test("safeSourceUrl allows only https on source domains", () => {
  expect(safeSourceUrl("https://arxiv.org/abs/1")).toBe("https://arxiv.org/abs/1");
  expect(safeSourceUrl("http://arxiv.org/abs/1")).toBeNull();
  expect(safeSourceUrl("javascript:alert(1)")).toBeNull();
  expect(safeSourceUrl("https://github.com.evil.io/x")).toBeNull();
});

test("cleanNovelty drops bad urls, unknown refs and out-of-range scores", () => {
  const dirty = {
    ...RESULT,
    sources: [...RESULT.sources, { id: "S2", title: "Evil", url: "javascript:alert(1)" }, { id: "X1", title: "Bad id", url: "https://github.com/x/y" }],
    analysis: { ...RESULT.analysis, closest: [{ ref: "S2", overlap: "x" }, { ref: "S1", overlap: "see https://x.y now" }] },
  };
  const c = cleanNovelty(dirty);
  expect(c.sources.map((s) => s.id)).toEqual(["S1", "G1"]);
  expect(c.analysis.closest).toEqual([{ ref: "S1", overlap: "see now" }]);
  expect(cleanNovelty({ ...RESULT, analysis: { ...RESULT.analysis, novelty_score: 9 } }).analysis).toBeNull();
  expect(cleanNovelty({ ...RESULT, checkedAt: "nope" })).toBeNull();
});

test("CSV escapes quotes and commas and blocks formula injection", () => {
  expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
  expect(csvCell("=1+1")).toBe("'=1+1");
  expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
  expect(csvCell("-x")).toBe("'-x");
  const csv = tableToCsv(RESULT).split("\r\n");
  expect(csv[0]).toBe("Title,Year,Link,Approach,Gap");
  expect(csv[1]).toContain('"CNN, ""ResNet"""');
  expect(csv[2].startsWith("\"'=cmd|' /C calc'!A0\"") || csv[2].startsWith("'=cmd")).toBe(true);
  expect(csv[2]).toContain("'+SUM(1)");
});

test("Markdown table escapes pipes", () => {
  const md = tableToMarkdown(RESULT);
  expect(md.split("\n")[2]).toBe("| Plant \\| Disease CNN | 2019 | CNN, \"ResNet\" | no app |");
});
