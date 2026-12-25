# Suunto — integração (Fase 3)

Decisão: dados novos a partir de 07/10/2026 vêm do Suunto, sincronizados para o
Supabase com `source='suunto'` (histórico Garmin é imutável).

## Via escolhida: `suuntool` (CLI/MCP não-oficial, backend Sports-Tracker)

> **Atualização 2026-10-03:** a API oficial (apizone.suunto.com) **não está
> disponível para uso pessoal** — Suunto só aceita parceiros. Confirmado com o
> Suunto. A via oficial fica fora; seguimos com o cliente não-oficial, o mesmo
> padrão do `garminconnect` (fala com o backend que o Suunto app usa).

Repositório: https://github.com/tajchert/suuntool (Go, binário estático, macOS/Linux)

Instalação: `brew install --cask tajchert/tap/suuntool`

Comandos relevantes para o sync:

| Necessidade | Comando |
|---|---|
| Autenticar | `suuntool login --email ... --password-stdin` (sessão em `~/.config/suuntool/session.json`) |
| Atividades | `suuntool workouts list --since 7d` (JSON/NDJSON, `--stream` pagina) |
| Detalhe/FIT | `suuntool workouts get wk_...`, `workouts sml wk_...`, `workouts fit wk_... -o out.fit` |
| Diário (passos) | `suuntool wellness activity --since 1d` (`.entryData.stepCount`, kcal etc.) |
| Sono | `suuntool wellness sleep --since 7d` (qualidade, estágios, FC, HRV) |
| Recuperação | `suuntool wellness recovery`, `wellness sleepstages` |
| Diagnóstico | `suuntool doctor` |

## Campos mapeados e unidades (verificados no payload real)

O `suuntool wellness --help` documenta as armadilhas de unidades do backend
Sports-Tracker: `hrAvg`/`hrMin` vêm em **Hz** (×60 para bpm), durações em
segundos, e `quality`/`maxSpo2`/`balance` são frações **0..1** (×100 para %).
Tudo isto é convertido no `map_daily`.

### Tipos (`activityId` → `type`)

Ids verificados na tabela oficial do Suunto, via
`suuntool mcp` → ferramenta `activity_type_name` (`{id:23,name:GYM}`):

| id | Suunto | `activities.type` |
|---|---|---|
| 0 | `WALKING` | `walking` |
| 1 | `RUNNING` | `running` |
| 2 | `CYCLING` | `cycling` |
| 11 | `HIKING` | `walking` |
| 21 | `SWIMMING` | `swimming` |
| 22 | `TRAIL_RUNNING` | `trail_running` |
| 23 | `GYM` | `strength_training` |

Os restantes ids (17 `INDOOR`, 32 `FITNESS_CLASS`, …) continuam a cair em
`other`.

Treinos já gravados com um mapa antigo (`other`/`indoor_cycling`) são
corrigidos sozinhos: o `sync_preflight` devolve as chaves e o `suunto_sync`
relê cada uma (`workouts get`) e atualiza `type`/`name` — 120 dias de janela,
10 por ciclo, só as colunas que existem desde a primeira migração. O MCP também enriquece `workouts get` com `activityName`, que o CLI
`workouts list` não devolve — daí o mapa numérico no `suunto_sync.py`.

### `workouts list` → `activities` (`map_workout`)

| Campo Suunto | Coluna | Nota |
|---|---|---|
| `hrdata.avg` / `workoutAvgHR` | `avg_hr` | bpm |
| `hrdata.workoutMaxHR` / `hrmax` | `max_hr` | **`hrdata.max` é a FC máx do utilizador** (184), não a do treino — só é usada se não coincidir com `userMaxHR` |
| `hrdata.min` / `workoutMinHR` | `min_hr` | não vem no payload atual: o valor real vem do `Summary` do SML (`sml_hr_range`) |
| `avgSpeed` (ou distância ÷ duração) | `avg_speed` | **m/s** (mesma unidade do SML, `fmtPace` lê m/s) |
| `maxSpeed` | `max_speed` | m/s |
| `totalAscent` / `totalDescent` | `ascent` / `descent` | m |
| `maxAltitude` | `max_altitude` | m |
| `avgCadence` / `maxCadence` | `avg_cadence` / `max_cadence` | spm (Hz → ×120; valores >5 são assumidos já em spm) |
| `avgPower` / `maxPower` | `avg_power` / `max_power` | W |
| `stepCount` | `steps` | ausente nos treinos de ginásio |
| `notes`/`description`/`comment` | `notes` | não existe no payload atual; os comentários estão em `workouts comments` (não usados) |

`coalesce(excluded.x, activities.x)` no upsert: um campo ausente numa
re-sincronização não apaga o valor já guardado.

### `workouts sml` → `activity_details.data` (`parse_sml`)

