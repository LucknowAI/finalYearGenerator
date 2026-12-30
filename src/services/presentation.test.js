import JSZip from "jszip"; // comes with pptxgenjs
import PptxGenJS from "pptxgenjs";
import { buildDeck, makePptx, starterAnswers } from "./presentation";

const IDEA = [
  "# Project Recommendation", "",
  "## 3. Executive Summary", "### Problem Statement", "Roll call wastes **class time**.", "",
  "### Key Objectives", "- Mark attendance fast", "- Monthly report", "",
  "## 4. Technical Architecture", "### Core Stack", "React", "",
  "## 10. Future Extensions", "- Mobile app",
].join("\n");

const PROJECT = {
  title: "Roll Call",
  ideaMarkdown: IDEA,
  repoUrl: "https://github.com/a/b",
  done: { a: true, b: true },
  plan: {
    summary: "Marks attendance from a photo. It saves teachers time.",
    skill_gap: [],
    architecture: {
      tech_stack: { frontend: ["React", "Tailwind"], database: [] },
      components: [{ name: "API", responsibility: "Stores records", tech: ["FastAPI"] }],
      data_flow: ["Upload a photo", "Match faces"],
    },
    roadmap: [{ title: "Build", goal: "Working app", deliverable: "Demo", tasks: [{ id: "a", text: "A" }, { id: "b", text: "B" }] }],
  },
};

const titles = (deck) => deck.slides.map((s) => s.title);
const slide = (deck, title) => deck.slides.find((s) => s.title === title);

test("slides come in presentation order, and a blank answer adds none", () => {
  const deck = buildDeck(PROJECT);
  expect(titles(deck)).toEqual([
    "Introduction", "Problem statement", "Objectives", "Technology used", "System architecture",
    "How data flows", "Conclusion", "Future scope",
  ]);
  expect(deck.title).toBe("Roll Call");
  expect(deck.details).toEqual([]);
  // taken from the idea, and each section stops at the next heading of its level or above
  expect(slide(deck, "Problem statement").items).toEqual(["Roll call wastes class time."]);
  expect(slide(deck, "Objectives").items).toEqual(["Mark attendance fast", "Monthly report"]);
  expect(slide(deck, "Future scope").items).toEqual(["Mobile app"]);
  expect(slide(deck, "Technology used").items).toEqual(["Frontend: React, Tailwind"]);
  expect(slide(deck, "System architecture").boxes).toEqual([{ name: "API", tech: "FastAPI" }]);
  expect(slide(deck, "How data flows").items).toEqual(["1.  Upload a photo", "2.  Match faces"]);
  expect(slide(deck, "Conclusion").items).toEqual([
    "Marks attendance from a photo.", "All 2 planned build tasks are complete.", "Source code: https://github.com/a/b",
  ]);
});

test("the student's answers, screenshots and names go in", () => {
  const shot = { src: "data:image/jpeg;base64,AA", width: 800, height: 450, caption: "Home page" };
  const deck = buildDeck(
    { ...PROJECT, teamId: "t" },
    {
      why: "Teachers lose 10 minutes a day", users: "Teachers", gap: "No photo check", novelty: "Works offline",
      features: "- Face check-in\n2) Reports\n", testing: "Blurry photo: asked again", results: "90% on 50 photos",
      challenge: "Low light", limitations: "One camera", future: "SMS alerts", team: "Aman: API", session: "2026-27",
    },
    { studentNames: "Aman", rollNumbers: "12", guideName: "Dr Rao", college: "ABC College", department: "CSE" },
    [shot, { ...shot, caption: "" }]
  );
  expect(titles(deck)).toEqual([
    "Introduction", "Problem statement", "Objectives", "What is new", "Technology used", "System architecture",
    "How data flows", "Modules", "Home page", "Screenshot 2", "Testing and results", "Challenges and solutions",
    "Team contributions", "Conclusion", "Limitations and future scope",
  ]);
  expect(deck.details).toEqual(["Presented by: Aman", "Roll number: 12", "Guide: Dr Rao", "CSE, ABC College", "Session: 2026-27"]);
  expect(slide(deck, "Introduction").items).toContain("Who it is for: Teachers");
  expect(slide(deck, "Problem statement").items).toEqual(["Teachers lose 10 minutes a day", "Missing today: No photo check"]);
  expect(slide(deck, "Modules").items).toEqual(["Face check-in", "Reports"]);
  expect(slide(deck, "Testing and results").items).toEqual(["Blurry photo: asked again", "90% on 50 photos"]);
  expect(slide(deck, "Limitations and future scope").items).toEqual(["Limitation: One camera", "SMS alerts"]);
  expect(slide(deck, "Home page").shot).toBe(shot);
  // only a team project has a slide about who did what
  expect(titles(buildDeck(PROJECT, { team: "Aman: API" }))).not.toContain("Team contributions");
});

