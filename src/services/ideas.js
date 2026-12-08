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
    const next = lines.slice(titleHeading + 1).find((l) => l.trim());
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
