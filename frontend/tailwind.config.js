/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx}",
    "./components/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: "#14213D",
        amber: "#C88A00",
        amberbg: "#FBF1DC",
        teal: "#0F766E",
        tealbg: "#E7F5F3",
        red: "#B83B3B",
        redbg: "#FDECEC",
        muted: "#6B7280",
        // Brand refresh tokens — kept separate from `ink` on purpose:
        // `ink`/`text-ink` is still the system's primary text color
        // (#14213D) used everywhere, while `brand-primary` is only for
        // active/selected UI states and brand accents.
        "brand-primary": "#EE291E",
        "brand-primary-dark": "#8A1015",
        // Alternative accent for active/selected states where the brand red
        // reads as a warning rather than "currently selected" (red is
        // already load-bearing for overdue/error states elsewhere on the
        // dashboard) — use this instead of brand-primary in those spots.
        "brand-accent": "#2563EB",
      },
      fontFamily: {
        sans: ["var(--font-prompt)", "var(--font-plex-thai)", "var(--font-plex)", "sans-serif"],
      },
    },
  },
  plugins: [],
};
