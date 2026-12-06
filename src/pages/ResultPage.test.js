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

test("shows each idea as a card with a Start button, plus the action buttons", () => {
  const entry = addHistoryEntry({
    markdown: [
      "# Project Options",
      "## Option 1: Crop Doctor",
      "text 1",
      "## Option 2: Campus Navigator",
      "text 2",
      "## My Recommendation",
      "Option 1",
    ].join("\n"),
    settings: "3 options · medium · english",
  });
  renderAt(`/result?id=${entry.id}`);

  expect(screen.getByRole("heading", { name: "Crop Doctor" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Campus Navigator" })).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: /start this project/i })).toHaveLength(2);
  expect(screen.getByText("Option 1")).toBeInTheDocument(); // recommendation still shown

  expect(screen.getByRole("button", { name: /download as markdown/i })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /copy to clipboard/i })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /save as pdf/i })).toBeInTheDocument();
  // No in-memory request yet, so regenerate is disabled.
  expect(screen.getByRole("button", { name: /regenerate/i })).toBeDisabled();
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
