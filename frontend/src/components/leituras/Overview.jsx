import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { daysUntil, diasCorridos2027, pace, todayIso, MESES, fmtDatePt } from "../../lib/leituras.js";
import { C } from "../../theme.js";
import { BAR_COLORS, CHART, LCard, LChip, LEmpty, LProgress, LSectionTitle, PIE_COLORS, lx } from "./shared.jsx";

const META_ANUAL_LIVROS = 52; // 1 por semana
const META_DIAS_POR_LIVRO = 7; // 1 livro por semana
const META_DIAS_POR_ARTIGO = 3; // 1 artigo a cada 3 dias

/* sem dados suficientes ainda → neutro; dentro da meta → ok; perto → warn; fora → bad */
function paceTone(p, meta, warn) {
  if (p == null) return "neutral";
  if (p <= meta) return "ok";
  if (p <= warn) return "warn";
  return "bad";
}

export function daysChip(days) {
  if (days < 0) return { tone: "bad", label: `há ${-days} d` };
  if (days === 0) return { tone: "warn", label: "hoje" };
  if (days === 1) return { tone: "warn", label: "amanhã" };
  return { tone: "neutral", label: `em ${days} d` };
}

export default function Overview({ state, onMarkArticleRead }) {
  const { books, articles } = state;

  const done2027 = books.filter((b) => b.status === "done" && (b.finishedAt || "").startsWith("2027"));
  const arts2027 = articles.filter((a) => a.status === "done" && (a.finishedAt || "").startsWith("2027"));
  const pendentes = articles.filter((a) => a.status !== "done");
  const prazos14 = pendentes.filter((a) => daysUntil(a.deadline) <= 14);
  const atrasados = pendentes.filter((a) => daysUntil(a.deadline) < 0);

  // ritmo real: dias corridos de 2027 / nº lido, comparado com a meta (ex.: 25/02 → 55 dias)
  const dias = diasCorridos2027();
  const paceLivros = pace(dias, done2027.length);
  const paceArtigos = pace(dias, arts2027.length);

  // gráfico mensal 2027: duas colunas por mês, sem acumular — "Lidos" (livros +
  // artigos terminados nesse mês, segundo finishedAt) e "Lendo" (os que estão a
  // ser lidos agora, contados no mês corrente). Sem previsões nem prazos.
  const mesAtual = Number(todayIso().slice(5, 7));
  const ym = (m) => `2027-${String(m).padStart(2, "0")}`;
  const monthly = MESES.map((nome, i) => {
    const m = i + 1;
    return {
      mes: nome.slice(0, 3),
      lidos:
        books.filter((b) => b.status === "done" && (b.finishedAt || "").startsWith(ym(m))).length +
        articles.filter((a) => a.status === "done" && (a.finishedAt || "").startsWith(ym(m))).length,
      lendo:
        m === mesAtual
          ? books.filter((b) => b.status === "reading").length +
            articles.filter((a) => a.status === "reading").length
          : 0,
    };
  });

  // pie do estado dos livros
  const statusCount = { todo: 0, reading: 0, done: 0 };
  books.forEach((b) => {
    statusCount[b.status] = (statusCount[b.status] || 0) + 1;
  });
  const pieData = [
    { name: "na Fila", value: statusCount.todo || 0, key: "todo" },
    { name: "Lendo", value: statusCount.reading || 0, key: "reading" },
    { name: "Lidos", value: statusCount.done || 0, key: "done" },
  ].filter((d) => d.value > 0);
  const STATUS_LABEL = { todo: "na Fila", reading: "Lendo", done: "Lidos" };

  const aLerAgora = books.filter((b) => b.status === "reading");
  const proximos = [...pendentes].sort((a, b) => (a.deadline || "").localeCompare(b.deadline || "")).slice(0, 5);

  const kpis = [
    { label: "Livros lidos em 2027", value: done2027.length, unit: `/ ${META_ANUAL_LIVROS}`, hint: "meta anual (1 por semana)" },
    {
      label: "Ritmo de livros em 2027",
      value: paceLivros == null ? "—" : paceLivros.toFixed(1),
      unit: "dias/livro",
      hint: `meta ${META_DIAS_POR_LIVRO} (1/semana) · ${dias} dias corridos · ${done2027.length} lidos`,
      tone: paceTone(paceLivros, META_DIAS_POR_LIVRO, 10),
    },
    {
      label: "Ritmo de artigos em 2027",
      value: paceArtigos == null ? "—" : paceArtigos.toFixed(1),
      unit: "dias/artigo",
      hint: `meta ${META_DIAS_POR_ARTIGO} (1 a cada 3 dias) · ${dias} dias corridos · ${arts2027.length} lidos`,
      tone: paceTone(paceArtigos, META_DIAS_POR_ARTIGO, 5),
    },
    { label: "Prazos em 14 dias", value: prazos14.length, unit: "prazos", hint: `${atrasados.length} atrasado${atrasados.length === 1 ? "" : "s"}` },
  ];

  return (
    <div className="space-y-5">
      {/* 4 KPI cards */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {kpis.map((k) => (
          <LCard key={k.label} className="p-3.5">
            <div className="flex items-start justify-between gap-2">
              <p className="truncate text-[11px] font-medium text-slate-500">{k.label}</p>
              {k.tone && k.tone !== "neutral" && <LChip tone={k.tone}>{k.tone === "ok" ? "na meta" : k.tone === "warn" ? "perto" : "fora"}</LChip>}
            </div>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="font-mono text-[26px] font-semibold leading-none text-slate-900">{k.value}</span>
              <span className="text-[11px] text-slate-500">{k.unit}</span>
            </div>
            <p className="mt-1 line-clamp-2 break-words text-[11px] text-slate-500" title={k.hint}>{k.hint}</p>
          </LCard>
        ))}
      </div>

      <div className="grid gap-3 lg:grid-cols-5">
        {/* barras mensais 2027 */}
        <LCard className="p-4 lg:col-span-3">
          <LSectionTitle aside={<LChip tone="neutral">2027</LChip>}>Leituras por mês</LSectionTitle>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly} margin={{ top: 4, right: 4, bottom: 0, left: -18 }}>
                <CartesianGrid stroke={CHART.grid} vertical={false} />
                <XAxis dataKey="mes" tick={CHART.tick} axisLine={{ stroke: CHART.grid }} tickLine={false} interval={0} />
                <YAxis tick={CHART.tick} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip {...CHART.tooltip} cursor={{ fill: C.glassStrong }} />
                <Legend wrapperStyle={{ color: C.muted, fontSize: 12 }} />
                <Bar dataKey="lidos" name="Lidos" fill={BAR_COLORS.livros} radius={[4, 4, 0, 0]} maxBarSize={22} />
                <Bar dataKey="lendo" name="Lendo" fill={BAR_COLORS.prazos} radius={[4, 4, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </LCard>

        {/* pie do estado dos livros, com legenda própria */}
        <LCard className="p-4 lg:col-span-2">
          <LSectionTitle>Estado dos livros</LSectionTitle>
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
            <div className="h-40 w-full max-w-[180px] shrink-0 sm:w-40 sm:max-w-none">
              {pieData.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={42} outerRadius={62} strokeWidth={0}>
                      {pieData.map((d) => (
                        <Cell key={d.key} fill={PIE_COLORS[d.key]} />
                      ))}
                    </Pie>
                    <Tooltip {...CHART.tooltip} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-slate-400">sem livros</div>
              )}
            </div>
            <ul className="space-y-1.5">
              {pieData.map((d) => (
                <li key={d.key} className="flex items-center gap-2 text-xs text-slate-700">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: PIE_COLORS[d.key] }} />
                  <span className="font-medium text-slate-900">{STATUS_LABEL[d.key] || d.name}</span>
                  <span className="text-slate-500">{d.value}</span>
                </li>
              ))}
            </ul>
          </div>
        </LCard>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {/* Lendo */}
        <LCard className="p-4">
          <LSectionTitle>Lendo</LSectionTitle>
          {aLerAgora.length === 0 ? (
            <LEmpty>Sem livros a meio — começa um na aba Livros.</LEmpty>
          ) : (
            <div className="space-y-3">
              {aLerAgora.map((b) => {
                const pct = b.pages > 0 ? (b.pagesRead / b.pages) * 100 : 0;
                return (
                  <div key={b.id}>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="break-words text-[13px] font-semibold text-slate-900">{b.title}</p>
                      <span className="shrink-0 text-[11px] text-slate-500">
                        {b.pagesRead}/{b.pages} p · {Math.round(pct)}%
                      </span>
                    </div>
                    <div className="mt-1.5">
                      <LProgress pct={pct} color={BAR_COLORS.livros} label={`Progresso de ${b.title}`} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </LCard>

        {/* Próximos prazos */}
        <LCard className="p-4">
          <LSectionTitle>Próximos prazos</LSectionTitle>
          {proximos.length === 0 ? (
            <LEmpty>Sem prazos pendentes — tudo em dia.</LEmpty>
          ) : (
            <ul className="space-y-2">
              {proximos.map((a) => (
                <li key={a.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-[13px] font-medium text-slate-900">{a.title}</p>
                    <p className="break-words text-[11px] text-slate-500">
                      {a.source} · prazo {fmtDatePt(a.deadline)}
                    </p>
                  </div>
                  <button className={lx.btnGhost} onClick={() => onMarkArticleRead(a, "done")}>
                    Marcar como lido
                  </button>
                </li>
              ))}
            </ul>
          )}
        </LCard>
      </div>
    </div>
  );
}
