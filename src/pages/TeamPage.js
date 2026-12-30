import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { LuArrowLeft, LuBookOpen, LuGithub, LuGraduationCap, LuNotebookPen, LuPresentation, LuTriangleAlert } from "react-icons/lu";
import ChatPanel from "../components/project/ChatPanel";
import TeamMembers from "../components/team/TeamMembers";
import TeamSettings from "../components/team/TeamSettings";
import TeamTasks from "../components/team/TeamTasks";
import useTeamProject from "../components/team/useTeamProject";
import { ConfirmButton, Outcome, plural, quietBtn, useAction } from "../components/team/shared";
import useSession from "../hooks/useSession";
import useTeam from "../hooks/useTeam";
import { buildProgress } from "../services/projects";
import { scheduleStatus } from "../services/schedule";
import { signIn } from "../services/supabase";
import { leaveTeam } from "../services/team";
import { primaryBtn, secondaryBtn } from "./ResultPage";

const ACCESS_TEXT = {
  admin: "You are an admin of this team.",
  member: "You are a member of this team.",
  viewer: "You are a viewer of this team.",
};

/** A whole-page message: one heading, one explanation, one next step. */
const Message = ({ title, text, error, children }) => (
  <div className="max-w-xl">
    <h1 className="mb-2 break-words text-2xl font-bold text-heading">{title}</h1>
    <p className="mb-6 text-muted-foreground">{text}</p>
    <div className="flex flex-wrap gap-2">{children}</div>
    <Outcome error={error} />
  </div>
);

const MyProjects = ({ className = secondaryBtn }) => <Link to="/projects" className={className}>My projects</Link>;

const LogIn = () => {
  const { pathname, search } = useLocation();
  const params = new URLSearchParams(search);
  const [state, setState] = useState({
    busy: false, error: params.has("error") ? "The GitHub login was not completed. Try again." : "",
  });
  const logIn = async () => {
    setState({ busy: true, error: "" });
    // Only our own parameters: an old login error in the address would fail the next login too.
    const own = new URLSearchParams(["focus", "tab"].filter((key) => params.has(key)).map((key) => [key, params.get(key)])).toString();
    const result = await signIn(`${pathname}${own && `?${own}`}`);
    // on success the browser is already leaving for GitHub
    if (!result.ok) setState({ busy: false, error: result.error });
  };
  return (
    <Message title="Log in to open this team" text="Team projects use your GitHub account. You come back to this page after you log in." error={state.error}>
      <button type="button" className={primaryBtn} onClick={logIn} disabled={state.busy}>
        <LuGithub aria-hidden="true" className="h-4 w-4" /> {state.busy ? "Opening GitHub…" : "Log in with GitHub"}
      </button>
      <MyProjects />
    </Message>
  );
};

const Waiting = ({ team, refresh }) => {
  const navigate = useNavigate();
  const [note, setNote] = useState("");
  const { act, error } = useAction(useCallback((action) => action(), []));
  const check = async () => {
    setNote("");
    const result = await refresh();
    if (result && result.ok) setNote(result.data.me.status === "pending" ? "Still waiting." : "");
    else if (result) setNote(result.error);
  };
  const withdraw = async () => {
    const result = await act("leave", () => leaveTeam(team.id));
    if (result.ok) navigate("/projects");
  };
  return (
    <Message title={team.title} text="Waiting for an admin to approve you. You can see the project here as soon as they do." error={error}>
      <button type="button" className={primaryBtn} onClick={check}>Check again</button>
      <ConfirmButton label="Withdraw request" confirmLabel="Yes, withdraw my request" onConfirm={withdraw} />
      <MyProjects />
      <p role="status" className="basis-full text-sm text-muted-foreground">{note}</p>
    </Message>
  );
};

