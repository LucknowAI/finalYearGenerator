import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ResultPage, { getMarkdownText } from "./ResultPage";
import { addHistoryEntry } from "../services/storage";

const renderAt = (entry) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/result" element={<ResultPage />} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => window.localStorage.clear());

test("compares the ideas, highlights our pick and shows its full plan", () => {
  const entry = addHistoryEntry({
    markdown: [
      "# Project Options",
      "## Option 1: Crop Doctor",
      "**Difficulty:** Medium",
      "**In one line:** Spot crop diseases from leaf photos.",
      "**Key tech:** Python, TensorFlow, Flask",
      "### Why This Fits You",
      "- you like agriculture",
      "### 14-Week Roadmap",
      "- Weeks 1-4: data",
      "## Option 2: Campus Navigator",
      "**Difficulty:** Easy",
      "### Why This Fits You",
      "- you like maps",
      "## My Recommendation",
      "**Best pick:** Option 2",
      "It is the easiest to finish.",
    ].join("\n"),
    settings: "3 options · medium · english",
  });
  renderAt(`/result?id=${entry.id}`);

  expect(screen.getByRole("heading", { level: 1, name: /2 project ideas/i })).toBeInTheDocument();
  // Both ideas in the comparison, with pitch and tech chips.
  const crop = screen.getByRole("button", { name: /crop doctor/i });
  expect(crop).toHaveTextContent("Spot crop diseases from leaf photos.");
  expect(crop).toHaveTextContent("TensorFlow");
  expect(screen.getByRole("button", { name: /campus navigator/i })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText(/our recommendation: campus navigator/i)).toBeInTheDocument();
  expect(screen.getByText("It is the easiest to finish.")).toBeInTheDocument();

  // The recommended idea's plan is shown first; switching shows the other one.
  expect(screen.getByRole("heading", { level: 2, name: "Campus Navigator" })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { level: 2, name: "Crop Doctor" })).not.toBeInTheDocument();
  fireEvent.click(crop);
  expect(screen.getByRole("heading", { level: 2, name: "Crop Doctor" })).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "14-Week Roadmap" })).toHaveTextContent("Weeks 1-4: data");
  expect(screen.getAllByRole("button", { name: /start this project/i })).toHaveLength(1);

  expect(screen.getByRole("button", { name: /download as markdown/i })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /copy to clipboard/i })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /save as pdf/i })).toBeInTheDocument();
  // No in-memory request yet, so regenerate is disabled.
  expect(screen.getByRole("button", { name: /regenerate/i })).toBeDisabled();
});

test("a single plan shows its sections as cards", () => {
  const entry = addHistoryEntry({
    markdown: [
      "# Project Recommendation",
      "## 1. Project Title",
      "Smart Irrigation",
      "**Difficulty:** Hard",
      "## 2. Why This Fits You",
      "- you like IoT",
      "## 3. Executive Summary",
      "Saves water.",
      "## 4. Technical Architecture",
      "- Core: Python, MQTT",
    ].join("\n"),
  });
  renderAt(`/result?id=${entry.id}`);
  expect(screen.getByRole("heading", { level: 1, name: /your project plan/i })).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 2, name: "Smart Irrigation" })).toBeInTheDocument();
  expect(screen.getByText("Hard")).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Why This Fits You" })).toHaveTextContent("you like IoT");
  expect(screen.queryByRole("region", { name: "Project Title" })).not.toBeInTheDocument();
});

test("Start asks for the API key when it is not in memory", () => {
  const entry = addHistoryEntry({
    markdown: ["# Project Recommendation", "## 1. Project Title", "Crop Doctor", "## 2. Why", "- x"].join("\n"),
  });
  renderAt(`/result?id=${entry.id}`);
  fireEvent.click(screen.getByRole("button", { name: /start this project/i }));
  expect(screen.getByRole("dialog", { name: /enter your api key/i })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /create my plan/i })).toBeDisabled();
});

test("shows the error message and a way back to the form", () => {
  renderAt({ pathname: "/result", state: { error: "Your API key was rejected." } });
  expect(screen.getByText("Your API key was rejected.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /go to the form/i })).toBeInTheDocument();
});

test("unknown history id shows a helpful message", () => {
  renderAt("/result?id=missing");
  expect(screen.getByText(/no longer saved/i)).toBeInTheDocument();
});

test("getMarkdownText accepts old response shapes", () => {
  expect(getMarkdownText("# a")).toBe("# a");
  expect(getMarkdownText({ success: true, data: "# b" })).toBe("# b");
  expect(getMarkdownText({ success: false, error: "x" })).toBe("");
});
