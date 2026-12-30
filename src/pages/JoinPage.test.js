import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import JoinPage from "./JoinPage";
import { isTeamEnabled, onSession, signIn, signOut } from "../services/supabase";
import { invitePreview, joinTeam } from "../services/team";

jest.mock("../services/supabase");
jest.mock("../services/team", () => ({
  ...jest.requireActual("../services/team"), invitePreview: jest.fn(), joinTeam: jest.fn(),
}));

const TOKEN = "0123456789abcdef0123456789abcdef";
const OTHER = "f".repeat(32);
const INVITE = { title: "Crop Doctor", invited_by: "riya", access: "member", work_role: "Backend", needs_approval: false, state: "valid" };
const SESSION = { access_token: "a", user: { id: "u1", user_metadata: { user_name: "aman" } } };

const Address = () => {
  const { pathname, search, hash } = useLocation();
  return <p data-testid="address">{pathname + search + hash}</p>;
};
const address = () => screen.getByTestId("address").textContent;

const open = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Address />
      <Routes>
        <Route path="/join" element={<JoinPage />} />
        <Route path="/team/:teamId" element={<p>team page</p>} />
      </Routes>
    </MemoryRouter>
  );

const logIn = (session) => onSession.mockImplementation((cb) => { cb(session); return () => {}; });

beforeEach(() => {
  window.sessionStorage.clear();
  isTeamEnabled.mockReturnValue(true);
  logIn(null);
  invitePreview.mockResolvedValue({ ok: true, data: INVITE });
});

test("shows the invite before login and hides the token from the address", async () => {
  signIn.mockResolvedValue({ ok: true });
  open(`/join#${TOKEN}`);
  expect(await screen.findByRole("heading", { name: /join “crop doctor”/i })).toBeInTheDocument();
  expect(screen.getByText(/@riya invited you/i)).toBeInTheDocument();
  expect(screen.getByText(/^Member\./)).toBeInTheDocument();
  expect(screen.getByText("Backend")).toBeInTheDocument();
  expect(address()).toBe("/join");
  expect(screen.queryByRole("button", { name: "Join team" })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Log in with GitHub" }));
  await waitFor(() => expect(signIn).toHaveBeenCalledWith("/join"));
  expect(window.sessionStorage.getItem("fyg.invite")).toBe(TOKEN);
  await waitFor(() => expect(screen.getByRole("button", { name: "Log in with GitHub" })).toBeEnabled());
});

test("after the login it still waits for a click, then opens the team", async () => {
  window.sessionStorage.setItem("fyg.invite", TOKEN);
  logIn(SESSION);
  joinTeam.mockResolvedValue({ ok: true, data: { team_id: "t1", status: "active" } });
  open("/join?code=abc");
  const button = await screen.findByRole("button", { name: "Join team" });
  expect(address()).toBe("/join?code=abc"); // Supabase reads the code itself
  expect(screen.getByText("@aman")).toBeInTheDocument();
  expect(joinTeam).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(await screen.findByText("team page")).toBeInTheDocument();
  expect(joinTeam).toHaveBeenCalledWith(TOKEN);
  expect(address()).toBe("/team/t1");
  expect(window.sessionStorage.getItem("fyg.invite")).toBeNull();
});

test("approval changes the button, and a refused request can be retried", async () => {
  logIn(SESSION);
  invitePreview.mockResolvedValue({ ok: true, data: { ...INVITE, needs_approval: true, access: "viewer", work_role: "", invited_by: "" } });
  joinTeam.mockResolvedValue({ ok: false, code: "removed", error: "You were removed from this team." });
  open(`/join#${TOKEN}`);
  fireEvent.click(await screen.findByRole("button", { name: "Ask to join" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("You were removed from this team.");
  expect(screen.getByRole("button", { name: "Ask to join" })).toBeEnabled();
  expect(screen.getByText(/an admin approves you/i)).toBeInTheDocument();
  expect(screen.getByText(/you are invited to work/i)).toBeInTheDocument();
  expect(screen.queryByText("Your work role")).not.toBeInTheDocument();
});

test.each([["expired", /has expired/i], ["revoked", /was cancelled/i], ["full", /is full/i]])(
  "%s invite says whom to ask", async (state, title) => {
    invitePreview.mockResolvedValue({ ok: true, data: { ...INVITE, state } });
    open(`/join#${TOKEN}`);
    expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.getByText(/ask @riya for a new link/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "My projects" })).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  }
);

test("a cut-off link does not fall back to an older invite", () => {
  window.sessionStorage.setItem("fyg.invite", OTHER);
  open("/join#0123");
  expect(screen.getByRole("heading", { name: /not complete/i })).toBeInTheDocument();
  expect(invitePreview).not.toHaveBeenCalled();
});

test("a cancelled GitHub login keeps the invite", async () => {
  window.sessionStorage.setItem("fyg.invite", TOKEN);
  window.history.replaceState(null, "", "/join?error=access_denied#error=access_denied");
  open("/join?error=access_denied#error=access_denied");
  expect(await screen.findByRole("heading", { name: /crop doctor/i })).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("The GitHub login was not completed. Try again.");
  window.history.replaceState(null, "", "/");
});

test("an unknown token and a network problem", async () => {
  invitePreview.mockResolvedValueOnce({ ok: false, code: "invite_invalid", error: "Not valid." });
  const { unmount } = open(`/join#${TOKEN}`);
  expect(await screen.findByRole("heading", { name: /is not valid/i })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  unmount();

  invitePreview.mockResolvedValueOnce({ ok: false, code: "network", error: "No internet." });
  open(`/join#${TOKEN}`);
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("heading", { name: /crop doctor/i })).toBeInTheDocument();
});

test("log out from the join page", async () => {
  logIn(SESSION);
  signOut.mockResolvedValue({ ok: false, error: "Could not log out. Try again." });
  open(`/join#${TOKEN}`);
  fireEvent.click(await screen.findByRole("button", { name: "Log out" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not log out");
});

test("says so when teams are not set up", () => {
  isTeamEnabled.mockReturnValue(false);
  open(`/join#${TOKEN}`);
  expect(screen.getByRole("heading", { name: /team projects are off/i })).toBeInTheDocument();
  expect(invitePreview).not.toHaveBeenCalled();
});
