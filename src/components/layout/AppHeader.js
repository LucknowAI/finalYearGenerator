import React from "react";
import { NavLink } from "react-router-dom";
import { LuGraduationCap, LuHistory, LuMoon, LuSun, LuClipboardList, LuFolderKanban } from "react-icons/lu";
import useTheme from "../../hooks/useTheme";

const navClass = ({ isActive }) =>
  `no-print inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-sm font-semibold transition-colors duration-150 ${
    isActive
      ? "bg-primary/10 text-primary dark:text-heading"
      : "text-muted-foreground hover:bg-muted hover:text-foreground"
  }`;

/** Shared top bar: brand, navigation and theme switch on every page. */
const AppHeader = () => {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <header className="no-print sticky top-0 z-30 border-b border-border/70 bg-background/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2 sm:px-6">
        <NavLink to="/" className="flex min-h-[44px] items-center gap-2.5 rounded-xl pr-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <LuGraduationCap aria-hidden="true" className="h-5 w-5" />
          </span>
          <span className="leading-tight">
            <span className="block text-sm font-extrabold text-heading sm:text-base">Final Year</span>
            <span className="block text-xs text-muted-foreground">Project Generator</span>
          </span>
        </NavLink>

        <nav aria-label="Main" className="flex items-center gap-1">
          <NavLink to="/" end className={navClass}>
            <LuClipboardList aria-hidden="true" className="h-4 w-4" />
            <span className="hidden sm:inline">Form</span>
          </NavLink>
          <NavLink to="/projects" className={navClass}>
            <LuFolderKanban aria-hidden="true" className="h-4 w-4" />
            <span className="hidden sm:inline">Projects</span>
          </NavLink>
          <NavLink to="/history" className={navClass}>
            <LuHistory aria-hidden="true" className="h-4 w-4" />
            <span className="hidden sm:inline">History</span>
          </NavLink>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            className="grid h-11 w-11 place-items-center rounded-xl text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
          >
            {isDark ? <LuSun aria-hidden="true" className="h-5 w-5" /> : <LuMoon aria-hidden="true" className="h-5 w-5" />}
          </button>
        </nav>
      </div>
    </header>
  );
};

export default AppHeader;
