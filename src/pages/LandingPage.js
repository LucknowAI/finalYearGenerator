import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BookSlot, useBook, useReach } from "../components/book/BookStage";
import useSession from "../hooks/useSession";
import { primaryBtn } from "./ResultPage";

const HEADER_HEIGHT = 61;
const EXAMPLE = "Crop Doctor";

// Each one is a page of the book: see DRAW in components/book/pageArt.js.
const STORY = [
  {
    title: "Write down what you know",
    text: "Your skills, the areas you like and the job you want. It takes about 2 minutes, and only 8 answers are required.",
  },
  {
    title: "Pick an idea that fits you",
    text: "Get 3 project options to compare, or 1 detailed plan. Each one is matched to your skills and sized to the weeks you have.",
  },
  {
    title: "Build it week by week",
    text: "Start the one you like. You get what to learn first, the architecture, and a checklist for every week until you submit.",
  },
  {
    title: "Then write its name on the cover",
    text: `${EXAMPLE} is only an example. Yours starts with your own answers.`,
  },
];
const LAST = STORY.length;

const INSIDE = [
  ["Project ideas", "Matched to your profile, in English, Hindi or Hinglish."],
  ["Skill gap", "What you still need to learn, with tasks for each skill."],
  ["Architecture", "The parts, the data flow, the folders and the diagrams."],
  ["Weekly tracker", "Tasks with steps. Re-plan the rest if you fall behind."],
  ["AI mentor", "Ask about the whole project or about one task."],
  ["Practice viva", "Answer an examiner's questions before the real review."],
  ["Weekly report", "Your progress on one page, to print or share with your guide."],
  ["Project to job", "Resume bullets and interview questions from the tasks you finished."],
];
const TEAM = ["Team projects", "Invite teammates, share the tasks and see who did what."];

const startBtn =
  "inline-flex min-h-[52px] items-center justify-center rounded-xl bg-white px-6 text-lg font-semibold text-[rgb(var(--c-cover))] transition-colors duration-150 hover:bg-[#dfe8fb] sm:px-7";
const lookBtn =
  "inline-flex min-h-[52px] items-center rounded-lg font-semibold text-white underline decoration-white/50 underline-offset-[6px] transition-colors duration-150 hover:decoration-white";

/**
 * What to show when `share` of the story (0 to 1) has been scrolled. The book
 * turns to the nearest page by itself, so it never rests half turned; the next
 * page only starts to lift as the scroll gets close to it.
 */
export const storyAt = (share) => {
  const exact = Math.min(1, Math.max(0, share)) * LAST;
  const part = Math.round(exact);
  const drift = exact - part; // from -0.5 to 0.5
  const lift = 0.13 * Math.sign(drift) * (2 * Math.abs(drift)) ** 3;
  return { part, page: Math.min(LAST, Math.max(0, part + lift)) };
};

/** /: what the app does, told by a project book that opens as you scroll. */
const LandingPage = () => {
  const { show, still } = useBook();
  const trackRef = useRef(null);
  const pinRef = useRef(null);
  const slotRef = useRef(null);
  const [part, setPart] = useState(0);
  const [reaching, reach] = useReach();
  const { enabled, session } = useSession();
  // Where accounts work, a logged-out visitor is offered the login first.
  const start = enabled && !session ? { to: "/login", state: { next: "/form" } } : { to: "/form" };

  const scrollRoom = () => trackRef.current.offsetHeight - pinRef.current.offsetHeight;

  useEffect(() => {
    const read = () => {
      const room = scrollRoom();
      const scrolled = HEADER_HEIGHT - trackRef.current.getBoundingClientRect().top;
      const now = storyAt(still || room <= 0 ? 0 : scrolled / room);
      setPart(now.part);
      show({
        slot: slotRef.current,
        page: now.page,
        ajar: reaching ? 1 : 0,
        // a resting book shows the end of the story
        project: still || now.part === LAST ? EXAMPLE : "",
      });
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    return () => {
      window.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
    };
  }, [show, still, reaching]);

  const goTo = (index, behavior) => {
    if (still) {
      trackRef.current.querySelectorAll(".story__part")[index].scrollIntoView({ block: "start" });
      return;
    }
    const top = window.scrollY + trackRef.current.getBoundingClientRect().top - HEADER_HEIGHT;
    window.scrollTo({ top: top + (index / LAST) * scrollRoom(), behavior });
  };
  const partProps = (index) => ({
    className: "story__part",
    "data-state": index === part ? "now" : index < part ? "past" : "next",
    // Tab can reach a link in a part that is not showing. Go there, so it can be seen.
    onFocus: () => { if (index !== part && !still) goTo(index, "auto"); },
  });

  return (
    <>
      <section ref={trackRef} aria-label="How it works" className="story">
        <div ref={pinRef} className="story__pin">
          <BookSlot ref={slotRef} className="story__slot" />
          <div className="story__text mx-auto w-full max-w-6xl px-4 sm:px-6">
            <div {...partProps(0)}>
              <h1 className="story__headline">Find the project that goes on the cover</h1>
              <p className="story__lead">
                Tell us your skills, interests and career goals, and get project ideas that fit.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-1">
                <Link {...start} className={startBtn} {...reach}>Generate ideas</Link>
                <button type="button" className={lookBtn} onClick={() => goTo(1, "smooth")}>See how it works</button>
              </div>
              <p className="mt-4 text-pretty text-sm text-white/80">
                No account needed. You use your own free Gemini API key.
              </p>
            </div>
            {STORY.map((item, i) => (
              <div key={item.title} {...partProps(i + 1)}>
                <h2 className="story__title">{item.title}</h2>
                <p className="story__lead">{item.text}</p>
                {i + 1 === LAST && <Link {...start} className={`${startBtn} mt-7`} {...reach}>Generate ideas</Link>}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="inside-title" className="sheet landing-index mx-auto max-w-6xl text-foreground">
        <h2 id="inside-title" className="text-balance text-3xl font-bold text-heading sm:text-4xl">What is inside</h2>
        <ol className="mt-8 border-t border-border">
          {(enabled ? [...INSIDE, TEAM] : INSIDE).map(([name, text], i) => (
            <li key={name} className="index-row grid gap-x-6 gap-y-0.5 py-4 sm:grid-cols-[14rem_minmax(0,1fr)] sm:items-baseline">
              <span aria-hidden="true" className="in-margin top-4 text-lg">{i + 1}</span>
              <h3 className="text-xl font-semibold text-heading">{name}</h3>
              <p className="text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>
        <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Link {...start} className={primaryBtn}>Generate ideas</Link>
          <p className="text-sm text-muted-foreground">
            Your projects are saved only in this browser{enabled && ", unless you share one with your team"}. The API key is never saved.
          </p>
        </div>
      </section>
    </>
  );
};

export default LandingPage;
