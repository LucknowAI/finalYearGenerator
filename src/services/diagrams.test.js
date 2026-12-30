import {
  architectureDiagram, dataFlowDiagram, diagramsFor, escapeLabel, ganttChart, inferEdges, buildUseCaseDiagram,
} from "./diagrams";

jest.mock("./diagramRenderer");

const ARCH = {
  overview: "o",
  tech_stack: { frontend: ["React"], backend: ["FastAPI"], ai_ml: ["PyTorch"], database: ["PostgreSQL"] },
  components: [
    { name: "Web UI", responsibility: "Upload", tech: ["React", "Tailwind", "Vite"] },
    { name: "API service", responsibility: "Routes", tech: ["FastAPI"] },
    { name: "Model", responsibility: "Predicts", tech: ["PyTorch"] },
  ],
  data_flow: ["User opens Web UI and sends image to API", "API calls Model", "Model returns label to the API"],
  datasets: ["PlantVillage"],
};

test("escapeLabel neutralises Mermaid syntax and HTML", () => {
  expect(escapeLabel('say "hi"')).toBe("say #quot;hi#quot;");
  expect(escapeLabel("<script>alert(1)</script>")).not.toMatch(/[<>]/);
  expect(escapeLabel("a;b#c{d}|e`f")).toBe("a b c d e f");
  expect(escapeLabel("line1\nline2")).toBe("line1 line2");
  expect(escapeLabel("x".repeat(100))).toHaveLength(60);
  expect(escapeLabel("x".repeat(100)).endsWith("…")).toBe(true);
  expect(escapeLabel("Phase 1: setup", 60, { gantt: true })).toBe("Phase 1 setup");
  expect(escapeLabel("Phase 1: setup")).toBe("Phase 1: setup");
});

test("edges are inferred from the data flow, in order, without duplicates", () => {
  expect(inferEdges(ARCH.components, ARCH.data_flow)).toEqual([[0, 1], [1, 2], [2, 1]]);
});

test("architecture diagram uses generated ids, tech lines and a dataset cylinder", () => {
  const code = architectureDiagram({ architecture: ARCH });
  expect(code.startsWith("flowchart LR")).toBe(true);
  expect(code).toContain('c0["Web UI<br/>React, Tailwind"]');
  expect(code).toContain("user --> c0");
  expect(code).toContain("c0 --> c1");
  expect(code).toContain('d0[("PlantVillage")]');
  expect(code).toContain("d0 --> c2"); // dataset feeds the AI/ML layer
  expect(code).not.toContain("subgraph");
});

test("falls back to layers when the data flow names no components", () => {
  const code = architectureDiagram({ architecture: { ...ARCH, data_flow: ["Something happens"] } });
  expect(code).toContain('subgraph L_frontend["Frontend"]');
  expect(code).toContain("c0 --> c1");
  expect(code).toContain("c1 --> c2");
});

test("DFD numbers and wraps steps", () => {
  const code = dataFlowDiagram({ architecture: { ...ARCH, data_flow: ["Short", "A much longer step that needs to wrap across more than forty characters"] } });
  expect(code).toContain('s0["1. Short"]');
  expect(code).toMatch(/s1\["2\. .*<br\/>.*"\]/);
  expect(code).toContain("user --> s0");
  expect(code).toContain("s0 --> s1");
});

test("gantt dates from a known start, done and active markers, unparseable weeks", () => {
  const project = {
    startedAt: "2026-01-05T00:00:00",
    durationWeeks: 4,
    done: { "r-0-0": true },
    plan: { roadmap: [
      { weeks: "1-2", title: "Setup: tools", tasks: [{ id: "r-0-0", text: "Install" }, { id: "r-0-1", text: "Data" }] },
      { weeks: "soon", title: "Build", tasks: [{ id: "r-1-0", text: "API" }] },
    ] },
  };
  const code = ganttChart(project, undefined, new Date("2026-01-07T12:00:00").getTime());
  expect(code).toContain("dateFormat YYYY-MM-DD");
  expect(code).toContain("section Setup tools");
  expect(code).toContain("Install :done, t1, 2026-01-05, 7d");
  expect(code).toContain("Data :active, t2, 2026-01-12, 7d");
  expect(code).toMatch(/API :t3, 2026-01-19, 14d/);
});

test("use-case diagram: actors outside the system box, stadium use cases, escaping", () => {
  const code = buildUseCaseDiagram({
    actors: [{ id: "a1", name: "Farmer", kind: "primary" }, { id: "a2", name: "SMS <Gateway>", kind: "secondary" }],
    use_cases: [{ id: "u1", name: 'Upload "leaf" image' }, { id: "u2", name: "Send alert" }],
    links: [{ actor: "a1", use_case: "u1" }, { actor: "a2", use_case: "u2" }],
  }, "Crop Doctor");
  const lines = code.split("\n");
  const sub = lines.findIndex((l) => l.includes('subgraph sys["Crop Doctor"]'));
  const end = lines.indexOf("  end");
  expect(lines.findIndex((l) => l.includes("a0["))).toBeLessThan(sub);
  expect(lines.findIndex((l) => l.includes("a1["))).toBeGreaterThan(end);
  expect(code).toContain('u0(["Upload #quot;leaf#quot; image"])');
  expect(code).not.toMatch(/<Gateway>/);
  expect(code).toContain("a0 --- u0");
  expect(code).toContain("u1 --- a1");
});

test("diagramsFor skips diagrams without data", () => {
  expect(diagramsFor({ plan: { architecture: { components: [], data_flow: [] }, roadmap: [] } })).toEqual([]);
  const keys = diagramsFor({ title: "X", createdAt: "2026-01-01", plan: { architecture: ARCH, roadmap: [{ title: "P", tasks: [{ id: "r", text: "t" }] }] } }).map((d) => d.key);
  expect(keys).toEqual(["architecture", "dataflow", "gantt"]);
});
