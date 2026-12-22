import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import VivaPage from "./VivaPage";
import { createProject, getProject, saveViva } from "../services/projects";
import { setSessionKey } from "../services/session";
import { newViva } from "../services/viva";

const PLAN = {
  summary: "Detect leaf disease.",
  skill_gap: [{ skill: "PyTorch", status: "new", why: "", learning_tasks: [{ task: "Learn tensors", resource_type: "docs", search_query: "x" }] }],
  architecture: { overview: "", tech_stack: {}, components: [{ name: "API", responsibility: "serves", tech: [] }], data_flow: [], folder_structure: "", datasets: [] },
  roadmap: [{ weeks: "1-2", title: "P1", goal: "", deliverable: "", tasks: [{ text: "Build API", how: [], changes: [], done_when: "" }] }],
};

const reply = (body) => ({ ok: true, json: async () => ({ success: true, model: "m", ...body }) });
const renderViva = (id) =>
  render(
    <MemoryRouter initialEntries={[`/project/${id}/viva`]}>
      <Routes>
        <Route path="/project/:id/viva" element={<VivaPage />} />
        <Route path="/project/:id" element={<p>project page</p>} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  window.localStorage.clear();
  setSessionKey("k");
});
afterEach(() => setSessionKey(""));

test("setup -> question -> answer -> evaluation -> next -> summary", async () => {
  const p = createProject({ title: "Crop Doctor", plan: PLAN });
  global.fetch = jest.fn()
    .mockResolvedValueOnce(reply({ evaluation: null, next: { question: "Why FastAPI?", topic: "design", is_follow_up: false }, summary: null }))
    .mockResolvedValueOnce(reply({ evaluation: { score: 4, good: ["Named it"], missing: ["No alternatives"], model_answer: "Compare with Flask." },
      next: { question: "Which alternative did you consider?", topic: "design", is_follow_up: true }, summary: null }))
    .mockResolvedValueOnce(reply({ evaluation: { score: 0, good: [], missing: ["Everything"], model_answer: "Flask, Django." }, next: null,
      summary: { strengths: ["Clear idea"], weak_topics: ["design"], revise: [{ point: "Framework trade-offs", related_id: "r-0-0" }] } }));

  renderViva(p.id);
  fireEvent.click(screen.getByLabelText("Review 2 — design"));
  fireEvent.click(screen.getByLabelText(/strict/i));
  fireEvent.click(screen.getByRole("button", { name: /start viva/i }));

  expect(await screen.findByRole("heading", { name: "Why FastAPI?" })).toBeInTheDocument();
  const first = JSON.parse(global.fetch.mock.calls[0][1].body);
  expect(first).toMatchObject({ review_type: "review2", style: "strict", total_questions: 5, history: [] });

  fireEvent.change(screen.getByLabelText(/your answer/i), { target: { value: "It is fast" } });
  expect(screen.getByText("10 / 2000")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /submit answer/i }));

  expect(await screen.findByText("Score: 4 / 10")).toBeInTheDocument();
  expect(screen.getByText("No alternatives")).toBeInTheDocument();
  expect(screen.getByText("Follow-up")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: /which alternative/i })).toBeInTheDocument();

  // Resume after remount: the session was saved after every turn.
  expect(getProject(p.id).vivas[0].turns).toHaveLength(2);

  // Make it the last question so the next turn ends the viva.
  saveViva(p.id, { ...getProject(p.id).vivas[0], total: 2 });
  fireEvent.click(screen.getByRole("button", { name: /i don't know/i }));
  expect(JSON.parse(global.fetch.mock.calls[2][1].body).history[1].answer).toBe("I don't know.");

  expect(await screen.findByRole("heading", { name: /viva summary/i })).toBeInTheDocument();
  expect(screen.getByText(/average 2 \/ 10/i)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Framework trade-offs" })).toHaveAttribute("href", `/project/${p.id}?focus=r-0-0`);
  expect(screen.getByRole("button", { name: /practice again/i })).toBeInTheDocument();
});

test("unfinished session resumes from the setup screen; history lists finished ones", async () => {
  const p = createProject({ title: "Crop Doctor", plan: PLAN });
  const open = { ...newViva(), turns: [{ question: "Explain the API", topic: "design", isFollowUp: false, answer: null }] };
  saveViva(p.id, { ...newViva({ reviewType: "final" }), id: "done1", summary: { strengths: [], weak_topics: [], revise: [] },
    turns: [{ question: "Q", topic: "design", answer: "a", score: 8 }], average: 8 });
  saveViva(p.id, open);
  renderViva(p.id);
  const list = screen.getByRole("list");
  expect(within(list).getByText("8 / 10")).toBeInTheDocument();
  fireEvent.click(within(list).getByRole("button", { name: /resume/i }));
  expect(screen.getByRole("heading", { name: "Explain the API" })).toBeInTheDocument();
});

test("errors show an alert with Try again that resends the turn", async () => {
  const p = createProject({ title: "Crop Doctor", plan: PLAN });
  global.fetch = jest.fn()
    .mockResolvedValueOnce({ ok: false, status: 502, json: async () => ({ success: false, error: "The AI service failed to answer." }) })
    .mockResolvedValueOnce(reply({ evaluation: null, next: { question: "Q1?", topic: "design" }, summary: null }));
  renderViva(p.id);
  fireEvent.click(screen.getByRole("button", { name: /start viva/i }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/failed to answer/);
  fireEvent.click(screen.getByRole("button", { name: /try again/i }));
  expect(await screen.findByRole("heading", { name: "Q1?" })).toBeInTheDocument();
  expect(global.fetch.mock.calls[1][1].body).toBe(global.fetch.mock.calls[0][1].body);
});
