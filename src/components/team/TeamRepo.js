import React from "react";
import { LuExternalLink, LuGithub } from "react-icons/lu";
import { suggestMatches } from "../../services/github";
import { linkCommits, withoutDeadTags } from "../../services/team";
import { secondaryBtn } from "../../pages/ResultPage";
import RefreshCommits from "./RefreshCommits";
import { agoText, Outcome, quietBtn, useAction } from "./shared";

/** The team's repository: last commit, refresh, and commits that look like a task. */
const TeamRepo = ({ snapshot, project, commits, onDismiss, run }) => {
  const { act, error, done, boxRef } = useAction(run);
  const { me, team } = snapshot;
  const isAdmin = me.access === "admin";

  if (!project.repoUrl) {
    return (
      <p className="mb-6 rounded-2xl border border-border bg-muted/40 p-4 text-sm text-foreground">
        No GitHub repository is linked yet. {isAdmin
          ? "Add the link in Settings to see everyone's commits here."
          : "Ask an admin to add the link, and everyone's commits will show here."}
      </p>
    );
  }

  const assignee = new Map(snapshot.tasks.map((row) => [row.task_id, row.assignee]));
  const mayLink = (taskId) => isAdmin || (me.access === "member" && assignee.get(taskId) === me.user_id);
  const suggestions = suggestMatches(withoutDeadTags(commits.list, snapshot), project).filter((s) => mayLink(s.taskId));
  const last = commits.list[0]; // GitHub sends the newest first
  const author = last && (last.authorLogin || last.authorName);

  const link = (s) => act(`link:${s.taskId}`, async () => {
    const result = await linkCommits(team.id, [{ task_id: s.taskId, sha: s.commit.sha, source: "confirmed" }], team.repo_url);
    return result.ok && !result.data ? { ok: false, error: "This commit was not linked. The task already has one, or the repository link was changed." } : result;
  }, "Commit linked.");
  // The row with the pressed button disappears, so the focus moves to the list first.
  const dismiss = (s) => {
    boxRef.current.focus({ preventScroll: true });
    onDismiss(s.taskId, s.commit.sha);
  };

  return (
    <div className="mb-6 rounded-2xl border border-border bg-muted/40 p-4">
      <p className="mb-2 flex flex-wrap items-center gap-x-2 text-sm font-semibold text-foreground">
        <LuGithub aria-hidden="true" className="h-4 w-4" />
        GitHub repository
        <a href={project.repoUrl} target="_blank" rel="noopener noreferrer" className={`${quietBtn} break-all`}>
          {project.repoUrl.replace("https://github.com/", "")}
          <LuExternalLink aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
      <RefreshCommits commits={commits}>
        {last ? (
          <p className="break-words">
            Last commit {agoText(last.date)}{author && ` by ${author}`}: “{last.message}”
          </p>
        ) : <p>{commits.fetchedAt ? "No commits yet since the project start." : "Commits are not loaded yet."}</p>}
      </RefreshCommits>
      {me.access !== "viewer" && (
        <p className="mt-2 text-xs text-muted-foreground">
          Put a task's tag in your commit message, like <code>git commit -m "#T3-2 add login API"</code>, and the commit
          is linked to that task. It does not tick the task.
        </p>
      )}

      <div ref={boxRef} tabIndex={-1} className="outline-none">
        {suggestions.length > 0 && (
          <section aria-labelledby="team-suggest" className="mt-4 border-t border-border pt-3">
            <h2 id="team-suggest" className="text-base font-bold text-heading">Do these commits belong to these tasks?</h2>
            <ul>
              {suggestions.map((s) => (
                <li key={`${s.taskId}-${s.commit.sha}`} className="flex flex-wrap items-center gap-2 border-b border-border py-3 text-sm last:border-b-0">
                  <span className="min-w-0 flex-1 basis-60 break-words">
                    <span className="block font-medium">{s.taskText}</span>
                    <span className="block text-muted-foreground">Commit {s.commit.sha}: “{s.commit.message}”</span>
                  </span>
                  <button type="button" className={secondaryBtn} onClick={() => link(s)}>
                    Link<span className="sr-only"> commit {s.commit.sha} to {s.taskText}</span>
                  </button>
                  <button type="button" className={secondaryBtn} onClick={() => dismiss(s)}>
                    Not this<span className="sr-only"> for {s.taskText}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <Outcome error={error} done={done} />
      </div>
    </div>
  );
};

export default TeamRepo;
