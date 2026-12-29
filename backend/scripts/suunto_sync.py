"""Sync diário Suunto -> Supabase (activities/daily com source='suunto').

Usa o CLI `suuntool` (backend Sports-Tracker; sessão em ~/.config/suuntool/).
Incremental: só busca desde o último registo suunto no Supabase (ou --since).
Idempotente: upsert on conflict (source, source_key) / (date, source).

Uso:
  .venv/bin/python scripts/suunto_sync.py [--dry-run] [--since 7d]
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from datetime import date, datetime, timedelta

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import psycopg
from dotenv import load_dotenv

load_dotenv()

SUUNTO_EMAIL = os.getenv("SUUNTO_EMAIL", "")
SUUNTO_PASSWORD = os.getenv("SUUNTO_PASSWORD", "")
DB_URL = os.getenv("SUPABASE_DB_URL", "")
CUTOFF = date(2026, 10, 4)  # freeze real do Garmin (dados até 04/10); Suunto entra a partir de 05/10

# BMR (Mifflin-St Jeor) para total_kcal = BMR + active_kcal
BMR_SEX = "male"       # "male" | "female"
BMR_AGE = 36
BMR_HEIGHT_CM = 180
BMR_WEIGHT_FALLBACK = 97.0  # se não houver pesagem no body_metrics


def bmr(weight_kg: float) -> int:
    base = 10 * weight_kg + 6.25 * BMR_HEIGHT_CM - 5 * BMR_AGE
    return round(base + (5 if BMR_SEX == "male" else -161))


def latest_weight(conn) -> float:
    with conn.cursor() as cur:
        cur.execute(
            "select weight from public.body_metrics where weight is not null "
            "order by date desc limit 1"
        )
        r = cur.fetchone()
    return float(r[0]) if r and r[0] else BMR_WEIGHT_FALLBACK

# launchd corre com PATH mínimo: resolver o binário absoluto
SUUNTOOL_BIN = shutil.which("suuntool") or "/opt/homebrew/bin/suuntool"

# Salvaguarda: o LaunchAgent corre a cada 30 min; sem isto, uma password
# errada/no bloco martelava o endpoint de login ~48x/dia.
LOGIN_BACKOFF_FILE = Path.home() / ".config/suuntool/login_backoff"
LOGIN_BACKOFF_HOURS = 6


def suuntool(*args: str) -> str:
    cmd = [SUUNTOOL_BIN, *args]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    if r.returncode != 0:
        raise RuntimeError(f"suuntool {' '.join(args)} falhou: {r.stderr[:200]}")
    return r.stdout


def ensure_login() -> None:
    who = subprocess.run([SUUNTOOL_BIN, "whoami"], capture_output=True, text=True)
    if who.returncode != 0 or '"username"' not in who.stdout:
        if LOGIN_BACKOFF_FILE.exists():
            age_h = (datetime.now().timestamp() - LOGIN_BACKOFF_FILE.stat().st_mtime) / 3600
            if age_h < LOGIN_BACKOFF_HOURS:
                raise SystemExit(
                    f"login Suunto em espera: falhou há {age_h:.1f}h, recua "
                    f"{LOGIN_BACKOFF_HOURS}h para não martelar a API"
                )
        if not SUUNTO_EMAIL or not SUUNTO_PASSWORD:
            raise RuntimeError("Sem sessão suuntool e sem SUUNTO_EMAIL/SUUNTO_PASSWORD no .env")
        try:
            subprocess.run(
                [SUUNTOOL_BIN, "login", "--email", SUUNTO_EMAIL, "--password-stdin"],
                input=SUUNTO_PASSWORD,
                capture_output=True,
                text=True,
                check=True,
            )
        except subprocess.CalledProcessError:
            LOGIN_BACKOFF_FILE.touch()
            raise
        LOGIN_BACKOFF_FILE.unlink(missing_ok=True)


def ndjson(out: str) -> list[dict]:
    items = []
    for line in out.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
            items.append(obj)
        except json.JSONDecodeError:
            pass
    return items


def last_synced(conn) -> date:
    with conn.cursor() as cur:
        cur.execute("select max(date) from public.daily where source = 'suunto'")
        d = cur.fetchone()[0]
    if d:
        return d
    with conn.cursor() as cur:
        cur.execute("select max(start)::date from public.activities where source = 'suunto'")
        d = cur.fetchone()[0]
    return d or (date.today() - timedelta(days=3))


def fetch_workouts(since_iso: str) -> list[dict]:
    out = suuntool("workouts", "list", "--since", since_iso, "--stream")
    return ndjson(out)


def fetch_wellness(kind: str, since_iso: str) -> list[dict]:
    try:
        out = suuntool("wellness", kind, "--since", since_iso)
    except RuntimeError as e:
        print(f"  wellness {kind} indisponível ({str(e)[:80]}) — a ignorar")
        return []
    return ndjson(out)


# Tipos numéricos Sports-Tracker (activityId) + strings.
# Ids verificados na tabela oficial do Suunto (suuntool mcp -> activity_type_name):
# 0 WALKING · 1 RUNNING · 2 CYCLING · 11 HIKING · 17 INDOOR · 21 SWIMMING ·
# 22 TRAIL_RUNNING · 23 GYM
TYPE_MAP = {
    0: "walking", 1: "running", 2: "cycling", 11: "walking",
    21: "swimming", 22: "trail_running", 23: "strength_training",
    "RUNNING": "running", "TREADMILL_RUNNING": "treadmill_running", "TRAIL_RUNNING": "trail_running",
    "WALKING": "walking", "HIKING": "walking", "CYCLING": "cycling",
    "GYM": "strength_training", "GYM_AND_FITNESS": "strength_training",
    "STRENGTH_TRAINING": "strength_training",
    # natação: distingue-se das restantes para a carga por zona corporal (ombros)
    "SWIMMING": "swimming", "POOL_SWIMMING": "lap_swimming",
    "OPEN_WATER_SWIMMING": "open_water_swimming",
}
# rótulo por tipo: só chaves-string (as numéricas dariam "0"/"11") e o
# primeiro nome ganha, para o HIKING não virar "Walking"
TYPE_LABEL: dict[str, str] = {}
for _k, _v in TYPE_MAP.items():
    if isinstance(_k, str):
        TYPE_LABEL.setdefault(_v, _k.replace("_", " ").title())


def _workout_start(w) -> str | None:
    """startTime pode vir em epoch-ms (int) ou ISO (str)."""
    st = w.get("startTime") or w.get("localStartTime")
    if st is None:
        return None
    if isinstance(st, (int, float)):
        return datetime.fromtimestamp(st / 1000).strftime("%Y-%m-%d %H:%M:%S")
    return str(st)[:19].replace("T", " ")


def _first(w: dict, *names: str):
    """Primeiro valor não nulo entre vários nomes possíveis da API.

    A Sports-Tracker não é estável nos nomes (nome muda com o tipo de
    treino e com a versão do backend) — tentamos os candidatos em ordem.
    """
    for n in names:
        v = w.get(n)
        if v not in (None, "", 0, 0.0, False):
            return v
    return None


def _bpm(v):
    """FC: a API devolve Hz nalguns feeds (1.4 Hz = 84 bpm)."""
    if v is None:
        return None
    v = float(v)
    return int(round(v * 60)) if v < 5 else int(round(v))


def _spm(v):
    """Cadência: Hz -> passos/min (mesma convenção dos laps: ×120)."""
    if v is None:
        return None
    v = float(v)
    return round(v * 120, 1) if v < 5 else round(v, 1)


def _hr_max(hrdata: dict):
    """FC máxima DO TREINO.

    `hrdata.max` é a FC máx do utilizador (userMaxHR, ex. 184) e não a do
    treino; a do treino vem em workoutMaxHR/hrmax. Só usamos `max` se não
    houver as outras e se não coincidir com a máxima do utilizador.
    """
    for k in ("workoutMaxHR", "hrmax"):
        if hrdata.get(k):
            return _bpm(hrdata[k])
    mx = hrdata.get("max")
    if mx and hrdata.get("userMaxHR") not in (None, mx):
        return _bpm(mx)
    return None


def map_workout(w: dict) -> dict | None:
    key = w.get("key") or w.get("workoutKey")
    start = _workout_start(w)
    if not key or not start:
        return None
    raw_type = w.get("activityId") if isinstance(w.get("activityId"), int) else (
        w.get("activityName") or w.get("activityType") or ""
    )
    dist = w.get("totalDistance") or w.get("distance")
    dur = w.get("totalTime") or w.get("duration") or w.get("elapsedTime")
    kcal = w.get("energyConsumption") or w.get("kcal") or w.get("calories")
    hrdata = w.get("hrdata") or {}
    hr = hrdata.get("avg") or hrdata.get("workoutAvgHR") or w.get("hrAvg")
    wtype = TYPE_MAP.get(raw_type, "other")
    # TSS oficial do Suunto (método HR)
    tss = (w.get("tss") or {}).get("trainingStressScore")
    # velocidade média: a lista de treinos não traz avgSpeed; derivamos de
    # distância/tempo quando há distância (é o valor que a app Suunto mostra)
    avg_speed = _first(w, "avgSpeed", "averageSpeed", "avgSpeedInMetersPerSecond")
    if avg_speed is None and dist and dur:
        avg_speed = float(dist) / float(dur)
    return {
        "source": "suunto",
        "source_key": str(key),
        "name": w.get("name") or TYPE_LABEL.get(wtype, "Treino"),
        "type": wtype,
        "start": start,
        "distance_km": round((dist or 0) / 1000, 2) if dist else 0,
        "duration_s": round(dur) if dur else None,
        "kcal": int(kcal) if kcal else None,
        "avg_hr": int(hr) if hr else None,
        "tss": round(float(tss), 1) if tss else None,
        # --- detalhe de treino (task 1) ---
        "max_hr": _hr_max(hrdata),
        # hrdata.min, tal como hrdata.max, é do utilizador e não do treino;
        # a mínima real chega do Summary do SML (suunto_details.sml_hr_range)
        "min_hr": _bpm(_first(hrdata, "workoutMinHR", "hrmin")),
        "avg_speed": round(float(avg_speed), 3) if avg_speed else None,
        "max_speed": round(float(v), 3) if (v := _first(w, "maxSpeed", "maximumSpeed")) else None,
        "ascent": _first(w, "totalAscent", "ascent"),
        "descent": _first(w, "totalDescent", "descent"),
        "max_altitude": _first(w, "maxAltitude", "maxAltitudeInMeters"),
        "avg_cadence": _spm(_first(w, "avgCadence", "cadenceAvg", "cadence")),
        "max_cadence": _spm(_first(w, "maxCadence", "cadenceMax")),
        "avg_power": _first(w, "avgPower", "powerAvg"),
        "max_power": _first(w, "maxPower", "powerMax"),
        "steps": _first(w, "stepCount", "steps"),
        "notes": _first(w, "notes", "note", "description", "comment"),
    }


def _pct(v):
    """Frações 0..1 -> percentagem (quality, balance, maxSpo2)."""
    if v is None:
        return None
    v = float(v)
    return round(v * 100, 1) if v <= 1.5 else round(v, 1)


def _sec_to_min(s):
    return round(float(s) / 60) if s else None


def map_daily(entries: dict[str, list[dict]]) -> list[dict]:
    """Une wellness activity/sleep/recovery/sleepstages por dia."""
    by_day: dict[str, dict] = {}
    spo2: dict[str, list[float]] = {}
    balance: dict[str, list[float]] = {}
    # wellness 'activity': entradas a cada ~10min com valores POR
    # INTERVALO (stepCount e energyConsumption em joules) -> SOMAR o dia
    for e in entries.get("activity", []):
        d = (e.get("timestamp") or e.get("date") or "")[:10]
        data = e.get("entryData") or {}
        row = by_day.setdefault(d, {"date": d, "source": "suunto"})
        row["steps"] = (row.get("steps") or 0) + (data.get("stepCount") or 0)
        energy = data.get("energyConsumption")
        if energy:
            row["_energy_j"] = (row.get("_energy_j") or 0) + energy
        if data.get("ascentMeters"):
            row["floors"] = (row.get("floors") or 0) + data["ascentMeters"]
        # SpO2: só os relógios que medem o fazem; média do dia
        o2 = _first(data, "spo2", "averageSpo2", "spo2Avg", "maxSpo2", "oxygenSaturation")
        if o2 is not None:
            spo2.setdefault(d, []).append(_pct(o2))
        # FC mínima do dia (HRExt.Min em Hz); fallback no sono noturno abaixo
        hr_min = _bpm(_first(data, "HRExt.Min", "hrExtMin", "hrMin", "minHr"))
        if hr_min:
            row["hr_min"] = min(row["hr_min"], hr_min) if row.get("hr_min") else hr_min
    # A API devolve cada sono duplicado e, por vezes, em DUAS versões com
    # o mesmo sleepId: um segmento parcial (isNap=True, curto) e a noite
    # completa (isNap=False). Por sleepId guardamos a versão MAIS LONGA.
    best_sleep: dict[str, tuple[float, dict, str]] = {}
    for e in entries.get("sleep", []):
        data = e.get("entryData") or {}
        dur_s = data.get("duration") or data.get("durationMin") or data.get("sleepMin") or 0
        sid = data.get("sleepId") or data.get("bedtimeStart") or (e.get("timestamp") or "")[:16]
        if sid not in best_sleep or dur_s > best_sleep[sid][0]:
            best_sleep[sid] = (dur_s, data, e.get("timestamp") or "")

    nap_hours: dict[str, float] = {}
    for dur_s, data, ets in best_sleep.values():
        if data.get("isNap"):
            # soneca: soma ao sono do dia em que acontece (o app Suunto
            # conta naps no total diário); FC de repouso fica do sono noturno
            nd = (data.get("bedtimeStart") or ets or "")[:10]
            if nd and dur_s:
                nap_hours[nd] = nap_hours.get(nd, 0.0) + dur_s / 3600
            continue
        # atribuir o sono ao dia em que se acorda (bedtimeEnd = manhã);
        # timestamp/bedtimeStart apontam para a noite anterior
        d = (data.get("bedtimeEnd") or ets or "")[:10]
        row = by_day.setdefault(d, {"date": d, "source": "suunto"})
        if dur_s:
            row["sleep_hours"] = round(dur_s / 3600, 1)
        hr = data.get("hrAvg")
        if hr and hr < 5:  # Hz -> bpm ( Sports-Tracker devolve Hz às vezes)
            hr = round(hr * 60)
        if hr:
            row["resting_hr"] = round(hr)
        # HRV noturna vem no feed sleep (avgHrv, ms), não no recovery
        if data.get("avgHrv"):
            row["hrv"] = data.get("avgHrv")
        # --- estágios de sono (task 3): o feed sleep já traz as durações ---
        deep = data.get("deepSleepDuration")
        light = data.get("lightSleepDuration")
        rem = data.get("remSleepDuration")
        if deep:
            row["deep_min"] = _sec_to_min(deep)
        if light:
            row["light_min"] = _sec_to_min(light)
        if rem:
            row["rem_min"] = _sec_to_min(rem)
        asleep_s = (deep or 0) + (light or 0) + (rem or 0)
        awake_s = data.get("wakeAfterSleepOnsetDuration")
        if asleep_s and dur_s and not awake_s:
            awake_s = max(0.0, dur_s - asleep_s)
        if awake_s:
            row["awake_min"] = _sec_to_min(awake_s)
        if asleep_s and awake_s:
            total_s = asleep_s + awake_s
            row["sleep_efficiency"] = round(asleep_s / total_s * 100, 1) if total_s else None
        # score de sono: 'quality' é fração 0..1 nos feeds reais
        score = _first(data, "quality", "sleepQualityScore", "sleepScore")
        if score is not None:
            row["sleep_score"] = _pct(score)
        onset = data.get("sleepOnsetLatencyDuration")
        if onset:
            row["sleep_onset_min"] = _sec_to_min(onset)
        # FC mínima: primeiro valor do dia; o do feed activity (HRExt.Min)
        # prevalece, o do sono noturno serve de fallback
        if data.get("hrMin") and not row.get("hr_min"):
            row["hr_min"] = _bpm(data["hrMin"])
    for nd, nh in nap_hours.items():
        nrow = by_day.setdefault(nd, {"date": nd, "source": "suunto"})
        nrow["sleep_hours"] = round((nrow.get("sleep_hours") or 0) + nh, 1)
    # sleepstages: alternativa quando o feed sleep não traz os estágios
    # (só tem stage+duration e timestamp, sem sleepId -> agregado por dia)
    stages: dict[str, dict[str, float]] = {}
    for e in entries.get("sleepstages", []):
        d = (e.get("timestamp") or "")[:10]
        data = e.get("entryData") or {}
        stage = str(data.get("stage") or "").upper()
        dur = data.get("duration")
        if not d or not dur:
            continue
        bucket = stages.setdefault(d, {})
        bucket[stage] = bucket.get(stage, 0.0) + dur
    for d, bucket in stages.items():
        row = by_day.setdefault(d, {"date": d, "source": "suunto"})
        for key, stage in (("deep_min", "DEEP"), ("light_min", "LIGHT"),
                           ("rem_min", "REM"), ("awake_min", "AWAKE")):
            if row.get(key) is None and bucket.get(stage):
                row[key] = _sec_to_min(bucket[stage])
    for e in entries.get("recovery", []):
        d = (e.get("timestamp") or e.get("date") or "")[:10]
        data = e.get("entryData") or {}
        row = by_day.setdefault(d, {"date": d, "source": "suunto"})
        row["hrv"] = data.get("hrv") or data.get("hrvMs") or row.get("hrv")
        row["stress_avg"] = data.get("stress") or row.get("stress_avg")
        # body_resources: equilíbrio de recuperação (0..1) -> média do dia 0..100
        bal = _pct(data.get("balance"))
        if bal is not None:
            balance.setdefault(d, []).append(bal)
    for d, vals in spo2.items():
        if vals:
            by_day[d]["spo2_avg"] = round(sum(vals) / len(vals), 1)
    for d, vals in balance.items():
        if vals:
            by_day[d]["body_resources"] = round(sum(vals) / len(vals))
    for r in by_day.values():
        if r.get("_energy_j"):
            r["active_kcal"] = round(r.pop("_energy_j") / 4186)
        else:
            r.pop("_energy_j", None)
    return [r for r in by_day.values() if r["date"]]


def _plain(s: str) -> str:
    """minúsculas sem acentos, para comparar nomes do Treinus com tipos."""
    import unicodedata
    return "".join(
        c for c in unicodedata.normalize("NFD", str(s or "").lower())
        if unicodedata.category(c) != "Mn"
    )


# o Treinus não traz um tipo utilizável ("Genre"?): classificamos pelo texto
KIND_WORDS = (
    ("swim", ("natacao", "nada", "piscina", "aguas abertas", "swim")),
    ("bike", ("bici", "ciclismo", "rolo", "btt", "pedal")),
    ("strength", ("ginasio", "forca", "musculacao", "core", "mobilidade")),
    ("run", ("corrida", "rodagem", "regenerativo", "interval", "tempo", "limiar",
             "longo", "fartlek", "progressivo", "prova", "trail", "pista")),
)
ACTIVITY_KIND = {
    "running": "run", "trail_running": "run", "treadmill_running": "run",
    "indoor_cycling": "bike", "cycling": "bike",
    "swimming": "swim", "lap_swimming": "swim", "open_water_swimming": "swim",
    "strength_training": "strength", "gym": "strength",
}


def _mentions(text: str, word: str) -> bool:
    """Palavra no início de um termo ("alterNAda" não é natação)."""
    import re
    return re.search(rf"\b{re.escape(_plain(word))}", text) is not None


def planned_kind(name: str, briefing: str = "") -> str | None:
    text = _plain(f"{name} {briefing}")
    for kind, words in KIND_WORDS:
        if any(_mentions(text, w) for w in words):
            return kind
    return None


def auto_match_planned(conn, workouts: list[dict], dry_run: bool = False) -> int:
    """Marca como cumpridos os treinos planeados que o Suunto tem.

    Regras (conservadoras, para nunca sobrepor decisões do utilizador):
      - mesma data e tipo compatível;
      - só onde planned_done ainda NÃO tem linha — um done=false manual
        mantém-se (a automação só insere, nunca atualiza);
      - cada atividade fecha no máximo um treino e vice-versa.
    """
    if not workouts:
        return 0
    dates = sorted({w["start"][:10] for w in workouts})
    with conn.cursor() as cur:
        cur.execute(
            """
            select p.id, p.date, p.name, coalesce(p.data->>'briefing', ''), d.done
            from public.planned_workouts p
            left join public.planned_done d on d.id = p.id
            where p.source = 'treinus' and p.date = any(%s::date[])
            order by p.date
            """,
            ([date.fromisoformat(d) for d in dates],),
        )
        planned = cur.fetchall()

    by_date: dict[str, list] = {}
    for pid, pdate, name, briefing, done in planned:
        by_date.setdefault(str(pdate), []).append((pid, name, briefing, done))

    matched: list[str] = []
    used: set[str] = set()
    for w in workouts:
        day = w["start"][:10]
        kind = ACTIVITY_KIND.get(w["type"])
        for pid, name, briefing, done in by_date.get(day, []):
            if pid in used or done is not None:
                continue
            pk = planned_kind(name, briefing)
            # sem tipo conhecido (walking/other) não se fecha nada: uma
            # caminhada não cumpre um treino de intervalos
            if not kind or (pk and pk != kind):
                continue
            used.add(pid)
            matched.append(pid)
            print(f"  plano cumprido: {name} ({day}) ← {w['type']}")
            break

    if matched and not dry_run:
        with conn.cursor() as cur:
            cur.executemany(
                """
                insert into public.planned_done (id, done, auto)
                values (%s, true, true)
                on conflict (id) do nothing
                """,
                [(m,) for m in matched],
            )
        conn.commit()
    return len(matched)


# colunas que este script escreve e que chegam com as migrações novas
NEEDED_ACTIVITIES = {
    "max_hr", "min_hr", "avg_speed", "max_speed", "ascent", "descent",
    "max_altitude", "avg_cadence", "max_cadence", "avg_power", "max_power",
    "steps", "notes",
}


def missing_columns(conn) -> list[str]:
    """Colunas das migrações ainda não aplicadas (evita traceback a cada ciclo)."""
    with conn.cursor() as cur:
        cur.execute(
            "select column_name from information_schema.columns "
            "where table_schema = 'public' and table_name = 'activities'"
        )
        have = {r[0] for r in cur.fetchall()}
    return sorted(NEEDED_ACTIVITIES - have)


def retype_workouts(conn, keys: list[str], dry_run: bool = False) -> int:
    """Corrige o `type` de treinos gravados com um mapa de tipos incompleto.

    O mapa de tipos já mudou (ex.: activityId 23 GYM estava 'other'); treinos
    antigos ficam com o tipo antigo porque o incremental não os volta a ver.
    Aqui relê-se o treino (`workouts get <key>`) e atualiza-se só type/name —
    colunas que existem desde a primeira migração, por isso funciona mesmo
    antes das migrações novas estarem aplicadas.
    """
    fixed = 0
    for key in keys:
        try:
            w = map_workout(json.loads(suuntool("workouts", "get", key)))
        except Exception as ex:
            print(f"  retype {key}: {str(ex)[:80]}")
            continue
        if not w or w["type"] == "other":
            continue
        print(f"  retype {key}: → {w['type']}")
        if dry_run:
            fixed += 1
            continue
        try:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    update public.activities
                    set type = %s, name = %s
                    where source = 'suunto' and source_key = %s
                    """,
                    (w["type"], w["name"], key),
                )
            conn.commit()
            fixed += 1
        except Exception as ex:
            conn.rollback()
            print(f"  retype {key}: falhou ({str(ex)[:80]})")
    return fixed


