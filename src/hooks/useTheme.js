import React, { createContext, useContext, useEffect, useState } from "react";
import { loadTheme, saveTheme } from "../services/storage";

const systemPrefersDark = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-color-scheme: dark)").matches;

const ThemeContext = createContext({ theme: "light", toggleTheme: () => {} });

/**
 * App-wide light/dark theme. Remembers the choice and defaults to the
 * operating system's setting. Works with Tailwind's `darkMode: "class"`.
 */
export const ThemeModeProvider = ({ children }) => {
  const [theme, setTheme] = useState(
    () => loadTheme() || (systemPrefersDark() ? "dark" : "light")
  );

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    saveTheme(theme);
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === "dark" ? "light" : "dark"));

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

const useTheme = () => useContext(ThemeContext);

export default useTheme;
