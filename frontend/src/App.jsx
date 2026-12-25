import React, { useEffect, useRef, useState } from "react";
import { C, setTheme, savedThemeIsLight } from "./theme.js";
import { api, SUPABASE_ENABLED, sbUser, sbSignOut, onSbAuthChange } from "./lib/api.js";
import { collectAllData, exportJson, exportCsvs } from "./lib/export.js";
import { importCsvFile } from "./lib/importCsv.js";
import LoginScreen from "./components/LoginScreen.jsx";
import OverviewTab from "./components/OverviewTab.jsx";
import TrainingTab from "./components/TrainingTab.jsx";
import BodyTab from "./components/BodyTab.jsx";
import NutritionTab from "./components/NutritionTab.jsx";
import ShoesTab from "./components/ShoesTab.jsx";
import CoachChat from "./components/CoachChat.jsx";
import { Chip } from "./components/ui.jsx";

const TABS = [
  { id: "overview", label: "Visão geral", sub: "prontidão, sono e carga de hoje" },
  { id: "training", label: "Treinos", sub: "histórico, plano e análises" },
  { id: "body", label: "Corpo", sub: "composição e balança" },
  { id: "nutrition", label: "Nutrição", sub: "refeições e macros" },
  { id: "shoes", label: "Ténis", sub: "quilometragem por par" },
];

/* botão de ícone do shell (32px, sem moldura — hairline só no hover) */
function IconButton({ onClick, title, children, active }) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className="flex h-8 w-8 items-center justify-center rounded-md transition-colors"
      style={{ color: active ? C.text : C.muted, background: active ? C.glassStrong : "transparent" }}
    >
      {children}
    </button>
  );
}

