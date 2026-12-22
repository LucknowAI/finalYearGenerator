import React, { useRef, useState } from "react";
import { LuArrowLeft, LuArrowRight, LuCheck } from "react-icons/lu";
import { primaryBtn, secondaryBtn } from "../../pages/ResultPage";
import "./ScreenDeck.css";

const HEADER_HEIGHT = 72; // sticky app header

/** One screen at a time, with a clickable stepper and Back / Next.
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
    <div ref={deckRef} className="scroll-mt-20 lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-10">
      {/* Sticky so earlier screens stay one click away, even deep in a long screen like the tracker:
          a bar under the app header on small screens, a sidebar on the left from lg up. */}
      <nav
        aria-label={label}
        className="no-print sticky top-[61px] z-20 -mx-4 mb-6 bg-background/85 px-2 py-3 backdrop-blur sm:mx-0 sm:px-0 lg:top-[85px] lg:mb-0 lg:self-start lg:bg-transparent lg:py-0 lg:backdrop-blur-none"
      >
        <ol className="flex lg:flex-col">
          {steps.map(({ id, label: name, icon: Icon }, i) => {
            const active = i === index;
            const passed = i < index;
            return (
              <li key={id} className={`relative flex-1 lg:flex-none ${i > 0 ? "lg:pt-6" : ""}`}>
                {i > 0 && (
                  <>
                    <span aria-hidden="true" className="absolute right-1/2 top-[21px] h-0.5 w-full bg-border lg:hidden">
                      <span className={`block h-full origin-left bg-primary transition-transform duration-500 ${i <= index ? "scale-x-100" : "scale-x-0"}`} />
                    </span>
                    <span aria-hidden="true" className="absolute -top-[22px] left-[21px] hidden h-[46px] w-0.5 bg-border lg:block">
                      <span className={`block h-full origin-top bg-primary transition-transform duration-500 ${i <= index ? "scale-y-100" : "scale-y-0"}`} />
                    </span>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => goTo(i)}
                  aria-current={active ? "step" : undefined}
                  title={active ? undefined : `Go to ${name}`}
                  className="group relative z-10 flex min-h-[44px] w-full flex-col items-center gap-1.5 rounded-xl lg:flex-row lg:gap-3 lg:text-left"
                >
                  <span
                    className={`relative grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 transition-all duration-300 ${
                      active
                        ? "scale-110 border-primary bg-primary text-primary-foreground shadow-lg"
                        : passed
                        ? "border-primary bg-card text-primary group-hover:scale-110 group-hover:ring-4 group-hover:ring-primary/15 dark:text-heading"
                        : "border-border bg-card text-muted-foreground group-hover:border-primary/50"
                    }`}
                  >
                    <Icon aria-hidden="true" className="h-5 w-5" />
                    {passed && (
                      <span aria-hidden="true" className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-primary text-primary-foreground">
                        <LuCheck className="h-3 w-3" />
                      </span>
                    )}
                  </span>
                  <span className={`sr-only text-xs font-semibold sm:not-sr-only lg:text-sm ${active ? "text-foreground" : passed ? "text-muted-foreground group-hover:text-primary" : "text-muted-foreground"}`}>{name}</span>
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