def upsert(conn, workouts: list[dict], daily: list[dict]) -> None:
    with conn.cursor() as cur:
        cur.executemany(
            """
            insert into public.activities
                (source, source_key, name, type, start, distance_km, duration_s, kcal, avg_hr, tss,
                 max_hr, min_hr, avg_speed, max_speed, ascent, descent, max_altitude,
                 avg_cadence, max_cadence, avg_power, max_power, steps, notes)
            values ('suunto', %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            on conflict (source, source_key) do update set
                name = excluded.name, type = excluded.type, start = excluded.start,
                distance_km = excluded.distance_km, duration_s = excluded.duration_s,
                kcal = excluded.kcal, avg_hr = excluded.avg_hr, tss = excluded.tss,
                max_hr = coalesce(excluded.max_hr, public.activities.max_hr),
                min_hr = coalesce(excluded.min_hr, public.activities.min_hr),
                avg_speed = coalesce(excluded.avg_speed, public.activities.avg_speed),
                max_speed = coalesce(excluded.max_speed, public.activities.max_speed),
                ascent = coalesce(excluded.ascent, public.activities.ascent),
                descent = coalesce(excluded.descent, public.activities.descent),
                max_altitude = coalesce(excluded.max_altitude, public.activities.max_altitude),
                avg_cadence = coalesce(excluded.avg_cadence, public.activities.avg_cadence),
                max_cadence = coalesce(excluded.max_cadence, public.activities.max_cadence),
                avg_power = coalesce(excluded.avg_power, public.activities.avg_power),
                max_power = coalesce(excluded.max_power, public.activities.max_power),
                steps = coalesce(excluded.steps, public.activities.steps),
                notes = coalesce(excluded.notes, public.activities.notes)
            """,
            [
                (w["source_key"], w["name"], w["type"], w["start"], w["distance_km"],
                 w["duration_s"], w["kcal"], w["avg_hr"], w["tss"],
                 w.get("max_hr"), w.get("min_hr"), w.get("avg_speed"), w.get("max_speed"),
                 w.get("ascent"), w.get("descent"), w.get("max_altitude"),
                 w.get("avg_cadence"), w.get("max_cadence"), w.get("avg_power"),
                 w.get("max_power"), w.get("steps"), w.get("notes"))
                for w in workouts
            ],
        )
        cur.executemany(
            """
            insert into public.daily
                (date, source, steps, active_kcal, total_kcal, resting_hr, hrv,
                 sleep_hours, stress_avg, floors,
                 spo2_avg, hr_min, sleep_score, sleep_efficiency,
                 deep_min, light_min, rem_min, awake_min, sleep_onset_min, body_resources)
            values (%s, 'suunto', %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            on conflict (date, source) do update set
                steps = coalesce(excluded.steps, public.daily.steps),
                active_kcal = coalesce(excluded.active_kcal, public.daily.active_kcal),
                total_kcal = coalesce(excluded.total_kcal, public.daily.total_kcal),
                resting_hr = coalesce(excluded.resting_hr, public.daily.resting_hr),
                hrv = coalesce(excluded.hrv, public.daily.hrv),
                sleep_hours = coalesce(excluded.sleep_hours, public.daily.sleep_hours),
                stress_avg = coalesce(excluded.stress_avg, public.daily.stress_avg),
                floors = coalesce(excluded.floors, public.daily.floors),
                spo2_avg = coalesce(excluded.spo2_avg, public.daily.spo2_avg),
                hr_min = coalesce(excluded.hr_min, public.daily.hr_min),
                sleep_score = coalesce(excluded.sleep_score, public.daily.sleep_score),
                sleep_efficiency = coalesce(excluded.sleep_efficiency, public.daily.sleep_efficiency),
                deep_min = coalesce(excluded.deep_min, public.daily.deep_min),
                light_min = coalesce(excluded.light_min, public.daily.light_min),
                rem_min = coalesce(excluded.rem_min, public.daily.rem_min),
                awake_min = coalesce(excluded.awake_min, public.daily.awake_min),
                sleep_onset_min = coalesce(excluded.sleep_onset_min, public.daily.sleep_onset_min),
                body_resources = coalesce(excluded.body_resources, public.daily.body_resources)
            """,
            [
                (d["date"], d.get("steps"), d.get("active_kcal"), d.get("total_kcal"),
                 d.get("resting_hr"), d.get("hrv"), d.get("sleep_hours"),
                 d.get("stress_avg"), d.get("floors"),
                 d.get("spo2_avg"), d.get("hr_min"), d.get("sleep_score"),
                 d.get("sleep_efficiency"), d.get("deep_min"), d.get("light_min"),
                 d.get("rem_min"), d.get("awake_min"), d.get("sleep_onset_min"),
                 d.get("body_resources"))
                for d in daily
            ],
        )
    conn.commit()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="não escreve no Supabase")
    ap.add_argument("--since", default=None, help="ex.: 7d ou 2026-10-07 (sobrepõe incremental)")
    args = ap.parse_args()

    if not DB_URL:
        print("ERRO: SUPABASE_DB_URL em falta no .env")
        sys.exit(1)

    ensure_login()
    print("sessão suuntool OK")

    with psycopg.connect(DB_URL) as conn:
        # preflight auto-curativo: re-fila erros, deteta gaps e detalhes
        # em falta ANTES de sincronizar (escreve na fila -> nunca em dry-run)
        from sync_preflight import preflight
        pf = preflight(conn) if not args.dry_run else {
            "since_override": None, "detail_keys": [], "log": [],
        }
        for line in pf["log"]:
            print(f"  preflight: {line}")

        since = args.since
        if not since:
            last = last_synced(conn)
            if last < CUTOFF:
                last = min(CUTOFF, date.today() - timedelta(days=1))
            since = last.isoformat()
            if pf["since_override"] and pf["since_override"] < since:
                since = pf["since_override"]
        print(f"sync desde: {since}")

        workouts = [m for w in fetch_workouts(since) if (m := map_workout(w))]
        # sono: alargar 1 dia para tras — a noite e atribuida ao dia de
        # acordar (bedtimeEnd), mas a entrada tem timestamp da noite anterior
        try:
            sleep_since = (date.fromisoformat(since) - timedelta(days=1)).isoformat()
        except ValueError:
            sleep_since = since
        entries = {
            kind: fetch_wellness(kind, sleep_since if kind in ("sleep", "sleepstages") else since)
            for kind in ("activity", "sleep", "recovery", "sleepstages")
        }
        daily = map_daily(entries)
        bad = [w for w in workouts if w["start"][:10] < CUTOFF.isoformat()]
        if bad:
            print(f"AVISO: {len(bad)} treinos com data < {CUTOFF} — ignorados (investigar)")
            workouts = [w for w in workouts if w["start"][:10] >= CUTOFF.isoformat()]

        print(f"workouts: {len(workouts)} | dias: {len(daily)}")
        for w in workouts[:5]:
            print("  ", w["start"], w["type"], w["distance_km"], "km")
        if args.dry_run:
            print("DRY-RUN: nada escrito")
            return
        # migrações por aplicar: falhar aqui é melhor do que rebentar no upsert
        # (o LaunchAgent corre a cada 30 min e só se via um traceback)
        falta = missing_columns(conn)
        if falta:
            print(
                "ERRO: migrações por aplicar em public.activities "
                f"(faltam: {', '.join(falta)}).\n"
                "      Aplica supabase/migrations/20261015100000_activity_workout_fields.sql "
                "(e as seguintes) no Supabase."
            )
            sys.exit(2)

        # total_kcal = BMR + ativas (as ativas do Suunto já incluem os treinos)
        basal = bmr(latest_weight(conn))
        for r in daily:
            if r.get("active_kcal"):
                r["total_kcal"] = round(r["active_kcal"] + basal)
        upsert(conn, workouts, daily)
        if workouts:
            # detalhes (SML -> activity_details) para os treinos novos
            from suunto_details import sync_details
            sync_details(conn, [w["source_key"] for w in workouts])
        if pf["detail_keys"]:
            # preflight: atividades antigas sem detalhe — re-ingestão
            from suunto_details import sync_details
            todo = [k for k in pf["detail_keys"] if k not in {w["source_key"] for w in workouts}]
            if todo:
                print(f"  preflight: re-ingestão de {len(todo)} detalhe(s)")
                sync_details(conn, todo)
        # commit ANTES das guias/Treinus: uma falha a jusante (ex. guia
        # sem data) não pode fazer rollback dos dados de hoje
        conn.commit()
        try:
            # tipos herdados ('other'/'indoor_cycling') -> relê e corrige
            if pf["retype_keys"]:
                retype_workouts(conn, pf["retype_keys"], dry_run=args.dry_run)
        except Exception as ex:
            print(f"  retype: falhou ({str(ex)[:80]}) — a ignorar")
            conn.rollback()
        try:
            # automação: treino planeado cumprido (mesma data, tipo compatível)
            auto_match_planned(conn, workouts, dry_run=args.dry_run)
        except Exception as ex:
            print(f"  plano (auto-match): falhou ({str(ex)[:80]}) — a ignorar")
            conn.rollback()
        try:
            # treinos planeados (Treinus via SuuntoPlus Guides = o que está no relógio)
            from suunto_guides_sync import sync_guides
            sync_guides(conn)
        except Exception as ex:
            print(f"  guides: falhou ({str(ex)[:80]}) — a ignorar")
        try:
            # plano autoritativo do Treinus (API direta)
            from treinus_sync import sync as treinus_sync
            treinus_sync()
        except Exception as ex:
            print(f"  treinus: falhou ({str(ex)[:80]}) — a ignorar")
        try:
            # camada analítica: CTL/ATL/TSB, readiness, banda HRV, predições.
            # O parser do training_load_sync só conhece --days: com --since ou
            # --dry-run na linha de comando saía com SystemExit(2) e o passo era
            # saltado em silêncio (o except SystemExit escondia-o).
            from training_load_sync import main as training_load_main
            argv = sys.argv
            sys.argv = argv[:1]
            try:
                training_load_main()
            finally:
                sys.argv = argv
        except SystemExit:
            pass
        except Exception as ex:
            print(f"  training_load: falhou ({str(ex)[:80]}) — a ignorar")
        try:
            # análise por atividade: zonas (FC máx do user), best efforts, GAP, HR drift
            from analysis_sync import main as analysis_main
            argv = sys.argv
            sys.argv = argv[:1] + ["--missing"]
            try:
                analysis_main()
            finally:
                sys.argv = argv
        except SystemExit:
            pass
        except Exception as ex:
            print(f"  analysis_sync: falhou ({str(ex)[:80]}) — a ignorar")
        try:
            # rotas recorrentes (>=3 repetições) + efforts por rota
            from routes_sync import main as routes_main
            routes_main()
        except SystemExit:
            pass
        except Exception as ex:
            print(f"  routes_sync: falhou ({str(ex)[:80]}) — a ignorar")
        try:
            # meteorologia histórica (Open-Meteo Archive) por atividade
            from weather_sync import main as weather_main
            weather_main()
        except SystemExit:
            pass
        except Exception as ex:
            print(f"  weather_sync: falhou ({str(ex)[:80]}) — a ignorar")
        print("SYNC OK")


if __name__ == "__main__":
    sys.exit(main())