export default function App() {
  const [tab, setTab] = useState("overview");
  const [lightTheme, setLightTheme] = useState(savedThemeIsLight());
  const [mode, setMode] = useState("local");
  const [user, setUser] = useState(SUPABASE_ENABLED ? undefined : null);
  const [meals, setMeals] = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [accountOpen, setAccountOpen] = useState(false);
  const [exportMsg, setExportMsg] = useState(null);
  const [importMsg, setImportMsg] = useState(null);
  const importInputRef = useRef(null);

  /* E4: theme-color dinâmica ao alternar tema */
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", C.bg);
  }, [lightTheme]);

  useEffect(() => {
    if (!SUPABASE_ENABLED) return;
    sbUser().then((u) => {
      setUser(u);
      if (u) api.migrateLocalToSupabase();
    });
    return onSbAuthChange(setUser);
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

  if (SUPABASE_ENABLED && !user) return <LoginScreen />;

  const current = TABS.find((t) => t.id === tab) || TABS[0];

  const themeButton = (
    <IconButton
      onClick={() => {
        setLightTheme((v) => {
          setTheme(!v);
          return !v;
        });
      }}
      title="Alternar tema"
    >
      {lightTheme ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
      )}
    </IconButton>
  );

  const refreshButton = (
    <IconButton onClick={() => setRefreshKey((k) => k + 1)} title="Atualizar dados">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 12a9 9 0 1 1-3-6.7" />
        <path d="M21 3v6h-6" />
      </svg>
    </IconButton>
  );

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

  const exportButtons = (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
      <button
        onClick={() => doExport("json")}
        className="rounded-md px-2 py-1 text-[11px] font-semibold"
        style={{ background: C.glassStrong, color: C.text, border: `1px solid ${C.hair}` }}
      >
        exportar JSON
      </button>
      <button
        onClick={() => doExport("csv")}
        className="rounded-md px-2 py-1 text-[11px] font-semibold"
        style={{ background: C.glassStrong, color: C.text, border: `1px solid ${C.hair}` }}
      >
        exportar CSV
      </button>
      <button
        onClick={() => importInputRef.current?.click()}
        className="rounded-md px-2 py-1 text-[11px] font-semibold"
        style={{ background: C.glassStrong, color: C.text, border: `1px solid ${C.hair}` }}
        title="Importar CSV: corpo (data;peso;musculo;gordura), hidratação (data;ml) ou refeições (data;hora;texto;kcal;proteina;carbo;gordura)"
      >
        importar CSV
      </button>
      <input ref={importInputRef} type="file" accept=".csv,text/csv,text/plain" className="hidden" onChange={doImport} />
      {exportMsg && <span className="text-[10px]" style={{ color: C.muted }}>{exportMsg}</span>}
      {importMsg && <span className="text-[10px]" style={{ color: C.muted }}>{importMsg}</span>}
    </div>
  );

  return (
    <div className="app-glow flex min-h-screen" style={{ background: C.bg }}>
      {/* ---- sidebar (desktop) ---- */}
      <aside
        className="sticky top-0 hidden h-screen shrink-0 flex-col border-r px-3 py-4 lg:flex"
        style={{
          width: "var(--sidebar-w)",
          borderColor: C.glassBorder,
          background: C.glass,
          backdropFilter: "var(--glass-blur)",
          WebkitBackdropFilter: "var(--glass-blur)",
        }}
      >
        <div className="mb-6 flex items-center gap-2 px-2">
          <span
            className="flex h-6 w-6 items-center justify-center rounded-md text-[11px] font-bold"
            style={{ background: C.teal, color: C.accentInk }}
          >
            HC
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold leading-tight" style={{ color: C.text }}>
              Health Controller
            </p>
            <p className="micro mt-0.5 truncate">painel pessoal</p>
          </div>
        </div>

        <nav className="flex flex-col gap-0.5">
          {TABS.map((t) => {
            const on = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                aria-current={on ? "page" : undefined}
                className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] transition-colors"
                style={{
                  background: on ? C.glassStrong : "transparent",
                  color: on ? C.text : C.muted,
                  fontWeight: on ? 600 : 450,
                  border: `1px solid ${on ? C.hair : "transparent"}`,
                }}
              >
                <TabIcon id={t.id} active={on} size={16} />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-auto space-y-2 px-1">
          <div className="flex items-center gap-1">
            {themeButton}
            {refreshButton}
          </div>
          <div className="rounded-md px-2 py-1.5" style={{ background: C.glassStrong, border: `1px solid ${C.hair}` }}>
            <p className="micro">conta</p>
            <p className="truncate text-[11px]" style={{ color: C.text }} title={user?.email || "modo local"}>
              {user?.email || "modo local (navegador)"}
            </p>
            <div className="mt-1.5 flex items-center justify-between gap-1">
              <Chip tone={mode === "backend" ? "ok" : "accent"}>
                {mode === "backend" ? "backend" : "local"}
              </Chip>
              {user && (
                <button
                  onClick={() => sbSignOut()}
                  className="text-[11px] font-semibold"
                  style={{ color: C.muted }}
                >
                  sair
                </button>
              )}
            </div>
            {exportButtons}
          </div>
        </div>
      </aside>

      {/* ---- conteúdo ---- */}
      <div className="min-w-0 flex-1 px-4 pb-24 pt-4 sm:px-8 sm:pb-10 sm:pt-7">
        <header className="mb-5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-[22px] font-semibold leading-tight sm:text-[26px]" style={{ color: C.text }}>
              {current.label}
            </h1>
            <p className="mt-0.5 text-xs" style={{ color: C.muted }}>
              {current.sub}
            </p>
          </div>
          {/* abaixo de lg: conta + tema + atualizar; na sidebar a partir de lg */}
          <div className="flex items-center gap-1 lg:hidden">
            {user && (
              <div className="relative">
                <IconButton onClick={() => setAccountOpen((v) => !v)} title="Conta" active={accountOpen}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                    <circle cx="12" cy="8" r="3.5" />
                    <path d="M4.5 21c1.4-3.8 4.2-5.7 7.5-5.7s6.1 1.9 7.5 5.7" />
                  </svg>
                </IconButton>
                {accountOpen && (
                  <div
                    className="absolute right-0 top-9 z-50 w-52 rounded-md p-3 text-xs"
                    style={{ background: C.glassStrong, border: `1px solid ${C.hair}` }}
                    onClick={() => setAccountOpen(false)}
                  >
                    <p className="mb-2 break-all" style={{ color: C.muted }}>{user.email}</p>
                    {exportButtons}
                    <button
                      onClick={() => sbSignOut()}
                      className="mt-2 w-full rounded-md px-2 py-1.5 text-[12px] font-semibold"
                      style={{ background: C.glassStrong, color: C.text, border: `1px solid ${C.hair}` }}
                    >
                      Sair
                    </button>
                  </div>
                )}
              </div>
            )}
            {themeButton}
            {refreshButton}
          </div>
        </header>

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

        <footer className="mt-10 text-[11px]" style={{ color: C.muted }}>
          Treinos: arquivo Garmin (7 anos) + Suunto em direto · nutrição com LLM · plano Treinus ·
          balança Xiaomi BLE — tudo no Supabase (login)
          <span className="ml-2 opacity-60">· build 2026-12-25</span>
        </footer>
      </div>

      {SUPABASE_ENABLED && user && <CoachChat />}

      {/* ---- bottom tab bar (mobile) ---- */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 flex border-t lg:hidden"
        style={{
          background: C.glass,
          borderColor: C.glassBorder,
          backdropFilter: "var(--glass-blur)",
          WebkitBackdropFilter: "var(--glass-blur)",
          paddingBottom: "env(safe-area-inset-bottom)",
        }}
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id ? "page" : undefined}
            className="flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold"
            style={{ color: tab === t.id ? C.text : C.muted }}
          >
            <TabIcon id={t.id} active={tab === t.id} size={18} />
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

/* ícones: traço 1.6, sem preenchimento — coerentes com a tipografia */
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
          <path d="M3 12h4l2-6 4 12 2-6h6" />
        </svg>
      );
    case "training":
      return (
        <svg {...common}>
          <circle cx="12" cy="5" r="2" />
          <path d="M12 7v6l-3 6M12 13l3 6M8 9l-4 2M16 9l4 2" />
        </svg>
      );
    case "body":
      return (
        <svg {...common}>
          <path d="M12 3a7 7 0 0 1 7 7c0 3-2 4-2 6s2 2 2 4H5c0-2 2-2 2-4s-2-3-2-6a7 7 0 0 1 7-7z" />
        </svg>
      );
    case "nutrition":
      return (
        <svg {...common}>
          <path d="M6 3v8a3 3 0 0 0 6 0V3M9 11v10M15 3c-1.5 2-2 4-2 6s1 3 2 3 2-1 2-3-0.5-4-2-6zM17 12v9" />
        </svg>
      );
    case "shoes":
      return (
        <svg {...common}>
          <path d="M2 15c2-1 3-4 5-5 1.6-.8 3 .2 4 1 1 .7 2 .6 3 .3 2-.7 4.5-.4 6 1.6 1 1.4 1.6 2.6 1.6 4H3c-1 0-1.4-1.7-1-2.9z" />
        </svg>
      );
    default:
      return null;
  }
}
