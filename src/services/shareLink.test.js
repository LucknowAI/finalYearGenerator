import { decodeReport, encodeReport, MAX_DATA } from "./shareLink";

const report = (n = 2, text = "Train CNN") => ({
  period: { from: "2026-01-12T00:00:00.000Z", to: "2026-01-19T00:00:00.000Z", weekNumber: 2 },
  totalWeeks: 14,
  hasDates: true,
  progress: { learnPercent: 100, buildPercent: 20, pushedPercent: 10, status: "behind", behindBy: 3 },
  completed: Array.from({ length: n }, (_, i) => ({ id: `r${i}`, text: `${text} ${i}` })),
  inProgress: [], nextWeek: [{ id: "n", text: "Build API" }], overdue: [],
  github: { commits: 4 }, viva: null, blockers: "GPU नहीं है 😅", notes: "",
});
const info = { projectTitle: "Crop", studentNames: "Asha", rollNumbers: "21CS1", college: "IIT X", guideName: "Dr. M" };
const hashOf = (url) => url.slice(url.indexOf("#"));

test("round trip with Hindi and emoji; names left out by default", () => {
  const { url, trimmed } = encodeReport({ report: report(), info, aiSummary: "इस हफ्ते **CNN** train हुआ 🎉" }, { origin: "https://app.test" });
  expect(url.startsWith("https://app.test/report/view#r=")).toBe(true);
  expect(hashOf(url)).toMatch(/^#r=[A-Za-z0-9_-]+$/);
  expect(trimmed).toBe(false);
  const d = decodeReport(hashOf(url));
  expect(d.ok).toBe(true);
  expect(d.data.blockers).toBe("GPU नहीं है 😅");
  expect(d.data.aiSummary).toContain("🎉");
  expect(d.data.completed).toEqual(["Train CNN 0", "Train CNN 1"]);
  expect(d.data.info).toEqual({ projectTitle: "Crop" });
  expect(d.data.github).toBe(4);
});

test("includeIdentity adds names", () => {
  const { url } = encodeReport({ report: report(), info }, { includeIdentity: true, origin: "https://app.test" });
  expect(decodeReport(hashOf(url)).data.info).toMatchObject({ studentNames: "Asha", college: "IIT X", guideName: "Dr. M" });
});

test("long reports are shortened to fit, keeping +N more", () => {
  const { url, trimmed } = encodeReport({ report: report(60, "A long completed task ".repeat(9)), info, aiSummary: "x".repeat(3000) }, { origin: "https://app.test" });
  expect(trimmed).toBe(true);
  expect(hashOf(url).length - 3).toBeLessThanOrEqual(MAX_DATA);
  const d = decodeReport(hashOf(url)).data;
  expect(d.more.completed).toBeGreaterThan(0);
  expect(d.completed.length + d.more.completed).toBe(60);
});

test("tampered, garbage and oversized hashes fail closed", () => {
  const { url } = encodeReport({ report: report(), info }, { origin: "https://app.test" });
  expect(decodeReport(hashOf(url).slice(0, -5)).ok).toBe(false);
  expect(decodeReport("#r=!!!").ok).toBe(false);
  expect(decodeReport("#r=" + "A".repeat(20000)).ok).toBe(false);
  expect(decodeReport("").ok).toBe(false);
  const enc = (o) => "#r=" + btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  expect(decodeReport(enc({ v: 2, p: {}, pr: {} })).ok).toBe(false);
  expect(decodeReport(enc({ v: 1, p: { f: "nope", t: "2026-01-01" }, pr: {} })).ok).toBe(false);
});

test("wrong types and extra keys are dropped", () => {
  const enc = (o) => "#r=" + btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const d = decodeReport(enc({
    v: 1, p: { f: "2026-01-01", t: "2026-01-08", w: 999 }, pr: { l: "100", b: 50, s: "hacked" },
    completed: ["ok", 5, { x: 1 }], evil: "<script>", i: { studentNames: 7, college: "C" }, gh: -3,
  })).data;
  expect(d.completed).toEqual(["ok"]);
  expect(d.progress).toMatchObject({ learnPercent: 0, buildPercent: 50, status: null });
  expect(d.period.weekNumber).toBe(1);
  expect(d.info).toEqual({ college: "C" });
  expect(d.github).toBeNull();
  expect(d.evil).toBeUndefined();
});
