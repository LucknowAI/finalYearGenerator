import React, { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { LuArrowLeft, LuDownload, LuPresentation, LuTrash2 } from "react-icons/lu";
import { labelClass } from "../components/form/Field";
import { inputClass, quietBtn } from "../components/team/shared";
import { buildDeck, downloadDeck, starterAnswers } from "../services/presentation";
import { buildProgress, getProject, PRESENTATION_LIMITS, REPORT_INFO_KEYS, updateProject } from "../services/projects";
import { loadShots, MAX_SHOTS, readShot, saveShots } from "../services/screenshots";
import { INFO_LABELS } from "./ReportPage";
import { primaryBtn, secondaryBtn } from "./ResultPage";

const STEPS = ["Title slide", "Your project", "Results"];
const areaClass =
  "block w-full rounded-xl border border-input bg-card px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25";
// the title first, then the fields in the order they appear on the slide
const TITLE_FIELDS = ["projectTitle", ...REPORT_INFO_KEYS.filter((key) => key !== "projectTitle")];

const STORY = [
  { key: "why", label: "Why did you choose this project?", hint: "The real problem you saw. One point per line." },
  { key: "users", label: "Who will use it?", rows: 2 },
  { key: "gap", label: "What is missing in the way people do this now?" },
  { key: "novelty", label: "What is new or different in yours?" },
  { key: "features", label: "Modules you built", hint: "One per line. Filled from your plan: change it to match what you built.", rows: 6 },
];
const RESULTS = [
  { key: "testing", label: "How did you test it?", hint: "2 or 3 test cases, one per line, with what happened." },
  { key: "results", label: "Numbers you measured", hint: "Accuracy, speed or number of users. Leave blank if you measured none.", rows: 2 },
  { key: "challenge", label: "What was the biggest challenge, and how did you solve it?" },
  { key: "limitations", label: "What can it not do yet?" },
  { key: "future", label: "What would you add next?" },
  { key: "team", label: "Who did what?", hint: "One person per line.", teamOnly: true },
];

const Question = ({ question, value, onChange }) => {
  const id = `ppt-${question.key}`;
  return (
    <div>
      <label htmlFor={id} className={labelClass}>{question.label}</label>
      {question.hint && <p id={`${id}-hint`} className="mb-1.5 text-xs text-muted-foreground">{question.hint}</p>}
      <textarea
        id={id} rows={question.rows || 3} maxLength={PRESENTATION_LIMITS[question.key]} value={value}
        aria-describedby={question.hint ? `${id}-hint` : undefined}
        onChange={(e) => onChange(question.key, e.target.value)} className={areaClass}
      />
    </div>
  );
};

/**
 * The project's saved screenshots (null while loading) and a setter that takes `old => new`.
 * It resolves to false when the browser could not save; they are still on the page then.
 */
const useShots = (projectId) => {
  const [shots, setShots] = useState(null);
  const latest = useRef(null);
  useEffect(() => {
    let current = true;
    loadShots(projectId).then((saved) => {
      if (!current) return;
      latest.current = saved;
      setShots(saved);
    });
    return () => { current = false; };
  }, [projectId]);
  const change = (update) => {
    latest.current = update(latest.current);
    setShots(latest.current);
    return saveShots(projectId, latest.current);
  };
  return [shots, change];
};

/** Up to MAX_SHOTS pictures, each with the line that becomes its slide title. */
const Screenshots = ({ shots, onChange }) => {
  const [problem, setProblem] = useState("");
  const [reading, setReading] = useState(false);

  const save = async (update) => {
    if (!(await onChange(update))) {
      setProblem("This browser could not save the screenshots. Download the PPT before you leave this page.");
    }
  };

  const list = shots || [];
  const add = async (files) => {
    setReading(true);
    setProblem("");
    const added = [];
    const failed = [];
    for (const file of files) {
      try {
        added.push(await readShot(file));
      } catch {
        failed.push(file.name);
      }
    }
    if (failed.length) setProblem(`Could not open ${failed.join(", ")}. Use a PNG or JPG picture.`);
    else if (list.length + added.length > MAX_SHOTS) setProblem(`Only ${MAX_SHOTS} screenshots fit. The rest were left out.`);
    // added to what is there now: a caption may have been typed while the pictures were read
    await save((now) => [...now, ...added].slice(0, MAX_SHOTS));
    setReading(false);
  };

  return (
    <fieldset>
      <legend className={labelClass}>Screenshots of your project</legend>
      <p id="ppt-shots-hint" className="mb-2 text-xs text-muted-foreground">
        Up to {MAX_SHOTS}. Each gets its own slide, with your line as the heading.
      </p>
      {list.length > 0 && (
        <ul className="mb-3 grid gap-4 sm:grid-cols-2">
          {list.map((shot, i) => (
            <li key={i}>
              <img src={shot.src} alt={shot.caption || `Screenshot ${i + 1}`} className="aspect-video w-full rounded-lg border border-border bg-muted object-contain" />
              <label className="mt-2 block text-xs font-semibold text-foreground">
                What screenshot {i + 1} shows
                <input
                  className={`${inputClass} mt-1`} maxLength={80} value={shot.caption}
                  onChange={(e) => save((now) => now.map((s, j) => (j === i ? { ...s, caption: e.target.value } : s)))}
                />
              </label>
              <button type="button" className={quietBtn} onClick={() => save((now) => now.filter((_, j) => j !== i))}>
                <LuTrash2 aria-hidden="true" className="h-4 w-4" /> Remove screenshot {i + 1}
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        type="file" accept="image/*" multiple aria-label="Add screenshots" aria-describedby="ppt-shots-hint"
        disabled={!shots || reading || list.length >= MAX_SHOTS}
        onChange={(e) => {
          const files = Array.from(e.target.files);
          e.target.value = "";
          add(files);
        }}
        className="block w-full text-sm text-muted-foreground file:mr-3 file:min-h-[44px] file:cursor-pointer file:rounded-xl file:border file:border-solid file:border-border file:bg-card file:px-4 file:text-sm file:font-semibold file:text-foreground disabled:opacity-60"
      />
      {problem && <p role="alert" className="mt-2 text-sm font-medium text-destructive">{problem}</p>}
    </fieldset>
  );
};

const Form = ({ project }) => {
  const [step, setStep] = useState(0);
  const [info, setInfo] = useState(() => ({ projectTitle: project.title, ...project.reportInfo }));
  const [answers, setAnswers] = useState(() => ({ ...starterAnswers(project), ...project.presentation }));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [shots, changeShots] = useShots(project.id);
  const top = useRef(null);

  const setAnswer = (key, value) => {
    const next = { ...answers, [key]: value };
    setAnswers(next);
    updateProject(project.id, { presentation: next });
  };
  // the same names the weekly report uses, so they are typed only once
  const setInfoField = (key, value) => {
    const next = { ...info, [key]: value };
    setInfo(next);
    updateProject(project.id, { reportInfo: next });
  };
  const go = (next) => {
    setStep(next);
    if (top.current && top.current.scrollIntoView) top.current.scrollIntoView({ block: "start" });
  };

  const download = async () => {
    setBusy(true);
    setStatus("");
    setError("");
    try {
      await downloadDeck(buildDeck(project, answers, info, shots || []));
      setStatus("PPT downloaded. Open it in PowerPoint to change anything.");
    } catch {
      setError("The PPT could not be made. Reload the page and try again.");
    }
    setBusy(false);
  };

  const questions = (list) =>
    list
      .filter((q) => !q.teamOnly || project.teamId)
      .map((q) => <Question key={q.key} question={q} value={answers[q.key] || ""} onChange={setAnswer} />);
  // screenshots have their own slides; the outline names the rest
  const outline = step === 2 ? buildDeck(project, answers, info).slides.map((s) => s.title) : [];

  return (
    <>
      <div ref={top} role="group" aria-label="Steps" className="mb-6 flex scroll-mt-20 flex-wrap gap-x-6 border-b border-border">
        {STEPS.map((name, i) => (
          <button
            key={name} type="button" onClick={() => go(i)} aria-current={step === i ? "step" : undefined}
            className={`-mb-px min-h-[48px] border-b-[3px] text-sm font-semibold transition-colors duration-150 ${
              step === i
                ? "border-primary text-heading dark:border-heading"
                : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
            }`}
          >
            {i + 1}. {name}
          </button>
        ))}
      </div>

      {step === 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {TITLE_FIELDS.map((key) => (
            <label key={key} className="text-sm font-semibold text-foreground">
              {INFO_LABELS[key]}
              <input className={`${inputClass} mt-1.5 font-normal`} value={info[key] || ""} maxLength={200} onChange={(e) => setInfoField(key, e.target.value)} />
            </label>
          ))}
          <label className="text-sm font-semibold text-foreground">
            Session
            <input
              className={`${inputClass} mt-1.5 font-normal`} value={answers.session || ""} maxLength={PRESENTATION_LIMITS.session}
              placeholder="2026-27" onChange={(e) => setAnswer("session", e.target.value)}
            />
          </label>
        </div>
      )}
      {step === 1 && (
        <div className="space-y-5">
          {questions(STORY)}
          <Screenshots shots={shots} onChange={changeShots} />
        </div>
      )}
      {step === 2 && (
        <div className="space-y-5">
          {questions(RESULTS)}
          <section aria-labelledby="ppt-outline" className="rounded-2xl border border-border bg-card p-4">
            <h2 id="ppt-outline" className="mb-2 font-semibold text-foreground">What goes in your PPT</h2>
            <p className="text-sm text-muted-foreground">
              {["Title", ...outline.filter((title) => !title.endsWith("(continued)")), "Thank you"].join(", ")}
              . Your screenshots get a slide each. A question left blank adds no slide.
            </p>
          </section>
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-2">
        {step > 0 && <button type="button" className={secondaryBtn} onClick={() => go(step - 1)}>Back</button>}
        {step < STEPS.length - 1 ? (
          <button type="button" className={primaryBtn} onClick={() => go(step + 1)}>Next</button>
        ) : (
          <button type="button" className={primaryBtn} onClick={download} disabled={busy || !shots}>
            <LuDownload aria-hidden="true" className="h-4 w-4" /> {busy ? "Making your PPT…" : "Download PPT"}
          </button>
        )}
      </div>
      {error && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{error}</p>}
      <p aria-live="polite" className="mt-2 min-h-[1.25rem] text-sm font-semibold text-success">{status}</p>
    </>
  );
};

/** /project/:id/ppt: a few questions, then the final presentation of a finished project. */
const PresentationPage = () => {
  const { id } = useParams();
  const project = getProject(id);

  if (!project) {
    return (
      <div className="max-w-3xl">
        <h1 className="mb-2 text-3xl font-bold text-heading">Project not found</h1>
        <p className="mb-6 text-muted-foreground">It may have been deleted, or it was saved in another browser.</p>
        <Link to="/projects" className={primaryBtn}>See my projects</Link>
      </div>
    );
  }

  const progress = buildProgress(project);
  return (
    <div className="max-w-3xl">
      <Link to={`/project/${project.id}`} className="mb-6 inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-primary dark:text-heading">
        <LuArrowLeft aria-hidden="true" className="h-4 w-4" /> Back to project
      </Link>
      <h1 className="relative mb-2 text-3xl font-bold text-heading">
        <span aria-hidden="true" className="in-margin top-1.5"><LuPresentation className="h-6 w-6" /></span>
        Project presentation
      </h1>
      {progress.percent === 100 ? (
        <>
          <p className="mb-6 text-muted-foreground">
            Answer what you can and download a PowerPoint file you can edit. It is made in your browser, so your answers
            are not sent anywhere.
          </p>
          <Form key={project.id} project={project} />
        </>
      ) : (
        <p className="rounded-2xl border border-border bg-card p-4">
          The presentation is for a finished project. You have completed {progress.completed} of {progress.total} build
          tasks.{project.teamId && " For a team project, open the team tracker once to bring in your team's latest ticks."}
        </p>
      )}
    </div>
  );
};

export default PresentationPage;
