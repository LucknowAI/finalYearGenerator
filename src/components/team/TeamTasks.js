import React, { useRef, useState } from "react";
import {
  LuCheck, LuCircleCheck, LuClock, LuCopy, LuGitCommitHorizontal, LuMessageCircleQuestion, LuMessageSquare, LuPackage,
} from "react-icons/lu";
import { taskTag } from "../../services/github";
import { phaseWeekRanges, scheduleStatus } from "../../services/schedule";
import { setTask, setTaskDone, unlinkCommit } from "../../services/team";
import TaskComments from "./TaskComments";
import TeamRepo from "./TeamRepo";
import { dateText, Outcome, personName, plural, quietBtn, useAction, ymd } from "./shared";

const FILTERS = [
  { id: "all", label: "All", empty: "" },
  { id: "mine", label: "My tasks", empty: "No tasks are assigned to you yet. Ask an admin to assign you one." },
  { id: "open", label: "Unassigned", empty: "Every task has someone on it." },
];

// what the database accepts; a year still being typed ("0002") is outside it
const validDue = (value) => !value || (Number(value.split("-")[0]) >= 2000 && Number(value.split("-")[0]) <= 2100);

const TaskTag = ({ tag }) => {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => navigator.clipboard && navigator.clipboard.writeText(tag).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }, () => {})}
      title="Copy this tag into your commit message"
      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 font-mono text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      {tag}
      {copied ? <LuCheck aria-hidden="true" className="h-3.5 w-3.5" /> : <LuCopy aria-hidden="true" className="h-3.5 w-3.5" />}
      <span className="sr-only" aria-live="polite">{copied ? " copied" : " copy tag"}</span>
    </button>
  );
};

const HowTo = ({ task }) => {
  const how = task.how || [];
  const changes = task.changes || [];
  if (!how.length && !changes.length && !task.done_when) return null;
  return (
    <details className="group mb-2 rounded-lg bg-muted/50">
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 px-3 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <span aria-hidden="true" className="transition-transform duration-200 group-open:rotate-90">›</span> How to do it
      </summary>
      <div className="space-y-3 px-3 pb-3 text-sm text-foreground">
        {how.length > 0 && <ol className="list-decimal space-y-1 pl-6">{how.map((step, i) => <li key={i}>{step}</li>)}</ol>}
        {changes.length > 0 && (
          <div>
            <p className="font-semibold">Possible changes</p>
            <ul className="list-disc space-y-1 pl-6">{changes.map((c, i) => <li key={i}>{c}</li>)}</ul>
          </div>
        )}
        {task.done_when && <p><span className="font-semibold">Done when:</span> {task.done_when}</p>}
      </div>
    </details>
  );
};

