import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LuSparkles, LuTrash2, LuUndo2 } from "react-icons/lu";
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
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-heading sm:text-4xl">My previous ideas</h1>
          <p className="mt-2 text-sm text-muted-foreground">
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
                ? "border-destructive bg-destructive text-white dark:text-background"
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
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-border bg-muted px-4 py-2">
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
        <div className="border-t border-border pt-6">
          <p className="mb-1 font-display text-xl font-semibold text-heading">No saved ideas yet</p>
          <p className="mb-6 text-sm text-muted-foreground">Your generated project ideas will appear here.</p>
          <Link to="/form" className={primaryBtn}>
            <LuSparkles aria-hidden="true" className="h-4 w-4" />
            Generate my first ideas
          </Link>
        </div>
      ) : (
        <ul className="border-t-2 border-border">
          {entries.map((entry, i) => (
            <li
              key={entry.id}
              className="index-row flex items-center gap-2"
            >
              <span aria-hidden="true" className="in-margin top-4 text-lg leading-7">{i + 1}</span>
              <Link
                to={`/result?id=${entry.id}`}
                className="min-h-[56px] min-w-0 flex-1 py-4 sm:grid sm:grid-cols-[minmax(0,1fr)_12rem] sm:gap-6"
              >
                <span className="block min-w-0">
                  <span className="block font-display text-lg font-semibold leading-7 text-heading">{entry.title}</span>
                  {entry.settings && <span className="block text-sm text-muted-foreground">{entry.settings}</span>}
                </span>
                <time dateTime={entry.createdAt} className="block text-sm leading-7 text-muted-foreground">
                  {new Date(entry.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                </time>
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
