// The final presentation of a finished project, built in the browser from the saved plan and the
// student's own answers. There is no AI call: nothing is made up and nothing leaves the computer.
import { buildProgress } from "./projects";

const MAX_ITEM = 260; // a longer line becomes several bullets
const LINE = 68; // characters on one line of a slide, at the body size of 24pt
const PAGE_LINES = 12; // lines on one slide, counting the gap under each bullet
const BOXES = 6; // architecture boxes on one slide
const STACK = { frontend: "Frontend", backend: "Backend", ai_ml: "AI and ML", database: "Database", tools: "Tools" };

// Control characters and half emoji make PowerPoint call the file broken.
const safe = (text) => String(text || "").replace(/[\p{Cc}\p{Cs}]/gu, " ").replace(/\s+/g, " ").trim();

/** What a student typed: one bullet per line, without the list marks they added themselves. */
const typedLines = (text) =>
  String(text || "").split("\n").map((l) => safe(l.replace(/^\s*([-*•]|\d{1,2}[.)])\s+/, ""))).filter(Boolean);

const markdownLines = (markdown) =>
  typedLines(
    String(markdown || "")
      .replace(/```[\s\S]*?```/g, "")
      .replace(/^[ \t:|-]*$/gm, "") // table rules and divider lines
      .replace(/^[ \t]*#+[ \t]*/gm, "")
      .replace(/\*\*|__|`/g, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/^[ \t]*\|[ \t]*|[ \t]*\|[ \t]*$/gm, "")
      .replace(/[ \t]*\|[ \t]*/g, " - ")
  );

/** The text under the first matching heading, up to the next heading of that level or above. */
const sectionText = (markdown, pattern) => {
  const lines = String(markdown || "").split("\n");
  const start = lines.findIndex((l) => /^#{2,4}\s/.test(l) && pattern.test(l));
  if (start === -1) return "";
  const level = lines[start].indexOf(" ");
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^#+\s/.test(l) && l.indexOf(" ") <= level);
  return rest.slice(0, end === -1 ? rest.length : end).join("\n");
};

// Joins the parts into as few pieces of at most MAX_ITEM characters as their order allows.
const pack = (parts) =>
  parts.reduce((out, part) => {
    const last = out[out.length - 1];
    if (last !== undefined && last.length + part.length < MAX_ITEM) out[out.length - 1] = `${last} ${part}`;
    else out.push(part);
    return out;
  }, []);

// Nothing is cut off: a long line breaks between sentences, and between words only inside a very long one.
const chunks = (text) =>
  text.length <= MAX_ITEM
    ? [text]
    : pack(text.match(/.+?([.!?](?=\s)|$)/g)
      .map((sentence) => sentence.trim())
      .flatMap((sentence) => (sentence.length <= MAX_ITEM ? [sentence] : pack(sentence.split(" ")))));

/** Lines spread over as many slides as they need; no slide at all when there are none. */
const slides = (title, lines, kind = "bullets") => {
  const pages = [];
  let used = PAGE_LINES;
  lines.filter(Boolean).flatMap(chunks).forEach((line) => {
    const cost = Math.ceil(line.length / LINE) + 0.5;
    if (used + cost > PAGE_LINES) {
      pages.push([]);
      used = 0;
    }
    pages[pages.length - 1].push(line);
    used += cost;
  });
  return pages.map((items, i) => ({ kind, title: i ? `${title} (continued)` : title, items }));
};

const architecture = (components) => {
  const boxes = components
    .map((c) => ({ name: safe(c.name), tech: safe([].concat(c.tech || []).join(", ")) }))
    .filter((box) => box.name);
  return Array.from({ length: Math.ceil(boxes.length / BOXES) }, (_, i) => ({
    kind: "boxes",
    title: i ? "System architecture (continued)" : "System architecture",
    boxes: boxes.slice(i * BOXES, (i + 1) * BOXES),
  }));
};

/** What the form starts with. Only what the plan already says; the student changes it to fit. */
export const starterAnswers = (project) => {
  const components = (project.plan.architecture || {}).components || [];
  const modules = components.length
    ? components.map((c) => [c.name, c.responsibility].filter(Boolean).join(": "))
    : (project.plan.roadmap || []).map((p) => p.deliverable || p.title);
  return { features: modules.filter(Boolean).join("\n") };
};

/**
 * The title slide's text and every slide after it. A blank answer means no slide: results, challenges
 * and limits are never invented, because the examiner asks about them.
 */
export const buildDeck = (project, answers = {}, info = {}, shots = []) => {
  const plan = project.plan || {};
  const arch = plan.architecture || {};
  const idea = project.ideaMarkdown;
  const title = safe(info.projectTitle) || safe(project.title) || "Project";
  const summary = markdownLines(plan.summary);
  const { completed, total } = buildProgress(project);

  const gap = typedLines(answers.gap).map((line, i) => (i ? line : `Missing today: ${line}`));
  const problem = [...typedLines(answers.why), ...gap];
  const objectives = markdownLines(sectionText(idea, /objective/i));
  const users = typedLines(answers.users).join(", ");
  const limits = typedLines(answers.limitations).map((line) => `Limitation: ${line}`);
  const future = typedLines(answers.future);
  const recap = (summary[0] || "").match(/^.*?[.!?](?=\s|$)/);

  return {
    title,
    details: [
      info.studentNames && `Presented by: ${safe(info.studentNames)}`,
      info.rollNumbers && `Roll number: ${safe(info.rollNumbers)}`,
      info.guideName && `Guide: ${safe(info.guideName)}`,
      [info.department, info.college].map(safe).filter(Boolean).join(", "),
      answers.session && `Session: ${safe(answers.session)}`,
    ].filter(Boolean),
    slides: [
      ...slides("Introduction", [...summary, users && `Who it is for: ${users}`]),
      ...slides("Problem statement", problem.length ? problem : markdownLines(sectionText(idea, /problem/i))),
      ...slides("Objectives", objectives.length ? objectives : (plan.roadmap || []).map((p) => safe(p.goal))),
      ...slides("What is new", typedLines(answers.novelty)),
      ...slides("Technology used", Object.entries(arch.tech_stack || {})
        .filter(([, list]) => list && list.length)
        .map(([key, list]) => `${STACK[key] || key}: ${safe([].concat(list).join(", "))}`)),
      ...architecture(arch.components || []),
      ...slides("How data flows", (arch.data_flow || []).map((step, i) => `${i + 1}.  ${safe(step)}`), "steps"),
      ...slides("Modules", typedLines(answers.features)),
      ...shots.map((shot, i) => ({ kind: "image", title: safe(shot.caption) || `Screenshot ${i + 1}`, shot })),
      ...slides("Testing and results", [...typedLines(answers.testing), ...typedLines(answers.results)]),
      ...slides("Challenges and solutions", typedLines(answers.challenge)),
      ...slides("Team contributions", project.teamId ? typedLines(answers.team) : []),
      ...slides("Conclusion", [
        recap ? recap[0] : summary[0],
        total > 0 && completed === total && `All ${total} planned build tasks are complete.`,
        project.repoUrl && `Source code: ${project.repoUrl}`,
      ]),
      ...slides(limits.length ? "Limitations and future scope" : "Future scope",
        [...limits, ...(future.length ? future : markdownLines(sectionText(idea, /future/i)))]),
    ],
  };
};

// ---------- the PowerPoint file ----------

const BLUE = "1B3A93";
const NAVY = "13285F";
const RED = "C8283C";
const INK = "1F2433";
const GREY = "5A6072";

// Master slides with real title and text boxes, so the student can restyle the whole deck in one place.
// Every layout gets fresh objects: the library rewrites the ones it is given, so a shared one breaks.
const defineMasters = (pptx) => {
  const holder = (name, type, options) => ({ placeholder: { options: { name, type, margin: 0, ...options }, text: "" } });
  const page = (name, ...holders) => pptx.defineSlideMaster({
    title: name,
    background: { color: "FFFFFF" },
    slideNumber: { x: 12.4, y: 6.95, color: GREY, fontSize: 12 },
    objects: [
      { rect: { x: 0.8, y: 0, w: 0.025, h: 7.5, fill: { color: RED } } },
      { rect: { x: 0.88, y: 0, w: 0.012, h: 7.5, fill: { color: RED } } },
      holder("title", "title", { x: 1.2, y: 0.35, w: 11.4, h: 1, fontSize: 30, bold: true, color: NAVY, align: "left", valign: "bottom" }),
      ...holders,
    ],
  });
  page("PAGE");
  page("TEXT", holder("body", "body", { x: 1.2, y: 1.65, w: 11.4, h: 5.15, fontSize: 24, color: INK, valign: "top" }));
  // the cover looks like the label on a project file
  const frame = (inset) => ({
    rect: { x: 1.7 + inset, y: 0.8 + inset, w: 9.93 - 2 * inset, h: 5.9 - 2 * inset, fill: { color: "FFFFFF" }, line: { color: RED, width: 1.25 } },
  });
  pptx.defineSlideMaster({
    title: "COVER",
    background: { color: BLUE },
    objects: [
      { rect: { x: 1.7, y: 0.8, w: 9.93, h: 5.9, fill: { color: "FFFFFF" } } },
      frame(0.16),
      frame(0.24),
      holder("title", "title", { x: 2.3, y: 1.2, w: 8.73, h: 2.5, fontSize: 40, bold: true, color: NAVY, align: "center", valign: "bottom" }),
      holder("body", "body", { x: 2.3, y: 3.9, w: 8.73, h: 2.5, fontSize: 18, color: INK, align: "center", valign: "top" }),
    ],
  });
};

// PowerPoint shrinks an overfull box only after someone edits it, so long text gets a smaller size here.
// It goes on the text itself: a size given for the box loses to the layout's own.
const cover = (pptx, title, lines) => {
  const slide = pptx.addSlide({ masterName: "COVER" });
  const titleSize = title.length > 120 ? 26 : title.length > 70 ? 32 : 40;
  slide.addText([{ text: title, options: { fontSize: titleSize } }], { placeholder: "title", fit: "shrink" });
  const rows = lines.reduce((sum, line) => sum + Math.ceil(line.length / 65), 0);
  const size = rows <= 7 ? 18 : rows <= 9 ? 15 : 12;
  if (lines.length) slide.addText([{ text: lines.join("\n"), options: { fontSize: size } }], { placeholder: "body", fit: "shrink" });
};

const draw = {
  bullets: (slide, { items }, pptx, bullet = true) =>
    slide.addText(
      items.map((text) => ({ text, options: { bullet, breakLine: true } })),
      { placeholder: "body", paraSpaceAfter: 12, fit: "shrink" }
    ),
  steps: (slide, page, pptx) => draw.bullets(slide, page, pptx, false),
  boxes: (slide, { boxes }, pptx) =>
    boxes.forEach((box, i) =>
      slide.addText(
        [
          { text: box.name, options: { bold: true, fontSize: 22, color: NAVY, breakLine: Boolean(box.tech) } },
          ...(box.tech ? [{ text: box.tech, options: { fontSize: box.tech.length > 90 ? 11 : 16, color: GREY } }] : []),
        ],
        {
          shape: pptx.ShapeType.roundRect, rectRadius: 0.08, x: 1.2 + (i % 2) * 5.8, y: 1.75 + Math.floor(i / 2) * 1.7,
          w: 5.6, h: 1.5, fill: { color: "EEF1FA" }, line: { color: BLUE, width: 1 }, align: "center", valign: "middle", fit: "shrink",
        }
      )
    ),
  image: (slide, { shot, title }, pptx) => {
    const scale = Math.min(11.4 / shot.width, 5.2 / shot.height);
    const w = shot.width * scale;
    const h = shot.height * scale;
    const x = 1.2 + (11.4 - w) / 2;
    const y = 1.65 + (5.2 - h) / 2;
    slide.addShape(pptx.ShapeType.rect, { x: x - 0.03, y: y - 0.03, w: w + 0.06, h: h + 0.06, fill: { color: "FFFFFF" }, line: { color: "C9CEDB", width: 1 } });
    slide.addImage({ data: shot.src, x, y, w, h, altText: title });
  },
};

/** The deck as a pptxgenjs presentation, ready to be written. */
export const makePptx = (PptxGenJS, { title, details, slides: pages }) => {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 inches
  pptx.title = title;
  pptx.theme = { headFontFace: "Georgia", bodyFontFace: "Calibri" };
  defineMasters(pptx);

  cover(pptx, title, details);
  pages.forEach((page) => {
    const slide = pptx.addSlide({ masterName: page.items ? "TEXT" : "PAGE" });
    slide.addText(page.title, { placeholder: "title", fit: "shrink" });
    draw[page.kind](slide, page, pptx);
  });
  cover(pptx, "Thank you", ["Questions?"]);
  return pptx;
};

/** Makes the .pptx and hands it to the browser to download. The library loads only now. */
export const downloadDeck = async (deck) => {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const name = deck.title.replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "project";
  await makePptx(PptxGenJS, deck).writeFile({ fileName: `${name}.pptx` });
};
