import React, { useEffect, useRef, useState } from "react";
import { LuCheck, LuLoaderCircle } from "react-icons/lu";

const DEFAULT_STAGES = [
  "Reading your profile",
  "Matching skills with project ideas",
  "Checking fit with your career goals",
  "Planning a 14-week roadmap",
  "Finding datasets and tools",
  "Polishing the recommendations",
];

/** Full-screen progress dialog shown while the AI is generating ideas. */
const GeneratingOverlay = ({ open, title = "Generating your project ideas", stages = DEFAULT_STAGES, preview = "" }) => {
  const previewRef = useRef(null);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    setSeconds(0);
    if (!open) return undefined;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [open]);

  useEffect(() => {
    if (previewRef.current) previewRef.current.scrollTop = previewRef.current.scrollHeight;
  }, [preview]);

  if (!open) return null;
  const stage = Math.min(Math.floor(seconds / 6), stages.length - 1);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="generating-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 px-4 backdrop-blur-sm dark:bg-black/60"
    >
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-7 shadow-2xl">
        <div className="mb-5 flex items-center gap-3">
          <LuLoaderCircle aria-hidden="true" className="h-7 w-7 animate-spin text-primary dark:text-heading" />
          <h2 id="generating-title" className="text-lg font-bold text-heading">
            {title}
          </h2>
        </div>

        <ol className="space-y-2.5" aria-live="polite">
          {stages.map((label, i) => {
            const done = i < stage;
            const active = i === stage;
            return (
              <li
                key={label}
                className={`flex items-center gap-3 text-sm ${
                  done ? "text-muted-foreground" : active ? "font-semibold text-foreground" : "text-muted-foreground/60"
                }`}
              >
                <span
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border ${
                    done ? "border-success bg-success text-white" : active ? "border-primary" : "border-border"
                  }`}
                >
                  {done ? (
                    <LuCheck aria-hidden="true" className="h-3.5 w-3.5" />
                  ) : active ? (
                    <span className="h-2 w-2 animate-pulse rounded-full bg-primary" />
                  ) : null}
                </span>
                {label}
              </li>
            );
          })}
        </ol>

        {preview && (
          <pre
            ref={previewRef}
            aria-label="Ideas being written"
            className="mt-5 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl bg-muted/60 p-3 font-sans text-xs text-muted-foreground"
          >
            {preview}
          </pre>
        )}

        <p className="mt-6 border-t border-border pt-4 text-sm text-muted-foreground">
          <span className="font-semibold tabular-nums text-foreground">{seconds}s</span> · Usually 15-60 seconds. Please keep this tab open.
        </p>
      </div>
    </div>
  );
};

export default GeneratingOverlay;
