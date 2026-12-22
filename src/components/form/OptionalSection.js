import React from "react";
import { LuChevronDown } from "react-icons/lu";

/**
 * A collapsed panel of optional questions. Shows how many are answered so
 * the student can see at a glance what they have added.
 */
const OptionalSection = ({ icon: Icon, title, description, answered, total, defaultOpen, children }) => (
  <details open={defaultOpen} className="group mb-3 rounded-2xl border border-border bg-card open:shadow-card">
    <summary className="flex min-h-[64px] cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary dark:text-heading">
        <Icon aria-hidden="true" className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-foreground">{title}</span>
        <span className="block text-sm text-muted-foreground">{description}</span>
      </span>
      <span
        className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
          answered > 0 ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"
        }`}
      >
        {answered}/{total}
      </span>
      <LuChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
    </summary>
    <div className="border-t border-border px-4 pb-1 pt-5">{children}</div>
  </details>
);

export default OptionalSection;
