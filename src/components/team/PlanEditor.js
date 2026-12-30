import React, { useCallback, useEffect, useRef, useState } from "react";
import { LuCalendarSync, LuListChecks } from "react-icons/lu";
import ReplanDialog from "../project/ReplanDialog";
import { buildProgress, mergeReplan, newTaskId } from "../../services/projects";
import { scheduleStatus } from "../../services/schedule";
import { savePlan } from "../../services/team";
import { primaryBtn, secondaryBtn } from "../../pages/ResultPage";
import { ConfirmButton, Outcome, quietBtn, Section, useAction } from "./shared";

const MAX_TASK_TEXT = 240; // same as project backups

/**
 * Tasks can be ticked, unticked or added while the re-plan is on screen. One that
 * is finished now stays where it was done. One that is open now, and that the
 * re-plan neither has nor dropped, goes at its end.
 */
const fitReplan = (replan, project) => {
  const { done, plan } = project;
  const known = new Set([...replan.phases.flatMap((ph) => ph.tasks.map((t) => t.keep_id)), ...(replan.dropped || []).map((d) => d.id)]);
  const phases = replan.phases
    .map((ph) => ({ ...ph, tasks: ph.tasks.filter((t) => !(t.keep_id && done[t.keep_id])) }))
    .filter((ph) => ph.tasks.length > 0);
  const missed = plan.roadmap.flatMap((ph) => ph.tasks)
    .filter((t) => !done[t.id] && !known.has(t.id))
    .map(({ id, ...task }) => ({ ...task, keep_id: id }));
  if (missed.length) {
    const last = phases.pop() || { title: "Remaining tasks", tasks: [] };
    phases.push({ ...last, tasks: [...last.tasks, ...missed] });
  }
  return { ...replan, phases };
};

const TaskForm = ({ label, initial = "", onSave, onCancel, busy, error }) => {
  const [text, setText] = useState(initial);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSave(text.trim());
      }}
      className="py-2"
    >
      <label className="block text-sm font-semibold text-foreground">
        <span className="mb-1.5 block">{label}</span>
        <textarea
          autoFocus // eslint-disable-line jsx-a11y/no-autofocus
          value={text}
          maxLength={MAX_TASK_TEXT}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && onCancel()}
          className="block min-h-[72px] w-full rounded-xl border border-input bg-card px-3 py-2 text-sm font-normal focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
        />
      </label>
      <Outcome error={error} className="mt-2" />
      <div className="mt-2 flex gap-2">
        <button type="submit" className={primaryBtn} disabled={!text.trim() || busy}>{busy ? "Saving…" : "Save task"}</button>
        <button type="button" className={secondaryBtn} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
};

