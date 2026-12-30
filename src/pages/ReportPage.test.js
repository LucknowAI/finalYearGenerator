import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ReportPage from "./ReportPage";
import SharedReportPage from "./SharedReportPage";
import { createProject, getProject, toggleTask } from "../services/projects";
import { encodeReport } from "../services/shareLink";

const PLAN = {
  summary: "", skill_gap: [], architecture: {},
  roadmap: [{ weeks: "1-14", title: "Build", goal: "", deliverable: "", tasks: [
    { text: "Train CNN", how: [], changes: [], done_when: "" }, { text: "Build API", how: [], changes: [], done_when: "" }] }],
};

const renderReport = (id) =>
  render(
    <MemoryRouter initialEntries={[`/project/${id}/report`]}>
      <Routes><Route path="/project/:id/report" element={<ReportPage />} /></Routes>
    </MemoryRouter>
  );

beforeEach(() => window.localStorage.clear());

test("renders a minimal old project (no doneAt, no GitHub)", () => {
  const p = createProject({ title: "Crop", plan: PLAN });
  const list = JSON.parse(window.localStorage.getItem("fyg.projects"));
  list[0].done = { "r-0-0": true };
  delete list[0].doneAt;
  delete list[0].reports;
  window.localStorage.setItem("fyg.projects", JSON.stringify(list));
  renderReport(p.id);
  expect(screen.getByRole("heading", { name: "Completed so far" })).toBeInTheDocument();
  expect(screen.getByText("Train CNN")).toBeInTheDocument();
  expect(screen.queryByText(/GitHub:/)).not.toBeInTheDocument();
  expect(screen.getByText(/guide's signature/i)).toBeInTheDocument();
});

test("copy, print and save to logbook", async () => {
  const p = createProject({ title: "Crop", plan: PLAN });
  toggleTask(p.id, "r-0-0");
  Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue() } });
  window.print = jest.fn();
  renderReport(p.id);
  expect(screen.getByRole("heading", { name: "Completed this week" })).toBeInTheDocument();

  await act(async () => fireEvent.click(screen.getByRole("button", { name: /copy for whatsapp/i })));
  expect(navigator.clipboard.writeText.mock.calls[0][0]).toMatch(/\*Completed this week\*\n✅ Train CNN/);
  expect(screen.getByText("Copied for WhatsApp")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /print \/ save as pdf/i }));
  expect(window.print).toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: /save to logbook/i }));
  expect(getProject(p.id).reports).toHaveLength(1);
  expect(screen.getByRole("heading", { name: "Logbook" })).toBeInTheDocument();
});

test("shared view renders text safely and has no edit controls", () => {
  const report = {
    period: { from: "2026-01-12T00:00:00.000Z", to: "2026-01-19T00:00:00.000Z", weekNumber: 2 }, totalWeeks: 14, hasDates: true,
    progress: { learnPercent: 10, buildPercent: 20, pushedPercent: 0, status: "on_track", behindBy: 0 },
    completed: [{ text: "<script>alert(1)</script>" }], inProgress: [], nextWeek: [], overdue: [],
    github: null, viva: null, blockers: "", notes: "",
  };
  const { url } = encodeReport({ report, info: { projectTitle: "Crop" }, aiSummary: "<img src=x onerror=alert(1)>" }, { origin: "https://app.test" });
  window.history.pushState({}, "", `/report/view${url.slice(url.indexOf("#"))}`);
  const { container } = render(<SharedReportPage />);
  expect(screen.getByText("<script>alert(1)</script>")).toBeInTheDocument();
  expect(container.querySelector("script, img")).toBeNull();
  expect(screen.getByText(/read only/i)).toBeInTheDocument();
  expect(container.querySelector("input, textarea")).toBeNull();
  expect(screen.queryByRole("button", { name: /logbook|save/i })).not.toBeInTheDocument();
});

test("broken link shows a message", () => {
  window.history.pushState({}, "", "/report/view#r=garbage!!");
  render(<SharedReportPage />);
  expect(screen.getByRole("alert")).toHaveTextContent(/broken or incomplete/i);
});
