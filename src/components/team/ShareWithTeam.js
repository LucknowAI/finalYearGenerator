import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { LuLoaderCircle, LuUsers, LuX } from "react-icons/lu";
import useSession from "../../hooks/useSession";
import { getProject, normalizeRepoUrl, updateProject } from "../../services/projects";
import { isTeamEnabled } from "../../services/supabase";
import { createTeam, linkCommits, savedLinks } from "../../services/team";
import { primaryBtn, secondaryBtn } from "../../pages/ResultPage";
import { LogInButton, LoggedInAs } from "./Account";

const SHARED = [
  "Title, start date and number of weeks",
  "The full plan: skill list, architecture and roadmap",
  "Which build tasks are finished",
  "The GitHub repository link and the commits linked to tasks, if you have them",
];
const PRIVATE = [
  "Learning progress",
  "AI mentor chats and viva practice",
  "“Pushed” marks you made by hand, without a commit",
  "Weekly reports and your details in them",
  "Your API key. Each person uses their own.",
];

const List = ({ title, items }) => (
  <div>
    <h3 className="mb-1 text-lg font-semibold text-heading">{title}</h3>
    <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
      {items.map((item) => <li key={item}>{item}</li>)}
    </ul>
  </div>
);

/** made: the id of a team that exists but could not be saved in this browser yet. */
const ShareDialog = ({ project, made, onMade, onClose }) => {
  const navigate = useNavigate();
  const { loading, session } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialogRef = useRef(null);
  const close = useCallback(() => !busy && onClose(), [busy, onClose]);

  // Focus moves in on open, and back to the opener on close.
  useEffect(() => {
    const opener = document.activeElement;
    dialogRef.current.focus();
    return () => opener && opener.focus && opener.focus();
  }, []);

  // On the window: focus leaves the dialog when its focused button is disabled or removed.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") close();
      if (e.key !== "Tab") return;
      const items = [...dialogRef.current.querySelectorAll("button:not(:disabled)")];
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const at = items.indexOf(document.activeElement);
      if (at > 0 && at < items.length - 1) return;
      if (at === 0 && !e.shiftKey && items.length > 1) return;
      if (at === items.length - 1 && at > 0 && e.shiftKey) return;
      e.preventDefault();
      items[e.shiftKey ? items.length - 1 : 0].focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const create = async () => {
    // read again: another tab may have ticked tasks or already made the team
    const latest = getProject(project.id) || project;
    if (latest.teamId) {
      navigate(`/team/${latest.teamId}`);
      return;
    }
    let teamId = made;
    if (!teamId) {
      setBusy(true);
      setError("");
      const result = await createTeam(latest);
      if (!result.ok) {
        setBusy(false);
        setError(result.error);
        return;
      }
      teamId = result.data;
      onMade(teamId);
      // Before the team page opens, because it replaces this copy with the team's tasks.
      const links = savedLinks(latest);
      if (links.length) await linkCommits(teamId, links, normalizeRepoUrl(latest.repoUrl));
      setBusy(false);
    }
    updateProject(project.id, { teamId });
    const saved = getProject(project.id);
    if (saved && saved.teamId !== teamId) {
      setError("The team was created, but this browser's storage is full, so this project is not connected to it yet. Delete a project you no longer need in another tab, then try again here.");
      return;
    }
    navigate(`/team/${teamId}`);
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-title"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-card shadow-lg focus:outline-none sm:rounded-3xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border p-4">
          <h2 id="share-title" className="text-xl font-bold text-heading">Work on this with a team</h2>
          <button type="button" onClick={close} disabled={busy} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl hover:bg-muted">
            <LuX aria-hidden="true" className="h-5 w-5" />
            <span className="sr-only">Close</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <p className="mb-4 text-sm text-muted-foreground">
            You become the admin. Next, you invite your teammates with a link and give each person their tasks.
          </p>
          <div className="mb-4 grid gap-5 sm:grid-cols-2">
            <List title="The team will see" items={SHARED} />
            <List title="Stays only with you" items={PRIVATE} />
          </div>
          <p className="text-sm text-muted-foreground">
            Shared details are saved online, not only in this browser. Your teammates also see your GitHub name, username
            and photo.
          </p>
          {error && <p role="alert" className="mt-4 rounded-xl bg-destructive/10 p-3 text-sm font-medium text-destructive">{error}</p>}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t border-border p-4">
          {session && <div className="mr-auto"><LoggedInAs session={session} /></div>}
          <button type="button" className={secondaryBtn} onClick={close} disabled={busy}>Cancel</button>
          {loading && <p role="status" className="text-sm text-muted-foreground">Checking your login…</p>}
          {!loading && !session && <LogInButton returnTo={`/project/${project.id}?share=1`} />}
          {session && (
            <button type="button" className={primaryBtn} onClick={create} disabled={busy}>
              {busy && <LuLoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />}
              {busy ? "Creating team…" : made ? "Try again" : "Create team"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

/** The button that turns a saved project into a team project. ?share=1 reopens the dialog after the GitHub login. */
const ShareWithTeam = ({ project }) => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returned = params.has("share");
  const [open, setOpen] = useState(returned);
  const [made, setMade] = useState("");

  const close = useCallback(() => {
    setOpen(false);
    if (returned) navigate(`/project/${project.id}`, { replace: true });
  }, [returned, navigate, project.id]);

  if (!isTeamEnabled()) return null;
  return (
    <>
      <button type="button" className={secondaryBtn} onClick={() => setOpen(true)}>
        <LuUsers aria-hidden="true" className="h-4 w-4" /> Work on this with a team
      </button>
      {open && <ShareDialog project={project} made={made} onMade={setMade} onClose={close} />}
    </>
  );
};

export default ShareWithTeam;
