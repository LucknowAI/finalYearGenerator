import React from "react";
import {
  LuCalendarRange, LuChartLine, LuCrown, LuFileText, LuGraduationCap,
  LuLayers, LuLightbulb, LuPackage, LuRocket, LuTriangleAlert, LuUserCheck,
} from "react-icons/lu";
import { renderMarkdown } from "../../services/markdown";

export const Markdown = ({ source, className = "" }) => (
  <div className={`markdown-body ${className}`} dangerouslySetInnerHTML={{ __html: renderMarkdown(source) }} />
);

// How each kind of section looks, chosen from its heading.
const KINDS = [
  { test: /why|fit/i, icon: LuUserCheck, style: "md-checks", tone: "success" },
  { test: /roadmap|implementation|timeline|week/i, icon: LuCalendarRange, style: "md-timeline" },
  { test: /challenge|risk/i, icon: LuTriangleAlert, style: "md-callouts", tone: "accent" },
  { test: /tech|stack|architecture/i, icon: LuLayers },
  { test: /problem|solution|summary|overview/i, icon: LuLightbulb },
  { test: /learning|outcome/i, icon: LuGraduationCap, style: "md-checks" },
  { test: /resource|requirement/i, icon: LuPackage },
  { test: /metric|success|evaluation/i, icon: LuChartLine },
  { test: /future|extension|next/i, icon: LuRocket },
];
const kindOf = (title) => KINDS.find((k) => k.test.test(title)) || { icon: LuFileText };

const TONES = {
  success: "!text-success",
  accent: "!text-accent",
  primary: "",
};

export const sectionId = (prefix, title) =>
  `${prefix}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;

/** One ruled entry: icon in the margin, heading, then the text (beside it when there is room). */
export const SectionEntry = ({ title, body, id, stacked }) => {
  const kind = kindOf(title);
  const Icon = kind.icon;
  return (
    <section
      id={id}
      aria-label={title}
      className={`relative scroll-mt-36 border-t border-border py-7 ${stacked ? "" : "lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8"}`}
    >
      <span aria-hidden="true" className={`in-margin top-8 ${TONES[kind.tone || "primary"]}`}><Icon className="h-5 w-5" /></span>
      <h3 className="mb-3 text-lg font-bold leading-snug text-heading">{title}</h3>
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
    <span className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold ring-1 ${DIFFICULTY_TONE[key]}`}>
      {value}
    </span>
  );
};

export const RecommendedBadge = () => (
  <span className="inline-flex items-center gap-1 rounded bg-accent px-2 py-0.5 text-xs font-bold text-card">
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

/** One idea in the comparison index. */
export const CompareRow = ({ idea, meta, selected, recommended, onSelect }) => (
  <li className="index-row" data-selected={selected}>
    <span
      aria-hidden="true"
      className={`in-margin top-4 ${selected ? "!text-primary dark:!text-heading" : ""}`}
    >
      <span className="text-2xl leading-8">{idea.number}</span>
    </span>
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className="grid w-full gap-x-8 gap-y-3 py-4 text-left md:grid-cols-[minmax(0,1fr)_15rem]"
    >
      <span className="block min-w-0">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-display text-xl font-semibold leading-8 text-heading">{idea.title}</span>
          <DifficultyBadge value={meta.difficulty} />
          {recommended && <RecommendedBadge />}
        </span>
        {meta.pitch && <span className="mt-1 block max-w-[72ch] text-sm leading-relaxed text-muted-foreground">{meta.pitch}</span>}
      </span>
      <span className="block">
        <TechChips items={meta.tech.slice(0, 5)} />
        <span className={`no-print mt-2 block text-sm font-semibold ${selected ? "text-foreground" : "text-primary underline underline-offset-4 dark:text-heading"}`}>
          {selected ? "Showing full plan below" : "See full plan"}
        </span>
      </span>
    </button>
  </li>
);
