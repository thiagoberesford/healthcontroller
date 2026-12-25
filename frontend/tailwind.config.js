/** @type {import('tailwindcss').Config} */
/* Cores mapeadas para as CSS vars de index.css — nunca literais aqui:
   a troca de tema (classe .light no <html>) repinta tudo. */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        bg: "var(--bg)",
        card: "var(--card)",
        card2: "var(--card2)",
        border: "var(--border)",
        ink: "var(--text)",
        muted: "var(--muted)",
        cyan: "var(--cyan)",
        teal: "var(--teal)",
        sky: "var(--sky)",
        blue: "var(--blue)",
        orange: "var(--orange)",
        green: "var(--green)",
        purple: "var(--purple)",
        pink: "var(--pink)",
        red: "var(--red)",
      },
    },
  },
  plugins: [],
};
