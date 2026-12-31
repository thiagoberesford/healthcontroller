import React, { useEffect, useRef, useState } from "react";
import { C, setTheme, savedThemeIsLight } from "./theme.js";
import { api, SUPABASE_ENABLED, sbUser, sbSignOut, onSbAuthChange, sbHandleAuthCallback } from "./lib/api.js";
import { collectAllData, exportJson, exportCsvs } from "./lib/export.js";
import { importCsvFile } from "./lib/importCsv.js";
import LoginScreen from "./components/LoginScreen.jsx";
import OverviewTab from "./components/OverviewTab.jsx";
import TrainingTab from "./components/TrainingTab.jsx";
import BodyTab from "./components/BodyTab.jsx";
import NutritionTab from "./components/NutritionTab.jsx";
import ShoesTab from "./components/ShoesTab.jsx";
import LeiturasTab from "./components/leituras/LeiturasTab.jsx";
import CoachChat from "./components/CoachChat.jsx";
import TrackBackground from "./components/TrackBackground.jsx";
import { Chip, Portal } from "./components/ui.jsx";

const TABS = [
  { id: "overview", label: "Hoje", sub: "estatísticas de hoje e da última noite" },
  { id: "training", label: "Treinos", sub: "histórico, plano e análises" },
  { id: "body", label: "Corpo", sub: "composição e balança" },
  { id: "nutrition", label: "Nutrição", sub: "refeições e macros" },
  { id: "shoes", label: "Ténis", sub: "quilometragem por par" },
  { id: "leituras", label: "Leituras 2027", sub: "livros, artigos e metas de leitura" },
];

/* botão de ícone do shell (40px — alvo de toque >=44px com padding do contentor,
   sem moldura) */
function IconButton({ onClick, title, children, active }) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className="flex h-10 w-10 items-center justify-center rounded-md transition-colors"
      style={{ color: active ? C.text : C.muted, background: active ? C.glassStrong : "transparent" }}
    >
      {children}
    </button>
  );
}

