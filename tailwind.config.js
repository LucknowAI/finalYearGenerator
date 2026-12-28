/** @type {import('tailwindcss').Config} */
const token = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

module.exports = {
  darkMode: "class",
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: token("primary"), hover: token("primary-hover"), foreground: token("on-primary") },
        accent: token("accent"),
        background: token("background"),
        foreground: token("foreground"),
        card: token("card"),
        muted: { DEFAULT: token("muted"), foreground: token("muted-foreground") },
        border: token("border"),
        input: token("input"),
        destructive: token("destructive"),
        success: token("success"),
        heading: token("heading"),
      },
      fontFamily: {
        sans: ['"Public Sans"', "ui-sans-serif", "system-ui", "sans-serif"],
        display: ['"Zilla Slab"', "Rockwell", "Georgia", "serif"],
      },
      keyframes: {
        fadeIn: {
          from: { opacity: "0", transform: "translateY(6px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      // Paper and board: corners stay tight, and panels sit flat on the page.
      borderRadius: { lg: "4px", xl: "5px", "2xl": "6px", "3xl": "8px" },
      boxShadow: { card: "none" },
    },
  },
  plugins: [],
}
