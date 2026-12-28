import React, { useState } from "react";
import { LuCircleAlert, LuExternalLink, LuGithub, LuPencil } from "react-icons/lu";
import { normalizeRepoUrl } from "../../services/projects";
import RepoActivity from "./RepoActivity";

/**
 * The student's GitHub repository for this project (optional), plus how many
 * roadmap tasks they have marked as pushed to it.
 */
const GitHubRepoBox = ({ repoUrl, pushed, onSave, project, onProjectChange }) => {
  const [editing, setEditing] = useState(!repoUrl);
  const [value, setValue] = useState(repoUrl);
  const [error, setError] = useState("");
  const [hintSeen, setHintSeen] = useState(() => Boolean(window.localStorage.getItem("fyg.tagHint")));

  const save = (e) => {
    e.preventDefault();
    const url = normalizeRepoUrl(value);
    if (url === null) {
      setError("Paste a repository link like https://github.com/your-name/your-project");
      return;
    }
    setError("");
    onSave(url);
    setValue(url);
    setEditing(!url);
  };

  return (
    <div className="mb-6 rounded-2xl border border-border bg-muted/40 p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <LuGithub aria-hidden="true" className="h-4 w-4" />
          GitHub repository
        </p>
        <span className="text-xs tabular-nums text-muted-foreground">
          {pushed.completed} / {pushed.total} tasks pushed
        </span>
      </div>
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div className="h-full rounded-full bg-success transition-[width] duration-300" style={{ width: `${pushed.percent}%` }} />
      </div>

      {editing ? (
        <form onSubmit={save} className="flex flex-col gap-2 sm:flex-row">
          <label htmlFor="repo-url" className="sr-only">GitHub repository link</label>
          <input
            id="repo-url"
            type="url"
            inputMode="url"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="https://github.com/your-name/your-project (optional)"
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? "repo-url-error" : undefined}
            className="block h-11 w-full shrink-0 rounded-xl sm:w-auto sm:flex-1 border border-input bg-card px-3.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
          />
          <button
            type="submit"
            className="inline-flex h-11 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            Save link
          </button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[40px] items-center gap-1.5 break-all rounded-lg bg-card px-3 text-sm font-semibold text-primary hover:bg-primary/10 dark:text-heading"
          >
            {repoUrl.replace("https://github.com/", "")}
            <LuExternalLink aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <LuPencil aria-hidden="true" className="h-3.5 w-3.5" />
            Change
          </button>
        </div>
      )}
      {error && (
        <p id="repo-url-error" role="alert" className="mt-2 flex items-start gap-1.5 text-sm font-medium text-destructive">
          <LuCircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      )}
      {repoUrl && !editing && !hintSeen ? (
        <p className="mt-2 text-xs text-muted-foreground">
          Add a task's tag to your commit message, e.g. <code>git commit -m "#T3-2 add login API"</code>, and the task gets
          linked automatically.{" "}
          <button type="button" className="underline" onClick={() => { window.localStorage.setItem("fyg.tagHint", "1"); setHintSeen(true); }}>
            Got it
          </button>
        </p>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">
          After you commit and push a task's code, click “Not pushed” on that task to mark it as pushed.
        </p>
      )}
      {repoUrl && !editing && project && <RepoActivity project={project} onProjectChange={onProjectChange} />}
    </div>
  );
};

export default GitHubRepoBox;
