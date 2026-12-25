import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import "./index.css";

/* qualquer erro de render mostra mensagem + botão em vez de página branca */
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { err: null };
  }
  static getDerivedStateFromError(err) {
    return { err };
  }
  render() {
    if (this.state.err) {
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
          <div style={{ maxWidth: 480 }}>
            <p style={{ fontWeight: 700, marginBottom: 8 }}>Algo correu mal ao carregar a app.</p>
            <p style={{ fontSize: 13, color: "var(--red)", wordBreak: "break-word" }}>
              {String(this.state.err?.message || this.state.err)}
            </p>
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
