import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "./App";

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );

beforeEach(() => window.localStorage.clear());

test("history page lists saved results and supports undo after delete", () => {
  window.localStorage.setItem(
    "fyg.history",
    JSON.stringify([{ id: "1", createdAt: new Date().toISOString(), title: "Crop Doctor", markdown: "# x" }])
  );
  renderAt("/history");
  expect(screen.getByRole("heading", { name: /my previous ideas/i })).toBeInTheDocument();
  expect(screen.getByText("Crop Doctor")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /delete crop doctor/i }));
  expect(screen.getByText(/no saved ideas yet/i)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /undo/i }));
  expect(screen.getByRole("link", { name: /crop doctor/i })).toBeInTheDocument();
});

test("form shows an error summary and inline errors for missing fields", () => {
  renderAt("/form");
  fireEvent.click(screen.getByRole("button", { name: /next/i }));

  const summary = screen.getByRole("alert");
  expect(within(summary).getByText(/please complete 2 fields/i)).toBeInTheDocument();
  expect(within(summary).getByRole("button", { name: "API key" })).toBeInTheDocument();

  const keyInput = screen.getByLabelText(/api key/i, { selector: "input" });
  expect(keyInput).toHaveAttribute("aria-invalid", "true");

  // Filling the field clears its error immediately.
  fireEvent.change(keyInput, { target: { value: "abc" } });
  expect(keyInput).not.toHaveAttribute("aria-invalid");
  expect(within(screen.getByRole("alert")).getByText(/please complete 1 field/i)).toBeInTheDocument();
});

test("API key can be shown and hidden", () => {
  renderAt("/form");
  const keyInput = screen.getByLabelText(/api key/i, { selector: "input" });
  expect(keyInput).toHaveAttribute("type", "password");
  fireEvent.click(screen.getByRole("button", { name: /show api key/i }));
  expect(keyInput).toHaveAttribute("type", "text");
});

test("header has navigation and a theme switch", () => {
  renderAt("/form");
  const nav = screen.getByRole("navigation", { name: "Main" });
  fireEvent.click(within(nav).getByRole("button", { name: /switch to dark mode/i }));
  expect(document.documentElement).toHaveClass("dark");
  fireEvent.click(within(nav).getByRole("button", { name: /switch to light mode/i }));
  expect(document.documentElement).not.toHaveClass("dark");
});

test("the short form reaches the last step with only the required answers", () => {
  renderAt("/form");
  fireEvent.change(screen.getByLabelText(/api key/i, { selector: "input" }), { target: { value: "k" } });
  fireEvent.click(screen.getByLabelText("3rd Year"));
  fireEvent.click(screen.getByRole("button", { name: /next: skills/i }));

  ["Python", "Java", "Web development", "Machine learning"].forEach((skill) =>
    fireEvent.click(screen.getByLabelText(`${skill}: Intermediate`))
  );
  fireEvent.click(screen.getByLabelText("Computer Vision"));
  fireEvent.click(screen.getByRole("button", { name: /next: goals/i }));

  fireEvent.click(screen.getByLabelText("Machine Learning Engineer"));
  fireEvent.click(screen.getByRole("button", { name: /next: finish/i }));

  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /generate my project ideas/i })).toBeInTheDocument();
  expect(screen.getByText(/want sharper ideas/i)).toBeInTheDocument();
  expect(screen.getByText("Python: Intermediate")).toBeInTheDocument();
});

test("suggestion chips fill a text answer", () => {
  renderAt("/form");
  const input = screen.getByLabelText(/what do you enjoy/i, { selector: "input" });
  fireEvent.click(screen.getByRole("button", { name: "Web apps" }));
  fireEvent.click(screen.getByRole("button", { name: "Cloud" }));
  expect(input).toHaveValue("Web apps, Cloud");
  fireEvent.click(screen.getByRole("button", { name: "Web apps" }));
  expect(input).toHaveValue("Cloud");
});
