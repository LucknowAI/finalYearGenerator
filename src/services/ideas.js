// Split the AI's Markdown answer into individual project ideas so each one
// can get its own "Start this project" button.

const OPTION_HEADING = /^##\s+(?:\*\*)?option\s*(\d+)\s*[:.\-–—]\s*(.+?)(?:\*\*)?\s*$/i;
const ANY_H2 = /^##\s+/;

const clean = (text) => (text || "").replace(/[*_`#]/g, "").trim();

/**
 * Returns { intro, ideas: [{ number, title, markdown }], outro }.
 * - "3 options" answers: one idea per "## Option N: Title" section;
 *   anything after the last option (e.g. "## My Recommendation") is `outro`.
 * - "1 detailed plan" answers: the whole answer is a single idea, titled
 *   from the line under "## 1. Project Title" (or the first heading).
 */
export const splitIdeas = (markdown) => {
  const lines = (markdown || "").split("\n");
  const optionStarts = [];
  lines.forEach((line, i) => {
    const m = line.match(OPTION_HEADING);
    if (m) optionStarts.push({ index: i, number: Number(m[1]), title: clean(m[2]) });
  });

  if (optionStarts.length >= 2) {
    const ideas = optionStarts.map((start, k) => {
      const nextOption = k + 1 < optionStarts.length ? optionStarts[k + 1].index : lines.length;
      // The last option ends at the next non-option "## " heading.
      let end = nextOption;
      if (k === optionStarts.length - 1) {
        for (let i = start.index + 1; i < lines.length; i += 1) {
          if (ANY_H2.test(lines[i])) {
            end = i;
            break;
          }
        }
      }
      return {
        number: start.number,
        title: start.title,
        markdown: lines.slice(start.index, end).join("\n").trim(),
        _end: end,
      };
    });
    const lastEnd = ideas[ideas.length - 1]._end;
    return {
      intro: lines.slice(0, optionStarts[0].index).join("\n").trim(),
      ideas: ideas.map(({ _end, ...idea }) => idea),
      outro: lines.slice(lastEnd).join("\n").trim(),
    };
  }

  return { intro: "", ideas: [{ number: 1, title: singleIdeaTitle(lines), markdown: (markdown || "").trim() }], outro: "" };
};

const singleIdeaTitle = (lines) => {
  const titleHeading = lines.findIndex((l) => /^#{2,3}\s+(?:1\.\s*)?project title/i.test(l));
  if (titleHeading !== -1) {
    const next = lines
      .slice(titleHeading + 1)
      .find((l) => l.trim() && !/^\s*\*\*(difficulty|in one line|key tech)/i.test(l));
    if (next && !/^#/.test(next)) return clean(next).replace(/^[-•]\s*/, "").slice(0, 120);
  }
  const heading = lines.map((l) => l.match(/^#{1,3}\s+(.*)$/)).find(
    (m) => m && !/^(project recommendation|project options|\d+\.\s*project title)$/i.test(clean(m[1]))
  );
  return heading ? clean(heading[1]).slice(0, 120) : "My project";
};

/** Remove the "## Option N:" heading line (the card already shows the title). */
export const withoutFirstHeading = (markdown) =>
  (markdown || "").replace(/^##\s+.*\n?/, "").trim();

// ---------- Structure for the result page ----------

/** Split Markdown into sections at headings of exactly `level` (2 = "##", 3 = "###"). */
export const splitSections = (markdown, level) => {
  const marker = new RegExp(`^#{${level}}\\s+(.+?)\\s*#*\\s*$`);
  const lines = (markdown || "").split("\n");
  const lead = [];
  const sections = [];
  lines.forEach((line) => {
    const m = line.match(marker);
    if (m) {
      sections.push({ title: clean(m[1]).replace(/^\d+\.\s*/, ""), lines: [] });
    } else if (sections.length) {
      sections[sections.length - 1].lines.push(line);
    } else {
      lead.push(line);
    }
  });
  return {
    lead: lead.join("\n").trim(),
    sections: sections
      .map((s) => ({ title: s.title, body: s.lines.join("\n").trim() }))
      .filter((s) => s.title),
  };
};

/** Value of a "**Label:** value" line, or "". */
const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const boldField = (markdown, labels) => {
  const names = labels.map(escapeRe).join("|");
  const re = new RegExp(`^\\s*[-*]?\\s*\\*\\*(?:${names})\\s*:?\\*\\*\\s*:?\\s*(.+)$`, "im");
  const m = (markdown || "").match(re);
  return m ? m[1].replace(/\*\*/g, "").trim() : "";
};

/** Remove "**Label:** value" lines that the page shows elsewhere. */
export const withoutBoldFields = (markdown, labels) => {
  const names = labels.map(escapeRe).join("|");
  const re = new RegExp(`^\\s*[-*]?\\s*\\*\\*(?:${names})\\s*:?\\*\\*.*$\\n?`, "gim");
  return (markdown || "").replace(re, "").trim();
};

const firstSentence = (text) => {
  const plain = (text || "")
    .split("\n")
    .map((l) => l.replace(/^[-*>#\d.\s]+/, "").replace(/[*_`]/g, "").trim())
    .filter((l) => l && !/^[A-Za-z ]{2,30}:$/.test(l))
    .join(" ");
  const m = plain.match(/^(.{20,220}?[.!?।])(\s|$)/);
  return (m ? m[1] : plain.slice(0, 180)).trim();
};

/** Short technology names from a "Key tech" line or a tech-stack section. */
export const techChips = (text, max = 6) => {
  const items = [];
  (text || "").split("\n").forEach((raw) => {
    let line = raw.replace(/^\s*[-*•]\s*/, "").replace(/[*_`]/g, "").trim();
    if (!line || /^#/.test(line)) return;
    if (line.includes(":")) line = line.slice(line.indexOf(":") + 1);
    line
      .replace(/\([^)]*\)/g, "")
      .split(/,|;|\/| and | & /)
      .map((s) => s.replace(/[.]+$/, "").trim())
      .filter((s) => s.length >= 2 && s.length <= 28 && s.split(/\s+/).length <= 3)
      .forEach((s) => items.push(s));
  });
  const seen = new Set();
  return items.filter((s) => {
    const k = s.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, max);
};

const find = (sections, pattern) => sections.find((s) => pattern.test(s.title));

const META_LABELS = ["Difficulty", "In one line", "Key tech"];

/**
 * Everything the result page shows for one idea:
 * { difficulty, pitch, tech: [...], sections: [{ title, body }] }.
 * `level` is the heading level of the idea's sections (3 for options, 2 for a single plan).
 */
export const describeIdea = (markdown, level) => {
  const body = level === 3 ? withoutFirstHeading(markdown) : markdown;
  const { lead, sections } = splitSections(withoutBoldFields(body, META_LABELS), level);
  const visible = sections.filter((s) => !/^project (title|recommendation|options)$/i.test(s.title));

  const problem = find(visible, /problem|summary|overview|solution/i);
  const stack = find(visible, /tech|stack|architecture/i);
  const pitch =
    boldField(body, ["In one line"]) ||
    firstSentence(problem ? problem.body : lead) ||
    "";
  const tech = techChips(boldField(body, ["Key tech"])).length
    ? techChips(boldField(body, ["Key tech"]))
    : techChips(stack ? stack.body : "");

  return {
    difficulty: boldField(body, ["Difficulty"]).replace(/[^\p{L}\s/-]/gu, "").trim(),
    pitch,
    tech,
    lead: level === 3 ? lead : "",
    sections: visible,
  };
};

/** Which option number the "My Recommendation" text points to, or null. */
export const recommendedOption = (outro, ideas) => {
  const text = outro || "";
  const best = text.match(/best pick[^0-9]{0,20}(\d)/i) || text.match(/option\s*(\d)/i);
  if (best) return Number(best[1]);
  const byTitle = (ideas || []).find((i) => i.title && text.toLowerCase().includes(i.title.toLowerCase()));
  return byTitle ? byTitle.number : null;
};
