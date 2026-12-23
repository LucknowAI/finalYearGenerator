import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { LuArrowLeft, LuBriefcase, LuClipboardCopy, LuGithub, LuSparkles } from "react-icons/lu";
import ApiKeyForm from "../components/common/ApiKeyForm";
import { buildCareerPayload, completedTasks, isCareerKitStale, MIN_QUESTIONS, toCareerKit } from "../services/career";
import { requestCareerKit } from "../services/generate";
import { buildProgress, getProject, updateProject } from "../services/projects";
import { getApiKey } from "../services/session";
import { primaryBtn, secondaryBtn } from "./ResultPage";

/** The completed tasks a line comes from, with the commit when there is one. */
const Sources = ({ taskIds, tasks, evidence }) => {
  const used = tasks.filter((t) => taskIds.includes(t.id));
  if (used.length === 0) return null;
  return (
    <p className="mt-1 text-xs text-muted-foreground">
      From:{" "}
      {used.map((t, i) => (
        <span key={t.id}>
          {i > 0 && "; "}
          {t.text}
          {evidence[t.id] && (
            <a href={evidence[t.id].url} target="_blank" rel="noopener noreferrer" className="ml-1 inline-flex items-center gap-1 underline">
              <LuGithub aria-hidden="true" className="h-3 w-3" /> commit {evidence[t.id].sha}
            </a>
          )}
        </span>
      ))}
    </p>
  );
};

const Section = ({ id, title, onCopy, children }) => (
  <section aria-labelledby={id} className="rounded-3xl border border-border bg-card p-5 shadow-card sm:p-6">
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <h2 id={id} className="flex-1 text-lg font-bold text-heading">{title}</h2>
      <button type="button" className={secondaryBtn} onClick={onCopy} aria-label={`Copy ${title}`}>
        <LuClipboardCopy aria-hidden="true" className="h-4 w-4" /> Copy
      </button>
    </div>
    {children}
  </section>
);

const CareerPage = () => {
  const { id } = useParams();
  const [project, setProject] = useState(() => getProject(id));
  const [askKey, setAskKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  if (!project) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="mb-2 text-2xl font-bold text-heading">Project not found</h1>
        <p className="mb-6 text-muted-foreground">It may have been deleted, or it was saved in another browser.</p>
        <Link to="/projects" className={primaryBtn}>See my projects</Link>
      </div>
    );
  }

  const tasks = completedTasks(project);
  const progress = buildProgress(project);
  const finished = progress.percent === 100;
  const kit = project.careerKit;
  const evidence = project.pushEvidence || {};

  const generate = async () => {
    if (!getApiKey()) {
      setAskKey(true);
      return;
    }
    setAskKey(false);
    setBusy(true);
    setError("");
    setStatus("");
    const result = await requestCareerKit(buildCareerPayload(project, tasks, finished, getApiKey()));
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const updated = updateProject(project.id, { careerKit: toCareerKit(result.kit, tasks, project.repoUrl) });
    if (updated) setProject(updated);
    else setError("This project was deleted, so the result could not be saved.");
  };

  const copy = async (label, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(`${label} copied`);
    } catch {
      setStatus("Could not copy. Select the text and copy it yourself.");
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Link to={`/project/${project.id}`} className="mb-6 inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-primary dark:text-heading">
        <LuArrowLeft aria-hidden="true" className="h-4 w-4" /> Back to project
      </Link>
      <h1 className="mb-2 flex items-center gap-2 text-2xl font-bold text-heading">
        <LuBriefcase aria-hidden="true" className="h-7 w-7" /> Project to job
      </h1>
      <p className="mb-5 text-muted-foreground">
        Resume bullets, a LinkedIn post and interview questions, made only from the tasks you completed.
      </p>

      {tasks.length === 0 ? (
        <p className="rounded-2xl border border-border bg-card p-4">
          No build tasks are completed yet. Tick the tasks you finish in the project tracker, then come back here.
        </p>
      ) : (
        <>
          <p className="mb-4 text-sm text-foreground">
            <span className="font-semibold">{progress.completed} of {progress.total} build tasks completed.</span>{" "}
            {!finished && "The project is not finished, so the post will say it is still in progress."}
          </p>
          <button type="button" className={kit ? secondaryBtn : primaryBtn} onClick={generate} disabled={busy}>
            <LuSparkles aria-hidden="true" className="h-4 w-4" /> {busy ? "Writing…" : kit ? "Generate again" : "Generate"}
          </button>
          <p className="mt-2 text-xs text-muted-foreground">
            Sends only the project title and your completed tasks to the AI.{kit && " Generating again replaces the saved version."}
          </p>
        </>
      )}

      {askKey && (
        <ApiKeyForm id="career-key" label="Enter your API key to continue" className="mt-4" onSaved={generate} buttonText="Generate" />
      )}
      {error && <p role="alert" className="mt-4 text-sm font-medium text-destructive">{error}</p>}
      <p aria-live="polite" className="mb-4 mt-2 min-h-[1.25rem] text-sm font-semibold text-success">{status}</p>

      {kit && (
        <div className="space-y-5">
          {isCareerKitStale(kit, tasks) && (
            <p className="rounded-2xl border border-accent/30 bg-accent/10 p-4 text-sm font-semibold text-foreground">
              Your completed tasks have changed since this was written. Generate again before you use it.
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            Check every line before you use it. Add real results, such as accuracy or number of users, yourself.
          </p>

          <Section id="career-resume" title="Resume bullets" onCopy={() => copy("Resume bullets", kit.bullets.map((b) => `• ${b.text}`).join("\n"))}>
            <ul className="list-disc space-y-3 pl-5">
              {kit.bullets.map((b, i) => (
                <li key={i}>
                  {b.text}
                  <Sources taskIds={b.taskIds} tasks={tasks} evidence={evidence} />
                </li>
              ))}
            </ul>
          </Section>

          <Section id="career-post" title="LinkedIn post" onCopy={() => copy("LinkedIn post", kit.post)}>
            <p className="whitespace-pre-wrap break-words">{kit.post}</p>
          </Section>

          <Section
            id="career-questions"
            title="Interview questions"
            onCopy={() => copy("Interview questions", kit.questions.map((q, i) => [`${i + 1}. ${q.question}`, ...q.points.map((p) => `   - ${p}`)].join("\n")).join("\n\n"))}
          >
            <p className="mb-4 text-sm text-muted-foreground">
              {kit.questions.length} questions.{kit.questions.length < MIN_QUESTIONS && ` Generate again to get at least ${MIN_QUESTIONS}.`}
            </p>
            <ol className="list-decimal space-y-4 pl-5">
              {kit.questions.map((q, i) => (
                <li key={i}>
                  <p className="font-semibold">{q.question}</p>
                  {q.points.length > 0 && (
                    <details className="mt-1 text-sm">
                      <summary className="cursor-pointer text-muted-foreground">What a good answer covers</summary>
                      <ul className="mt-1 list-disc pl-5">{q.points.map((p, j) => <li key={j}>{p}</li>)}</ul>
                    </details>
                  )}
                  <Sources taskIds={q.taskIds} tasks={tasks} evidence={evidence} />
                </li>
              ))}
            </ol>
          </Section>
        </div>
      )}
    </div>
  );
};

export default CareerPage;
