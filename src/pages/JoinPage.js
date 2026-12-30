import React, { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import useSession from "../hooks/useSession";
import { invitePreview, joinTeam, tokenFromHash } from "../services/team";
import { LogInButton, LoggedInAs } from "../components/team/Account";
import { primaryBtn, secondaryBtn } from "./ResultPage";

const TOKEN_KEY = "fyg.invite";

// Supabase comes back with "#error=…" when the GitHub login was cancelled
const isLoginError = (hash) => /[#&]error=/.test(hash);

/**
 * The invite token from "#<token>", else the one kept from before the GitHub
 * login. A broken link never falls back to an older invite.
 */
const readToken = (hash) => {
  const fromLogin = !hash || isLoginError(hash);
  try {
    if (fromLogin) return tokenFromHash(window.sessionStorage.getItem(TOKEN_KEY));
    const token = tokenFromHash(hash);
    if (token) window.sessionStorage.setItem(TOKEN_KEY, token);
    else window.sessionStorage.removeItem(TOKEN_KEY);
    return token;
  } catch {
    return tokenFromHash(hash); // storage is blocked
  }
};

const forgetToken = () => {
  try {
    window.sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // nothing was stored
  }
};

const ACCESS = {
  member: "Member. You can finish the tasks assigned to you and comment.",
  viewer: "Viewer. You can see the plan and progress, but not change anything.",
};

const CLOSED = {
  expired: { title: "This invite link has expired", reason: "Invite links work only for a limited time." },
  revoked: { title: "This invite link was cancelled", reason: "A team admin cancelled it." },
  full: { title: "This invite link is full", reason: "It has been used by the maximum number of people." },
};

const Message = ({ title, children, action }) => (
  <div className="max-w-xl">
    <h1 className="mb-2 text-balance text-3xl font-bold text-heading">{title}</h1>
    <div className="mb-6 text-muted-foreground">{children}</div>
    <div className="flex flex-wrap gap-2">
      {action}
      <Link to="/projects" className={secondaryBtn}>My projects</Link>
    </div>
  </div>
);

const Fact = ({ label, children }) => (
  <div className="border-b border-border py-3 sm:grid sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
    <dt className="text-sm font-semibold text-muted-foreground">{label}</dt>
    <dd className="break-words text-foreground">{children}</dd>
  </div>
);

/** /join#<token>: what the invite is for, then log in, then join. Joining always needs a click. */
const JoinPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { enabled, loading, session } = useSession();
  const [token, setToken] = useState(() => readToken(location.hash));
  const [preview, setPreview] = useState(null); // the result of invitePreview
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Keep the token out of the address bar, history and screenshots.
  useEffect(() => {
    if (!location.hash || isLoginError(location.hash)) return;
    setToken(readToken(location.hash));
    navigate({ pathname: location.pathname, search: location.search }, { replace: true });
  }, [location, navigate]);

  const load = useCallback(() => {
    let stale = false;
    setPreview(null);
    setError("");
    if (enabled && token) invitePreview(token).then((result) => !stale && setPreview(result));
    return () => { stale = true; };
  }, [enabled, token]);

  useEffect(() => load(), [load]);

  if (!enabled) {
    return <Message title="Team projects are off">Team projects are not set up on this site, so invite links do not work here.</Message>;
  }
  if (!token) {
    return (
      <Message title="This invite link is not complete">
        Copy the whole link from your teammate’s message and open it again. If it still does not work, ask for a new one.
      </Message>
    );
  }
  if (!preview) return <p role="status" className="text-muted-foreground">Loading the invite…</p>;
  if (!preview.ok) {
    const wrongLink = preview.code === "invite_invalid";
    return (
      <Message
        title={wrongLink ? "This invite link is not valid" : "Could not load the invite"}
        action={!wrongLink && <button type="button" className={primaryBtn} onClick={load}>Try again</button>}
      >
        <p role="alert">{preview.error}</p>
      </Message>
    );
  }

  const invite = preview.data;
  const inviter = invite.invited_by ? `@${invite.invited_by}` : "a team admin";
  const closed = CLOSED[invite.state];
  if (closed) {
    return (
      <Message title={closed.title}>
        {closed.reason} Ask {inviter} for a new link to join “{invite.title}”. If you already joined, the team is in My projects.
      </Message>
    );
  }

  const join = async () => {
    setBusy(true);
    setError("");
    const result = await joinTeam(token);
    if (!result.ok) {
      setBusy(false);
      setError(result.error);
      return;
    }
    forgetToken();
    navigate(`/team/${result.data.team_id}`, { replace: true }); // it also shows "waiting for approval"
  };

  return (
    <div className="max-w-2xl">
      <h1 className="mb-2 text-balance break-words text-3xl font-bold text-heading sm:text-4xl">Join “{invite.title}”</h1>
      <p className="mb-6 text-muted-foreground">
        {invite.invited_by ? `${inviter} invited you` : "You are invited"} to work on this final year project.
      </p>

      <dl className="mb-6 border-t border-border">
        <Fact label="Your access">{ACCESS[invite.access]}</Fact>
        {invite.work_role && <Fact label="Your work role">{invite.work_role}</Fact>}
        {invite.needs_approval && <Fact label="Approval">An admin approves you before you can see the project.</Fact>}
        <Fact label="The team will see">Your GitHub name, username and photo, and your public commits in the project’s repository.</Fact>
      </dl>

      {error && <p role="alert" className="mb-4 rounded-xl bg-destructive/10 p-3 text-sm font-medium text-destructive">{error}</p>}

      {loading && <p role="status" className="text-sm text-muted-foreground">Checking your login…</p>}
      {!loading && !session && <LogInButton returnTo="/join" />}
      {session && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" className={primaryBtn} onClick={join} disabled={busy}>
            {invite.needs_approval ? "Ask to join" : "Join team"}
          </button>
          <LoggedInAs session={session} />
        </div>
      )}
    </div>
  );
};

export default JoinPage;
