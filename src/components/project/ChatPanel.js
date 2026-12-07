import React, { useEffect, useRef, useState } from "react";
import { LuBot, LuCircleAlert, LuKeyRound, LuSend, LuTrash2, LuX } from "react-icons/lu";
import { renderMarkdown } from "../../services/markdown";
import { requestProjectChat } from "../../services/generate";
import { getChat, projectWeeks, saveChat } from "../../services/projects";
import { getApiKey, getModelName, setSessionKey } from "../../services/session";

const TASK_SUGGESTIONS = [
  "Explain this task step by step",
  "Show me starter code for this",
  "What mistakes should I avoid?",
  "Is there a simpler way to do this?",
];

const PROJECT_SUGGESTIONS = [
  "Where should I start this week?",
  "I am stuck - help me debug",
  "How do I explain this project in my viva?",
  "What can I cut if I run out of time?",
];

const techStackText = (project) =>
  Object.values((project.plan.architecture || {}).tech_stack || {})
    .flat()
    .filter(Boolean)
    .join(", ");

/** The task's brief, as plain text the mentor can use. */
export const taskContext = (task, phase) => {
  if (!task) return "";
  const lines = [];
  if (phase) lines.push(`Phase: ${phase.weeks ? `Week ${phase.weeks} - ` : ""}${phase.title}${phase.goal ? ` (goal: ${phase.goal})` : ""}`);
  if (task.how && task.how.length) lines.push(`Suggested steps: ${task.how.join(" | ")}`);
  if (task.changes && task.changes.length) lines.push(`Possible changes: ${task.changes.join(" | ")}`);
  if (task.done_when) lines.push(`Done when: ${task.done_when}`);
  return lines.join("\n");
};

/**
 * Side panel with the AI mentor. `thread` is either the general project chat
 * ({ id: "project" }) or one roadmap task ({ id, task, phase }).
 * Messages are saved with the project, so the conversation survives a refresh.
 */
