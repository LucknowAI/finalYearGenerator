import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { LuArrowLeft, LuChevronDown, LuGraduationCap, LuMic, LuRotateCcw } from "react-icons/lu";
import ApiKeyForm from "../components/common/ApiKeyForm";
import ChatPanel from "../components/project/ChatPanel";
import { requestVivaTurn } from "../services/generate";
import { getProject, saveViva } from "../services/projects";
import { getApiKey } from "../services/session";
import {
  answerTurn, applyTurn, buildVivaPayload, DONT_KNOW, isFinished, MAX_ANSWER, newViva, REVIEW_TYPES,
} from "../services/viva";
import { primaryBtn, secondaryBtn } from "./ResultPage";

const SpeechRecognition = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);

const fmtDate = (iso) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

const ScoreBar = ({ score }) => (
  <div className="flex items-center gap-3">
    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
      <div
        className={`h-full rounded-full ${score >= 7 ? "bg-success" : score >= 4 ? "bg-primary" : "bg-destructive"}`}
        style={{ width: `${score * 10}%` }}
      />
    </div>
    <span className="font-bold tabular-nums text-foreground">Score: {score} / 10</span>
  </div>
);

const Bullets = ({ title, items }) =>
  items && items.length > 0 ? (
    <div>
      <h4 className="mb-1 text-sm font-semibold text-foreground">{title}</h4>
      <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
        {items.map((x, i) => <li key={i}>{x}</li>)}
      </ul>
    </div>
  ) : null;

const EvaluationCard = ({ turn, number }) => (
  <section aria-label={`Feedback on question ${number}`} className="space-y-3 rounded-2xl border border-border bg-card p-4">
    <p className="text-sm text-muted-foreground">Q{number}. {turn.question}</p>
    <ScoreBar score={turn.score} />
    <Bullets title="What was good" items={turn.good} />
    <Bullets title="What was missing" items={turn.missing} />
    {turn.modelAnswer && (
      <details className="rounded-xl bg-muted/60 p-3 text-sm">
        <summary className="cursor-pointer font-semibold">A strong answer would be…</summary>
        <p className="mt-2 whitespace-pre-wrap text-foreground">{turn.modelAnswer}</p>
      </details>
    )}
  </section>
);

