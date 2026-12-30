import React, { Suspense, lazy, useCallback, useEffect, useState } from "react";
import GitHubRepoBox from "../components/project/GitHubRepoBox";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import {
  LuArrowLeft, LuArrowRight, LuBlocks, LuBookOpen, LuCircleCheck, LuDatabase,
  LuExternalLink, LuFolderTree, LuGraduationCap, LuLayers, LuListChecks, LuLock,
  LuBot, LuClock, LuGithub, LuListOrdered, LuMessageCircleQuestion, LuPackage, LuPartyPopper, LuPresentation,
  LuShuffle, LuSkipForward, LuWorkflow, LuNotebookPen, LuBriefcase, LuNetwork, LuCopy, LuCheck, LuSearch, LuCalendarSync, LuUndo2, LuTriangleAlert, LuUsers,
} from "react-icons/lu";
import ChatPanel from "../components/project/ChatPanel";
import FolderTree from "../components/project/FolderTree";
import ReplanDialog from "../components/project/ReplanDialog";
import NoveltyPanel from "../components/project/NoveltyPanel";
import ScreenDeck from "../components/project/ScreenDeck";
import { taskTag } from "../services/github";

import { phaseWeekRanges, scheduleStatus } from "../services/schedule";
import { renderMarkdown } from "../services/markdown";
import { resourceLink } from "../services/resources";
import {
  applyReplan, buildProgress, detachTeam, getChat, getProject, isBuildUnlocked, learningProgress, projectStart, projectWeeks,
  pushedProgress, setRepoUrl, skipLearning, togglePushed, toggleTask, undoReplan, unpushedDoneTasks, updateProject,
} from "../services/projects";
import { isTeamEnabled } from "../services/supabase";
import { toProject } from "../services/team";
import useSession from "../hooks/useSession";
import useTeam from "../hooks/useTeam";
import ShareWithTeam from "../components/team/ShareWithTeam";
import { LoggedInAs } from "../components/team/Account";
import { primaryBtn, secondaryBtn } from "./ResultPage";
import "./ResultPage.css";

// Loaded only when its screen opens, so mermaid stays out of the main bundle.
const DiagramsPanel = lazy(() => import("../components/project/DiagramsPanel"));

const STATUS_STYLE = {
  new: { label: "New to you", className: "font-sans bg-accent/10 text-accent" },
  improve: { label: "Improve", className: "font-sans bg-primary/10 text-primary dark:text-heading" },
};

const STACK_LABELS = {
  frontend: "Frontend",
  backend: "Backend",
  ai_ml: "AI / ML",
  database: "Database",
  tools: "Tools",
};

const ProgressBar = ({ percent, label, tone = "primary" }) => (
  <div>
    <div
      className="h-2.5 overflow-hidden rounded-full bg-muted"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-label={label}
    >
      <div
        className={`h-full rounded-full transition-[width] duration-300 ${tone === "success" ? "bg-success" : "bg-primary"}`}
        style={{ width: `${percent}%` }}
      />
    </div>
  </div>
);

/** One checklist item. The whole row is clickable (>= 44px). */
const TaskCheck = ({ id, checked, onToggle, children, extra }) => (
  <li className="flex flex-col border-b border-border py-1 last:border-b-0 sm:flex-row sm:items-center sm:gap-2">
    <label htmlFor={id} className="flex min-h-[44px] flex-1 cursor-pointer items-start gap-3 rounded-lg py-2.5 hover:bg-muted/60">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={onToggle}
        className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-[rgb(var(--c-success))]"
      />
      <span className={`text-sm leading-relaxed ${checked ? "text-muted-foreground line-through decoration-muted-foreground/60" : "text-foreground"}`}>
        {children}
      </span>
    </label>
    {extra && <div className="pl-5 sm:pl-0">{extra}</div>}
  </li>
);

const SectionHeading = ({ icon: Icon, children, aside }) => (
  <div className="relative mb-4 flex flex-wrap items-baseline justify-between gap-2">
    <span aria-hidden="true" className="in-margin top-1.5"><Icon className="h-5 w-5" /></span>
    <h2 className="text-2xl font-bold text-heading">{children}</h2>
    {aside}
  </div>
);

// ------------------------------------------------------------ Stage 1: learn

