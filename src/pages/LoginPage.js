import React, { useEffect, useRef } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { BookSlot, useBook, useReach } from "../components/book/BookStage";
import { LogInButton, LoggedInAs } from "../components/team/Account";
import useSession from "../hooks/useSession";
import { primaryBtn } from "./ResultPage";

// What an account adds. The team pages do all of these.
const PERKS = [
  "Invite teammates with a link",
  "Give tasks a due date and comment on them",
  "See who finished what, down to the commits",
];

const Text = ({ title, children }) => (
  <>
    <h1 className="text-balance text-3xl font-bold leading-[1.08] text-heading sm:text-4xl">{title}</h1>
    <p className="mt-3 text-pretty text-muted-foreground sm:text-lg">{children}</p>
  </>
);

/** A tick in the margin, drawn as the page arrives. */
const Tick = () => (
  <span aria-hidden="true" className="login__tick">
    <svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 13.5l5 5L20.5 5.5" pathLength="1" /></svg>
  </span>
);

/** What the sheet says: login is off, not known yet, logged in or logged out. */
const Account = ({ enabled, loading, session, reach, next }) => {
  if (!enabled) {
    return (
      <>
        <Text title="Login is off">
          This site is not set up for accounts. You can still generate ideas and track projects in this browser.
        </Text>
        <div className="login__actions">
          <Link to="/form" className={`${primaryBtn} login__main`}>Generate ideas</Link>
        </div>
      </>
    );
  }
  if (loading) return <p role="status" className="text-muted-foreground">Checking your login…</p>;
  // sent here on the way to another page, and already logged in
  if (session && next) return <Navigate to={next} replace />;
  if (session) {
    return (
      <>
        <Text title="Your name is on the cover">You are logged in. Your team projects are on the projects page.</Text>
        <div className="login__actions">
          <Link to="/projects" className={`${primaryBtn} login__main`}>My projects</Link>
        </div>
        <div className="mt-6 border-t border-border pt-4">
          <LoggedInAs session={session} />
        </div>
      </>
    );
  }
  return (
    <>
      <Text title="Log in to put your name on the cover">
        Use your GitHub account to work on one project as a team. Everything else works without it.
      </Text>
      <ul className="login__perks mt-6 border-b border-border">
        {PERKS.map((perk, i) => (
          <li key={perk} style={{ "--i": i }} className="relative border-t border-border py-3 font-medium">
            <Tick />
            {perk}
          </li>
        ))}
      </ul>
      <div className="login__actions" {...reach}>
        {/* /projects shows the team list, and the error if the login was cancelled */}
        <LogInButton returnTo={next || "/projects"} />
      </div>
      <Link to="/form" className="mt-4 self-center text-center text-sm font-semibold text-primary underline underline-offset-4">
        Continue without logging in
      </Link>
      <p className="login__note mt-6 border-t border-border pt-4 text-sm text-muted-foreground">
        Teammates see your GitHub name and username. They never see your email.
      </p>
    </>
  );
};

/** /login: log in with GitHub, or see who is logged in. Only team projects need an account. */
const LoginPage = () => {
  const { enabled, loading, session } = useSession();
  const { show } = useBook();
  const { state } = useLocation();
  const slotRef = useRef(null);
  const [reaching, reach] = useReach();
  const meta = (session && session.user && session.user.user_metadata) || {};
  const name = meta.full_name || meta.name || meta.user_name || "";

  useEffect(() => {
    show({ slot: slotRef.current, ajar: reaching && !session ? 1 : 0, name });
  }, [show, reaching, session, name]);

  return (
    <div className="login mx-auto max-w-6xl">
      <section aria-label="Account" className="sheet login__card text-foreground">
        <Account enabled={enabled} loading={loading} session={session} reach={reach} next={state && state.next} />
      </section>
      <BookSlot ref={slotRef} className="login__slot" name={name} />
    </div>
  );
};

export default LoginPage;