/** Add, edit and delete tasks, or re-plan what is left. */
const PlanEditor = ({ snapshot, project, run }) => {
  const { team } = snapshot;
  const { roadmap } = project.plan;
  const { act, busy, resultOf, clear, boxRef } = useAction(run);
  // What is open: { taskId } or { phase } for a new task, or { replan: true }. Its
  // version is the plan it was opened on, so a change by someone else is noticed.
  const [open, setOpen] = useState(null);
  const opener = useRef(""); // the button that opened the form, which the form replaces
  const close = useCallback(() => setOpen(null), []);
  const openForm = (what, from) => {
    clear(); // an old error is not about this form
    opener.current = from;
    setOpen({ ...what, version: team.plan_version });
  };
  // Something else may have been opened while this was being saved.
  const finish = (what) => setOpen((now) => (now === what ? null : now));
  const cancel = () => {
    clear();
    close();
  };
  useEffect(() => {
    if (open || !opener.current) return;
    const button = [...boxRef.current.querySelectorAll("[data-opener]")].find((b) => b.dataset.opener === opener.current);
    opener.current = "";
    const at = document.activeElement;
    if (button && (at === document.body || at === boxRef.current)) button.focus();
  }, [open, boxRef]);
  const status = scheduleStatus(project);
  const complete = buildProgress(project).percent === 100;

  const save = async (key, newRoadmap, doneText, version = team.plan_version) => {
    const kept = new Set(newRoadmap.flatMap((ph) => ph.tasks.map((t) => t.id)));
    const droppedFinished = roadmap.flatMap((ph) => ph.tasks.map((t) => t.id)).filter((id) => project.done[id] && !kept.has(id));
    const result = await act(key, () => savePlan(team.id, { ...project.plan, roadmap: newRoadmap }, version, droppedFinished), doneText);
    // Keep what was typed. Saving again is then on top of the plan now shown.
    if (!result.ok && result.code === "stale_plan") setOpen((old) => old && { ...old, version: undefined });
    return result;
  };
  const inPhase = (index, change) => roadmap.map((ph, i) => (i === index ? { ...ph, tasks: change(ph.tasks) } : ph));

  const add = async (index, text) => {
    const result = await save(`phase:${index}:form`, inPhase(index, (tasks) => [...tasks, { id: newTaskId(project), text }]), "Task added.", open.version);
    if (result.ok) finish(open);
  };
  const edit = async (index, id, text) => {
    const result = await save(`phase:${index}:form`, inPhase(index, (tasks) => tasks.map((t) => (t.id === id ? { ...t, text } : t))), "Task saved.", open.version);
    if (result.ok) finish(open);
  };
  // The dialog stays open until this has worked: the new plan exists only there.
  const applyReplan = async (replan) => {
    const result = await save("replan", mergeReplan(project, fitReplan(replan, project)), "New plan saved.", open.version);
    if (result.ok) finish(open);
    return result;
  };

  const taskCount = roadmap.reduce((n, ph) => n + ph.tasks.length, 0);
  return (
    <Section
      icon={LuListChecks}
      title="Plan"
      intro={project.repoUrl
        ? "Task tags like #T3-2 follow a task's place in the plan. After you delete a task or re-plan, copy the new tags for new commits. Commits already linked stay linked."
        : ""}
    >
      <div ref={boxRef} tabIndex={-1} className="outline-none">
        {!complete && (
          <button type="button" className={secondaryBtn} onClick={() => openForm({ replan: true }, "")}>
            <LuCalendarSync aria-hidden="true" className="h-4 w-4" /> Re-plan remaining weeks
          </button>
        )}
        {!(open && open.replan) && <Outcome {...resultOf("replan")} />}
        {open && open.replan && (
          <ReplanDialog project={project} weeksLeft={Math.max(1, status.weeksLeft)} onClose={close} onApply={applyReplan} />
        )}
        <ol className="mt-4">
          {roadmap.map((phase, p) => {
            const result = resultOf(`phase:${p}:`);
            const editing = open && (open.phase === p || phase.tasks.some((t) => t.id === open.taskId));
            return (
              <li key={`${p}-${phase.title}`} className="relative border-t border-border pb-3 pt-4">
                {phase.weeks && <span className="in-margin top-4 !px-0.5 text-[0.6875rem] leading-tight sm:text-sm sm:leading-7">Week {phase.weeks}</span>}
                <h3 className="text-lg font-bold text-heading">{phase.title}</h3>
                <ul>
                  {phase.tasks.map((task) => (
                    <li key={task.id} className="border-b border-border last:border-b-0">
                      {open && open.taskId === task.id ? (
                        <TaskForm label="Edit task" initial={task.text} busy={Boolean(busy)} error={result.error} onCancel={cancel} onSave={(text) => edit(p, task.id, text)} />
                      ) : (
                        <div className="flex flex-wrap items-center gap-x-1">
                          <p className="min-w-0 flex-1 basis-60 break-words py-2 text-sm text-foreground">
                            {task.text}{project.done[task.id] && <span className="text-success"> (finished)</span>}
                          </p>
                          <button type="button" className={quietBtn} data-opener={task.id} onClick={() => openForm({ taskId: task.id }, task.id)}>
                            Edit<span className="sr-only"> {task.text}</span>
                          </button>
                          {taskCount > 1 && (
                            <ConfirmButton
                              label="Delete" confirmLabel="Delete task?" about={task.text} className={quietBtn}
                              disabled={Boolean(busy) && busy !== `phase:${p}:${task.id}`}
                              onConfirm={() => save(`phase:${p}:${task.id}`, inPhase(p, (tasks) => tasks.filter((t) => t.id !== task.id)), "Task deleted.")}
                            />
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                {open && open.phase === p ? (
                  <TaskForm label="New task" busy={Boolean(busy)} error={result.error} onCancel={cancel} onSave={(text) => add(p, text)} />
                ) : (
                  <button type="button" className={`${quietBtn} -ml-3`} data-opener={`phase ${p}`} onClick={() => openForm({ phase: p }, `phase ${p}`)}>
                    Add a task<span className="sr-only"> to {phase.title}</span>
                  </button>
                )}
                {!editing && <Outcome {...result} className="mt-1" />}
              </li>
            );
          })}
        </ol>
      </div>
    </Section>
  );
};

export default PlanEditor;