const Team = ({ teamId, snapshot, loadError, refresh, run }) => {
  const { team, me } = snapshot;
  const { project, copy, setCopy, hasRoom, commits, dismiss } = useTeamProject(teamId, snapshot, run);
  const [params, setParams] = useSearchParams();
  const [chat, setChat] = useState(null);
  const chatOpener = useRef(null);
  const tabRefs = useRef({});
  const [lostTask, setLostTask] = useState(false);

  const tabs = [
    { id: "tasks", label: "Tasks" },
    { id: "team", label: "Team" },
    me.access === "admin" && { id: "settings", label: "Settings" },
  ].filter(Boolean);
  const focus = params.get("focus");
  const active = !focus && tabs.some((t) => t.id === params.get("tab")) ? params.get("tab") : "tasks";
  const waiting = me.access === "admin" ? snapshot.members.filter((m) => m.status === "pending").length : 0;

  const select = (id) => {
    setLostTask(false);
    setParams(id === "tasks" ? {} : { tab: id }, { replace: true });
  };
  const onKeyDown = (e) => {
    const i = tabs.findIndex((t) => t.id === active);
    const next = {
      ArrowRight: tabs[(i + 1) % tabs.length], ArrowLeft: tabs[(i - 1 + tabs.length) % tabs.length],
      Home: tabs[0], End: tabs[tabs.length - 1],
    }[e.key];
    if (!next) return;
    e.preventDefault();
    select(next.id);
    tabRefs.current[next.id].focus();
  };

  useEffect(() => {
    if (!focus) return undefined;
    const t = setTimeout(() => {
      const task = document.getElementById(focus);
      setLostTask(!task);
      if (!task) return;
      if (task.scrollIntoView) task.scrollIntoView({ block: "center" });
      task.focus({ preventScroll: true });
    }, 0);
    return () => clearTimeout(t);
  }, [focus]);

  const closeChat = useCallback(() => {
    setChat(null);
    if (chatOpener.current) chatOpener.current.focus();
  }, []);

  const progress = buildProgress(project);
  const status = scheduleStatus(project);
  const late = ["behind", "far_behind"].includes(status.status) && !status.overdue;

  return (
    <div>
      <Link to="/projects" className="mb-2 inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <LuArrowLeft aria-hidden="true" className="h-4 w-4" /> My projects
      </Link>
      <h1 className="text-balance break-words text-3xl font-bold text-heading sm:text-4xl">{team.title}</h1>
      <p className="mt-3 text-muted-foreground">{ACCESS_TEXT[me.access]}</p>
      <p className="mt-1 text-sm text-foreground">
        {status.overdue ? `The planned ${status.totalWeeks} weeks are over.` : `Week ${status.currentWeek} of ${status.totalWeeks}.`}{" "}
        {progress.completed} of {plural(progress.total, "task")} finished{late ? `, ${status.behindBy} behind the plan.` : "."}
      </p>
      <div
        role="progressbar" aria-label="Team progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent}
        className="mt-3 h-2.5 max-w-xl overflow-hidden rounded-full bg-muted"
      >
        <div className={`h-full rounded-full ${progress.percent === 100 ? "bg-success" : "bg-primary"}`} style={{ width: `${progress.percent}%` }} />
      </div>

      {copy && (
        <nav aria-label="Your own tools" className="no-print mt-4 flex flex-wrap gap-2">
          <Link to={`/project/${copy.id}`} className={secondaryBtn}>
            <LuBookOpen aria-hidden="true" className="h-4 w-4" /> Learning and design
          </Link>
          <Link to={`/project/${copy.id}/viva`} className={secondaryBtn}>
            <LuGraduationCap aria-hidden="true" className="h-4 w-4" /> Practice viva
          </Link>
          <Link to={`/project/${copy.id}/report`} className={secondaryBtn}>
            <LuNotebookPen aria-hidden="true" className="h-4 w-4" /> Weekly report
          </Link>
          {progress.percent === 100 && (
            <Link to={`/project/${copy.id}/ppt`} className={secondaryBtn}>
              <LuPresentation aria-hidden="true" className="h-4 w-4" /> Make the PPT
            </Link>
          )}
        </nav>
      )}
      {!hasRoom && (
        <p role="status" className="mt-4 flex max-w-[72ch] items-start gap-2 rounded-2xl border border-accent/30 bg-accent/10 p-3 text-sm text-foreground">
          <LuTriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <span>
            This browser has no room to save its own copy of this project, so practice viva, the weekly report and the AI
            mentor cannot use the latest team plan. The team page still works. Delete a project you no longer need
            in <Link to="/projects" className="font-semibold underline">My projects</Link>, then open this page again.
          </span>
        </p>
      )}
      {loadError && (
        <p role="alert" className="mt-4 text-sm font-medium text-destructive">
          This page may be out of date. {loadError}{" "}
          <button type="button" className={quietBtn} onClick={refresh}>Try again</button>
        </p>
      )}

      <div role="tablist" aria-label="Team project" onKeyDown={onKeyDown} className="no-print sheet-bar sticky top-[61px] z-20 mb-6 mt-6 flex gap-6 !py-0">
        {tabs.map((t) => (
          <button
            key={t.id} ref={(el) => { tabRefs.current[t.id] = el; }} type="button" role="tab" id={`team-tab-${t.id}`}
            aria-selected={active === t.id} aria-controls={active === t.id ? "team-panel" : undefined}
            tabIndex={active === t.id ? 0 : -1} onClick={() => select(t.id)}
            className={`-mb-px min-h-[48px] min-w-[44px] border-b-[3px] text-left text-sm font-semibold transition-colors duration-150 ${
              active === t.id
                ? "border-primary text-heading dark:border-heading"
                : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
            }`}
          >
            {t.label}{t.id === "team" && waiting > 0 && <span className="font-normal"> ({waiting} waiting)</span>}
          </button>
        ))}
      </div>

      {lostTask && <p role="status" className="mb-4 text-sm font-medium text-foreground">The task in this link is no longer in the plan.</p>}
      <div role="tabpanel" id="team-panel" aria-labelledby={`team-tab-${active}`}>
        {active === "tasks" && (
          <TeamTasks
            snapshot={snapshot} project={project} commits={commits} onDismiss={dismiss} run={run}
            onAsk={copy && ((thread) => { chatOpener.current = document.activeElement; setChat(thread); })}
          />
        )}
        {active === "team" && <TeamMembers snapshot={snapshot} commits={commits} run={run} />}
        {active === "settings" && <TeamSettings snapshot={snapshot} project={project} run={run} />}
      </div>

      {chat && copy && (
        <ChatPanel key={chat.id} project={copy} thread={chat} onClose={closeChat} onProjectChange={(updated) => updated && setCopy(updated)} />
      )}
    </div>
  );
};