/** Who and when: selects for an admin, words for everyone else. */
const Assignment = ({ task, row, snapshot, run }) => {
  const [draft, setDraft] = useState({}); // changed fields, shown until the server has answered
  const [error, setError] = useState("");
  const saves = useRef({ last: Promise.resolve(), newest: 0, unsent: {} });
  const members = snapshot.members;
  const byId = (id) => members.find((m) => m.user_id === id);

  if (snapshot.me.access !== "admin") {
    const who = row.assignee ? `Assigned to ${row.assignee === snapshot.me.user_id ? "you" : personName(byId(row.assignee))}` : "Not assigned";
    return <p className="text-sm text-muted-foreground">{who}{row.due_on && `, due ${dateText(row.due_on)}`}</p>;
  }

  const current = { assignee: row.assignee || "", dueOn: row.due_on || "", ...draft };
  const change = (part) => {
    setDraft((old) => ({ ...old, ...part }));
    if (!validDue(part.dueOn)) return;
    const queue = saves.current;
    // Only what was changed is sent: the other field on this page may be old.
    queue.unsent = { ...queue.unsent, ...part };
    queue.newest += 1;
    const mine = queue.newest;
    setError("");
    // One after another, so an older choice can never arrive last.
    queue.last = queue.last.then(async () => {
      if (queue.newest !== mine) return;
      const { unsent } = queue;
      queue.unsent = {};
      const result = await run(() => setTask(snapshot.team.id, task.id, unsent));
      if (!result.ok) setError(result.error);
      if (queue.newest === mine) setDraft({});
    });
  };

  const workers = members.filter((m) => m.status === "active" && m.access !== "viewer");
  // A finished task can credit someone who may no longer hold tasks.
  const credited = current.assignee && !workers.some((m) => m.user_id === current.assignee) ? byId(current.assignee) || {} : null;
  const field = "h-11 min-w-0 rounded-lg border border-input bg-card px-2 text-sm text-foreground";
  return (
    <div>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
        <label className="flex min-w-0 items-center gap-2">
          <span className="shrink-0">Assigned to<span className="sr-only">: {task.text}</span></span>
          <select value={current.assignee} onChange={(e) => change({ assignee: e.target.value })} className={`${field} max-w-[14rem]`}>
            <option value="">Nobody</option>
            {credited && (
              <option value={current.assignee}>{personName(credited)} {credited.status === "active" ? "(viewer)" : "(left)"}</option>
            )}
            {workers.map((m) => (
              <option key={m.user_id} value={m.user_id}>{personName(m)}{m.work_role && `, ${m.work_role}`}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span>Due<span className="sr-only"> date: {task.text}</span></span>
          <input
            type="date" min="2000-01-01" max="2100-12-31" value={current.dueOn} className={field}
            onChange={(e) => change({ dueOn: e.target.value })}
            onBlur={() => !validDue(current.dueOn) && setDraft({})}
          />
        </label>
      </div>
      <Outcome error={error} className="mt-2" />
    </div>
  );
};

const TeamTask = ({ task, row, snapshot, project, run, onAsk, onHold }) => {
  const { me, team, members } = snapshot;
  const { act, error, boxRef } = useAction(run);
  const [ticking, setTicking] = useState(null); // the new state, until the server has answered
  const [showComments, setShowComments] = useState(false);
  const isAdmin = me.access === "admin";
  const isMine = me.access !== "viewer" && row.assignee === me.user_id;
  const canChange = isAdmin || isMine;
  const isDone = Boolean(project.done[task.id]);
  const checked = ticking === null ? isDone : ticking;
  const overdue = !checked && row.due_on && row.due_on < ymd();
  const evidence = project.pushEvidence[task.id];
  const comments = snapshot.comment_counts[task.id] || 0;
  const commentsId = `comments-${task.id}`;

  const tick = async () => {
    if (ticking !== null) return;
    setTicking(!isDone);
    await act("tick", () => setTaskDone(team.id, task.id, !isDone));
    setTicking(null);
  };

  const finisher = row.done_by && row.done_by !== row.assignee ? members.find((m) => m.user_id === row.done_by) : null;
  return (
    <li
      id={task.id}
      ref={boxRef}
      tabIndex={-1}
      onFocus={() => onHold(task.id)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && onHold("")}
      className="scroll-mt-32 border-b border-border py-2 outline-none last:border-b-0 focus:bg-primary/5"
    >
      <label className={`flex min-h-[44px] items-start gap-3 rounded-lg py-2.5 ${canChange ? "cursor-pointer hover:bg-muted/60" : ""}`}>
        <input
          type="checkbox"
          checked={checked}
          onChange={tick}
          disabled={!canChange}
          aria-describedby={canChange ? undefined : "tick-rule"}
          className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-[rgb(var(--c-success))] disabled:cursor-not-allowed"
        />
        <span className={`min-w-0 break-words text-sm leading-relaxed ${checked ? "text-muted-foreground line-through decoration-muted-foreground/60" : "text-foreground"}`}>
          {task.text}
        </span>
        {overdue && (
          <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded bg-accent/10 px-2 py-0.5 text-xs font-semibold text-accent">
            <LuClock aria-hidden="true" className="h-3 w-3" /> Overdue
          </span>
        )}
      </label>

      <div className="sm:pl-8">
        <Assignment task={task} row={row} snapshot={snapshot} run={run} />
        {isDone && row.done_at && (
          <p className="mt-1 text-sm text-success">Finished {dateText(row.done_at)}{finisher && ` by ${personName(finisher)}`}</p>
        )}
        <div className="-ml-3 flex flex-wrap items-center">
          {project.repoUrl && <TaskTag tag={taskTag(task.id, project)} />}
          {evidence && (
            <a href={evidence.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-success hover:bg-success/10">
              <LuGitCommitHorizontal aria-hidden="true" className="h-4 w-4" />
              Commit {evidence.sha}<span className="sr-only"> for {task.text} (opens in a new tab)</span>
            </a>
          )}
          {evidence && canChange && (
            <button type="button" className={quietBtn} onClick={() => act("unlink", () => unlinkCommit(team.id, task.id))}>
              Unlink<span className="sr-only"> commit from {task.text}</span>
            </button>
          )}
          <button
            type="button" className={quietBtn} aria-expanded={showComments} aria-controls={showComments ? commentsId : undefined}
            onClick={() => setShowComments(!showComments)}
          >
            <LuMessageSquare aria-hidden="true" className="h-4 w-4" />
            {comments ? plural(comments, "comment") : "Comments"}<span className="sr-only"> on {task.text}</span>
          </button>
          {onAsk && (
            <button type="button" className={quietBtn} onClick={onAsk}>
              <LuMessageCircleQuestion aria-hidden="true" className="h-4 w-4" />
              Ask AI<span className="sr-only"> about: {task.text}</span>
            </button>
          )}
        </div>
        <Outcome error={error} className="mb-2" />
        {showComments && <TaskComments id={commentsId} teamId={team.id} task={task} me={me} run={run} />}
        <HowTo task={task} />
      </div>
    </li>
  );
};

const TICK_RULE = {
  admin: "",
  member: "You can tick the tasks assigned to you. An admin can tick any task.",
  viewer: "You can read everything here. Viewers cannot tick tasks or comment.",
};

/** The shared roadmap: who does what, by when, and with which commit. */
const TeamTasks = ({ snapshot, project, commits, onDismiss, run, onAsk }) => {
  const [filter, setFilter] = useState("all");
  const [held, setHeld] = useState(""); // the task in use stays listed when it stops matching the filter
  const { me } = snapshot;
  const rows = new Map(snapshot.tasks.map((row) => [row.task_id, row]));
  const rowOf = (task) => rows.get(task.id) || {};
  const matches = {
    all: () => true,
    mine: (task) => rowOf(task).assignee === me.user_id,
    open: (task) => !rowOf(task).assignee,
  };
  const { roadmap } = project.plan;
  const allTasks = roadmap.flatMap((phase) => phase.tasks);
  const filters = FILTERS.filter((f) => f.id !== "mine" || me.access !== "viewer");
  const status = scheduleStatus(project);
  const ranges = phaseWeekRanges(project);
  const phases = roadmap
    .map((phase, index) => ({ phase, index, tasks: phase.tasks.filter((t) => t.id === held || matches[filter](t)) }))
    .filter((p) => p.tasks.length > 0);

  return (
    <div>
      <TeamRepo snapshot={snapshot} project={project} commits={commits} onDismiss={onDismiss} run={run} />

      <div role="group" aria-label="Show tasks" className="no-print mb-3 flex flex-wrap gap-2">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`min-h-[44px] rounded-xl border px-4 text-sm font-semibold ${
              filter === f.id ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card text-foreground hover:bg-muted"
            }`}
          >
            {f.label} <span className="font-normal tabular-nums">({allTasks.filter(matches[f.id]).length})</span>
          </button>
        ))}
      </div>
      {TICK_RULE[me.access] && <p id="tick-rule" className="mb-3 text-sm text-muted-foreground">{TICK_RULE[me.access]}</p>}

      {phases.length === 0 && (
        <p role="status" className="border-t border-border py-6 text-foreground">{FILTERS.find((f) => f.id === filter).empty || "The plan has no tasks yet."}</p>
      )}
      <ol>
        {phases.map(({ phase, index, tasks }) => {
          const done = phase.tasks.filter((t) => project.done[t.id]).length;
          const isNow = !status.overdue && ranges[index].from <= status.currentWeek && ranges[index].to >= status.currentWeek;
          return (
            <li key={`${index}-${phase.title}`} className="relative border-t-2 border-border pb-6 pt-5">
              {phase.weeks && (
                <div className="in-margin top-5 !px-0.5 text-[0.6875rem] leading-tight sm:text-sm sm:leading-7">
                  <span className={isNow ? "rounded bg-primary px-0.5 text-primary-foreground sm:px-1.5" : ""}>Week {phase.weeks}</span>
                </div>
              )}
              <h2 className="text-lg font-bold text-heading">{phase.title}</h2>
              <p className="mb-2 text-sm text-muted-foreground">
                {phase.tasks.length > 0 && done === phase.tasks.length
                  ? <span className="inline-flex items-center gap-1 font-medium text-success"><LuCircleCheck aria-hidden="true" className="h-4 w-4" /> All {done} done</span>
                  : `${done} of ${phase.tasks.length} done`}
              </p>
              {phase.goal && <p className="mb-2 max-w-[72ch] text-sm text-muted-foreground">{phase.goal}</p>}
              <ul>
                {tasks.map((task) => (
                  <TeamTask
                    key={task.id} task={task} row={rowOf(task)} snapshot={snapshot} project={project} run={run}
                    onAsk={onAsk && (() => onAsk({ id: task.id, task, phase }))} onHold={setHeld}
                  />
                ))}
              </ul>
              {phase.deliverable && (
                <p className="mt-2 flex items-start gap-2 text-sm text-foreground">
                  <LuPackage aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  <span><span className="font-semibold">Deliverable:</span> {phase.deliverable}</span>
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
};

export default TeamTasks;
