import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
    "./styles/**/*.css"
  ],
  theme: {
    extend: {
      colors: {
        ink: "var(--ink)",
        surface: "var(--surface)",
        accent: "var(--accent)",
        mint: "var(--mint)",
        sky: "var(--sky)"
      },
      boxShadow: {
        card: "0 18px 45px rgba(4, 8, 12, 0.14)"
      }
    }
  },
  plugins: []
};

export default config;
