# Arquitetura

```
┌─────────────────────────┐        ┌──────────────────────┐
│  Frontend (GitHub Pages)│  HTTP  │  Backend FastAPI      │
│  React + Vite           │───────>│  (opcional, localhost │
│  - localStorage         │  /api  │   ou host gratuito)   │
│  - foodParser.js local  │        │  - food_db (parser)   │
│  - api.js dual-mode     │        │  - storage (JSON)     │
└─────────────────────────┘        │  - garmin_service    │
                                   │  - suunto_service    │
                                   └──────────────────────┘
```

## Modo dual (chave do design)

O GitHub Pages só serve ficheiros estáticos. Por isso o frontend funciona sozinho:
- `src/lib/api.js` faz `probe()` em `/api/health` no arranque.
- Sem backend → badge "modo local", dados no `localStorage`, parser em JS (`foodParser.js`).
- Com backend (`VITE_API_BASE` ou proxy do Vite em dev) → badge "backend conectado", dados no storage do backend.

## Parser de refeições

Mesma lógica nos dois lados (mantê-los em sincronia):
- `backend/app/services/food_db.py` (fonte da verdade)
- `frontend/src/lib/foodParser.js` (espelho JS)

Reconhece quantidade ("duas", "200g"), unidades ("fatia", "colher", "prato") e ~30 alimentos pt-BR com macros por 100g (TACO/USDA aproximados).

## Fase 2 — Supabase

Trocar `storage.py` (JSON) por Supabase: mesmo schema (`meals`, `body`), auth opcional.
O frontend continua idêntico — só o backend muda.

## Fase 3 — Dispositivos

- Garmin: **arquivo congelado em 04/10/2026** — só leitura do snapshot (`backend/data/garmin_export/*`) e cache (`garmin_cache.json`). A biblioteca `garminconnect` e o token OAuth (`~/.garminconnect`) foram **removidos** (GHSA-wjhr-76vg-2hvc: token gravado com 0644; o fix exige Python ≥3.12); `POST /api/garmin/sync` devolve 410 e o LaunchAgent `com.healthcontroller.garmin` foi desativado. A fonte diária em direto é o Suunto.
- Suunto: stub pronto; integrar via export do Suunto app ou suuntool.
- Balança Xiaomi: xiaomi-scale-mcp.