/** Past sessions with a CSS bar per average score. */
const History = ({ vivas, onResume }) => {
  if (!vivas.length) return null;
  return (
    <section className="mt-8" aria-labelledby="viva-history">
      <h2 id="viva-history" className="mb-3 text-lg font-bold text-heading">Past sessions</h2>
      <ul className="space-y-2">
        {[...vivas].reverse().map((v) => (
          <li key={v.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 text-sm">
            <span className="w-28 text-muted-foreground">{fmtDate(v.startedAt)}</span>
            <span className="flex-1 font-medium">{REVIEW_TYPES[v.reviewType]} · {v.style}</span>
            {isFinished(v) ? (
              <span className="flex w-40 items-center gap-2">
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  <span className="block h-full rounded-full bg-primary" style={{ width: `${(v.average || 0) * 10}%` }} />
                </span>
                <span className="tabular-nums">{v.average ?? 0} / 10</span>
              </span>
            ) : (
              <button type="button" className={secondaryBtn} onClick={() => onResume(v)}>Resume</button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};

const Setup = ({ project, onStart, onResume }) => {
  const [reviewType, setReviewType] = useState("review2");
  const [total, setTotal] = useState(5);
  const [style, setStyle] = useState("friendly");
  return (
    <>
      <form
        className="space-y-5 rounded-2xl border border-border bg-card p-5"
        onSubmit={(e) => {
          e.preventDefault();
          onStart(newViva({ reviewType, style, total }));
        }}
      >
        <fieldset>
          <legend className="mb-2 font-semibold">Review type</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(REVIEW_TYPES).map(([key, label]) => (
              <label key={key} className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-border px-3 hover:bg-muted/60">
                <input type="radio" name="review" value={key} checked={reviewType === key} onChange={() => setReviewType(key)} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 font-semibold">Number of questions</legend>
          <div className="flex gap-2">
            {[5, 8, 10].map((n) => (
              <label key={n} className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-border px-4 hover:bg-muted/60">
                <input type="radio" name="total" value={n} checked={total === n} onChange={() => setTotal(n)} /> {n}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 font-semibold">Examiner style</legend>
          <div className="flex gap-2">
            {["friendly", "strict"].map((s) => (
              <label key={s} className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-border px-4 capitalize hover:bg-muted/60">
                <input type="radio" name="style" value={s} checked={style === s} onChange={() => setStyle(s)} /> {s}
              </label>
            ))}
          </div>
        </fieldset>
        <button type="submit" className={primaryBtn}>Start viva</button>
      </form>
      <History vivas={project.vivas || []} onResume={onResume} />
    </>
  );
};

const MicButton = ({ language, onText }) => {
  const [listening, setListening] = useState(false);
  const recRef = useRef(null);
  if (!SpeechRecognition) return null;
  const toggle = () => {
    if (listening) {
      recRef.current && recRef.current.stop();
      return;
    }
    const rec = new SpeechRecognition();
    rec.lang = language === "english" ? "en-IN" : "hi-IN";
    rec.interimResults = false;
    rec.onresult = (e) => onText(Array.from(e.results).map((r) => r[0].transcript).join(" "));
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  };
  return (
    <button type="button" onClick={toggle} aria-pressed={listening} className={secondaryBtn}>
      <LuMic aria-hidden="true" className="h-4 w-4" /> {listening ? "Stop" : "Speak"}
    </button>
  );
};

const VivaPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [project, setProject] = useState(() => getProject(id));
  const [session, setSession] = useState(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hasKey, setHasKey] = useState(() => Boolean(getApiKey()));
  const [mentorQuestion, setMentorQuestion] = useState(null);
  const [startedAt, setStartedAt] = useState(Date.now());
  const [elapsed, setElapsed] = useState(0);
  const questionRef = useRef(null);

  const open = session && !isFinished(session) ? session.turns[session.turns.length - 1] : null;
  const awaitingAnswer = open && open.answer === null;

  useEffect(() => {
    if (awaitingAnswer && questionRef.current) questionRef.current.focus();
    setStartedAt(Date.now());
    setElapsed(0);
  }, [awaitingAnswer, session && session.turns.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!awaitingAnswer) return undefined;
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(t);
  }, [awaitingAnswer, startedAt]);

  if (!project) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="mb-6">Project not found.</p>
        <Link to="/projects" className={primaryBtn}>See my projects</Link>
      </div>
    );
  }

  const persist = (next) => {
    setSession(next);
    const updated = saveViva(project.id, next);
    if (updated) setProject(updated);
  };

  /** Ask the server for the next turn of `s` (also used by "Try again"). */
  const runTurn = async (s) => {
    setBusy(true);
    setError("");
    const result = await requestVivaTurn(buildVivaPayload(project, s, getApiKey()));
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    persist(applyTurn(s, result.turn));
  };

  const start = (s) => {
    persist(s);
    if (getApiKey()) runTurn(s);
  };

  const submit = (text) => {
    const s = answerTurn(session, text);
    persist(s);
    setAnswer("");
    runTurn(s);
  };

  /** End early: the examiner sums up what was asked so far. */
  const endViva = () => {
    const answered = session.turns.filter((t) => t.answer !== null);
    const s = { ...session, turns: answered, total: Math.max(3, answered.length) };
    if (answered.length < 3) {
      persist({ ...s, summary: { strengths: [], weak_topics: [], revise: [] } });
      return;
    }
    persist(s);
    runTurn(s);
  };

  const needsTurn = session && !isFinished(session) && !awaitingAnswer;
  const evaluated = session ? session.turns.filter((t) => typeof t.score === "number") : [];
  const lastEval = evaluated[evaluated.length - 1];
  const weak = session && session.summary ? session.summary.weak_topics : [];

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Link to={`/project/${project.id}`} className="mb-6 inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-primary dark:text-heading">
        <LuArrowLeft aria-hidden="true" className="h-4 w-4" /> Back to project
      </Link>
      <h1 className="mb-1 flex items-center gap-2 text-2xl font-bold text-heading">
        <LuGraduationCap aria-hidden="true" className="h-7 w-7" /> Practice viva
      </h1>
      <p className="mb-6 text-sm text-muted-foreground">{project.title}</p>

      {!session && <Setup project={project} onStart={start} onResume={(v) => { setSession(v); }} />}

      {session && !hasKey && (
        <ApiKeyForm id="viva-key" label="Enter your API key to start" className="mb-6 rounded-2xl border border-border bg-card p-4"
          onSaved={() => { setHasKey(true); if (needsTurn) runTurn(session); }} />
      )}

      {session && !isFinished(session) && (
        <>
          <p className="mb-3 text-sm text-muted-foreground">
            {REVIEW_TYPES[session.reviewType]} · {session.style} · question {Math.max(1, session.turns.length)} of {session.total}
          </p>
          {lastEval && (!awaitingAnswer || session.turns.indexOf(lastEval) === session.turns.length - 2) && (
            <div className="mb-6"><EvaluationCard turn={lastEval} number={session.turns.indexOf(lastEval) + 1} /></div>
          )}

          {error && (
            <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
              <span className="flex-1">{error}</span>
              <button type="button" className={secondaryBtn} onClick={() => runTurn(session)} disabled={busy}>
                <LuRotateCcw aria-hidden="true" className="h-4 w-4" /> Try again
              </button>
            </div>
          )}
          {busy && <p aria-live="polite" className="mb-4 text-sm text-muted-foreground">The examiner is thinking…</p>}
          {needsTurn && !busy && !error && hasKey && (
            <button type="button" className={primaryBtn} onClick={() => runTurn(session)}>Continue</button>
          )}

          {awaitingAnswer && (
            <form onSubmit={(e) => { e.preventDefault(); if (answer.trim()) submit(answer); }} className="space-y-3">
              {open.isFollowUp && <span className="rounded-full bg-accent/10 px-2.5 py-0.5 text-xs font-semibold text-accent">Follow-up</span>}
              <h2 ref={questionRef} tabIndex={-1} aria-live="polite" className="text-xl font-bold leading-snug text-foreground outline-none">
                {open.question}
              </h2>
              <label htmlFor="viva-answer" className="sr-only">Your answer</label>
              <textarea
                id="viva-answer"
                value={answer}
                maxLength={MAX_ANSWER}
                onChange={(e) => setAnswer(e.target.value)}
                rows={6}
                className="block w-full rounded-xl border border-input bg-card px-3.5 py-2.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
              />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")} on this question</span>
                <span>{answer.length} / {MAX_ANSWER}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="submit" className={primaryBtn} disabled={busy || !answer.trim()}>Submit answer</button>
                <button type="button" className={secondaryBtn} disabled={busy} onClick={() => submit(DONT_KNOW)}>I don't know</button>
                <MicButton language={project.language} onText={(t) => setAnswer((a) => `${a} ${t}`.trim().slice(0, MAX_ANSWER))} />
                <button type="button" className={`${secondaryBtn} ml-auto`} disabled={busy} onClick={endViva}>End viva</button>
              </div>
            </form>
          )}
        </>
      )}

      {session && isFinished(session) && (
        <section aria-labelledby="viva-summary" className="space-y-5">
          <h2 id="viva-summary" tabIndex={-1} className="text-xl font-bold text-heading">Viva summary</h2>
          <p className="text-lg font-semibold">
            Total {evaluated.reduce((a, t) => a + t.score, 0)} / {evaluated.length * 10} · Average {session.average ?? 0} / 10
          </p>
          {lastEval && <EvaluationCard turn={lastEval} number={session.turns.indexOf(lastEval) + 1} />}
          <Bullets title="Strengths" items={session.summary.strengths} />
          <Bullets title="Weak topics" items={session.summary.weak_topics} />
          {session.summary.revise.length > 0 && (
            <div>
              <h3 className="mb-2 font-semibold">Top things to revise</h3>
              <ol className="list-decimal space-y-2 pl-5 text-sm">
                {session.summary.revise.map((r, i) => (
                  <li key={i}>
                    {r.related_id ? <Link className="text-primary underline dark:text-heading" to={`/project/${project.id}?focus=${encodeURIComponent(r.related_id)}`}>{r.point}</Link> : r.point}
                    <button type="button" className="ml-3 text-xs font-semibold text-primary underline dark:text-heading"
                      onClick={() => setMentorQuestion(`In my viva I was weak on: ${r.point}. Can you explain it for my project?`)}>
                      Ask the mentor about this
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <details className="text-sm">
            <summary className="cursor-pointer font-semibold">All questions <LuChevronDown aria-hidden="true" className="inline h-4 w-4" /></summary>
            <div className="mt-3 space-y-3">
              {session.turns.filter((t) => typeof t.score === "number").map((t, i) => <EvaluationCard key={i} turn={t} number={i + 1} />)}
            </div>
          </details>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primaryBtn}
              onClick={() => start(newViva({ reviewType: session.reviewType, style: session.style, total: session.total, focusTopics: weak }))}>
              Practice again (focus on weak topics)
            </button>
            <button type="button" className={secondaryBtn} onClick={() => setSession(null)}>New viva</button>
            <button type="button" className={secondaryBtn} onClick={() => navigate(`/project/${project.id}`)}>Back to project</button>
          </div>
        </section>
      )}

      {mentorQuestion && (
        <ChatPanel
          project={project}
          thread={{ id: "project", initialInput: mentorQuestion }}
          onClose={() => setMentorQuestion(null)}
          onProjectChange={(u) => u && setProject(u)}
        />
      )}
    </div>
  );
};

export default VivaPage;
