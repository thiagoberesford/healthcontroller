import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import "./index.css";

/* título/branding configurável (VITE_APP_TITLE) — para renomear o projeto
   (ex.: quando o repositório mudar de nome) basta mudar a variável */
const APP_TITLE = import.meta.env.VITE_APP_TITLE || "Health Controller";
document.title = APP_TITLE;
try {
  const meta = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (meta) meta.setAttribute("content", APP_TITLE.slice(0, 12));
} catch (e) {}

/* qualquer erro de render mostra mensagem + botão em vez de página branca */
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { err: null };
  }
  static getDerivedStateFromError(err) {
    return { err };
  }
  componentDidCatch(err, info) {
    try {
      localStorage.setItem(
        "hc-last-error",
        `${err?.message || err}\n${err?.stack || ""}\n${info?.componentStack || ""}`,
      );
    } catch (e) {}
    console.error(err, info);
  }
  render() {
    if (this.state.err) {
      const err = this.state.err;
      return (
        <div
          style={{
            minHeight: "100vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "var(--bg)",
            color: "var(--text)",
            fontFamily: "system-ui, sans-serif",
            padding: 24,
          }}
        >
          <div style={{ maxWidth: 560, width: "100%" }}>
            <p style={{ fontWeight: 700, marginBottom: 8 }}>Algo correu mal ao carregar a app.</p>
            <p style={{ fontSize: 13, color: "var(--red)", wordBreak: "break-word" }}>
              {String(err?.message || err)}
            </p>
            {err?.stack && (
              <pre
                style={{
                  marginTop: 8,
                  maxHeight: 180,
                  overflow: "auto",
                  fontSize: 10,
                  color: "var(--muted)",
                  background: "var(--card)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  padding: 8,
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-all",
                }}
              >
                {String(err.stack).split("\n").slice(0, 20).join("\n")}
              </pre>
            )}
            <button
              onClick={() => location.reload()}
              style={{
                marginTop: 12,
                padding: "8px 16px",
                borderRadius: 8,
                border: "none",
                background: "var(--teal)",
                color: "var(--accent-ink)",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Recarregar
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/* erros fora do render (effects, eventos, promises) também ficam registados */
window.addEventListener("error", (e) => {
  try {
    localStorage.setItem("hc-last-error", `${e.message}\n${e.error?.stack || ""}`);
  } catch (err) {}
});
window.addEventListener("unhandledrejection", (e) => {
  try {
    localStorage.setItem("hc-last-error", `unhandledrejection: ${e.reason?.message || e.reason}\n${e.reason?.stack || ""}`);
  } catch (err) {}
});

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

// tema guardado antes do primeiro render (evita flash de cor)
try {
  document.documentElement.classList.toggle(
    "light",
    localStorage.getItem("hc-theme") === "light",
  );
} catch (e) {}

// PWA: registar o service worker (criterio de instalavel)
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: "none" })
      .catch(() => {});
  });
}
