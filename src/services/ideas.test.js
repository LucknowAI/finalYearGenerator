import { splitIdeas, withoutFirstHeading } from "./ideas";

const THREE = `# Project Options

Some intro text.

## Option 1: Crop Doctor
**Difficulty:** Medium
### Why This Fits You
- reason

## Option 2: **Campus Navigator**
details 2

## Option 3 - Mood Journal
details 3

## My Recommendation
Option 1 is best.`;

test("splits a 3-option answer into separate ideas", () => {
  const { intro, ideas, outro } = splitIdeas(THREE);
  expect(ideas.map((i) => i.title)).toEqual(["Crop Doctor", "Campus Navigator", "Mood Journal"]);
  expect(ideas.map((i) => i.number)).toEqual([1, 2, 3]);
  expect(ideas[0].markdown).toContain("### Why This Fits You");
  expect(ideas[0].markdown).not.toContain("Campus Navigator");
  expect(ideas[2].markdown).not.toContain("My Recommendation");
  expect(intro).toContain("Some intro text.");
  expect(outro).toMatch(/^## My Recommendation/);
});

test("single detailed plan becomes one idea titled from 'Project Title'", () => {
  const md = "# Project Recommendation\n\n## 1. Project Title\nSmart Irrigation System\n\n## 2. Why This Fits You\n- x";
  const { ideas, intro, outro } = splitIdeas(md);
  expect(ideas).toHaveLength(1);
  expect(ideas[0].title).toBe("Smart Irrigation System");
  expect(ideas[0].markdown).toBe(md);
  expect(intro).toBe("");
  expect(outro).toBe("");
});

test("falls back to the first useful heading", () => {
  expect(splitIdeas("# Project Recommendation\n## AI Tutor\ntext").ideas[0].title).toBe("AI Tutor");
  expect(splitIdeas("plain text only").ideas[0].title).toBe("My project");
});

test("withoutFirstHeading removes the option heading", () => {
  expect(withoutFirstHeading("## Option 1: X\nbody")).toBe("body");
});
