import React, { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, Micro, Modal, ProgressTrack } from "./ui.jsx";
import { C, axisProps, tooltipStyle } from "../theme.js";
import { XIcon, PencilIcon } from "./icons.jsx";
import { api } from "../lib/api.js";
import { addDays, dateKey, dayMonth, fmtDate } from "../lib/garmin.js";

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default function NutritionTab({ meals, refreshKey, addMeal, removeMeal }) {
  const [input, setInput] = useState("");
  const [preview, setPreview] = useState(null);
  const [nlHistory, setNlHistory] = useState([]); // conversa com o parser (perguntas de esclarecimento)
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [pending, setPending] = useState([]);
  const [showCustom, setShowCustom] = useState(false);
  const [custom, setCustom] = useState({ name: "", kcal: "", protein: "", carbs: "", fat: "", portion: "" });
  const [customMsg, setCustomMsg] = useState(null);
  const [chartMode, setChartMode] = useState("macros");
  const [manualEdit, setManualEdit] = useState(null); // {i, kcal, protein, carbs, fat}
  const [manualMsg, setManualMsg] = useState(null);
  const [openDays, setOpenDays] = useState(() => new Set([todayIso()]));
  const [foods, setFoods] = useState([]);
  const [hydration, setHydration] = useState([]);
  const [daily14, setDaily14] = useState([]);
  const [weight, setWeight] = useState(null);
  const [actsSince, setActsSince] = useState([]);
  const [dbGoals, setDbGoals] = useState(null); // metas guardadas na BD (id 'target')
  const [goalEdit, setGoalEdit] = useState(null); // {kcal, protein, carbs, fat} em edição
  const [goalMsg, setGoalMsg] = useState(null);
  const [plans, setPlans] = useState([]); // meal plans guardados
  const [planMsg, setPlanMsg] = useState(null);
  // popup de confirmação: trocar item por outro da base / criar novo / remover
  const [swapI, setSwapI] = useState(null);
  const [swapQ, setSwapQ] = useState("");
  const [swapNew, setSwapNew] = useState(false);
  const [swapForm, setSwapForm] = useState({ name: "", kcal: "", protein: "", carbs: "", fat: "" });
  const [swapMsg, setSwapMsg] = useState(null);

  const loadFoods = () => api.listFoods().then(setFoods);

  useEffect(() => {
    api.listHydration(addDays(dateKey(new Date()), -13)).then(setHydration);
    api.listGarminDaily(SUUNTO_START, dateKey(new Date())).then(setDaily14);
    api.listGarminActivities(SUUNTO_START, dateKey(new Date())).then(setActsSince);
    api.listBody().then((rows) => {
      const withWeight = (rows || []).filter((r) => r.weight).slice(-1);
      if (withWeight.length) setWeight(withWeight[0].weight);
    });
  }, [refreshKey]);

  useEffect(() => {
    loadFoods();
    api.getNutritionGoals().then((g) => {
      if (g) setDbGoals(g);
    });
    api.listMealPlans().then(setPlans);
  }, [refreshKey]);

  const normQ = (s) =>
    (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  const suggestions = useMemo(() => {
    const q = normQ(query.trim());
    if (!q) return foods.slice(0, 20);
    const terms = q.split(/\s+/).filter(Boolean);
    return foods
      .filter((f) => {
        const hay = normQ(`${f.name} ${f.brand}`);
        return terms.every((t) => hay.includes(t));
      })
      .slice(0, 30);
  }, [query, foods]);

  /* pesquisa dentro do popup de confirmação (botão "trocar") */
  const swapSuggestions = useMemo(() => {
    const q = normQ(swapQ.trim());
    if (!q) return foods.slice(0, 12);
    const terms = q.split(/\s+/).filter(Boolean);
    return foods
      .filter((f) => {
        const hay = normQ(`${f.name} ${f.brand}`);
        return terms.every((t) => hay.includes(t));
      })
      .slice(0, 12);
  }, [swapQ, foods]);

  const previewTotalsOf = (items) =>
    items.reduce(
      (acc, x) => ({
        kcal: acc.kcal + (x.kcal || 0),
        protein: +(acc.protein + (x.protein || 0)).toFixed(1),
        carbs: +(acc.carbs + (x.carbs || 0)).toFixed(1),
        fat: +(acc.fat + (x.fat || 0)).toFixed(1),
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0 }
    );

  /* trocar o alimento do item i por outro da base (mantém quantidade/unidade) */
  const applyFoodToItem = (i, f) => {
    if (!preview) return;
    const grams = preview.items[i].grams || preview.items[i].quantity || f.portion || 100;
    const s = (v) => (grams > 0 ? (v * grams) / 100 : 0);
    const kcal100 = Number(f.kcal) || 0;
    const items = preview.items.map((x, j) =>
      j === i
        ? {
            ...x,
            label: f.brand && f.brand !== "Meu registo" ? `${f.name} (${f.brand})` : f.name,
            kcal_100: kcal100,
            protein_100: Number(f.protein) || 0,
            carbs_100: Number(f.carbs) || 0,
            fat_100: Number(f.fat) || 0,
            kcal: Math.round(s(kcal100)),
            protein: +s(Number(f.protein) || 0).toFixed(1),
            carbs: +s(Number(f.carbs) || 0).toFixed(1),
            fat: +s(Number(f.fat) || 0).toFixed(1),
            origin: "local",
            estimated: false,
            needs_review: false,
            food_id: f.id ?? x.food_id ?? null,
            grams,
          }
        : x
    );
    setPreview({ ...preview, items, totals: { label: "Total", ...previewTotalsOf(items) } });
    setSwapI(null);
    setSwapQ("");
    setSwapNew(false);
    setSwapMsg(null);
  };

  /* criar alimento novo na base e usá-lo no item i */
  const saveNewFoodForItem = async (i) => {
    const num = (v) => parseFloat(String(v || "0").replace(",", ".")) || 0;
    const kcal = num(swapForm.kcal);
    if (!swapForm.name.trim() || !kcal) {
      setSwapMsg("Nome e kcal/100g são obrigatórios.");
      return;
    }
    const saved = await api.addFood({
      name: swapForm.name.trim(),
      brand: "",
      kcal,
      protein: num(swapForm.protein),
      carbs: num(swapForm.carbs),
      fat: num(swapForm.fat),
      portion: 100,
    });
    if (!saved) {
      setSwapMsg("Não foi possível guardar (Supabase?).");
      return;
    }
    await loadFoods();
    applyFoodToItem(i, saved);
  };

  const removePreviewItem = (i) => {
    if (!preview) return;
    const items = preview.items.filter((_, j) => j !== i);
    setPreview({ ...preview, items, totals: { label: "Total", ...previewTotalsOf(items) } });
    if (swapI === i) setSwapI(null);
  };

  const addPending = (f) => {
    setPending((p) => [
      ...p,
      {
        label: f.brand && f.brand !== "Meu registo" ? `${f.name} (${f.brand})` : f.name,
        grams: f.portion || 100,
        unit: "g",
        kcal100: f.kcal,
        p100: f.protein,
        c100: f.carbs,
        f100: f.fat,
        badge: null,
        estimated: false,
      },
    ]);
    setQuery("");
  };

  const setGrams = (i, grams) => {
    const g = Math.max(0, Math.round(parseFloat(grams) || 0));
    setPending((p) => p.map((x, j) => (j === i ? { ...x, grams: g } : x)));
  };

  const macrosOfItem = (it) => ({
    kcal: Math.round((it.kcal100 * it.grams) / 100),
    protein: +((it.p100 * it.grams) / 100).toFixed(1),
    carbs: +((it.c100 * it.grams) / 100).toFixed(1),
    fat: +((it.f100 * it.grams) / 100).toFixed(1),
  });

  const pendingTotals = pending.reduce(
    (acc, p) => {
      const m = macrosOfItem(p);
      return {
        kcal: acc.kcal + m.kcal,
        protein: +(acc.protein + m.protein).toFixed(1),
        carbs: +(acc.carbs + m.carbs).toFixed(1),
        fat: +(acc.fat + m.fat).toFixed(1),
      };
    },
    { kcal: 0, protein: 0, carbs: 0, fat: 0 }
  );

  const confirmPending = async () => {
    if (!pending.length) return;
    const items = pending.map((p) => {
      const m = macrosOfItem(p);
      return { label: p.label, grams: p.grams, unit: p.unit === "unidade" ? "un." : p.unit, ...m };
    });
    const text = items.map((i) => `${i.label} ${i.grams}${i.unit || "g"}`).join(", ");
    await api.addMeal(text, items);
    if (addMeal) addMeal();
    setPending([]);
  };

  /* guardar os itens pendentes como meal plan reutilizável */
  const savePlan = async () => {
    if (!pending.length) return;
    const name = `Refeição ${new Date().toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" })}`;
    const saved = await api.addMealPlan(name, pending, pendingTotals);
    setPlanMsg(saved ? "plano guardado" : "falhou");
    if (saved) setPlans((ps) => [saved, ...ps]);
    setTimeout(() => setPlanMsg(null), 2200);
  };

  /* aplicar um plano: repõe os itens no editor pendente para confirmar */
  const applyPlan = (p) => {
    const items = (p.items || []).map((it) => ({
      label: it.label,
      grams: it.grams ?? 100,
      unit: it.unit === "un." ? "unidade" : it.unit || "g",
      kcal100: it.kcal100 ?? 0,
      p100: it.p100 ?? 0,
      c100: it.c100 ?? 0,
      f100: it.f100 ?? 0,
      badge: it.badge ?? null,
      estimated: it.estimated ?? false,
    }));
    setPending(items);
    setPlanMsg(`"${p.name}" carregado — confirma para registar`);
    setTimeout(() => setPlanMsg(null), 2600);
  };

  const removePlan = async (id) => {
    const ok = await api.deleteMealPlan(id);
    if (ok) setPlans((ps) => ps.filter((p) => p.id !== id));
  };

  const saveCustom = async () => {
    const kcal = parseFloat(custom.kcal.replace(",", "."));
    if (!custom.name.trim() || !kcal) {
      setCustomMsg("Preenche pelo menos o nome e as kcal/100g.");
      return;
    }
    const f = {
      name: custom.name.trim(),
      kcal,
      protein: parseFloat((custom.protein || "0").replace(",", ".")) || 0,
      carbs: parseFloat((custom.carbs || "0").replace(",", ".")) || 0,
      fat: parseFloat((custom.fat || "0").replace(",", ".")) || 0,
      portion: parseFloat((custom.portion || "100").replace(",", ".")) || 100,
    };
    const saved = await api.addFood(f);
    if (!saved) {
      setCustomMsg("Não foi possível guardar (Supabase?).");
      return;
    }
    await loadFoods();
    addPending({ ...f, brand: "Meu registo" });
    setCustom({ name: "", kcal: "", protein: "", carbs: "", fat: "", portion: "" });
    setShowCustom(false);
    setCustomMsg(null);
  };

  const analyze = async () => {
    if (!input.trim()) return setPreview(null);
    const res = await api.parseMeal(input, nlHistory);
    if (res?.question) {
      // o parser ficou com dúvidas: mostra a pergunta e continua a conversa no próximo envio
      setNlHistory((h) => [
        ...h,
        { role: "user", content: input },
        { role: "assistant", content: res.question },
      ]);
      setInput("");
      setPreview(null);
      return;
    }
    setNlHistory([]);
    setPreview(res);
  };

  /* unificador: os itens analisados juntam-se ao rascunho da refeição
     (a mesma lista do "Adicionar alimentos") — uma só confirmação no fim */
  const addPreviewToPending = () => {
    if (!preview || !preview.items.length) return;
    // per-100 real se vier do parser; senão deriva do total (kcal/grams*100)
    const toPer100 = (per, total, grams) =>
      per != null ? per : total != null && grams > 0 ? (total / grams) * 100 : 0;
    setPending((p) => [
      ...p,
      ...preview.items.map((it) => {
        const grams = it.grams || it.quantity || 100;
        return {
          label: it.label,
          grams,
          unit: it.unit === "unidade" ? "unidade" : it.unit || "g",
          kcal100: Math.round(toPer100(it.kcal_100, it.kcal, grams)),
          p100: +toPer100(it.protein_100, it.protein, grams).toFixed(2),
          c100: +toPer100(it.carbs_100, it.carbs, grams).toFixed(2),
          f100: +toPer100(it.fat_100, it.fat, grams).toFixed(2),
          badge:
            it.origin === "fatsecret" ? "FS"
            : it.origin === "openfoodfacts" ? "OFF"
            : it.origin === "local" ? "BD"
            : null,
          estimated: !!it.estimated,
          needsReview: !!it.needs_review,
        };
      }),
    ]);
    setInput("");
    setPreview(null);
    setNlHistory([]);
  };

  /* definir manualmente os valores de um item estimado (≈) e guardar
     na base pessoal — as próximas vezes sai local */
  const saveManual = async () => {
    const { i, kcal: k, protein: pr, carbs: cb, fat: ft } = manualEdit;
    const num = (v) => parseFloat(String(v || "0").replace(",", ".")) || 0;
    const kcal = num(k);
    if (!kcal) {
      setManualMsg("As kcal por 100 g são obrigatórias.");
      return;
    }
    const it = preview.items[i];
    const name = (manualEdit.name || it.label).trim();
    const saved = await api.addFood({
      name,
      brand: it.brand || "",
      kcal,
      protein: num(pr),
      carbs: num(cb),
      fat: num(ft),
      portion: 100,
    });
    if (!saved) {
      setManualMsg("Não foi possível guardar (Supabase?).");
      return;
    }
    const grams = it.grams || it.quantity || 100;
    const s = (v) => (grams > 0 ? (v * grams) / 100 : 0);
    const items = preview.items.map((x, j) =>
      j === i
        ? {
            ...x,
            label: name,
            kcal_100: kcal,
            protein_100: num(pr),
            carbs_100: num(cb),
            fat_100: num(ft),
            kcal: Math.round(s(kcal)),
            protein: +s(num(pr)).toFixed(1),
            carbs: +s(num(cb)).toFixed(1),
            fat: +s(num(ft)).toFixed(1),
            origin: "manual",
            estimated: false,
            needs_review: false,
          }
        : x,
    );
    const totals = items.reduce(
      (acc, x) => ({
        kcal: acc.kcal + (x.kcal || 0),
        protein: +(acc.protein + (x.protein || 0)).toFixed(1),
        carbs: +(acc.carbs + (x.carbs || 0)).toFixed(1),
        fat: +(acc.fat + (x.fat || 0)).toFixed(1),
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    );
    setPreview({ ...preview, items, totals: { label: "Total", ...totals } });
    setManualEdit(null);
    setManualMsg(null);
    loadFoods();
  };

  const todayMeals = meals.filter((m) => m.date === todayIso());
  const todayTotals = todayMeals.reduce(
    (acc, m) => {
      const t = m.totals || m;
      return {
        kcal: acc.kcal + (t.kcal || 0),
        protein: +(acc.protein + (t.protein || 0)).toFixed(1),
        carbs: +(acc.carbs + (t.carbs || 0)).toFixed(1),
        fat: +(acc.fat + (t.fat || 0)).toFixed(1),
      };
    },
    { kcal: 0, protein: 0, carbs: 0, fat: 0 }
  );

  const macroByDay = useMemo(() => {
    const today = new Date();
    return Array.from({ length: 14 }, (_, i) => {
      const dayIso = addDays(dateKey(today), -(13 - i));
      const dayMeals = meals.filter((m) => m.date === dayIso);
      const t = dayMeals.reduce(
        (acc, m) => {
          const x = m.totals || m;
          return {
            kcal: acc.kcal + (x.kcal || 0),
            protein: +(acc.protein + (x.protein || 0)).toFixed(1),
            carbs: +(acc.carbs + (x.carbs || 0)).toFixed(1),
            fat: +(acc.fat + (x.fat || 0)).toFixed(1),
          };
        },
        { kcal: 0, protein: 0, carbs: 0, fat: 0 }
      );
      return { label: dayMonth(dayIso), ...t };
    });
  }, [meals]);

  const waterByDay = useMemo(() => {
    const map = new Map(hydration.map((h) => [h.date, h.ml]));
    return Array.from({ length: 14 }, (_, i) => {
      const dayIso = addDays(dateKey(new Date()), -(13 - i));
      return { label: dayMonth(dayIso), water: map.get(dayIso) || 0 };
    });
  }, [hydration]);

  /* metas de perda de peso: ~1800 kcal/dia; proteína 1,6 g/kg
     (Morton et al. 2017: 1,6-2,2 g/kg em défice calórico);
     gordura ~0,7 g/kg (piso hormonal); carbo = restante */
  const GOAL_KCAL = 1800;
  /* metas: BD se existirem; senão cálculo local (1800 kcal, 1,6 g/kg proteína, 0,7 g/kg gordura) */
  const goals = useMemo(() => {
    if (dbGoals?.kcal) {
      return {
        kcal: dbGoals.kcal,
        protein: Math.round(dbGoals.protein_g || 0),
        carbs: Math.round(dbGoals.carbs_g || 0),
        fat: Math.round(dbGoals.fat_g || 0),
      };
    }
    const w = weight || 97;
    const protein = Math.round(w * 1.6);
    const fat = Math.round(w * 0.7);
    const carbs = Math.max(50, Math.round((GOAL_KCAL - protein * 4 - fat * 9) / 4));
    return { kcal: GOAL_KCAL, protein, carbs, fat };
  }, [dbGoals, weight]);

  const saveGoals = async () => {
    if (!goalEdit) return;
    const ok = await api.setNutritionGoals({
      kcal: goalEdit.kcal,
      protein_g: goalEdit.protein,
      carbs_g: goalEdit.carbs,
      fat_g: goalEdit.fat,
    });
    setGoalMsg(ok ? "guardado" : "falhou");
    if (ok) {
      setDbGoals({
        kcal: Math.round(+goalEdit.kcal || 0),
        protein_g: +goalEdit.protein || 0,
        carbs_g: +goalEdit.carbs || 0,
        fat_g: +goalEdit.fat || 0,
      });
      setGoalEdit(null);
    }
    setTimeout(() => setGoalMsg(null), 2200);
  };

  /* balanço apenas desde o início do regime Suunto (05/10/2026) */
  const SUUNTO_START = "2026-10-05";

  /* saldos (hoje e gráfico) usam TODOS active_kcal — as ativas do Suunto
     já incluem a energia dos treinos; somar activities.kcal seria double counting */
  const burnedToday = useMemo(() => {
    const today = dateKey(new Date());
    return daily14.find((d) => d.date === today)?.active_kcal ?? null;
  }, [daily14]);

  const workoutKcalByDay = useMemo(() => {
    const m = new Map();
    for (const a of actsSince || []) {
      const d = String(a.start || "").slice(0, 10);
      m.set(d, (m.get(d) || 0) + (a.kcal || 0));
    }
    return m;
  }, [actsSince]);

  const balanceByDay = useMemo(() => {
    const dailyMap = new Map(daily14.map((d) => [d.date, d.active_kcal || 0]));
    const today = dateKey(new Date());
    const days = Math.round(
      (new Date(today) - new Date(SUUNTO_START)) / 86400000,
    ) + 1;
    return Array.from({ length: Math.max(1, days) }, (_, i) => {
      const dayIso = addDays(SUUNTO_START, i);
      const dayMeals = meals.filter((m) => m.date === dayIso);
      const inKcal = Math.round(
        dayMeals.reduce((s, m) => s + (m.totals || m).kcal || 0, 0),
      );
      const outKcal = dailyMap.get(dayIso) || 0;
      return {
        label: dayMonth(dayIso),
        in: inKcal,
        out: outKcal,
        net: inKcal - outKcal,
        workout: Math.round(workoutKcalByDay.get(dayIso) || 0),
      };
    });
  }, [meals, daily14, workoutKcalByDay]);

  const mealsByDay = useMemo(() => {
    const groups = [];
    const byDate = new Map();
    const sorted = [...meals].sort((a, b) =>
      `${b.date}${b.time || ""}`.localeCompare(`${a.date}${a.time || ""}`),
    );
    for (const m of sorted) {
      let g = byDate.get(m.date);
      if (!g) {
        g = { date: m.date, meals: [] };
        byDate.set(m.date, g);
        groups.push(g);
      }
      g.meals.push(m);
    }
    return groups;
  }, [meals]);

  const inputStyle = { background: C.card2, border: `1px solid ${C.border}`, color: C.text };

  return (
    <div className="space-y-6">
      <Card className="p-4">
        <h3 className="mb-3 text-sm font-semibold" style={{ color: C.text }}>
          Adicionar alimentos
        </h3>

        <div className="relative">
          <input
            className="w-full rounded-lg px-3 py-2 text-sm outline-none"
            placeholder="Procurar alimento (ex: iogurte continente, pão, frango…)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 150)}
            style={inputStyle}
          />
          {focused && suggestions.length > 0 && (
            <div
              className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg"
              style={{ background: C.card, border: `1px solid ${C.border}` }}
            >
              {suggestions.map((f, i) => (
                <button
                  key={i}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    addPending(f);
                  }}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:brightness-125"
                  style={{ borderTop: i ? `1px solid ${C.border}` : "none" }}
                >
                  <span>
                    <span style={{ color: C.text }}>{f.name}</span>{" "}
                    {f.brand && f.brand !== "Meu registo" && (
                      <span style={{ color: C.muted }}>· {f.brand}</span>
                    )}
                  </span>
                  <span className="ml-3 shrink-0 text-xs" style={{ color: C.muted }}>
                    {Math.round(f.kcal)} kcal/100g
                  </span>
                </button>
              ))}
              <div className="px-3 py-1.5 text-center text-[11px]" style={{ color: C.muted }}>
                {query ? `${suggestions.length} resultados` : `mostrando 20 de ${foods.length} — escreve para filtrar`}
              </div>
            </div>
          )}
        </div>

        <button
          onClick={() => setShowCustom((v) => !v)}
          className="mt-2 rounded-lg px-3 py-1.5 text-xs font-semibold"
          style={{ background: C.card2, border: `1px solid ${C.border}`, color: C.muted }}
        >
          {showCustom ? "Cancelar" : "+ Alimento novo (guardar na minha base)"}
        </button>

        {showCustom && (
          <div className="mt-3 grid gap-2 rounded-lg p-3 sm:grid-cols-3" style={{ background: C.card2, border: `1px solid ${C.border}` }}>
            <input className="rounded-lg px-3 py-2 text-sm outline-none sm:col-span-3" placeholder="Nome do alimento" value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} style={inputStyle} />
            <input className="rounded-lg px-3 py-2 text-sm outline-none" placeholder="kcal /100g" value={custom.kcal} onChange={(e) => setCustom({ ...custom, kcal: e.target.value })} style={inputStyle} />
            <input className="rounded-lg px-3 py-2 text-sm outline-none" placeholder="Proteína g/100g" value={custom.protein} onChange={(e) => setCustom({ ...custom, protein: e.target.value })} style={inputStyle} />
            <input className="rounded-lg px-3 py-2 text-sm outline-none" placeholder="Carbo g/100g" value={custom.carbs} onChange={(e) => setCustom({ ...custom, carbs: e.target.value })} style={inputStyle} />
            <input className="rounded-lg px-3 py-2 text-sm outline-none" placeholder="Gordura g/100g" value={custom.fat} onChange={(e) => setCustom({ ...custom, fat: e.target.value })} style={inputStyle} />
            <input className="rounded-lg px-3 py-2 text-sm outline-none" placeholder="Porção padrão (g)" value={custom.portion} onChange={(e) => setCustom({ ...custom, portion: e.target.value })} style={inputStyle} />
            <button onClick={saveCustom} className="rounded-lg px-4 py-2 text-sm font-semibold" style={{ background: C.teal, color: C.accentInk }}>
              Guardar alimento
            </button>
            {customMsg && <p className="text-xs sm:col-span-3" style={{ color: C.red }}>{customMsg}</p>}
          </div>
        )}

        {pending.length > 0 && (
          <div className="mt-4 rounded-lg p-3" style={{ background: C.card2, border: `1px solid ${C.border}` }}>
            <div className="space-y-2">
              {pending.map((p, i) => {
                const m = macrosOfItem(p);
                return (
                  <div key={i} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="min-w-0" style={{ color: C.text }}>
                      {p.badge && (
                        <span
                          title={
                            p.badge === "FS" ? "valores reais do FatSecret"
                            : p.badge === "OFF" ? "valores reais do Open Food Facts"
                            : "da base local curada"
                          }
                          style={{ color: p.badge === "BD" ? C.tealInk : C.greenInk }}
                        >
                          {p.badge}{" "}
                        </span>
                      )}
                      {p.estimated && (
                        <span title="estimado pelo LLM — sem produto na base" style={{ color: C.orange }}>≈ </span>
                      )}
                      {p.needsReview && (
                        <span title="unidade ou quantidade incerta — confirma" style={{ color: C.orange }}></span>
                      )}
                      {p.label}
                    </span>
                    <span className="flex items-center gap-2">
                      <input
                        type="number"
                        className="w-20 rounded-lg px-2 py-1 text-xs outline-none"
                        value={p.grams}
                        onChange={(e) => setGrams(i, e.target.value)}
                        style={inputStyle}
                      />
                      <span className="text-xs" style={{ color: C.muted }}>{p.unit === "unidade" ? "un." : p.unit}</span>
                      <span className="text-xs" style={{ color: C.muted }}>
                        {m.kcal} kcal · P{m.protein} C{m.carbs} G{m.fat}
                      </span>
                      <button onClick={() => setPending((list) => list.filter((_, j) => j !== i))} className="flex h-8 w-8 items-center justify-center rounded-md" style={{ color: C.red }} aria-label="Remover item">
                        <XIcon size={14} />
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3" style={{ borderColor: C.border }}>
              <span className="text-xs" style={{ color: C.muted }}>
                Total: <b style={{ color: C.text }}>{pendingTotals.kcal} kcal</b> · P{pendingTotals.protein} C{pendingTotals.carbs} G{pendingTotals.fat}
                {planMsg ? ` · ${planMsg}` : ""}
              </span>
              <div className="flex gap-2">
                <button
                  onClick={savePlan}
                  className="rounded-lg px-3 py-2 text-xs font-semibold"
                  style={{ background: C.glassStrong, color: C.text, border: `1px solid ${C.hair}` }}
                >
                  guardar como plano
                </button>
                <button onClick={confirmPending} className="rounded-lg px-4 py-2 text-sm font-semibold" style={{ background: C.green, color: C.accentInk }}>
                  Confirmar refeição ({pending.length})
                </button>
              </div>
            </div>
          </div>
        )}
      </Card>

      <Card className="p-4">
        <h3 className="mb-3 text-sm font-semibold" style={{ color: C.text }}>
          Registrar refeição em linguagem natural
        </h3>
        {nlHistory.some((m) => m.role === "assistant") && (
          <div className="mb-2 flex flex-col items-start gap-1">
            {nlHistory
              .filter((m) => m.role === "assistant")
              .slice(-2)
              .map((m, i) => (
                <div
                  key={i}
                  className="max-w-full rounded-lg px-3 py-1.5 text-xs"
                  style={{ background: C.tealSoft, color: C.teal, border: `1px solid ${C.teal}` }}
                >
                  {m.content}
                </div>
              ))}
          </div>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            className="flex-1 rounded-lg px-3 py-2 text-sm outline-none"
            placeholder="Ex: comi um iogurte, uma laranja e duas fatias de pão integral"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && analyze()}
            style={inputStyle}
          />
          <button onClick={analyze} className="rounded-lg px-4 py-2 text-sm font-semibold" style={{ background: C.orange, color: C.accentInk }}>
            Analisar
          </button>
        </div>

        {preview && (
          <Modal onClose={() => setPreview(null)} labelledBy="parse-preview-title" maxW="max-w-lg">
            <div className="mb-3 flex items-center justify-between">
              <h4 id="parse-preview-title" className="text-sm font-semibold" style={{ color: C.text }}>
                Encontrei isto — confirma?
              </h4>
              <button onClick={() => setPreview(null)} className="text-xs font-semibold" style={{ color: C.muted }}>
                fechar
              </button>
            </div>
            {preview.items.length ? (
              <>
                <div className="space-y-2">
                  {preview.items.map((it, i) => {
                    const updItem = (patch) => {
                      const items = preview.items.map((x, j) => (j === i ? { ...x, ...patch } : x));
                      const totals = items.reduce(
                        (acc, x) => ({
                          kcal: acc.kcal + (x.kcal || 0),
                          protein: +(acc.protein + (x.protein || 0)).toFixed(1),
                          carbs: +(acc.carbs + (x.carbs || 0)).toFixed(1),
                          fat: +(acc.fat + (x.fat || 0)).toFixed(1),
                        }),
                        { kcal: 0, protein: 0, carbs: 0, fat: 0 },
                      );
                      setPreview({ ...preview, items, totals: { label: "Total", ...totals } });
                    };
                    const setQty = (unit, rawQty) => {
                      const qty = Math.max(0, Math.round(parseFloat(rawQty) || 0));
                      let grams;
                      if (unit === "unidade") {
                        // escalar os gramas proporcionalmente ao nº de unidades
                        const oldQty = it.quantity || 1;
                        grams = it.unit === "unidade" && it.grams ? Math.round((it.grams * qty) / oldQty) : it.grams || qty;
                      } else {
                        grams = qty;
                      }
                      const s = (v) => (grams > 0 ? (v * grams) / 100 : 0);
                      updItem({
                        unit,
                        quantity: qty,
                        grams,
                        kcal: Math.round(s(it.kcal_100 || 0)),
                        protein: +s(it.protein_100 || 0).toFixed(1),
                        carbs: +s(it.carbs_100 || 0).toFixed(1),
                        fat: +s(it.fat_100 || 0).toFixed(1),
                      });
                    };
                    return (
                      <div key={i}>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span style={{ color: C.text }}>
                            {(it.origin === "openfoodfacts" || it.origin === "fatsecret" || it.origin === "local") && (
                              <span
                                title={
                                  it.origin === "fatsecret"
                                    ? "valores reais do FatSecret"
                                    : it.origin === "openfoodfacts"
                                      ? "valores reais do Open Food Facts"
                                      : "da base local curada"
                                }
                                style={{ color: it.origin === "local" ? C.tealInk : C.greenInk }}
                              >
                                {it.origin === "fatsecret" ? "FS" : it.origin === "openfoodfacts" ? "OFF" : "BD"}{" "}
                              </span>
                            )}
                            {it.estimated && (
                              <span title="estimado pelo LLM — sem produto na base" style={{ color: C.orange }}>≈ </span>
                            )}
                            {it.needs_review && <span title="unidade ou quantidade incerta — confirma" style={{ color: C.orange }}></span>}
                            {it.label}
                          </span>
                          <span className="flex items-center gap-2">
                            <input
                              type="number"
                              className="w-16 rounded-lg px-2 py-1 text-xs outline-none"
                              value={it.unit === "unidade" ? it.quantity : it.grams}
                              onChange={(e) => setQty(it.unit || "g", e.target.value)}
                              style={inputStyle}
                            />
                            <select
                              className="rounded-lg px-1.5 py-1 text-xs outline-none"
                              value={it.unit || "g"}
                              onChange={(e) => setQty(e.target.value, it.unit === "unidade" ? it.quantity : it.grams)}
                              style={inputStyle}
                            >
                              <option value="g">g</option>
                              <option value="ml">ml</option>
                              <option value="unidade">un.</option>
                            </select>
                            <span className="text-xs" style={{ color: C.muted }}>
                              {it.kcal} kcal · P{it.protein} C{it.carbs} G{it.fat}
                            </span>
                            {it.estimated && (
                              <button
                                onClick={() => setManualEdit({ i, name: it.label, kcal: "", protein: "", carbs: "", fat: "" })}
                                className="rounded-lg px-2 py-1 text-xs font-semibold"
                                style={{ background: C.card, border: `1px solid ${C.border}`, color: C.orange }}
                                title="Definir os valores reais deste alimento (fica guardado)"
                              >
                                <PencilIcon size={13} /> definir
                              </button>
                            )}
                            <button
                              onClick={() => {
                                setSwapI(swapI === i ? null : i);
                                setSwapQ("");
                                setSwapNew(false);
                                setSwapMsg(null);
                              }}
                              className="rounded-lg px-2 py-1 text-xs font-semibold"
                              style={{ background: C.card, border: `1px solid ${C.border}`, color: C.teal }}
                              title="Escolher outro alimento da minha base"
                            >
                              trocar
                            </button>
                            <button
                              onClick={() => removePreviewItem(i)}
                              className="flex h-8 w-8 items-center justify-center rounded-md"
                              style={{ color: C.red }}
                              title="Remover este item"
                              aria-label="Remover este item"
                            >
                              <XIcon size={14} />
                            </button>
                          </span>
                        </div>
                        {manualEdit?.i === i && (
                          <div className="mt-2 rounded-lg p-2" style={{ background: C.card, border: `1px solid ${C.border}` }}>
                            <p className="mb-2 text-xs" style={{ color: C.muted }}>
                              Fica guardado na tua base:
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                className="min-w-40 flex-1 rounded-lg px-2 py-1 text-xs outline-none"
                                placeholder="Nome do alimento"
                                value={manualEdit.name}
                                onChange={(e) => setManualEdit({ ...manualEdit, name: e.target.value })}
                                style={inputStyle}
                              />
                              <input
                                type="number"
                                className="w-20 rounded-lg px-2 py-1 text-xs outline-none"
                                placeholder="kcal/100"
                                value={manualEdit.kcal}
                                onChange={(e) => setManualEdit({ ...manualEdit, kcal: e.target.value })}
                                style={inputStyle}
                              />
                              <input
                                type="number"
                                className="w-20 rounded-lg px-2 py-1 text-xs outline-none"
                                placeholder="P g/100"
                                value={manualEdit.protein}
                                onChange={(e) => setManualEdit({ ...manualEdit, protein: e.target.value })}
                                style={inputStyle}
                              />
                              <input
                                type="number"
                                className="w-20 rounded-lg px-2 py-1 text-xs outline-none"
                                placeholder="C g/100"
                                value={manualEdit.carbs}
                                onChange={(e) => setManualEdit({ ...manualEdit, carbs: e.target.value })}
                                style={inputStyle}
                              />
                              <input
                                type="number"
                                className="w-20 rounded-lg px-2 py-1 text-xs outline-none"
                                placeholder="G g/100"
                                value={manualEdit.fat}
                                onChange={(e) => setManualEdit({ ...manualEdit, fat: e.target.value })}
                                style={inputStyle}
                              />
                              <button onClick={saveManual} className="rounded-lg px-3 py-1.5 text-xs font-semibold" style={{ background: C.green, color: C.accentInk }}>
                                Guardar
                              </button>
                              <button onClick={() => { setManualEdit(null); setManualMsg(null); }} className="text-xs" style={{ color: C.muted }}>
                                cancelar
                              </button>
                            </div>
                            {manualMsg && <p className="mt-1 text-xs" style={{ color: C.red }}>{manualMsg}</p>}
                          </div>
                        )}
                        {swapI === i && (
                          <div className="mt-2 rounded-lg p-2" style={{ background: C.card, border: `1px solid ${C.border}` }}>
                            <input
                              autoFocus
                              className="w-full rounded-lg px-3 py-2 text-sm outline-none"
                              placeholder="Procurar na minha base…"
                              value={swapQ}
                              onChange={(e) => setSwapQ(e.target.value)}
                              style={inputStyle}
                            />
                            <div className="mt-1 max-h-44 overflow-y-auto">
                              {swapSuggestions.map((f, k) => (
                                <button
                                  key={k}
                                  type="button"
                                  onClick={() => applyFoodToItem(i, f)}
                                  className="flex w-full items-center justify-between px-2 py-1.5 text-left text-sm hover:brightness-125"
                                >
                                  <span className="min-w-0 truncate">
                                    <span style={{ color: C.text }}>{f.name}</span>
                                    {f.brand && f.brand !== "Meu registo" && (
                                      <span style={{ color: C.muted }}> · {f.brand}</span>
                                    )}
                                  </span>
                                  <span className="ml-3 shrink-0 text-xs" style={{ color: C.muted }}>
                                    {Math.round(f.kcal)} kcal/100g
                                  </span>
                                </button>
                              ))}
                              {swapQ.trim() && swapSuggestions.length === 0 && (
                                <p className="px-2 py-1 text-xs" style={{ color: C.muted }}>
                                  Sem resultados na base — cria um novo abaixo.
                                </p>
                              )}
                            </div>
                            <button
                              onClick={() => setSwapNew((v) => !v)}
                              className="mt-1 text-xs font-semibold"
                              style={{ color: C.teal }}
                            >
                              {swapNew ? "− cancelar novo" : "+ criar alimento novo"}
                            </button>
                            {swapNew && (
                              <div className="mt-2 flex flex-wrap items-center gap-2">
                                <input
                                  className="min-w-36 flex-1 rounded-lg px-2 py-1 text-xs outline-none"
                                  placeholder="Nome do alimento"
                                  value={swapForm.name}
                                  onChange={(e) => setSwapForm({ ...swapForm, name: e.target.value })}
                                  style={inputStyle}
                                />
                                <input type="number" className="w-20 rounded-lg px-2 py-1 text-xs outline-none" placeholder="kcal/100" value={swapForm.kcal} onChange={(e) => setSwapForm({ ...swapForm, kcal: e.target.value })} style={inputStyle} />
                                <input type="number" className="w-16 rounded-lg px-2 py-1 text-xs outline-none" placeholder="P" value={swapForm.protein} onChange={(e) => setSwapForm({ ...swapForm, protein: e.target.value })} style={inputStyle} />
                                <input type="number" className="w-16 rounded-lg px-2 py-1 text-xs outline-none" placeholder="C" value={swapForm.carbs} onChange={(e) => setSwapForm({ ...swapForm, carbs: e.target.value })} style={inputStyle} />
                                <input type="number" className="w-16 rounded-lg px-2 py-1 text-xs outline-none" placeholder="G" value={swapForm.fat} onChange={(e) => setSwapForm({ ...swapForm, fat: e.target.value })} style={inputStyle} />
                                <button
                                  onClick={() => saveNewFoodForItem(i)}
                                  className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                                  style={{ background: C.green, color: C.accentInk }}
                                >
                                  guardar e usar
                                </button>
                              </div>
                            )}
                            {swapMsg && <p className="mt-1 text-xs" style={{ color: C.red }}>{swapMsg}</p>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 flex items-center justify-between border-t pt-3" style={{ borderColor: C.border }}>
                  <span className="text-sm font-semibold" style={{ color: C.text }}>Total</span>
                  <span className="text-sm font-semibold" style={{ color: C.orange }}>
                    {(preview.totals || {}).kcal || 0} kcal · P{(preview.totals || {}).protein || 0} C{(preview.totals || {}).carbs || 0} G{(preview.totals || {}).fat || 0}
                  </span>
                </div>
                {preview.unknown?.length > 0 && (
                  <p className="mt-2 text-xs" style={{ color: C.muted }}>
                    Não reconhecido: {preview.unknown.join(", ")}
                  </p>
                )}
                {preview.llmError && (
                  <p className="mt-1 text-xs" style={{ color: C.orange }}>
                    LLM indisponível: {preview.llmError}
                  </p>
                )}
                <button onClick={addPreviewToPending} className="mt-1 w-full rounded-lg py-2 text-sm font-semibold" style={{ background: C.orange, color: C.accentInk }}>
                  Confirmar e adicionar ({preview.items.length})
                </button>
                <p className="mt-1 text-center text-[11px]" style={{ color: C.muted }}>
                  Só entra no rascunho se confirmares aqui — podes ajustar quantidades antes
                </p>
              </>
            ) : (
              <p className="text-sm" style={{ color: C.muted }}>Nenhum alimento reconhecido. Tenta: "1 iogurte, 1 banana, 2 fatias de pão integral".</p>
            )}
            {!preview.items.length && preview.unknown?.length > 0 && (
              <p className="mt-2 text-xs" style={{ color: C.muted }}>
                Não reconhecido: {preview.unknown.join(", ")}
              </p>
            )}
            {!preview.items.length && preview.llmError && (
              <p className="mt-1 text-xs" style={{ color: C.orange }}>
                LLM indisponível: {preview.llmError}
              </p>
            )}
          </Modal>
        )}
      </Card>

      <Card className="p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-[11px]" style={{ color: C.muted }}>
            Metas de nutrição: {goals.kcal} kcal · P{goals.protein}g · C{goals.carbs}g · G{goals.fat}g
            {dbGoals?.kcal ? "" : weight ? ` (calculado, peso ${weight} kg)` : " (padrão)"}
          </p>
          <button
            onClick={() =>
              setGoalEdit(goalEdit ? null : { kcal: goals.kcal, protein: goals.protein, carbs: goals.carbs, fat: goals.fat })
            }
            className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold"
            style={{ background: C.glassStrong, color: C.text, border: `1px solid ${C.hair}` }}
          >
            {goalEdit ? "cancelar" : "editar"}
          </button>
        </div>
        {goalEdit && (
          <div className="mb-3 flex flex-wrap items-end gap-2">
            {[
              { k: "kcal", label: "kcal" },
              { k: "protein", label: "P (g)" },
              { k: "carbs", label: "C (g)" },
              { k: "fat", label: "G (g)" },
            ].map((f) => (
              <label key={f.k} className="text-[11px]" style={{ color: C.muted }}>
                {f.label}
                <input
                  type="number"
                  className="mt-0.5 w-20 rounded-md px-2 py-1 text-base outline-none sm:text-xs"
                  value={goalEdit[f.k]}
                  onChange={(e) => setGoalEdit((g) => ({ ...g, [f.k]: e.target.value }))}
                  style={{ background: C.glassStrong, border: `1px solid ${C.hair}`, color: C.text }}
                />
              </label>
            ))}
            <button
              onClick={saveGoals}
              className="rounded-md px-2.5 py-1 text-[11px] font-semibold"
              style={{ background: C.teal, color: C.accentInk }}
            >
              guardar{goalMsg ? ` (${goalMsg})` : ""}
            </button>
          </div>
        )}
        <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
          {[
            { label: "Calorias", v: todayTotals.kcal, max: goals.kcal, unit: "kcal", c: C.teal },
            { label: "Proteína", v: todayTotals.protein, max: goals.protein, unit: "g", c: C.orange },
            { label: "Carboidrato", v: todayTotals.carbs, max: goals.carbs, unit: "g", c: C.blue },
            { label: "Gordura", v: todayTotals.fat, max: goals.fat, unit: "g", c: C.purple },
          ].map((m) => (
            <div key={m.label}>
              <div className="flex items-baseline justify-between gap-2">
                <Micro>{m.label}</Micro>
                <span className="text-[12px]" style={{ color: C.text }}>
                  <span className="numeral">{Math.round(m.v || 0)}</span>
                  <span style={{ color: C.muted }}>
                    {" / "}
                    {m.max}
                    {m.unit === "g" ? "g" : ""}
                  </span>
                </span>
              </div>
              <div className="mt-1.5">
                <ProgressTrack
                  pct={(m.v / (m.max || 1)) * 100}
                  color={m.v > m.max ? C.orange : m.c}
                  height={4}
                  label={m.label}
                />
              </div>
            </div>
          ))}
        </div>
        <p className="mt-4 text-[11px]" style={{ color: C.muted }}>
          Balanço de hoje (ingeridas − ativas):{" "}
          <span style={{ color: todayTotals.kcal - (burnedToday || 0) < 0 ? C.green : C.red }}>
            {(todayTotals.kcal - (burnedToday || 0)).toLocaleString("pt-PT")} kcal
          </span>{" "}
          · vs. meta {goals.kcal}:{" "}
          <span style={{ color: todayTotals.kcal <= goals.kcal ? C.green : C.orange }}>
            {(todayTotals.kcal - goals.kcal >= 0 ? "+" : "") + (todayTotals.kcal - goals.kcal).toLocaleString("pt-PT")}
          </span>
        </p>
      </Card>

      {plans.length > 0 && (
        <Card className="p-4">
          <h3 className="mb-3 px-2 text-sm font-semibold" style={{ color: C.text }}>
            Planos de refeição ({plans.length})
          </h3>
          <div className="space-y-2 px-2">
            {plans.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2"
                style={{ background: C.card2, border: `1px solid ${C.border}` }}
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold" style={{ color: C.text }}>{p.name}</p>
                  <p className="text-[11px]" style={{ color: C.muted }}>
                    {Math.round(p.totals?.kcal || 0)} kcal · P{Math.round(p.totals?.protein || 0)}g · C{Math.round(p.totals?.carbs || 0)}g · G{Math.round(p.totals?.fat || 0)}g · {(p.items || []).length} itens
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => applyPlan(p)}
                    className="rounded-md px-2.5 py-1 text-[11px] font-semibold"
                    style={{ background: C.teal, color: C.accentInk }}
                  >
                    aplicar
                  </button>
                  <button
                    onClick={() => removePlan(p.id)}
                    className="flex h-8 w-8 items-center justify-center rounded-md"
                    style={{ color: C.red, border: `1px solid ${C.hair}` }}
                    aria-label="Remover plano"
                  >
                    <XIcon size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-2">
          <h3 className="text-sm font-semibold" style={{ color: C.text }}>
            {chartMode === "macros"
              ? "Macros por dia (14d)"
              : chartMode === "water"
                ? "Hidratação (14d)"
                : "Balanço diário (desde 05/10)"}
          </h3>
          <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
            {[
              { id: "macros", label: "Macros" },
              { id: "water", label: "Hidratação" },
              { id: "balance", label: "Balanço" },
            ].map((m) => (
              <button
                key={m.id}
                onClick={() => setChartMode(m.id)}
                className="rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors"
                style={{
                  background: chartMode === m.id ? C.teal : C.card,
                  color: chartMode === m.id ? C.accentInk : C.muted,
                  border: `1px solid ${chartMode === m.id ? C.teal : C.border}`,
                }}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        {chartMode === "macros" ? (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={macroByDay}>
              <CartesianGrid stroke={C.gridLine} vertical={false} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis {...axisProps} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="protein" stackId="m" fill={C.orange} name="Proteína (g)" />
              <Bar dataKey="carbs" stackId="m" fill={C.blue} name="Carbo (g)" />
              <Bar dataKey="fat" stackId="m" fill={C.purple} name="Gordura (g)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : chartMode === "water" ? (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={waterByDay}>
              <CartesianGrid stroke={C.gridLine} vertical={false} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis {...axisProps} unit=" ml" />
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v} ml`, "Água"]} />
              <ReferenceLine
                y={3000}
                stroke={C.teal}
                strokeDasharray="4 4"
                label={{ value: "meta 3L", position: "insideTopRight", fontSize: 10, fill: C.teal }}
              />
              <Bar dataKey="water" fill={C.blue} name="Água (ml)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <ComposedChart data={balanceByDay}>
              <CartesianGrid stroke={C.gridLine} vertical={false} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis {...axisProps} unit=" kcal" />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const d = payload[0]?.payload || {};
                  return (
                    <div className="rounded-lg p-2 text-xs" style={{ background: C.card, border: `1px solid ${C.border}` }}>
                      <div className="mb-1 font-semibold" style={{ color: C.text }}>{d.label}</div>
                      <div style={{ color: C.teal }}>Ingeridas: {d.in.toLocaleString("pt-PT")} kcal</div>
                      <div style={{ color: C.orange }}>Ativas: {d.out.toLocaleString("pt-PT")} kcal</div>
                      {d.workout > 0 && (
                        <div style={{ color: C.muted }}>
                          treino: {d.workout.toLocaleString("pt-PT")} kcal (já incl. nas ativas)
                        </div>
                      )}
                      <div style={{ color: C.purple }}>Líquido: {d.net.toLocaleString("pt-PT")} kcal</div>
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <ReferenceLine y={0} stroke={C.muted} strokeDasharray="2 2" />
              <Bar dataKey="in" fill={C.teal} name="Ingeridas (kcal)" radius={[3, 3, 0, 0]} />
              <Bar dataKey="out" fill={C.orange} name="Ativas queimadas (kcal)" radius={[3, 3, 0, 0]} />
              <Line type="monotone" dataKey="net" stroke={C.purple} strokeWidth={2} dot={{ r: 2 }} name="Líquido (in − out)" />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </Card>

      <Card className="p-4">
        <h3 className="mb-3 px-2 text-sm font-semibold" style={{ color: C.text }}>
          Refeições registradas
        </h3>
        <div className="space-y-2">
          {meals.length === 0 && (
            <p className="text-sm" style={{ color: C.muted }}>Nenhuma refeição ainda — usa o campo acima</p>
          )}
          {mealsByDay.map((g) => {
            const dayKcal = Math.round(
              g.meals.reduce((s, m) => s + (m.totals || m).kcal, 0),
            );
            const open = openDays.has(g.date);
            return (
              <div key={g.date} className="mb-3">
                <button
                  onClick={() =>
                    setOpenDays((s) => {
                      const n = new Set(s);
                      if (n.has(g.date)) n.delete(g.date);
                      else n.add(g.date);
                      return n;
                    })
                  }
                  className="mb-1 flex w-full items-center justify-between px-3 py-1 rounded-lg transition-colors"
                  style={{ background: C.card2, border: `1px solid ${C.border}` }}
                  title={open ? "Fechar o dia" : "Ver as refeições do dia"}
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: C.teal }}>
                    <span style={{ transform: open ? "rotate(90deg)" : "none", transition: "transform .15s" }}>▸</span>
                    {fmtDate(g.date)}
                  </span>
                  <span className="text-xs" style={{ color: C.muted }}>
                    {dayKcal.toLocaleString("pt-PT")} kcal · {g.meals.length} refeiç{g.meals.length === 1 ? "ão" : "ões"}
                  </span>
                </button>
                {open && g.meals.map((m) => {
                  const t = m.totals || m;
                  return (
                    <div
                      key={m.id}
                      className="mb-1 flex items-center justify-between rounded-lg px-3 py-2"
                      style={{ background: C.card2, border: `1px solid ${C.border}` }}
                    >
                      <div>
                        <div className="text-sm" style={{ color: C.text }}>{m.text}</div>
                        <div className="text-xs" style={{ color: C.muted }}>
                          {m.time} · P{t.protein} C{t.carbs} G{t.fat}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-semibold" style={{ color: C.orange }}>{t.kcal} kcal</span>
                        <button
                          onClick={async () => { await api.deleteMeal(m.id); if (removeMeal) removeMeal(m.id); }}
                          className="flex h-8 w-8 items-center justify-center rounded-md"
                          style={{ color: C.red }}
                          aria-label="Apagar refeição"
                        >
                          <XIcon size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
