import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        night: { DEFAULT: "#07070c", 2: "#0d0d16", 3: "#14141f" },
        mist: "#e9e8f5",
        violet: "#8b5cf6",
        cyan: "#22d3ee",
        rose: "#f472b6",
        amber: "#fbbf24",
        lime: "#a3e635",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      transitionTimingFunction: { out: "cubic-bezier(0.16, 1, 0.3, 1)" },
    },
  },
  plugins: [],
} satisfies Config;
