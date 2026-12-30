import React, { useEffect, useState } from "react";
import { LuRefreshCw } from "react-icons/lu";
import { REFRESH_COOLDOWN_MS } from "../../services/github";
import { secondaryBtn } from "../../pages/ResultPage";
import { Outcome } from "./shared";

/** Refresh button with its cooldown. `children` is the text beside it. */
const RefreshCommits = ({ commits, children }) => {
  const [clock, setClock] = useState(() => Date.now());
  const left = commits.fetchedAt ? Date.parse(commits.fetchedAt) + REFRESH_COOLDOWN_MS - Math.max(clock, Date.parse(commits.fetchedAt)) : 0;

  useEffect(() => {
    if (left <= 0) return undefined;
    const t = setTimeout(() => setClock(Date.now()), left);
    return () => clearTimeout(t);
  }, [left, clock]);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-60 text-sm text-foreground">{children}</div>
        <button type="button" className={`${secondaryBtn} no-print`} onClick={commits.load} disabled={commits.busy || left > 0}>
          <LuRefreshCw aria-hidden="true" className={`h-4 w-4 ${commits.busy ? "animate-spin" : ""}`} />
          {commits.busy ? "Loading commits…" : left > 0 ? "Commits refreshed" : "Refresh commits"}
        </button>
      </div>
      <Outcome error={commits.error} done={commits.note} className="mt-2" />
    </div>
  );
};

export default RefreshCommits;
