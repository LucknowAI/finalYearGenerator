import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import DiagramsPanel from "./DiagramsPanel";
import { renderDiagram, svgToPngBlob } from "../../services/diagramRenderer";
import { createProject, getProject } from "../../services/projects";
import { setSessionKey } from "../../services/session";

jest.mock("../../services/diagramRenderer");

const PLAN = {
  summary: "s",
  skill_gap: [],
  architecture: {
    overview: "o", tech_stack: { backend: ["FastAPI"] }, folder_structure: "", datasets: [],
    components: [{ name: "API", responsibility: "serves", tech: ["FastAPI"] }, { name: "Model", responsibility: "predicts", tech: [] }],
    data_flow: ["Client calls API", "API calls Model"],
  },
  roadmap: [{ weeks: "1-2", title: "P1", goal: "", deliverable: "", tasks: [{ text: "Build", how: [], changes: [], done_when: "" }] }],
};

beforeEach(() => {
  window.localStorage.clear();
  renderDiagram.mockImplementation(async () => ({ ok: true, svg: "<svg><text>diagram</text></svg>" }));
  svgToPngBlob.mockResolvedValue(new Blob(["png"]));
  global.URL.createObjectURL = jest.fn(() => "blob:x");
  global.URL.revokeObjectURL = jest.fn();
});

const setup = () => {
  const p = createProject({ title: "Crop Doctor!", plan: PLAN });
  let project = p;
  const onProjectChange = jest.fn((u) => { project = u; });
  const utils = render(<DiagramsPanel project={p} onProjectChange={onProjectChange} />);
  return { p, onProjectChange, utils, get: () => project };
};

test("tabs switch with click and arrow keys; diagram has an accessible label", async () => {
  setup();
  expect(await screen.findByRole("img", { name: /architecture diagram with 2 components/i })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "Data flow" }));
  expect(screen.getByRole("tab", { name: "Data flow" })).toHaveAttribute("aria-selected", "true");
  expect(await screen.findByRole("img", { name: /data flow diagram with 2 steps/i })).toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole("tablist"), { key: "ArrowRight" });
  expect(screen.getByRole("tab", { name: "Use case" })).toHaveAttribute("aria-selected", "true");
  fireEvent.click(screen.getByRole("tab", { name: "Architecture" }));
  fireEvent.click(await screen.findByRole("button", { name: /show as text/i }));
  expect(screen.getByText("API → Model")).toBeInTheDocument();
});

test("download and copy call the right helpers", async () => {
  Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue() } });
  const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  setup();
  await screen.findByRole("img");
  fireEvent.click(screen.getByRole("button", { name: /download png/i }));
  await waitFor(() => expect(svgToPngBlob).toHaveBeenCalledWith("<svg><text>diagram</text></svg>", 2));
  await waitFor(() => expect(click).toHaveBeenCalled());
  await act(async () => fireEvent.click(screen.getByRole("button", { name: /copy mermaid code/i })));
  expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining("flowchart LR"));
  click.mockRestore();
});

test("render errors show the code in an alert", async () => {
  renderDiagram.mockResolvedValue({ ok: false, error: "Parse error" });
  setup();
  expect(await screen.findByRole("alert")).toHaveTextContent(/could not be drawn/i);
  expect(screen.getByText(/flowchart LR/)).toBeInTheDocument();
});

test("use case tab: generate button, then the diagram after the request", async () => {
  setSessionKey("k");
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true, use_cases: {
    actors: [{ id: "a1", name: "Farmer", kind: "primary" }], use_cases: [{ id: "u1", name: "Upload image" }], links: [] } }) });
  const { p, onProjectChange, utils } = setup();
  fireEvent.click(screen.getByRole("tab", { name: "Use case" }));
  fireEvent.click(screen.getByRole("button", { name: /generate use-case diagram/i }));
  await waitFor(() => expect(onProjectChange).toHaveBeenCalled());
  const body = JSON.parse(global.fetch.mock.calls[0][1].body);
  expect(body.components).toEqual(["API: serves", "Model: predicts"]);
  expect(getProject(p.id).useCases.links).toEqual([{ actor: "a1", use_case: "u1" }]); // orphan linked
  utils.rerender(<DiagramsPanel project={getProject(p.id)} onProjectChange={onProjectChange} />);
  expect(await screen.findByRole("img", { name: /use-case diagram with 1 actors/i })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /regenerate/i })).toBeInTheDocument();
  setSessionKey("");
});
