import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../App";
import { isTeamEnabled, onSession, signIn, signOut } from "../services/supabase";

jest.mock("../services/supabase");

const SESSION = { access_token: "a", user: { id: "u1", user_metadata: { user_name: "aman" } } };

const open = () => render(<MemoryRouter initialEntries={["/login"]}><App /></MemoryRouter>);
const nav = () => within(screen.getByRole("navigation", { name: "Main" }));

let emit;
const startWith = (session) => {
  const listeners = [];
  emit = (next) => listeners.forEach((cb) => cb(next));
  onSession.mockImplementation((cb) => { listeners.push(cb); cb(session); return () => {}; });
};

beforeEach(() => {
  isTeamEnabled.mockReturnValue(true);
  startWith(null);
});

test("logs in with GitHub and comes back to the projects page", async () => {
  signIn.mockResolvedValue({ ok: true });
  open();
  expect(screen.getByRole("heading", { name: "Log in to put your name on the cover" })).toBeInTheDocument();
  expect(nav().getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
  expect(screen.getByRole("link", { name: "Continue without logging in" })).toHaveAttribute("href", "/form");
  fireEvent.click(screen.getByRole("button", { name: "Log in with GitHub" }));
  await waitFor(() => expect(signIn).toHaveBeenCalledWith("/projects"));
  await waitFor(() => expect(screen.getByRole("button", { name: "Log in with GitHub" })).toBeEnabled());
});

test("shows why a login could not start", async () => {
  signIn.mockResolvedValue({ ok: false, error: "GitHub login did not start." });
  open();
  fireEvent.click(screen.getByRole("button", { name: "Log in with GitHub" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("GitHub login did not start.");
});

test("shows who is logged in, and can log out", async () => {
  startWith(SESSION);
  signOut.mockImplementation(async () => { emit(null); return { ok: true }; });
  open();
  expect(screen.getByText("@aman")).toBeInTheDocument();
  expect(nav().getByRole("link", { name: "Account" })).toHaveAttribute("href", "/login");
  fireEvent.click(screen.getByRole("button", { name: "Log out" }));
  expect(await screen.findByRole("heading", { name: "Log in to put your name on the cover" })).toBeInTheDocument();
});

test("without Supabase keys the page says so and the header has no link", () => {
  isTeamEnabled.mockReturnValue(false);
  open();
  expect(screen.getByRole("heading", { name: "Login is off" })).toBeInTheDocument();
  expect(nav().queryByRole("link", { name: "Log in" })).not.toBeInTheDocument();
});