const LearnStage = ({ project, onToggle, onContinue, onSkip }) => {
  const skills = project.plan.skill_gap;
  const have = skills.filter((s) => s.status === "have");
  const toLearn = skills.filter((s) => s.status !== "have");
  const progress = learningProgress(project);
  const complete = progress.percent === 100;

  return (
    <div className="space-y-8">
      <div>
        <SectionHeading icon={LuGraduationCap}>Your skill gap</SectionHeading>
        <p className="mb-4 text-sm text-muted-foreground">
          Complete these small learning tasks first. Each one prepares you for a part of the project.
        </p>
        {have.length > 0 && (
          <div className="mb-4">
            <p className="mb-2 text-sm font-semibold text-foreground">You already have</p>
            <ul className="flex flex-wrap gap-2">
              {have.map((s) => (
                <li key={s.skill} className="inline-flex items-center gap-1.5 rounded bg-success/10 px-2.5 py-1 text-sm font-medium text-success" title={s.why}>
                  <LuCircleCheck aria-hidden="true" className="h-4 w-4" />
                  {s.skill}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex items-center justify-between text-sm">
          <span className="font-semibold text-foreground">Learning progress</span>
          <span className="tabular-nums text-muted-foreground">{progress.completed} / {progress.total} tasks</span>
        </div>
        <div className="mt-2">
          <ProgressBar percent={progress.percent} label="Learning progress" tone={complete ? "success" : "primary"} />
        </div>
      </div>

      {toLearn.map((skill, s) => {
        const style = STATUS_STYLE[skill.status] || STATUS_STYLE.new;
        const doneCount = skill.learning_tasks.filter((t) => project.done[t.id]).length;
        return (
          <section key={skill.skill} aria-labelledby={`skill-${s}`} className="relative border-t border-border pt-7">
            <span aria-hidden="true" className="in-margin top-8"><LuBookOpen className="h-5 w-5" /></span>
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 id={`skill-${s}`} className="flex flex-wrap items-center gap-2 text-lg font-bold text-foreground">
                  {skill.skill}
                  <span className={`rounded px-2 py-0.5 text-xs font-semibold ${style.className}`}>{style.label}</span>
                </h3>
                {skill.why && <p className="mt-1 text-sm text-muted-foreground">{skill.why}</p>}
              </div>
              <span className="text-sm tabular-nums text-muted-foreground">{doneCount}/{skill.learning_tasks.length}</span>
            </div>
            <ul>
              {skill.learning_tasks.map((task) => {
                const link = resourceLink(task, skill.skill);
                return (
                  <TaskCheck
                    key={task.id}
                    id={task.id}
                    checked={Boolean(project.done[task.id])}
                    onToggle={() => onToggle(task.id)}
                    extra={
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-semibold text-primary hover:bg-primary/10 dark:text-heading"
                      >
                        {link.label}
                        <LuExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
                        <span className="sr-only"> for {task.task} (opens in a new tab)</span>
                      </a>
                    }
                  >
                    {task.task}
                  </TaskCheck>
                );
              })}
            </ul>
          </section>
        );
      })}

      {toLearn.length === 0 && (
        <p className="rounded-2xl bg-success/10 p-4 text-sm font-medium text-success">
          You already have every skill this project needs.
        </p>
      )}

      <div
        aria-live="polite"
        className={`flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between ${
          complete ? "rounded-2xl bg-success/10 p-5" : "border-t border-border pt-6"
        }`}
      >
        {complete ? (
          <>
            <p className="flex items-center gap-2 font-semibold text-success">
              <LuPartyPopper aria-hidden="true" className="h-5 w-5" />
              Skill gap filled! Your project tracker is unlocked.
            </p>
            <button type="button" onClick={onContinue} className={primaryBtn}>
              Start building
              <LuArrowRight aria-hidden="true" className="h-4 w-4" />
            </button>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Finish all learning tasks to unlock the project architecture and {projectWeeks(project)}-week tracker.
            </p>
            <button type="button" onClick={onSkip} className={secondaryBtn}>
              <LuSkipForward aria-hidden="true" className="h-4 w-4" />
              I already know these, skip
            </button>
          </>
        )}
      </div>
    </div>
  );
};

// ------------------------------------------------------------ Stage 2: build

/** The heading and intro every build screen starts with. */
const Screen = ({ icon, title, intro, children }) => (
  <section aria-label={title}>
    <SectionHeading icon={icon}>{title}</SectionHeading>
    {intro && <p className="mb-5 text-sm text-muted-foreground">{intro}</p>}
    {children}
  </section>
);

const Architecture = ({ architecture }) => {
  const stack = Object.entries(STACK_LABELS)
    .map(([key, label]) => [label, (architecture.tech_stack || {})[key] || []])
    .filter(([, items]) => items.length);

  return (
    <Screen icon={LuLayers} title="Project architecture">
      {architecture.overview && <p className="mb-6 max-w-[72ch] leading-relaxed text-foreground">{architecture.overview}</p>}

      {stack.length > 0 && (
        <div className="mb-6">
          <h3 className="mb-3 text-sm font-semibold text-foreground">Tech stack</h3>
          <dl className="screen-stagger border-t border-border">
            {stack.map(([label, items]) => (
              <div key={label} className="grid gap-1 border-b border-border py-2.5 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-center">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="flex flex-wrap gap-1.5">
                  {items.map((item) => (
                    <span key={item} className="rounded-lg border border-border bg-card px-2.5 py-1 text-sm">{item}</span>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {architecture.components.length > 0 && (
        <div className="mb-6">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
            <LuBlocks aria-hidden="true" className="h-4 w-4" /> Components
          </h3>
          <ul className="screen-stagger grid gap-x-10 sm:grid-cols-2">
            {architecture.components.map((c, i) => (
              <li key={`${i}-${c.name}`} className="border-t border-border py-4">
                <p className="font-semibold text-foreground">{c.name}</p>
                {c.responsibility && <p className="mt-1 text-sm text-muted-foreground">{c.responsibility}</p>}
                {c.tech.length > 0 && (
                  <p className="mt-2 flex flex-wrap gap-1.5">
                    {c.tech.map((t) => (
                      <span key={t} className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary dark:text-heading">{t}</span>
                    ))}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Screen>
  );
};

const DataFlow = ({ steps }) => (
  <Screen icon={LuWorkflow} title="How data flows" intro="What happens in your project, from the first input to the final result.">
    <ol className="screen-stagger">
      {steps.map((step, i) => (
        <li key={i} className="relative border-t border-border py-4 last:border-b">
          <span className="in-margin top-4 text-lg leading-7">{i + 1}</span>
          <span className="block max-w-[72ch] leading-7 text-foreground">{step}</span>
        </li>
      ))}
    </ol>
  </Screen>
);

const FolderStructure = ({ tree }) => (
  <Screen icon={LuFolderTree} title="Suggested folder structure" intro="Create these folders first, so every file has a place from day one.">
    <FolderTree tree={tree} />
  </Screen>
);

const Datasets = ({ datasets }) => (
  <Screen icon={LuDatabase} title="Datasets you need" intro="Check the size, licence and labels of each dataset before you choose one.">
    <ul className="screen-stagger grid gap-3 sm:grid-cols-2">
      {datasets.map((d) => (
        <li key={d}>
          <a
            href={`https://www.google.com/search?q=${encodeURIComponent(`${d} dataset`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-full min-h-[72px] items-center gap-3 rounded-2xl border border-border p-4 transition-colors hover:border-primary/50 hover:bg-primary/5"
          >
            <span className="min-w-0 flex-1 break-words font-semibold text-foreground">{d}</span>
            <LuExternalLink aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </li>
      ))}
    </ul>
  </Screen>
);

/** A roadmap task: checkbox, "How to do it" brief and a button to ask the AI mentor. */
/** The task's commit tag with a Copy button, so commits link to it automatically. */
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
      className="inline-flex min-h-[32px] items-center gap-1 rounded-md px-1.5 font-mono text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      {tag}
      {copied ? <LuCheck aria-hidden="true" className="h-3 w-3" /> : <LuCopy aria-hidden="true" className="h-3 w-3" />}
      <span className="sr-only">{copied ? " copied" : " copy tag"}</span>
    </button>
  );
};

const RoadmapTask = ({ task, checked, onToggle, onAsk, chatCount, pushed, onTogglePushed, overdue, tag, evidence }) => {
  const how = task.how || [];
  const changes = task.changes || [];
  const hasBrief = how.length > 0 || changes.length > 0 || Boolean(task.done_when);
  return (
    <li className="border-b border-border pb-3 pt-1 last:border-b-0 sm:pb-1">
      <div className="flex flex-wrap items-center gap-1 sm:flex-nowrap">
        <label htmlFor={task.id} className="flex min-h-[44px] flex-[1_0_100%] sm:flex-1 cursor-pointer items-start gap-3 rounded-lg py-2.5 hover:bg-muted/60">
          <input
            id={task.id}
            type="checkbox"
            checked={checked}
            onChange={onToggle}
            className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-[rgb(var(--c-success))]"
          />
          <span className={`text-sm leading-relaxed ${checked ? "text-muted-foreground line-through decoration-muted-foreground/60" : "text-foreground"}`}>
            {task.text}
            {overdue && (
              <span className="ml-2 inline-flex items-center gap-1 rounded bg-accent/10 px-2 py-0.5 align-middle text-xs font-semibold text-accent">
                <LuClock aria-hidden="true" className="h-3 w-3" /> Overdue
              </span>
            )}
          </span>
        </label>
        <button
          type="button"
          onClick={onTogglePushed}
          aria-pressed={pushed}
          title={pushed ? "Marked as pushed to GitHub - click to undo" : "Mark this task as pushed to your GitHub repo"}
          className={`ml-8 inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-sm font-semibold transition-colors sm:ml-0 ${
            pushed
              ? "border-success/40 bg-success/10 text-success hover:bg-success/15"
              : "border-dashed border-border text-muted-foreground hover:border-primary/50 hover:text-foreground"
          }`}
        >
          <LuGithub aria-hidden="true" className="h-4 w-4" />
          {pushed ? "Pushed" : "Not pushed"}
          {pushed && <LuCircleCheck aria-hidden="true" className="h-3.5 w-3.5" />}
          <span className="sr-only"> to GitHub: {task.text}</span>
        </button>
        {evidence && (
          <a
            href={evidence.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mx-2 inline-flex min-h-[40px] items-center gap-1 self-start whitespace-nowrap rounded-lg px-2 text-xs font-semibold text-success hover:bg-success/10 sm:mx-0 sm:self-center"
          >
            ✓ commit {evidence.sha}<span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
        {tag && <span className="mx-2 self-start sm:mx-0 sm:self-center"><TaskTag tag={tag} /></span>}
        <button
          type="button"
          onClick={onAsk}
          className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-semibold text-primary hover:bg-primary/10 dark:text-heading"
        >
          <LuMessageCircleQuestion aria-hidden="true" className="h-4 w-4" />
          Ask AI
          {chatCount > 0 && (
            <span className="rounded-full bg-primary/10 px-1.5 text-xs tabular-nums">{chatCount}</span>
          )}
          <span className="sr-only"> about: {task.text}</span>
        </button>
      </div>
      {hasBrief && (
        <details className="group mx-2 mb-2 rounded-lg bg-muted/50">
          <summary className="flex min-h-[36px] cursor-pointer list-none items-center gap-2 px-3 text-sm font-semibold text-muted-foreground hover:text-foreground">
            <span className="transition-transform duration-200 group-open:rotate-90">›</span>
            How to do it
          </summary>
          <div className="space-y-3 px-3 pb-3 pt-1 text-sm">
            {how.length > 0 && (
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-foreground">
                  <LuListOrdered aria-hidden="true" className="h-4 w-4 text-primary dark:text-heading" /> Steps
                </p>
                <ol className="list-decimal space-y-1 pl-6 text-foreground">
                  {how.map((step, i) => <li key={i}>{step}</li>)}
                </ol>
              </div>
            )}
            {changes.length > 0 && (
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-foreground">
                  <LuShuffle aria-hidden="true" className="h-4 w-4 text-accent" /> Possible changes
                </p>
                <ul className="list-disc space-y-1 pl-6 text-foreground">
                  {changes.map((c, i) => <li key={i}>{c}</li>)}
                </ul>
              </div>
            )}
            {task.done_when && (
              <p className="flex items-start gap-1.5 text-foreground">
                <LuCircleCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                <span><span className="font-semibold">Done when:</span> {task.done_when}</span>
              </p>
            )}
          </div>
        </details>
      )}
    </li>
  );
};

const STATUS_PILL = {
  ahead: { text: () => "Ahead of plan", className: "bg-success/10 text-success" },
  on_track: { text: () => "On track", className: "bg-success/10 text-success" },
  behind: { text: (s) => `Behind by ${s.behindBy} tasks`, className: "bg-accent/10 text-accent" },
  far_behind: { text: (s) => `Behind by ${s.behindBy} tasks`, className: "bg-destructive/10 text-destructive" },
};

/** "Week X of N", on-track pill and the editable start date. */
const ScheduleBar = ({ project, status, onStartChange }) => {
  const pill = status.overdue
    ? { text: () => "Project period over", className: "bg-muted text-muted-foreground" }
    : STATUS_PILL[status.status];
  const start = (projectStart(project) || "").slice(0, 10);
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <p className="font-semibold text-foreground">
        Week {status.currentWeek} of {status.totalWeeks}
        <span className={`ml-2 rounded px-2 py-0.5 text-xs font-semibold ${pill.className}`}>{pill.text(status)}</span>
      </p>
      <label className="no-print ml-auto flex items-center gap-2 text-muted-foreground">
        Project start date
        <input
          type="date"
          value={start}
          onChange={(e) => e.target.value && onStartChange(new Date(`${e.target.value}T00:00:00`).toISOString())}
          className="h-10 rounded-lg border border-input bg-card px-2 text-sm text-foreground"
        />
      </label>
    </div>
  );
};

/** The red tick a guide leaves in the margin once a phase is finished. */
const MarginTick = () => (
  <svg aria-hidden="true" viewBox="0 0 32 28" className="mt-1 h-7 w-8 fill-none stroke-[rgb(var(--c-margin))]" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 16c3 2 5 5 7 9C15 15 21 8 29 3" />
  </svg>
);

const Roadmap = ({ project, onToggle, onAsk, onTogglePushed, onRepoChange, onProjectChange }) => {
  const [replanOpen, setReplanOpen] = useState(false);
  const closeReplan = useCallback(() => setReplanOpen(false), []);
  const status = scheduleStatus(project);
  const ranges = phaseWeekRanges(project);
  const canUndo = (project.planHistory || []).length > 0;
  const progress = buildProgress(project);
  const complete = progress.percent === 100;
  const pushedAll = pushedProgress(project);
  const notPushedTasks = unpushedDoneTasks(project);
  const notPushed = notPushedTasks.length;
  const pushed = project.pushed || {};

  return (
    <section aria-labelledby="roadmap-title">
      <SectionHeading
        icon={LuListChecks}
        aside={
          <span className="text-sm tabular-nums text-muted-foreground">
            {progress.completed} / {progress.total} tasks done, {pushedAll.completed} pushed
          </span>
        }
      >
        <span id="roadmap-title">{projectWeeks(project)}-week project tracker</span>
      </SectionHeading>
      <ScheduleBar
        project={project}
        status={status}
        onStartChange={(startedAt) => onProjectChange(updateProject(project.id, { startedAt }))}
      />
      <div className="mb-4">
        <ProgressBar percent={progress.percent} label="Project progress" tone={complete ? "success" : "primary"} />
      </div>

      {!complete && (status.status === "behind" || status.status === "far_behind") && (
        <div className="no-print mb-4 flex flex-col gap-3 rounded-2xl border border-accent/30 bg-accent/10 p-4 sm:flex-row sm:items-center">
          <LuTriangleAlert aria-hidden="true" className="h-5 w-5 shrink-0 text-accent" />
          <p className="flex-1 text-sm font-semibold text-foreground">
            You're {status.behindBy} tasks behind. Re-plan the remaining {status.weeksLeft} weeks?
          </p>
          <button type="button" className={primaryBtn} onClick={() => setReplanOpen(true)}>Re-plan now</button>
        </div>
      )}

      <div className="no-print mb-4 flex flex-wrap gap-2">
        {!complete && (
          <button type="button" className={secondaryBtn} onClick={() => setReplanOpen(true)}>
            <LuCalendarSync aria-hidden="true" className="h-4 w-4" /> Re-plan remaining weeks
          </button>
        )}
        {canUndo && (
          <button type="button" className={secondaryBtn} onClick={() => onProjectChange(undoReplan(project.id))}>
            <LuUndo2 aria-hidden="true" className="h-4 w-4" /> Undo re-plan
          </button>
        )}
      </div>
      {replanOpen && (
        <ReplanDialog
          project={project}
          weeksLeft={Math.max(1, status.weeksLeft)}
          onClose={closeReplan}
          onApply={(replan) => {
            onProjectChange(applyReplan(project.id, replan));
            setReplanOpen(false);
          }}
        />
      )}

      <GitHubRepoBox
        repoUrl={project.repoUrl || ""}
        pushed={pushedAll}
        onSave={onRepoChange}
        project={project}
        onProjectChange={onProjectChange}
      />

      {notPushed > 0 && (
        <details className="mb-6 rounded-2xl border border-accent/30 bg-accent/10 p-3 text-sm text-foreground">
          <summary className="flex cursor-pointer items-start gap-2">
            <LuGithub aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
            <span>
              <span className="font-semibold">{notPushed} finished {notPushed === 1 ? "task is" : "tasks are"} not on GitHub yet.</span>{" "}
              Commit and push them{project.repoUrl ? " with their tag" : ""}, or mark them “Pushed”.
            </span>
          </summary>
          <ul className="mt-2 list-disc pl-10">
            {notPushedTasks.map((t) => <li key={t.id}>{t.text}</li>)}
          </ul>
        </details>
      )}

      {complete && (
        <div className="mb-6 flex flex-col gap-3 rounded-2xl bg-success/10 p-4 sm:flex-row sm:items-center">
          <p aria-live="polite" className="flex flex-1 items-center gap-2 font-semibold text-success">
            <LuPartyPopper aria-hidden="true" className="h-5 w-5" />
            Project complete! Time to polish your report and prepare for the viva.
          </p>
          <Link to={`/project/${project.id}/ppt`} className={`no-print ${primaryBtn}`}>
            <LuPresentation aria-hidden="true" className="h-4 w-4" /> Make the PPT
          </Link>
          <Link to={`/project/${project.id}/career`} className={`no-print ${secondaryBtn}`}>
            <LuBriefcase aria-hidden="true" className="h-4 w-4" /> Get resume bullets
          </Link>
        </div>
      )}

      <ol>
        {project.plan.roadmap.map((phase, p) => {
          const done = phase.tasks.filter((t) => project.done[t.id]).length;
          const phasePushed = phase.tasks.filter((t) => pushed[t.id]).length;
          const phaseComplete = done === phase.tasks.length;
          const isCurrent = p === status.currentPhase && !status.overdue;
          const isPast = status.overdue || ranges[p].to < status.currentWeek;
          return (
            <li key={`${p}-${phase.weeks}-${phase.title}`} className="relative border-t-2 border-border pb-8 pt-5">
              <div className="in-margin top-5 !px-0.5 text-[0.6875rem] leading-tight sm:text-sm sm:leading-7">
                {phase.weeks && (
                  <span className={isCurrent ? "rounded bg-primary px-0.5 text-primary-foreground sm:px-1.5" : ""}>Week {phase.weeks}</span>
                )}
                {phaseComplete && <MarginTick />}
              </div>
              <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <h3 className="text-lg font-bold text-heading">{phase.title}</h3>
                {isCurrent && (
                  <span className="rounded bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">This week</span>
                )}
                <span className="text-xs tabular-nums text-muted-foreground">
                  {done}/{phase.tasks.length} done, {phasePushed}/{phase.tasks.length} pushed
                </span>
              </div>
              {phase.goal && <p className="mb-3 text-sm text-muted-foreground">{phase.goal}</p>}
              <ul>
                {phase.tasks.map((task) => (
                  <RoadmapTask
                    key={task.id}
                    task={task}
                    checked={Boolean(project.done[task.id])}
                    onToggle={() => onToggle(task.id)}
                    onAsk={() => onAsk({ id: task.id, task, phase })}
                    chatCount={getChat(project, task.id).filter((m) => m.role === "user").length}
                    pushed={Boolean(pushed[task.id])}
                    onTogglePushed={() => onTogglePushed(task.id)}
                    overdue={isPast && !project.done[task.id]}
                    tag={project.repoUrl ? taskTag(task.id, project) : null}
                    evidence={(project.pushEvidence || {})[task.id]}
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
    </section>
  );
};

/**
 * The tracker screen of a team project. The team page holds the only tracker,
 * so two copies can never disagree.
 */
const TeamTracker = ({ project, onDetach }) => {
  const { session } = useSession();
  const { snapshot, error, code, refresh } = useTeam(session ? project.teamId : null);
  const shared = toProject(snapshot, project);
  const progress = shared && buildProgress(shared);
  const gone = code === "not_found" || code === "removed";

  return (
    <section aria-labelledby="team-tracker-title">
      <SectionHeading icon={LuUsers}><span id="team-tracker-title">Team tracker</span></SectionHeading>
      {gone ? (
        <>
          <p role="alert" className="mb-2 max-w-[72ch] text-foreground">
            {code === "removed"
              ? "You left this team, or an admin removed you, so its tracker is closed for you. Ask a team admin to restore you, or go on by yourself."
              : "This GitHub account cannot open the team. The team was deleted, you left it, or you joined it with another account."}
          </p>
          <p className="mb-4 max-w-[72ch] text-sm text-muted-foreground">
            Keeping it as your own project brings back the tracker here, with the progress last saved in this browser.
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" className={primaryBtn} onClick={onDetach}>Keep as my own project</button>
            {session && <LoggedInAs session={session} />}
          </div>
        </>
      ) : (
        <>
          <p className="mb-4 max-w-[72ch] text-muted-foreground">
            You work on this with a team, so everyone ticks tasks in one shared tracker. Your learning tasks, chats and
            reports stay here.
          </p>
          {progress && (
            <div className="mb-4 max-w-xl">
              <p className="mb-2 text-sm tabular-nums text-foreground">{progress.completed} of {progress.total} tasks done</p>
              <ProgressBar percent={progress.percent} label="Team progress" tone={progress.percent === 100 ? "success" : "primary"} />
            </div>
          )}
          {error && (
            <p role="alert" className="mb-4 text-sm font-medium text-destructive">
              {error}{" "}
              <button type="button" className="min-h-[44px] px-1 underline underline-offset-4" onClick={refresh}>Try again</button>
            </p>
          )}
          <Link to={`/team/${project.teamId}`} className={primaryBtn}>Open team tracker</Link>
        </>
      )}
    </section>
  );
};

// ------------------------------------------------------------ page

const StageTab = ({ stage, onSelect, value, number, label, progress, locked }) => {
  const active = stage === value;
  return (
    <button
      type="button"
      onClick={() => !locked && onSelect(value)}
      aria-pressed={active}
      aria-disabled={locked || undefined}
      className={`flex min-h-[64px] flex-1 items-center gap-3 rounded-2xl border p-3 text-left transition-colors duration-150 ${
        active
          ? "border-primary bg-primary/10"
          : locked
          ? "cursor-not-allowed border-border bg-muted/50 opacity-70"
          : "border-border bg-card hover:border-primary/50"
      }`}
    >
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg font-display text-lg font-bold ${active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
        {locked ? <LuLock aria-hidden="true" className="h-4 w-4" /> : number}
      </span>
      <span className="min-w-0">
        <span className="block font-semibold text-foreground">{label}</span>
        <span className="block text-xs text-muted-foreground">
          {locked ? "Unlocks after learning" : `${progress.completed}/${progress.total} done`}
        </span>
      </span>
    </button>
  );
};


/** ?focus=<taskId> (from viva "things to revise"): open the right stage and scroll to the task. */
const useFocusTask = (project, setProject) => {
  const [params] = useSearchParams();
  const focus = params.get("focus");
  useEffect(() => {
    if (!focus || !project) return;
    const stage = focus.startsWith("l-") ? "learn" : "build";
    if (stage === "build" && !isBuildUnlocked(project)) return;
    setProject(updateProject(project.id, stage === "build" ? { stage, buildStep: "tracker" } : { stage }));
    const t = setTimeout(() => {
      const el = document.getElementById(focus);
      if (el) {
        if (el.scrollIntoView) el.scrollIntoView({ block: "center" });
        el.focus();
      }
    }, 0);
    return () => clearTimeout(t);
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
};

const ProjectPage = () => {
  const { id } = useParams();
  const [project, setProject] = useState(() => getProject(id));
  const [params] = useSearchParams();
  const [chatThread, setChatThread] = useState(null); // null = chat closed
  const closeChat = useCallback(() => setChatThread(null), []);
  useFocusTask(project, setProject);

  if (!project) {
    return (
      <div className="max-w-xl">
        <h1 className="mb-2 text-2xl font-bold text-heading">Project not found</h1>
        <p className="mb-6 text-muted-foreground">It may have been deleted, or it was saved in another browser.</p>
        <Link to="/projects" className={primaryBtn}>See my projects</Link>
      </div>
    );
  }

  const inTeam = Boolean(project.teamId) && isTeamEnabled();
  const focus = params.get("focus") || "";
  if (inTeam && focus.startsWith("r-")) {
    return <Navigate to={`/team/${project.teamId}?focus=${encodeURIComponent(focus)}`} replace />;
  }

  const unlocked = isBuildUnlocked(project);
  const stage = project.stage === "build" && unlocked ? "build" : "learn";
  const learn = learningProgress(project);
  const build = buildProgress(project);

  const handleToggle = (taskId) => setProject(toggleTask(project.id, taskId));
  const goTo = (next) => {
    setProject(updateProject(project.id, { stage: next }));
    window.scrollTo({ top: 0 });
  };
  const handleSkipLearning = () => {
    setProject(skipLearning(project.id));
    window.scrollTo({ top: 0 });
  };

  const research = (
    <div className="space-y-4">
      <details className="group rounded-3xl border border-border bg-card p-5" open={Boolean(project.novelty) || undefined}>
        <summary className="flex min-h-[32px] cursor-pointer list-none items-center gap-2 font-semibold text-foreground">
          <LuSearch aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
          Novelty check and literature survey
          <span className="ml-auto text-muted-foreground transition-transform duration-200 group-open:rotate-90">›</span>
        </summary>
        <div className="mt-4">
          <NoveltyPanel
            title={project.title}
            ideaMarkdown={project.ideaMarkdown}
            language={project.language || "english"}
            saved={project.novelty}
            onSaved={(novelty) => setProject(updateProject(project.id, { novelty }))}
            onAskMentor={(question) => setChatThread({ id: "project", initialInput: question })}
          />
        </div>
      </details>
      <details className="group rounded-3xl border border-border bg-card p-5">
        <summary className="flex min-h-[32px] cursor-pointer list-none items-center gap-2 font-semibold text-foreground">
          <LuBookOpen aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
          Original project idea
          <span className="ml-auto text-muted-foreground transition-transform duration-200 group-open:rotate-90">›</span>
        </summary>
        <div className="markdown-body mt-4" dangerouslySetInnerHTML={{ __html: renderMarkdown(project.ideaMarkdown) }} />
      </details>
    </div>
  );

  const { architecture } = project.plan;
  const screens = [
    { id: "architecture", label: "Architecture", icon: LuLayers, content: <Architecture architecture={architecture} /> },
    architecture.data_flow.length > 0 && {
      id: "flow", label: "Data flow", icon: LuWorkflow, content: <DataFlow steps={architecture.data_flow} />,
    },
    architecture.folder_structure && {
      id: "folders", label: "Folders", icon: LuFolderTree, content: <FolderStructure tree={architecture.folder_structure} />,
    },
    architecture.datasets.length > 0 && {
      id: "datasets", label: "Datasets", icon: LuDatabase, content: <Datasets datasets={architecture.datasets} />,
    },
    {
      id: "diagrams", label: "Diagrams", icon: LuNetwork, content: (
        <Screen icon={LuNetwork} title="Diagrams for your report" intro="Built from your plan, ready for Word and slides.">
          <Suspense fallback={<p aria-live="polite" className="text-sm text-muted-foreground">Loading diagrams…</p>}>
            <DiagramsPanel project={project} onProjectChange={(updated) => updated && setProject(updated)} />
          </Suspense>
        </Screen>
      ),
    },
    { id: "research", label: "Research", icon: LuSearch, content: research },
    {
      id: "tracker", label: "Tracker", icon: LuListChecks, content: inTeam ? (
        <TeamTracker project={project} onDetach={() => setProject(detachTeam(project.id))} />
      ) : (
        <Roadmap
          project={project}
          onToggle={handleToggle}
          onAsk={setChatThread}
          onTogglePushed={(taskId) => setProject(togglePushed(project.id, taskId))}
          onRepoChange={(repoUrl) => setProject(setRepoUrl(project.id, repoUrl))}
          onProjectChange={(updated) => updated && setProject(updated)}
        />
      ),
    },
  ].filter(Boolean);
  // Reopen the last screen; projects already in progress start at the tracker.
  const buildStep = project.buildStep || (build.completed > 0 ? "tracker" : "architecture");
  const showScreen = (next) => setProject(updateProject(project.id, { buildStep: next }));

  return (
    // Room below for the floating "Ask AI mentor" button.
    <div className="pb-10">
      <div className="mb-6">
        <Link
          to={project.sourceResultId ? `/result?id=${project.sourceResultId}` : "/projects"}
          className="mb-2 inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground"
        >
          <LuArrowLeft aria-hidden="true" className="h-4 w-4" />
          {project.sourceResultId ? "Back to ideas" : "My projects"}
        </Link>
        <h1 className="text-balance text-3xl font-bold text-heading sm:text-4xl">{project.title}</h1>
        {stage === "learn" && project.plan.summary && <p className="mt-3 max-w-[72ch] text-muted-foreground">{project.plan.summary}</p>}
        <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
          <LuClock aria-hidden="true" className="h-4 w-4" />
          Planned for {projectWeeks(project)} weeks
        </p>
        <nav aria-label="Project tools" className="no-print mt-4 flex flex-wrap gap-2">
          <Link to={`/project/${project.id}/viva`} className={secondaryBtn}>
            <LuGraduationCap aria-hidden="true" className="h-4 w-4" /> Practice viva
          </Link>
          <Link to={`/project/${project.id}/report`} className={secondaryBtn}>
            <LuNotebookPen aria-hidden="true" className="h-4 w-4" /> Weekly report
          </Link>
          <Link to={`/project/${project.id}/career`} className={secondaryBtn}>
            <LuBriefcase aria-hidden="true" className="h-4 w-4" /> Project to job
          </Link>
          {build.percent === 100 && (
            <Link to={`/project/${project.id}/ppt`} className={secondaryBtn}>
              <LuPresentation aria-hidden="true" className="h-4 w-4" /> Make the PPT
            </Link>
          )}
          {inTeam ? (
            <Link to={`/team/${project.teamId}`} className={secondaryBtn}>
              <LuUsers aria-hidden="true" className="h-4 w-4" /> Open team tracker
            </Link>
          ) : (
            <ShareWithTeam project={project} />
          )}
        </nav>
      </div>

      <div className="mb-8 flex flex-col gap-3 sm:flex-row" role="group" aria-label="Project stages">
        <StageTab stage={stage} onSelect={goTo} value="learn" number={1} label="Fill your skill gap" progress={learn} />
        <StageTab stage={stage} onSelect={goTo} value="build" number={2} label="Build the project" progress={build} locked={!unlocked} />
      </div>

      {stage === "learn" ? (
        <div className="space-y-6">
          <LearnStage project={project} onToggle={handleToggle} onContinue={() => goTo("build")} onSkip={handleSkipLearning} />
          {research}
        </div>
      ) : (
        <ScreenDeck label="Project screens" steps={screens} currentId={buildStep} onChange={showScreen} />
      )}

      {!chatThread && (
        <button
          type="button"
          onClick={() => setChatThread({ id: "project" })}
          className="fixed bottom-5 right-5 z-40 inline-flex min-h-[52px] items-center gap-2 rounded-3xl bg-primary px-5 font-semibold text-primary-foreground shadow-lg ring-2 ring-background hover:bg-primary-hover"
        >
          <LuBot aria-hidden="true" className="h-5 w-5" />
          Ask AI mentor
        </button>
      )}
      {chatThread && (
        <ChatPanel
          key={`${chatThread.id}:${chatThread.initialInput || ""}`}
          project={project}
          thread={chatThread}
          onClose={closeChat}
          onProjectChange={(updated) => updated && setProject(updated)}
        />
      )}
    </div>
  );
};

export default ProjectPage;
