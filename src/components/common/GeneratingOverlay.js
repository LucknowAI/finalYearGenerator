import React, { useEffect, useMemo, useRef, useState } from "react";
import { renderMarkdown } from "../../services/markdown";

const DEFAULT_STAGES = [
  "Reading your profile",
  "Matching skills with project ideas",
  "Checking fit with your career goals",
  "Planning your roadmap",
  "Finding datasets and tools",
  "Polishing the recommendations",
];

/** Titles of the "## " sections written so far. The unfinished last line is skipped. */
const writtenSections = (markdown) =>
  markdown
    .split("\n")
    .slice(0, -1)
    .map((line) => line.match(/^##\s+(.+?)\s*$/))
    .filter(Boolean)
    .map((m) => m[1].replace(/[*_`#]/g, "").trim());

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * Full-screen progress dialog shown while the AI is working: the open project
 * register. The page shows the answer as it streams in, and the cover lists its
 * sections. Until text arrives (or if none is streamed) the page shows `stages`.
 */
const GeneratingOverlay = ({ open, title = "Generating your project ideas", stages = DEFAULT_STAGES, preview = "" }) => {
  const pageRef = useRef(null);
  const followRef = useRef(true);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    setSeconds(0);
    followRef.current = true;
    if (!open) return undefined;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [open]);

  const html = useMemo(() => (open && preview ? renderMarkdown(preview) : ""), [open, preview]);
  const sections = useMemo(() => writtenSections(preview), [preview]);

  // Follow the writing, unless the reader has scrolled back up.
  useEffect(() => {
    if (pageRef.current && followRef.current) pageRef.current.scrollTop = pageRef.current.scrollHeight;
  }, [html]);

  if (!open) return null;

  const onScroll = ({ currentTarget: el }) => {
    followRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
  };
  const stage = Math.min(Math.floor(seconds / 6), stages.length - 1);
  const current = preview ? sections[sections.length - 1] || "Writing the first section" : stages[stage];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="generating-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/50 p-4 dark:bg-black/70"
    >
      <div className="open-report">
        <div className="open-report__cover">
          <h2 id="generating-title" className="open-report__title">{title}</h2>
          <p role="status" className={preview ? "open-report__now md:sr-only" : "sr-only"}>{current}</p>
          {sections.length > 0 && (
            <ol aria-label="Sections written so far" className="open-report__contents">
              {sections.map((name, i) => (
                <li key={`${i}-${name}`} aria-current={i === sections.length - 1 ? "step" : undefined}>{name}</li>
              ))}
            </ol>
          )}
          <p className="open-report__time">
            <span className="open-report__clock">{clock(seconds)}</span>
            {seconds < 60 ? "Usually takes about a minute." : "Still working. Longer answers take a few minutes."} Keep this tab open.
          </p>
        </div>

        {html ? (
          <div
            ref={pageRef}
            onScroll={onScroll}
            role="region"
            aria-label="Ideas being written"
            tabIndex={0}
            className="open-report__page markdown-body"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : (
          <ol className="open-report__page open-report__stages">
            {stages.slice(0, stage + 1).map((label, i) => (
              <li key={label} aria-current={i === stage ? "step" : undefined}>{label}</li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
};

export default GeneratingOverlay;