Amostras (`Data.Samples[].Attributes["suunto/sml"].Sample`), nomes confirmados
num SML real (`workouts sml <key>`): `HR` (Hz), `Latitude`/`Longitude`
(**radianos**), `Distance` (m), `Altitude` (m), `Speed` (m/s), `Power` (W),
`Cadence` (Hz), `VerticalSpeed`, `Temperature`, `AbsPressure`,
`SeaLevelPressure`, `GroundContactTime`, `VerticalOscillation`,
`Left/RightGroundContactBalance`, `ContactTimeRatio`.

Séries gravadas no `jsonb` (1 ponto a cada ~2 s, `[[t_s, valor], …]`):
`polyline` (≤400 pts), `hr`, `splits`, `gear`, `dist_series`, e — só quando há
amostras — `speed`, `power`, `cadence`, `elevation`, `hrv`, `spo2`. `hrv` e
`spo2` não aparecem em todos os relógios, por isso o frontend mostra o gráfico
apenas se a chave existir.

O `Summary` do SML (`Windows[].HR.Min/Max`, também em Hz) alimenta
`activities.min_hr/max_hr` quando estão a NULL.

### `wellness` feeds → `daily` (`map_daily`)

| Feed | Campos | Coluna |
|---|---|---|
| `activity` | `stepCount` (soma do dia), `energyConsumption` (J → kcal), `hr` | `steps`, `active_kcal`, — |
| `activity` | `spo2`/`averageSpo2`/`maxSpo2` (se existirem) | `spo2_avg` (média do dia) |
| `activity` | `HRExt.Min`/`hrMin` (se existirem) | `hr_min` |
| `sleep` | `duration`, `hrAvg`, `hrMin`, `avgHrv` | `sleep_hours`, `resting_hr`, `hr_min` (fallback), `hrv` |
| `sleep` | `deepSleepDuration`, `lightSleepDuration`, `remSleepDuration`, `wakeAfterSleepOnsetDuration` | `deep_min`, `light_min`, `rem_min`, `awake_min` |
| `sleep` | `quality` (0..1) | `sleep_score` (0..100) |
| `sleep` | derivado: acordado ÷ (dormido + acordado) | `sleep_efficiency` (%) |
| `sleep` | `sleepOnsetLatencyDuration` | `sleep_onset_min` |
| `sleepstages` | `stage`+`duration` por dia | fallback de `deep/light/rem/awake_min` |
| `recovery` | `balance` (0..1) | `body_resources` (média do dia, 0..100) |

Verificado no feed real: `deep + light + rem + awake = duration` (a diferença
que sobra é o tempo acordado). `spo2_avg` e as variantes `HRExt.*` **não**
existem no payload atual — o código lê-as de forma tolerante e deixa NULL
quando o relógio não as mede.

## Plano e automações

- `guides list` / `guides download` (via `suunto_guides_sync`) continuam a ser
  os treinos que estão **no relógio**.
- Após cada sync, `auto_match_planned` fecha (`planned_done.done=true`,
  `auto=true`) os treinos planeados com atividade no mesmo dia e tipo
  compatível. Nunca altera linhas existentes: um `done=false` do utilizador
  mantém-se.
- `training_load_sync.suggest_easy_swap` escreve uma sugestão
  (`planned_overrides.suggested=true`) quando a prontidão do dia < 50 e o
  treino é duro. **Nada é enviado para o relógio automaticamente** — o fluxo
  "→ relógio" continua manual.

## Plano técnico

1. **Teste de ligação**: login com a conta suunto.com (sem dados ainda, conta
   criada) → `suuntool doctor` + enumerar o que devolve `wellness activity` /
   `sleep` para o relógio em causa.
2. **`backend/scripts/suunto_sync.py`**:
   - Invoca o `suuntool` (subprocess), parse NDJSON/JSON
   - Incremental: só dados com data > último registo `source='suunto'` no Supabase
   - Upsert idempotente em `garmin_activities`/`garmin_daily` com `source='suunto'`
   - Mapear tipos Suunto (RUNNING, TRAIL_RUNNING, GYM…) → tipos existentes
     (running, trail_running, strength_training, …)
   - Backoff em rate-limit (reutilizar padrão `_retry` do `garmin_snapshot.py`)
3. **Automação**: LaunchAgent macOS de manhã → `suunto_sync.py` → log em
   `backend/logs/` + notificação em falha.

## Regras

- Nunca escrever em linhas `source='garmin'` após o congelamento (07/10/2026).
- Datas Suunto < 07/10/2026 não são esperadas; se aparecerem, investigar antes
  de importar.
- `suuntool` é não-oficial (pode violar os ToS do Suunto; uso pessoal e por
  conta e risco — o mesmo espírito do garminconnect).

## Alternativas (referência)

- `suunto-mcp` (googlarz/suuntool-adjacente, Node) — MCP server para AI agents
- `suunto-api-wrapper` (Marius-Ar, TypeScript) — cliente tipado do mesmo backend
- `open-wearables` (the-momentum) — plataforma self-hosted multi-wearable (overkill)
