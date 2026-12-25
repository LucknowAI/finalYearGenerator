import React, { useEffect, useState } from "react";
import { LuGitCommitHorizontal, LuRefreshCw } from "react-icons/lu";
import {
  dailyActivity, findTaggedTasks, heatLevel, loadRepoActivity, REFRESH_COOLDOWN_MS, suggestMatches,
} from "../../services/github";
import { confirmMatch, dismissMatch, saveRepoActivity } from "../../services/projects";
import { secondaryBtn } from "../../pages/ResultPage";

const LEVEL_CLASS = ["bg-muted", "bg-success/25", "bg-success/50", "bg-success/75", "bg-success"];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY = 24 * 60 * 60 * 1000;

const ago = (iso, now) => {
  const days = Math.floor((now - Date.parse(iso)) / DAY);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
};

const cellLabel = (d) => {
  const date = new Date(`${d.date}T00:00:00`);
  const text = date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  return `${text}, week ${d.week}: ${d.count} ${d.count === 1 ? "commit" : "commits"}`;
};

/** GitHub-style contribution grid: one column per project week, Mon..Sun rows. */
export const Heatmap = ({ activity, now = Date.now() }) => {
  const weeks = Math.max(...activity.days.map((d) => d.week), 1);
  const max = Math.max(...activity.days.map((d) => d.count), 0);
  const today = new Date(now);
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const todayCell = activity.days.find((d) => d.date === todayKey);
  const perWeek = Array.from({ length: weeks }, (_, w) => activity.days.filter((d) => d.week === w + 1).reduce((a, d) => a + d.count, 0));
  return (
    <div>
      <div className="overflow-x-auto pb-1">
        <div
          className="grid w-max gap-[3px]"
          style={{ gridTemplateColumns: `auto repeat(${weeks}, 14px)`, gridTemplateRows: "auto repeat(7, 14px)" }}
          aria-hidden="true"
          data-testid="heatmap"
        >
          <span />
          {perWeek.map((_, w) => (
            <span key={w} className={`text-center text-[10px] leading-none text-muted-foreground ${todayCell && todayCell.week === w + 1 ? "font-bold text-foreground" : ""}`}>
              {(w + 1) % 2 === 1 || weeks <= 16 ? w + 1 : ""}
            </span>
          ))}
          {WEEKDAYS.map((name, row) => (
            <React.Fragment key={name}>
              <span className="pr-1 text-[10px] leading-[14px] text-muted-foreground" style={{ gridColumn: 1, gridRow: row + 2 }}>
                {row % 2 === 0 ? name : ""}
              </span>
              {activity.days.filter((d) => d.weekday === row).map((d) => {
                const future = d.date > todayKey;
                const isToday = d.date === todayKey;
                const inCurrentWeek = todayCell && d.week === todayCell.week;
                return (
                  <span
                    key={d.date}
                    title={cellLabel(d)}
                    aria-label={cellLabel(d)}
                    data-level={heatLevel(d.count, max)}
                    style={{ gridColumn: d.week + 1, gridRow: row + 2 }}
                    className={`rounded-[3px] ${LEVEL_CLASS[heatLevel(d.count, max)]} ${future ? "opacity-40" : ""} ${
                      isToday ? "ring-2 ring-foreground" : inCurrentWeek ? "ring-1 ring-primary/60" : ""
                    }`}
                  />
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
      <div className="mt-2 flex items-center gap-1 text-xs text-muted-foreground" aria-hidden="true">
        Less {LEVEL_CLASS.map((c, i) => <span key={i} className={`inline-block h-3 w-3 rounded-[3px] ${c}`} />)} More
      </div>
      <ul className="sr-only">
        {perWeek.map((n, w) => <li key={w}>Week {w + 1}: {n} {n === 1 ? "commit" : "commits"}</li>)}
      </ul>
    </div>
  );
};

/** Commit activity, refresh with cooldown, and commit-to-task suggestions. */
const RepoActivity = ({ project, onProjectChange, now = Date.now() }) => {
  const cache = project.githubCache;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [clock, setClock] = useState(now);
  const cooling = cache && clock - Date.parse(cache.fetchedAt) < REFRESH_COOLDOWN_MS;

  useEffect(() => {
    if (!cooling) return undefined;
    const t = setTimeout(() => setClock(Date.now()), REFRESH_COOLDOWN_MS - (clock - Date.parse(cache.fetchedAt)));
    return () => clearTimeout(t);
  }, [cooling, clock, cache]);

  const refresh = async () => {
    setBusy(true);
    setError("");
    const result = await loadRepoActivity(project, { force: true });
    setBusy(false);
    setClock(Date.now());
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onProjectChange(saveRepoActivity(project.id, result, findTaggedTasks));
  };

  const commits = (cache && cache.commits) || [];
  const activity = cache ? dailyActivity(commits, project, { now: clock }) : null;
  const suggestions = cache ? suggestMatches(commits, project) : [];

  return (
    <div className="mt-4 border-t border-border pt-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="flex-1 text-sm text-foreground">
          {activity
            ? activity.total
              ? `Last commit ${ago(activity.lastCommitAt, clock)} · ${activity.total} commits since start · ${activity.streakWeeks}-week streak`
              : "No commits yet since the project start."
            : "Load your commits to see your activity and link commits to tasks."}
        </p>
        <button type="button" className={`${secondaryBtn} no-print`} onClick={refresh} disabled={busy || cooling}>
          <LuRefreshCw aria-hidden="true" className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
          {busy ? "Loading…" : cooling ? "Refreshed" : "Refresh"}
        </button>
      </div>
      {error && <p role="alert" className="mb-3 text-sm font-medium text-destructive">{error}</p>}
      {activity && <Heatmap activity={activity} now={clock} />}

      {suggestions.length > 0 && (
        <section aria-labelledby="suggest-title" className="mt-4 rounded-xl bg-card p-3">
          <h4 id="suggest-title" className="mb-2 text-sm font-semibold">Looks like these commits match your tasks</h4>
          <ul className="space-y-2">
            {suggestions.map((s) => (
              <li key={`${s.taskId}-${s.commit.sha}`} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="flex min-w-0 flex-1 items-center gap-1.5">
                  <LuGitCommitHorizontal aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">“{s.commit.message}”</span> → <span className="font-medium">{s.taskText}</span>
                </span>
                <button type="button" className={secondaryBtn} onClick={() => onProjectChange(confirmMatch(project.id, s.taskId, s.commit))}>
                  Link<span className="sr-only"> commit {s.commit.sha} to {s.taskText}</span>
                </button>
                <button type="button" className={secondaryBtn} onClick={() => onProjectChange(dismissMatch(project.id, s.taskId, s.commit.sha))}>
                  Not this<span className="sr-only"> for {s.taskText}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

export default RepoActivity;
