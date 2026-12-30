import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../App";
import { isTeamEnabled, onSession, signIn } from "../services/supabase";
import { storyAt } from "./LandingPage";

jest.mock("../services/supabase");

const open = () => render(<MemoryRouter initialEntries={["/"]}><App /></MemoryRouter>);

beforeEach(() => {
  isTeamEnabled.mockReturnValue(false);
  onSession.mockImplementation((cb) => { cb(null); return () => {}; });
});

test("says what the app does and leads to the form", () => {
  open();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Find the project that goes on the cover");
  const links = screen.getAllByRole("link", { name: "Generate ideas" });
  expect(links).toHaveLength(3);
  links.forEach((link) => expect(link).toHaveAttribute("href", "/form"));
  expect(within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Form" })).toHaveAttribute("href", "/form");
});

test("mentions team projects only where accounts work", () => {
  open();
  expect(screen.queryByText("Team projects")).not.toBeInTheDocument();
});

test("mentions team projects where accounts work", () => {
  isTeamEnabled.mockReturnValue(true);
  open();
  expect(screen.getByText("Team projects")).toBeInTheDocument();
});

// jsdom has no WebGL, like a browser without a graphics chip.
test("shows the flat book and the whole story when there is no 3D", () => {
  const { container } = open();
  expect(container.querySelector("canvas")).toBeNull();
  expect(container.querySelector(".story .hardcover")).toBeInTheDocument();
  expect(container.querySelector(".book-stage")).toHaveAttribute("data-still", "true");
});

test("the book rests on whole pages", () => {
  expect([0, 0.25, 0.5, 0.75, 1].map((share) => storyAt(share).page)).toEqual([0, 1, 2, 3, 4]);
  expect(storyAt(-1)).toEqual({ part: 0, page: 0 });
  expect(storyAt(2)).toEqual({ part: 4, page: 4 });
});

test("offers the login before the form to a logged-out visitor, and allows skipping it", async () => {
  isTeamEnabled.mockReturnValue(true);
  signIn.mockResolvedValue({ ok: true });
  open();
  const links = screen.getAllByRole("link", { name: "Generate ideas" });
  links.forEach((link) => expect(link).toHaveAttribute("href", "/login"));
  fireEvent.click(links[0]);
  expect(screen.getByRole("link", { name: "Continue without logging in" })).toHaveAttribute("href", "/form");
  fireEvent.click(screen.getByRole("button", { name: "Log in with GitHub" }));
  await waitFor(() => expect(signIn).toHaveBeenCalledWith("/form"));
  await waitFor(() => expect(screen.getByRole("button", { name: "Log in with GitHub" })).toBeEnabled());
});

test("sends a logged-in visitor straight to the form", () => {
  isTeamEnabled.mockReturnValue(true);
  onSession.mockImplementation((cb) => { cb({ user: { user_metadata: { user_name: "aman" } } }); return () => {}; });
  open();
  screen.getAllByRole("link", { name: "Generate ideas" }).forEach((link) => expect(link).toHaveAttribute("href", "/form"));
});
