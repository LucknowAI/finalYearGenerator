import React, { useRef, useState } from "react";
import { LuArrowLeft, LuArrowRight } from "react-icons/lu";
import { primaryBtn, secondaryBtn } from "../../pages/ResultPage";
import "./ScreenDeck.css";

const HEADER_HEIGHT = 72; // sticky app header

/** One screen at a time, with a row of tabs and Back / Next.
 *  steps: [{ id, label, icon, content }] */
const ScreenDeck = ({ steps, currentId, onChange, label }) => {
  const deckRef = useRef(null);
  const panelRef = useRef(null);
  const [direction, setDirection] = useState("next");
  const index = Math.max(0, steps.findIndex((s) => s.id === currentId));
  const step = steps[index];
  const previous = steps[index - 1];
  const next = steps[index + 1];

  const goTo = (target) => {
    if (target === index) return;
    setDirection(target > index ? "next" : "back");
    onChange(steps[target].id);
    // Keyboard and screen-reader users continue from the new screen.
    panelRef.current.focus({ preventScroll: true });
    if (deckRef.current.getBoundingClientRect().top < HEADER_HEIGHT && deckRef.current.scrollIntoView) {
      deckRef.current.scrollIntoView({ block: "start" });
    }
  };

  return (
    <div ref={deckRef} className="scroll-mt-[61px]">
      {/* Sticky so earlier screens stay one click away, even deep in a long screen like the tracker. */}
      <nav aria-label={label} className="no-print sheet-bar sticky top-[61px] z-20 mb-8 !py-0">
        <ol className="flex justify-between sm:justify-start sm:gap-6">
          {steps.map(({ id, label: name, icon: Icon }, i) => {
            const active = i === index;
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => goTo(i)}
                  aria-current={active ? "step" : undefined}
                  title={active ? undefined : `Go to ${name}`}
                  className={`-mb-px flex min-h-[48px] min-w-[36px] items-center justify-center border-b-[3px] text-sm font-semibold transition-colors duration-150 ${
                    active
                      ? "border-primary text-heading dark:border-heading"
                      : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
                  }`}
                >
                  <Icon aria-hidden="true" className="h-5 w-5 sm:hidden" />
                  <span className="sr-only sm:not-sr-only">{name}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="min-w-0">
        <div ref={panelRef} tabIndex={-1} role="group" aria-label={`Step ${index + 1} of ${steps.length}: ${step.label}`} className="outline-none">
          <div key={step.id} className="screen-panel" data-direction={direction}>
            {step.content}
          </div>
        </div>

        <div className="no-print mt-6 flex items-center justify-between gap-3">
          {previous ? (
            <button type="button" onClick={() => goTo(index - 1)} className={secondaryBtn}>
              <LuArrowLeft aria-hidden="true" className="h-4 w-4" /> Back
            </button>
          ) : <span />}
          <span aria-hidden="true" className="text-sm tabular-nums text-muted-foreground">{index + 1} / {steps.length}</span>
          {next ? (
            <button type="button" onClick={() => goTo(index + 1)} className={primaryBtn}>
              Next: {next.label} <LuArrowRight aria-hidden="true" className="h-4 w-4" />
            </button>
          ) : <span />}
        </div>
      </div>
    </div>
  );
};

export default ScreenDeck;
