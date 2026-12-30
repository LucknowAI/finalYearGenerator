import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LuUsers } from "react-icons/lu";
import useSession from "../../hooks/useSession";
import { myTeams } from "../../services/team";
import { secondaryBtn } from "../../pages/ResultPage";
import { LogInButton, LoggedInAs } from "./Account";

const ACCESS = { admin: "Admin", member: "Member", viewer: "Viewer" };

const TeamRow = ({ team, number }) => (
  <li className="index-row">
    <span aria-hidden="true" className="in-margin top-4 text-lg leading-7">{number}</span>
    <Link to={`/team/${team.id}`} className="block min-h-[72px] py-4 sm:grid sm:grid-cols-[minmax(0,1fr)_7rem_9rem] sm:items-center sm:gap-6">
      <span className="block min-w-0">
        <span className="block break-words font-display text-lg font-semibold leading-7 text-heading">{team.title}</span>
        <span className="block text-sm text-muted-foreground">
          {team.status === "pending" ? "Waiting for an admin to approve you" : ACCESS[team.access]}
        </span>
      </span>
      {team.status !== "pending" && (
        <span className="mt-2 flex gap-6 text-sm tabular-nums text-foreground sm:contents">
          <span>{team.members} {team.members === 1 ? "person" : "people"}</span>
          <span>{team.done} of {team.total} tasks done</span>
        </span>
      )}
    </Link>
  </li>
);

/** The teams of the logged-in person, for the projects page. Shows nothing when teams are off. */
const TeamList = () => {
  const { enabled, loading, session } = useSession();
  const userId = session ? session.user.id : null;
  const [view, setView] = useState({ userId: null, teams: null, error: "" });

  const load = useCallback(async () => {
    setView({ userId, teams: null, error: "" });
    if (!userId) return;
    const result = await myTeams();
    // an answer for the account that was logged in before is dropped
    setView((old) => (old.userId !== userId ? old : { userId, teams: result.ok ? result.data : null, error: result.ok ? "" : result.error }));
  }, [userId]);

  useEffect(() => { load(); }, [load]);

  if (!enabled) return null;

  // the first render after a login or logout still holds the old account's teams
  const { teams, error } = view.userId === userId ? view : { teams: null, error: "" };

  return (
    <section aria-labelledby="teams-title" className="mt-12">
      <div className="relative mb-3 flex flex-wrap items-center justify-between gap-x-4">
        <span aria-hidden="true" className="in-margin top-2.5"><LuUsers className="h-5 w-5" /></span>
        <h2 id="teams-title" className="text-2xl font-bold text-heading">Team projects</h2>
        {session && <LoggedInAs session={session} />}
      </div>

      {!loading && !session && (
        <>
          <p className="mb-4 max-w-[72ch] text-sm text-muted-foreground">
            Log in to see the projects you share with a team. To share one of your own, open it and choose “Work on this
            with a team”.
          </p>
          <LogInButton returnTo="/projects" />
        </>
      )}

      {(loading || (session && !teams && !error)) && (
        <p role="status" className="text-sm text-muted-foreground">Loading your teams…</p>
      )}

      {session && error && (
        <div>
          <p role="alert" className="mb-3 text-sm font-medium text-destructive">{error}</p>
          <button type="button" className={secondaryBtn} onClick={load}>Try again</button>
        </div>
      )}

      {session && teams && teams.length === 0 && (
        <p className="max-w-[72ch] text-sm text-muted-foreground">
          You are not in a team yet. Open one of your projects and choose “Work on this with a team”, or open an invite
          link from a teammate.
        </p>
      )}

      {session && teams && teams.length > 0 && (
        <ul className="border-t border-border">
          {teams.map((team, i) => <TeamRow key={team.id} team={team} number={i + 1} />)}
        </ul>
      )}
    </section>
  );
};

export default TeamList;
