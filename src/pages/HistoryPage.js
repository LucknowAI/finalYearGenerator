import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LuChevronRight, LuHistory, LuInbox, LuSparkles, LuTrash2, LuUndo2 } from "react-icons/lu";
import { clearHistory, getHistory, MAX_HISTORY, replaceHistory } from "../services/storage";
import { primaryBtn } from "./ResultPage";

/** List of previously generated results, saved in this browser only. */
const HistoryPage = () => {
  const [entries, setEntries] = useState(getHistory);
  const [confirmClear, setConfirmClear] = useState(false);
  const [undo, setUndo] = useState(null); // { entry, index }
  const undoTimer = useRef(null);

  useEffect(() => () => clearTimeout(undoTimer.current), []);

  const handleDelete = (entry) => {
    const index = entries.findIndex((e) => e.id === entry.id);
    const next = entries.filter((e) => e.id !== entry.id);
    replaceHistory(next);
    setEntries(next);
    setUndo({ entry, index });
    clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndo(null), 6000);
  };

  const handleUndo = () => {
    if (!undo) return;
    const next = [...entries];
    next.splice(undo.index, 0, undo.entry);
    replaceHistory(next);
    setEntries(next);
    setUndo(null);
  };

  const handleClear = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    clearHistory();
    setEntries([]);
    setConfirmClear(false);
    setUndo(null);
  };

  return (
    <div className="mx-auto max-w-4xl px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-3 text-3xl font-extrabold tracking-tight text-heading">
            <LuHistory aria-hidden="true" className="h-8 w-8 text-primary dark:text-heading" />
            My previous ideas
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Saved only in this browser (last {MAX_HISTORY}). Your API key is never saved.
          </p>
        </div>
        {entries.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            onBlur={() => setConfirmClear(false)}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors duration-150 ${
              confirmClear
                ? "border-destructive bg-destructive text-white"
                : "border-destructive/40 text-destructive hover:bg-destructive/10"
            }`}
          >
            <LuTrash2 aria-hidden="true" className="h-4 w-4" />
            {confirmClear ? "Click again to delete all" : "Clear history"}
          </button>
        )}
      </div>

      <div aria-live="polite">
        {undo && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-2 shadow-sm">
            <span className="text-sm text-foreground">
              Deleted “<span className="font-semibold">{undo.entry.title}</span>”
            </span>
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-primary hover:bg-primary/10 dark:text-heading"
            >
              <LuUndo2 aria-hidden="true" className="h-4 w-4" />
              Undo
            </button>
          </div>
        )}
      </div>

      {entries.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-border bg-card p-10 text-center">
          <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-muted text-muted-foreground">
            <LuInbox aria-hidden="true" className="h-7 w-7" />
          </span>
          <p className="mb-1 font-semibold text-foreground">No saved ideas yet</p>
          <p className="mb-6 text-sm text-muted-foreground">Your generated project ideas will appear here.</p>
          <Link to="/" className={primaryBtn}>
            <LuSparkles aria-hidden="true" className="h-4 w-4" />
            Generate my first ideas
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="group flex items-center gap-2 rounded-2xl border border-border bg-card p-2 shadow-sm transition-colors duration-150 hover:border-primary/50"
            >
              <Link
                to={`/result?id=${entry.id}`}
                className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-foreground" title={entry.title}>{entry.title}</p>
                  <p className="truncate text-sm text-muted-foreground">
                    {new Date(entry.createdAt).toLocaleString()}
                    {entry.settings && ` · ${entry.settings}`}
                  </p>
                </div>
                <LuChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5" />
              </Link>
              <button
                type="button"
                onClick={() => handleDelete(entry)}
                aria-label={`Delete ${entry.title}`}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted-foreground transition-colors duration-150 hover:bg-destructive/10 hover:text-destructive"
              >
                <LuTrash2 aria-hidden="true" className="h-5 w-5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default HistoryPage;
