import React from "react";
import { NavLink } from "react-router-dom";
import { LuHistory, LuMoon, LuSun, LuClipboardList, LuFolderKanban, LuUser } from "react-icons/lu";
import useSession from "../../hooks/useSession";
import useTheme from "../../hooks/useTheme";

const navClass = ({ isActive }) =>
  `no-print inline-flex h-12 items-center gap-2 rounded-t-3xl px-3 text-sm font-semibold transition-colors duration-150 sm:px-4 ${
    isActive ? "bg-background text-heading" : "text-white hover:bg-white/15"
  }`;

/** Shared top bar: brand, theme switch, and the pages as index tabs joined to the sheet below. */
const AppHeader = () => {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const { enabled, session } = useSession();

  return (
    <header className="no-print cloth cloth-header sticky top-0 z-30 text-white">
      <div className="mx-auto flex h-[61px] max-w-6xl items-end justify-between gap-1 px-3 sm:px-6">
        <NavLink to="/" className="flex h-12 items-center gap-2 rounded-xl sm:gap-3 sm:pr-2">
          {/* The label on the register's cover */}
          <span aria-hidden="true" className="label-mark hidden min-[400px]:block" />
          <span className="whitespace-nowrap font-display text-base font-bold leading-none sm:text-xl">
            Final Year <span className="block sm:inline">Project Generator</span>
          </span>
        </NavLink>

        <nav aria-label="Main" className="flex items-end sm:gap-1">
          <NavLink to="/form" className={navClass}>
            <LuClipboardList aria-hidden="true" className="h-4 w-4" />
            <span className="sr-only md:not-sr-only">Form</span>
          </NavLink>
          <NavLink to="/projects" className={navClass}>
            <LuFolderKanban aria-hidden="true" className="h-4 w-4" />
            <span className="sr-only md:not-sr-only">Projects</span>
          </NavLink>
          <NavLink to="/history" className={navClass}>
            <LuHistory aria-hidden="true" className="h-4 w-4" />
            <span className="sr-only md:not-sr-only">History</span>
          </NavLink>
          {enabled && (
            <NavLink to="/login" className={navClass}>
              <LuUser aria-hidden="true" className="h-4 w-4" />
              <span className="sr-only whitespace-nowrap lg:not-sr-only">{session ? "Account" : "Log in"}</span>
            </NavLink>
          )}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            className="grid h-12 w-11 place-items-center rounded-xl text-white transition-colors duration-150 hover:bg-white/15"
          >
            {isDark ? <LuSun aria-hidden="true" className="h-5 w-5" /> : <LuMoon aria-hidden="true" className="h-5 w-5" />}
          </button>
        </nav>
      </div>
    </header>
  );
};

export default AppHeader;