const TeamLoader = ({ teamId }) => {
  const { enabled, loading: checkingLogin, session } = useSession();
  const { snapshot, loading, error, code, refresh, run } = useTeam(session ? teamId : null);

  if (!enabled) {
    return (
      <Message title="Team projects are off" text="This site is not set up for team projects. Projects in this browser work as usual.">
        <MyProjects className={primaryBtn} />
      </Message>
    );
  }
  if (!checkingLogin && (!session || code === "not_signed_in")) return <LogIn />;
  if (snapshot) {
    return snapshot.me.status === "pending"
      ? <Waiting team={snapshot.team} refresh={refresh} />
      : <Team teamId={teamId} snapshot={snapshot} loadError={error} refresh={refresh} run={run} />;
  }
  if (checkingLogin || loading) return <p role="status" className="text-muted-foreground">Loading team…</p>;
  if (code === "not_found") {
    return (
      <Message title="Team not found" text="It may have been deleted, or this GitHub account is not in it. If a friend invited you, open their invite link again.">
        <MyProjects className={primaryBtn} />
      </Message>
    );
  }
  if (code === "removed") {
    return (
      <Message title="You are not in this team" text="You left, or an admin removed you or declined your request. Ask an admin to restore you, then open this page again.">
        <MyProjects className={primaryBtn} />
      </Message>
    );
  }
  return (
    <Message title="The team did not load" text={error}>
      <button type="button" className={primaryBtn} onClick={refresh}>Try again</button>
      <MyProjects />
    </Message>
  );
};

/** One shared project: tasks, the team register and, for admins, settings. */
const TeamPage = () => {
  const { teamId } = useParams();
  return <TeamLoader key={teamId} teamId={teamId} />;
};

export default TeamPage;
