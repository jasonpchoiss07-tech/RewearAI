/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        offwhite: "#F4F0E8",
        forest: {
          DEFAULT: "#244B3C",
          dark: "#1B3A2E",
          light: "#2F6150",
        },
        beige: "#D7B98E",
        charcoal: "#242824",
        muted: "#777777",
        // Category accent colors (never used alone — always with label + icon)
        donate: "#2E7D4F",
        repair: "#C98A2B",
        recycle: "#A4553B",
      },
      fontFamily: {
        heading: ['"Manrope"', "system-ui", "sans-serif"],
        body: ['"Inter"', "system-ui", "sans-serif"],
      },
      boxShadow: {
        soft: "0 10px 30px -12px rgba(36, 40, 36, 0.18)",
        card: "0 4px 20px -8px rgba(36, 40, 36, 0.15)",
      },
      borderRadius: {
        xl: "1rem",
        "2xl": "1.5rem",
      },
      maxWidth: {
        content: "1200px",
      },
    },
  },
  plugins: [],
};
