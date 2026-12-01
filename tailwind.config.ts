import type { Config } from "tailwindcss";

/**
 * The theme tokens in globals.css are raw `oklch()` CSS variables, which
 * Tailwind v3 can't apply opacity modifiers to (e.g. `ring-ring/50`).
 * `color-mix` keeps both the plain token and the `/opacity` variants working.
 */
const themed = (variable: string) =>
  `color-mix(in oklab, var(${variable}) calc(<alpha-value> * 100%), transparent)`;

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      container: {
        center: true,
        screens: {
          xl: "1152px",
          "2xl": "1152px",
        },
      },
      colors: {
        ink: "#121B2E",
        wine: "#74222C",
        gold: "#D8B36A",
        mist: "#F6F4EE",
        background: themed("--background"),
        foreground: themed("--foreground"),
        card: themed("--card"),
        "card-foreground": themed("--card-foreground"),
        popover: themed("--popover"),
        "popover-foreground": themed("--popover-foreground"),
        primary: {
          50: "#EDF1FF",
          100: "#DCE4FF",
          200: "#BDC9FF",
          300: "#90A7FF",
          400: "#5D7BFF",
          500: "#3157F0",
          600: "#0839D8",
          700: "#062CA8",
          800: "#082781",
          900: "#071D5F",
          950: "#030F37",
          DEFAULT: "#0839D8",
          foreground: "#FFFFFF",
        },
        secondary: {
          50: "#FBFFE8",
          100: "#F5FFC8",
          200: "#EDFF9D",
          300: "#E3FF66",
          400: "#DCFF32",
          500: "#D4FF00",
          600: "#AED500",
          700: "#87A900",
          800: "#698300",
          900: "#4F6200",
          950: "#283300",
          DEFAULT: "#D4FF00",
          foreground: "#0839D8",
        },
        muted: themed("--muted"),
        "muted-foreground": themed("--muted-foreground"),
        accent: themed("--accent"),
        "accent-foreground": themed("--accent-foreground"),
        destructive: themed("--destructive"),
        border: themed("--border"),
        input: themed("--input"),
        ring: themed("--ring"),
      },
      fontFamily: {
        display: ["var(--font-display)", "sans-serif"],
        body: ["var(--font-body)", "sans-serif"],
      },
      boxShadow: {
        glow: "0 20px 70px rgba(18,27,46,.14)",
      },
      borderWidth: {
        hairline: "0.5px",
      },
      // Tailwind v3 replacement for the tw-animate-css enter/exit utilities,
      // which only run under Tailwind v4.
      keyframes: {
        "tw-enter": {
          from: {
            opacity: "var(--tw-enter-opacity, 1)",
            translate:
              "var(--tw-enter-translate-x, 0) var(--tw-enter-translate-y, 0)",
            scale: "var(--tw-enter-scale, 1)",
            filter: "blur(var(--tw-enter-blur, 0))",
          },
        },
        "tw-exit": {
          to: {
            opacity: "var(--tw-exit-opacity, 1)",
            translate:
              "var(--tw-exit-translate-x, 0) var(--tw-exit-translate-y, 0)",
            scale: "var(--tw-exit-scale, 1)",
            filter: "blur(var(--tw-exit-blur, 0))",
          },
        },
      },
      animation: {
        in: "tw-enter var(--tw-animation-duration, 150ms) ease",
        out: "tw-exit var(--tw-animation-duration, 150ms) ease",
      },
    },
  },
  plugins: [],
} satisfies Config;
