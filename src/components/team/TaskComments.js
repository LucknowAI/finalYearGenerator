import React, { useCallback, useEffect, useState } from "react";
import { addComment, deleteComment, taskComments } from "../../services/team";
import { secondaryBtn } from "../../pages/ResultPage";
import { ConfirmButton, dateText, Outcome, quietBtn, useAction } from "./shared";

/** The comments on one task. Loaded when they are opened. */
const TaskComments = ({ id, teamId, task, me, run }) => {
  const [comments, setComments] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [body, setBody] = useState("");
  const { act, busy, error, boxRef } = useAction(run);
  const canWrite = me.access !== "viewer";

  const load = useCallback(async () => {
    setLoadError("");
    const result = await taskComments(teamId, task.id);
    if (result.ok) setComments(result.data);
    else setLoadError(result.error);
  }, [teamId, task.id]);

  useEffect(() => { load(); }, [load]);

  const send = async (e) => {
    e.preventDefault();
    if (!body.trim()) return;
    const result = await act("add", () => addComment(teamId, task.id, body));
    if (!result.ok) return;
    setComments((list) => [...(list || []), result.data]);
    setBody("");
  };

  const remove = async (comment) => {
    const result = await act(`delete:${comment.id}`, () => deleteComment(comment.id));
    if (result.ok) setComments((list) => list.filter((c) => c.id !== comment.id));
  };

  return (
    <div id={id} ref={boxRef} tabIndex={-1} role="group" aria-label={`Comments on ${task.text}`} className="mb-3 border-l-2 border-border pl-4 outline-none">
      {loadError && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {loadError} <button type="button" className={quietBtn} onClick={load}>Try again</button>
        </p>
      )}
      {!comments && !loadError && <p role="status" className="py-2 text-sm text-muted-foreground">Loading comments…</p>}
      {comments && comments.length === 0 && <p className="py-2 text-sm text-muted-foreground">No comments yet.</p>}
      {comments && comments.length > 0 && (
        <ul>
          {comments.map((c) => (
            <li key={c.id} className="flex items-start gap-2 border-b border-border py-2 text-sm">
              <div className="min-w-0 flex-1">
                <p className="text-muted-foreground">
                  <span className="font-semibold text-foreground">{c.name || c.github_login || "Someone who left"}</span> on {dateText(c.created_at)}
                </p>
                <p className="whitespace-pre-wrap break-words text-foreground">{c.body}</p>
              </div>
              {(me.access === "admin" || (canWrite && c.user_id === me.user_id)) && (
                <ConfirmButton
                  label="Delete" confirmLabel="Delete comment?" about={`by ${c.name || c.github_login}`}
                  className={quietBtn} onConfirm={() => remove(c)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {canWrite && (
        <form onSubmit={send} className="mt-3 flex flex-col items-start gap-2 pb-1">
          <label htmlFor={`${id}-new`} className="text-sm font-semibold text-foreground">Add a comment</label>
          <textarea
            id={`${id}-new`}
            value={body}
            maxLength={2000}
            onChange={(e) => setBody(e.target.value)}
            className="block min-h-[72px] w-full max-w-[72ch] rounded-xl border border-input bg-card px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
          />
          <button type="submit" className={secondaryBtn} disabled={!body.trim() || busy === "add"}>
            {busy === "add" ? "Adding…" : "Add comment"}
          </button>
        </form>
      )}
      <Outcome error={error} />
    </div>
  );
};

export default TaskComments;
