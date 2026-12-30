import React, { useState } from "react";
import { LuGithub } from "react-icons/lu";
import { signIn, signOut } from "../../services/supabase";
import { primaryBtn } from "../../pages/ResultPage";

/** GitHub sends people back with ?error=… when they cancel the login. */
const cancelledLogin = () =>
  /[?#&]error=/.test(window.location.search + window.location.hash) ? "The GitHub login was not completed. Try again." : "";

const ErrorText = ({ children }) => (
  <p role="alert" className="mt-2 text-sm font-medium text-destructive">{children}</p>
);

/** Goes to GitHub and comes back to `returnTo`. */
export const LogInButton = ({ returnTo }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(cancelledLogin);

  const logIn = async () => {
    setBusy(true);
    setError("");
    const result = await signIn(returnTo);
    setBusy(false);
    if (!result.ok) setError(result.error);
  };

  return (
    <div>
      <button type="button" className={primaryBtn} onClick={logIn} disabled={busy}>
        <LuGithub aria-hidden="true" className="h-4 w-4" /> Log in with GitHub
      </button>
      {error && <ErrorText>{error}</ErrorText>}
    </div>
  );
};

export const LoggedInAs = ({ session }) => {
  const [error, setError] = useState("");
  // only shown to this person; the team gets the name from the server
  const login = ((session.user && session.user.user_metadata) || {}).user_name;

  const logOut = async () => {
    const result = await signOut();
    if (!result.ok) setError(result.error);
  };

  return (
    <div className="text-sm text-muted-foreground">
      Logged in{login && <> as <span className="font-semibold text-foreground">@{login}</span></>}
      <button
        type="button"
        onClick={logOut}
        className="ml-2 min-h-[44px] rounded-lg px-2 font-semibold text-foreground underline underline-offset-4 hover:bg-muted"
      >
        Log out
      </button>
      {error && <ErrorText>{error}</ErrorText>}
    </div>
  );
};