const ChatPanel = ({ project, thread, onClose, onProjectChange }) => {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hasKey, setHasKey] = useState(() => Boolean(getApiKey()));
  const [keyInput, setKeyInput] = useState("");
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const messages = getChat(project, thread.id);
  const task = thread.task;

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (inputRef.current) inputRef.current.focus();
  }, [thread.id, hasKey]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages.length, busy]);

  const send = async (text) => {
    const question = (text || "").trim();
    if (!question || busy) return;
    const apiKey = getApiKey();
    if (!apiKey) {
      setHasKey(false);
      return;
    }
    const history = [...messages, { role: "user", content: question }];
    onProjectChange(saveChat(project.id, thread.id, history));
    setInput("");
    setError("");
    setBusy(true);

    const result = await requestProjectChat({
      api_key: apiKey,
      model_name: getModelName(),
      language: project.language || "english",
      duration_weeks: projectWeeks(project),
      project_title: project.title,
      project_summary: project.plan.summary || "",
      tech_stack: techStackText(project).slice(0, 1000),
      task: task ? task.text : "",
      task_context: taskContext(task, thread.phase).slice(0, 3000),
      messages: history,
    });
    setBusy(false);

    if (result.ok) {
      onProjectChange(saveChat(project.id, thread.id, [...history, { role: "assistant", content: result.reply }]));
    } else {
      // Take the question back so the student can retry it.
      onProjectChange(saveChat(project.id, thread.id, messages));
      setInput(question);
      setError(result.error);
    }
  };

  const clear = () => {
    onProjectChange(saveChat(project.id, thread.id, []));
    setError("");
  };

  const suggestions = task ? TASK_SUGGESTIONS : PROJECT_SUGGESTIONS;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-foreground/30 backdrop-blur-[2px] dark:bg-black/50" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="chat-title"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full flex-col border-l border-border bg-card shadow-2xl sm:max-w-lg"
      >
        <header className="flex items-start gap-3 border-b border-border p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary dark:text-heading">
            <LuBot aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="chat-title" className="font-bold text-heading">AI mentor</h2>
            <p className="line-clamp-2 text-sm text-muted-foreground">
              {task ? `Task: ${task.text}` : `Ask anything about “${project.title}”`}
            </p>
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={clear}
              disabled={busy}
              title="Clear this chat"
              aria-label="Clear this chat"
              className="grid h-10 w-10 place-items-center rounded-xl text-muted-foreground hover:bg-muted disabled:opacity-50"
            >
              <LuTrash2 aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat"
            className="grid h-10 w-10 place-items-center rounded-xl text-muted-foreground hover:bg-muted"
          >
            <LuX aria-hidden="true" className="h-5 w-5" />
          </button>
        </header>

        <div ref={listRef} className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
          {messages.length === 0 && (
            <div className="rounded-2xl bg-muted/60 p-4 text-sm text-foreground">
              <p className="mb-3">
                {task
                  ? "Stuck on this task or not sure how to start? Ask me - I know your project, its tech stack and this task's brief."
                  : "Ask me about your project: planning, code, errors, concepts or your viva."}
              </p>
              <div className="flex flex-wrap gap-2">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => send(s)}
                    disabled={busy || !hasKey}
                    className="rounded-full border border-primary/30 bg-card px-3 py-1.5 text-left text-sm font-medium text-primary hover:bg-primary/10 disabled:opacity-50 dark:text-heading"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, i) =>
            m.role === "user" ? (
              <div key={i} className="flex justify-end">
                <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm text-primary-foreground">
                  {m.content}
                </p>
              </div>
            ) : (
              <div key={i} className="flex gap-2">
                <span className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-primary dark:text-heading">
                  <LuBot aria-hidden="true" className="h-4 w-4" />
                </span>
                <div
                  className="markdown-body chat-markdown min-w-0 max-w-[90%] rounded-2xl rounded-tl-md border border-border bg-card px-4 py-2.5 text-sm"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(m.content) }}
                />
              </div>
            )
          )}

          {busy && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <span className="flex gap-1" aria-hidden="true">
                <span className="h-2 w-2 animate-bounce rounded-full bg-primary [animation-delay:-0.3s]" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-primary [animation-delay:-0.15s]" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-primary" />
              </span>
              Thinking…
            </div>
          )}
        </div>

        {error && (
          <p role="alert" className="mx-4 mb-2 flex items-start gap-1.5 text-sm font-medium text-destructive">
            <LuCircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </p>
        )}

        {hasKey ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="flex items-end gap-2 border-t border-border p-3"
          >
            <label htmlFor="chat-input" className="sr-only">Your question</label>
            <textarea
              ref={inputRef}
              id="chat-input"
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(input);
                }
              }}
              maxLength={4000}
              placeholder="Type your doubt… (Enter to send, Shift+Enter for a new line)"
              className="block max-h-40 min-h-[48px] flex-1 resize-y rounded-xl border border-input bg-card px-3.5 py-2.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Send"
              className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <LuSend aria-hidden="true" className="h-5 w-5" />
            </button>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!keyInput.trim()) return;
              setSessionKey(keyInput);
              setKeyInput("");
              setHasKey(true);
            }}
            className="border-t border-border p-4"
          >
            <label htmlFor="chat-key" className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
              <LuKeyRound aria-hidden="true" className="h-4 w-4" /> Enter your API key to chat
            </label>
            <p className="mb-2 text-xs text-muted-foreground">Kept only in this tab's memory, never saved.</p>
            <div className="flex gap-2">
              <input
                ref={inputRef}
                id="chat-key"
                type="password"
                autoComplete="off"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                className="block h-11 flex-1 rounded-xl border border-input bg-card px-3.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
              />
              <button
                type="submit"
                disabled={!keyInput.trim()}
                className="inline-flex h-11 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
              >
                Start
              </button>
            </div>
          </form>
        )}
      </aside>
    </div>
  );
};

export default ChatPanel;
