import { officialDocsFor, resourceLink } from "./resources";

test("known technologies link to official docs", () => {
  expect(officialDocsFor("PyTorch")).toBe("https://pytorch.org/tutorials/");
  expect(officialDocsFor("FastAPI")).toBe("https://fastapi.tiangolo.com/tutorial/");
  expect(officialDocsFor("JavaScript")).toMatch(/developer\.mozilla\.org/);
  expect(officialDocsFor("Java")).toBe("https://dev.java/learn/");
  expect(officialDocsFor("Some Niche Tool")).toBeNull();
});

test("docs tasks use official docs when known, else a web search", () => {
  expect(resourceLink({ resource_type: "docs", search_query: "q" }, "React").href).toBe("https://react.dev/learn");
  expect(resourceLink({ resource_type: "docs", search_query: "niche tool guide" }, "Niche").href).toBe(
    "https://www.google.com/search?q=niche%20tool%20guide"
  );
});

test("video tasks search YouTube and queries are encoded", () => {
  const link = resourceLink({ resource_type: "video", search_query: "CNN & transfer learning" }, "PyTorch");
  expect(link.href).toBe("https://www.youtube.com/results?search_query=CNN%20%26%20transfer%20learning");
  expect(link.label).toBe("Watch video");
});

test("missing query falls back to the skill name", () => {
  expect(resourceLink({ resource_type: "practice" }, "SQL").href).toContain("SQL%20tutorial");
});