export default function App() {
  /* o separador vive no hash (#overview, #training, …) — permite PWA
     shortcuts e deep links */
  const [tab, setTabRaw] = useState(() => {
    const h = window.location.hash.replace("#", "");
    return TABS.some((t) => t.id === h) ? h : "overview";
  });
  const setTab = (id) => {
    setTabRaw(id);
    try {
      window.history.replaceState(null, "", `#${id}`);
    } catch (e) {}
  };
  const [lightTheme, setLightTheme] = useState(savedThemeIsLight());
  /* aplica o tema guardado no arranque (a classe 'light' no <html>) —
     tem de ficar antes de qualquer early return (regras dos hooks) */
  useEffect(() => {
    setTheme(lightTheme);
  }, []);
  const [mode, setMode] = useState("local");
  const [user, setUser] = useState(SUPABASE_ENABLED ? undefined : null);
  const [recovery, setRecovery] = useState(false);
  const [meals, setMeals] = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exportMsg, setExportMsg] = useState(null);
  const [importMsg, setImportMsg] = useState(null);
  const importInputRef = useRef(null);
  /* o menu tem de viver no Portal (fixed) — dentro da .topbar sticky (z-30)
     ficaria por baixo do backdrop (z-40) e os cliques não chegavam */
  const gearWrapRef = useRef(null);
  const [menuPos, setMenuPos] = useState(null);
  useEffect(() => {
    if (!settingsOpen) {
      setMenuPos(null);
      return;
    }
    const r = gearWrapRef.current?.getBoundingClientRect();
    if (r) setMenuPos({ top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) });
  }, [settingsOpen]);

  /* E4: theme-color dinâmica ao alternar tema */
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", C.bg);
  }, [lightTheme]);

  useEffect(() => {
    if (!SUPABASE_ENABLED) return;
    // link de email (reset de password) chega com ?code= ou #access_token=...&type=recovery
    // (no fluxo de hash o setSession manual devolve "recovery"; no PKCE o evento PASSWORD_RECOVERY trata)
    sbHandleAuthCallback().then((mode) => {
      if (mode === "recovery") setRecovery(true);
    });
    sbUser().then((u) => {
      setUser(u);
      if (u) api.migrateLocalToSupabase();
    });
    return onSbAuthChange((u, ev) => {
      setUser(u);
      if (ev === "PASSWORD_RECOVERY") setRecovery(true);
      if (u) api.migrateLocalToSupabase();
    });
  }, []);

  useEffect(() => {
    (async () => {
      await api.probe();
      setMode(api.mode);
      setMeals(await api.listMeals());
    })();
  }, [refreshKey, user]);

  if (SUPABASE_ENABLED && user === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center" style={{ background: C.bg }}>
        <span className="text-sm" style={{ color: C.muted }}>A carregar…</span>
      </div>
    );
  }

  if (SUPABASE_ENABLED && recovery)
    return <LoginScreen recovery onRecoveryDone={() => setRecovery(false)} />;

  if (SUPABASE_ENABLED && !user) return <LoginScreen />;

  const current = TABS.find((t) => t.id === tab) || TABS[0];

  const toggleTheme = () =>
    setLightTheme((v) => {
      setTheme(!v);
      return !v;
    });

  const doExport = async (kind) => {
    setExportMsg("a exportar…");
    try {
      const data = await collectAllData();
      if (kind === "json") exportJson(data);
      else exportCsvs(data);
      setExportMsg(kind === "json" ? "JSON transferido" : "CSV transferidos");
    } catch (e) {
      setExportMsg("falhou a exportar");
    }
    setTimeout(() => setExportMsg(null), 2600);
  };

  const doImport = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImportMsg("a importar…");
    try {
      const r = await importCsvFile(file);
      setImportMsg(
        r.imported > 0
          ? `${r.imported} ${r.kind} importados${r.skipped ? ` (${r.skipped} ignorados)` : ""}`
          : `não reconhecido${r.detail ? `: ${r.detail}` : ""}`,
      );
      if (r.imported > 0) setRefreshKey((k) => k + 1);
    } catch (err) {
      setImportMsg("falhou a ler o ficheiro");
    }
    setTimeout(() => setImportMsg(null), 4500);
  };

  const menuRow = (onClick, icon, label, extra) => (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] font-medium transition-colors hover:bg-[var(--glass-strong)]"
      style={{ color: C.text }}
    >
      <span style={{ color: C.muted, display: "flex" }}>{icon}</span>
      <span className="flex-1 truncate">{label}</span>
      {extra}
    </button>
  );

  const ic = (path, size = 15) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {path}
    </svg>
  );

  const settingsMenu = settingsOpen && (
    <Portal>
      <div className="fixed inset-0 z-40" onClick={() => setSettingsOpen(false)} />
      <div
        className="anim-pop fixed z-50 w-64 rounded-xl p-2"
        style={{
          top: menuPos?.top ?? 44,
          right: menuPos?.right ?? 8,
          background: C.pop,
          border: `1px solid ${C.glassBorder}`,
          backdropFilter: "var(--glass-blur)",
          WebkitBackdropFilter: "var(--glass-blur)",
          boxShadow: "var(--shadow-lift)",
        }}
      >
        {menuRow(
          toggleTheme,
          lightTheme ? ic(<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>) : ic(<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />),
          "Tema",
          <span className="text-[11px]" style={{ color: C.muted }}>{lightTheme ? "claro" : "escuro"}</span>,
        )}
        {menuRow(() => setRefreshKey((k) => k + 1), ic(<><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 3v6h-6" /></>), "Atualizar dados")}
        <div className="my-1.5" style={{ borderTop: `1px solid ${C.hair}` }} />
        <div className="px-2.5 py-1.5">
          <p className="micro">conta</p>
          <p className="mt-1 truncate text-[12px]" style={{ color: C.text }} title={user?.email || "modo local"}>
            {user?.email || "modo local (navegador)"}
          </p>
          <div className="mt-1.5 flex items-center gap-2">
            <Chip tone={mode === "backend" ? "ok" : "accent"}>{mode === "backend" ? "backend" : "local"}</Chip>
            {user && (
              <button onClick={() => sbSignOut()} className="text-[11px] font-semibold" style={{ color: C.muted }}>
                sair
              </button>
            )}
          </div>
        </div>
        <div className="my-1.5" style={{ borderTop: `1px solid ${C.hair}` }} />
        {menuRow(() => doExport("json"), ic(<path d="M12 3v12m0 0l-4-4m4 4l4-4M4 21h16" />), "Exportar JSON")}
        {menuRow(() => doExport("csv"), ic(<path d="M12 3v12m0 0l-4-4m4 4l4-4M4 21h16" />), "Exportar CSV")}
        {menuRow(() => importInputRef.current?.click(), ic(<path d="M12 15V3m0 0L8 7m4-4l4 4M4 21h16" />), "Importar CSV")}
        <input ref={importInputRef} type="file" accept=".csv,text/csv,text/plain" className="hidden" onChange={doImport} />
        {(exportMsg || importMsg) && (
          <p className="px-2.5 pb-1 pt-1 text-[11px]" style={{ color: C.muted }}>
            {exportMsg || importMsg}
          </p>
        )}
      </div>
    </Portal>
  );

  return (
    <div className="isolate min-h-screen" style={{ background: C.bg }}>
      <TrackBackground />

      <div className="mx-auto max-w-[1180px] px-4 pb-24 pt-4 sm:px-8 sm:pt-6">
        {/* ---- barra superior: pills + botão de definições no fim da linha ---- */}
        <div className="topbar">
          <div ref={gearWrapRef} className="relative order-2 flex h-[34px] shrink-0 items-center rounded-md">
            <IconButton onClick={() => setSettingsOpen((v) => !v)} title="Definições" active={settingsOpen}>
              {ic(
                <>
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.09a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.09a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1z" />
                </>,
                16,
              )}
            </IconButton>
            {settingsMenu}
          </div>

          {/* ---- tabs como pills, acima do título ---- */}
          <nav className="order-1 flex flex-1 gap-1.5 overflow-x-auto pb-1" aria-label="Secções">
          {TABS.map((t) => {
            const on = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                aria-current={on ? "page" : undefined}
                className="flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-[13px] transition-[background-color,color,border-color,box-shadow]"
                style={{
                  background: on ? "var(--glass-strong)" : "var(--bg)",
                  color: on ? C.text : C.muted,
                  fontWeight: on ? 650 : 500,
                  border: `1px solid ${on ? C.glassBorder : C.hair}`,
                  boxShadow: on ? "var(--shadow-card)" : "none",
                }}
              >
                <TabIcon id={t.id} active={on} size={15} />
                <span className="whitespace-nowrap">{t.label}</span>
              </button>
            );
          })}
          </nav>
        </div>

        <header className="mb-5 mt-4">
          <h1 className="truncate text-[22px] font-semibold leading-tight sm:text-[26px]" style={{ color: C.text }}>
            {current.label}
          </h1>
          <p className="mt-0.5 text-xs" style={{ color: C.muted }}>
            {current.sub}
          </p>
        </header>

        <div key={tab} className="anim-rise">
        {tab === "overview" && (
          <OverviewTab
            meals={meals}
            refreshKey={refreshKey}
            onOpenTraining={() => setTab("training")}
          />
        )}
        {tab === "training" && <TrainingTab refreshKey={refreshKey} />}
        {tab === "body" && <BodyTab onSaved={() => setRefreshKey((k) => k + 1)} refreshKey={refreshKey} />}
        {tab === "nutrition" && (
          <NutritionTab
            meals={meals}
            refreshKey={refreshKey}
            addMeal={() => setRefreshKey((k) => k + 1)}
            removeMeal={() => setRefreshKey((k) => k + 1)}
          />
        )}
        {tab === "shoes" && <ShoesTab refreshKey={refreshKey} />}
        {tab === "leituras" && <LeiturasTab mode={mode} />}
        </div>

        <footer className="mt-10 text-[11px]" style={{ color: C.muted }}>
          Treinos: arquivo Garmin (7 anos) + Suunto em direto · nutrição com LLM · plano Treinus ·
          balança Xiaomi BLE — tudo no Supabase (login)
        </footer>
      </div>

      {SUPABASE_ENABLED && user && <CoachChat />}
    </div>
  );
}

/* ícones dos separadores: traço 1.7, sem preenchimento, conjunto coerente */
function TabIcon({ id, active, size = 16 }) {
  const stroke = active ? C.text : C.muted;
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    strokeWidth: 1.7,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    stroke,
  };
  switch (id) {
    case "overview":
      return (
        <svg {...common}>
          <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
        </svg>
      );
    case "training":
      return (
        <svg {...common}>
          <circle cx="12" cy="13.5" r="7" />
          <path d="M12 10v3.5l2.5 2M9.5 3h5M12 3v3.5" />
        </svg>
      );
    case "body":
      return (
        <svg {...common}>
          <circle cx="12" cy="7.5" r="3.5" />
          <path d="M5 20.5c1.4-4 4-6 7-6s5.6 2 7 6" />
        </svg>
      );
    case "nutrition":
      return (
        <svg {...common}>
          <path d="M4 2.5v6a2.5 2.5 0 0 0 5 0v-6M6.5 2.5V21.5" />
          <path d="M19.5 15V2.5a4.5 4.5 0 0 0-4 4.5v6a2 2 0 0 0 2 2h2Zm0 0v6.5" />
        </svg>
      );
    case "shoes":
      return (
        <svg {...common}>
          <path d="M3 16.5V9l4 1.5c1.5.5 2.5 1.5 4 1.5 4 0 8 1.5 9.5 3.5.8 1 .5 2 .5 2H3z" />
          <path d="M3 19.5h18" />
        </svg>
      );
    case "leituras":
      return (
        <svg {...common}>
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15.5H6.5A2.5 2.5 0 0 0 4 21z" />
          <path d="M4 21a2.5 2.5 0 0 1 2.5-2.5H20" />
          <path d="M8.5 7.5h7M8.5 11h5" />
        </svg>
      );
    default:
      return null;
  }
}