test("long answers spread over more slides without losing a word", () => {
  const paragraph = Array.from({ length: 200 }, (_, i) => (i % 12 === 11 ? `word${i}.` : `word${i}`)).join(" ");
  const list = Array.from({ length: 30 }, (_, i) => `Module ${i}`).join("\n");
  const deck = buildDeck(PROJECT, { features: `${paragraph}\n${list}` });
  const pages = deck.slides.filter((s) => s.title.startsWith("Modules"));
  expect(pages.length).toBeGreaterThan(2);
  expect(pages[1].title).toBe("Modules (continued)");
  const items = pages.flatMap((p) => p.items);
  items.forEach((item) => expect(item.length).toBeLessThanOrEqual(260));
  expect(items.join(" ")).toBe(`${paragraph} ${list.replace(/\n/g, " ")}`);
});

test("drops characters that would break the file, and copes with an almost empty project", () => {
  const deck = buildDeck({ title: "A\u0007B \uD800", plan: { skill_gap: [], roadmap: [] } }, { why: "x\u0000y\tz" });
  expect(deck.title).toBe("A B");
  expect(titles(deck)).toEqual(["Problem statement"]);
  expect(slide(deck, "Problem statement").items).toEqual(["x y z"]);
});

test("the form starts with the planned modules, or what each phase delivers", () => {
  expect(starterAnswers(PROJECT)).toEqual({ features: "API: Stores records" });
  expect(starterAnswers({ plan: { roadmap: PROJECT.plan.roadmap } })).toEqual({ features: "Demo" });
});

// opens the real file: a heading that lost its place shows up only there
test("every slide of the file has its heading in place", async () => {
  const shot = { src: "data:image/png;base64,iVBORw0KGgo=", width: 800, height: 450, caption: "Home" };
  const data = await makePptx(PptxGenJS, buildDeck(PROJECT, { features: "Login" }, {}, [shot])).write({ outputType: "base64" });
  const zip = await JSZip.loadAsync(data, { base64: true });
  const names = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
  expect(names.length).toBeGreaterThan(8);
  for (const name of names) {
    const xml = await zip.file(name).async("string");
    const heading = xml.split("<p:sp>").find((part) => part.includes('type="title"'));
    const [, x, y] = heading.match(/<a:off x="(\d+)" y="(\d+)"/).map(Number);
    const [, cx, cy] = heading.match(/<a:ext cx="(\d+)" cy="(\d+)"/).map(Number);
    expect([name, x > 900000, y > 0, cx > 6000000, cy > 700000]).toEqual([name, true, true, true, true]);
  }
});

test("a very long title is set smaller, so it stays on the cover", async () => {
  const sizeFor = async (title) => {
    const data = await makePptx(PptxGenJS, buildDeck({ ...PROJECT, title })).write({ outputType: "base64" });
    const zip = await JSZip.loadAsync(data, { base64: true });
    const xml = await zip.file("ppt/slides/slide1.xml").async("string");
    return Number(xml.split("<p:sp>").find((part) => part.includes('type="title"')).match(/<a:rPr[^>]* sz="(\d+)"/)[1]) / 100;
  };
  expect(await sizeFor("Roll Call")).toBe(40);
  expect(await sizeFor("Attendance ".repeat(14))).toBe(26);
});
