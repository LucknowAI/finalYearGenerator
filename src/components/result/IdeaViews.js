import React from "react";
import {
  LuArrowRight, LuCalendarRange, LuChartLine, LuCrown, LuFileText, LuGraduationCap,
  LuLayers, LuLightbulb, LuPackage, LuRocket, LuTriangleAlert, LuUserCheck,
} from "react-icons/lu";
import { renderMarkdown } from "../../services/markdown";

export const Markdown = ({ source, className = "" }) => (
  <div className={`markdown-body ${className}`} dangerouslySetInnerHTML={{ __html: renderMarkdown(source) }} />
);

// How each kind of section looks, chosen from its heading.
const KINDS = [
  { test: /why|fit/i, icon: LuUserCheck, style: "md-checks", tone: "success" },
  { test: /roadmap|implementation|timeline|week/i, icon: LuCalendarRange, style: "md-timeline", wide: true },
  { test: /challenge|risk/i, icon: LuTriangleAlert, style: "md-callouts", tone: "accent", wide: true },
  { test: /tech|stack|architecture/i, icon: LuLayers, wide: true },
  { test: /problem|solution|summary|overview/i, icon: LuLightbulb },
  { test: /learning|outcome/i, icon: LuGraduationCap, style: "md-checks" },
  { test: /resource|requirement/i, icon: LuPackage },
  { test: /metric|success|evaluation/i, icon: LuChartLine },
  { test: /future|extension|next/i, icon: LuRocket },
];
const kindOf = (title) => KINDS.find((k) => k.test.test(title)) || { icon: LuFileText };

const TONES = {
  success: "bg-success/10 text-success",
  accent: "bg-accent/10 text-accent",
  primary: "bg-primary/10 text-primary dark:text-heading",
};

export const sectionId = (prefix, title) =>
  `${prefix}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;

export const SectionCard = ({ title, body, id }) => {
  const kind = kindOf(title);
  const Icon = kind.icon;
  return (
    <section
      id={id}
      aria-label={title}
      className={`scroll-mt-28 rounded-2xl border border-border bg-card p-5 shadow-card sm:p-6 ${kind.wide ? "md:col-span-2" : ""}`}
    >
      <h3 className="mb-4 flex items-center gap-2.5 text-base font-bold text-heading">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${TONES[kind.tone || "primary"]}`}>
          <Icon aria-hidden="true" className="h-5 w-5" />
        </span>
        {title}
      </h3>
      <Markdown source={body} className={`markdown-compact ${kind.style || ""}`} />
    </section>
  );
};

const DIFFICULTY_TONE = {
  easy: "bg-success/10 text-success ring-success/30",
  medium: "bg-primary/10 text-primary ring-primary/30 dark:text-heading",
  hard: "bg-accent/10 text-accent ring-accent/30",
};

export const DifficultyBadge = ({ value }) => {
  if (!value) return null;
  const key = /easy/i.test(value) ? "easy" : /hard|advanced/i.test(value) ? "hard" : "medium";
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${DIFFICULTY_TONE[key]}`}>
      {value}
    </span>
  );
};

export const RecommendedBadge = () => (
  <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-white">
    <LuCrown aria-hidden="true" className="h-3.5 w-3.5" />
    Our pick
  </span>
);

export const TechChips = ({ items }) =>
  items && items.length ? (
    <span className="flex flex-wrap gap-1.5">
      <span className="sr-only">Main technologies: </span>
      {items.map((t) => (
        <span key={t} className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
          {t}
        </span>
      ))}
    </span>
  ) : null;

/** One idea in the side-by-side comparison. */
export const CompareCard = ({ idea, meta, selected, recommended, onSelect }) => (
  <li className="flex">
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`group relative flex w-full flex-col rounded-2xl border bg-card p-5 text-left shadow-card transition-all duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
        selected ? "border-primary ring-2 ring-primary" : "border-border hover:border-primary/50"
      }`}
    >
      <span className="mb-3 flex flex-wrap items-center gap-2">
        <span
          className={`grid h-8 w-8 place-items-center rounded-lg text-sm font-bold ${
            selected ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary dark:text-heading"
          }`}
        >
          {idea.number}
        </span>
        <DifficultyBadge value={meta.difficulty} />
        {recommended && <RecommendedBadge />}
      </span>
      <span className="mb-2 block text-balance text-lg font-bold leading-snug text-heading">{idea.title}</span>
      {meta.pitch && <span className="mb-4 block text-sm leading-relaxed text-muted-foreground">{meta.pitch}</span>}
      <span className="mt-auto block">
        <TechChips items={meta.tech.slice(0, 5)} />
        <span
          className={`mt-4 inline-flex items-center gap-1.5 text-sm font-semibold ${
            selected ? "text-primary dark:text-heading" : "text-muted-foreground group-hover:text-foreground"
          }`}
        >
          {selected ? "Showing full plan below" : "See full plan"}
          <LuArrowRight aria-hidden="true" className="h-4 w-4" />
        </span>
      </span>
    </button>
  </li>
);
