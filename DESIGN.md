# Design system — Health Controller

Fonte de verdade do UI. Qualquer mudança de interface lê este ficheiro primeiro
e muda-o de propósito quando muda o sistema.

Baseado em duas skills de design open-source, lidas e adaptadas (nunca copiadas
às cegas):

- **Hallmark** — https://github.com/Nutlope/hallmark (regras de token, bans
  anti-slop, "gates" antes de publicar)
- **Impeccable** — https://github.com/pbakaus/impeccable (workflow audit →
  critique → polish, severidades P0–P3)

O que se mantém do projeto quando uma regra dessas skills não encaixa está
listado em [Conflitos](#conflitos-e-porquê).

---

## 1. Âmbito: app, não landing page

Este produto é um **dashboard operacional** ("Operate", na terminologia do
impeccable): o utilizador entra para saber como está e o que fazer hoje.
Escaneabilidade, consistência e números legíveis valem mais do que ambição
visual. Por isso:

- Regras de landing page do Hallmark (hero acima da dobra, 80 palavras por
  ecrã, um CTA primário) **não se aplicam**; aplica-se o `--scope app`.
- Densidade é deliberada: cartões compactos, muitos números, pouco texto.
- Uma única "vitrine" existe: o bento da Visão geral.

## 2. Tokens

Um só bloco de tokens: as CSS vars em `frontend/src/index.css`, lidas em
`frontend/src/theme.js` através do objeto `C` (getters que releem os valores em
cada render, para o tema claro funcionar sem re-render global).

**Regra dura: nenhum componente usa cor literal.** Se precisas de uma cor nova,
primeiro acrescenta-a aqui. (`RGB/hex` dentro do bloco `:root` é o único sítio
onde literais são legais.)

### 2.1 Superfícies e tinta

| Token | Papel | Escuro | Claro |
|---|---|---|---|
| `--bg` | fundo da página (azul-marinho profundo) | `#060a14` | `#edf1f8` |
| `--card` | superfície opaca (só dropdowns/menus) | `#0c1322` | `#ffffff` |
| `--card2` | poço dentro de superfícies opacas | `#131c31` | `#eef1f7` |
| `--border` | hairline de superfícies opacas | `#1d2942` | `#dde3ee` |
| `--text` | texto principal e numerais | `#e9effc` | `#101828` |
| `--muted` | texto secundário, legendas | `#8d9bbd` | `#5d6b85` |
| `--grid-line` | grelha dos gráficos (mais fraca que a hairline) | `rgba(148,163,184,.10)` | `rgba(15,23,42,.08)` |
| `--track` | poço das barras de progresso / anel | `rgba(255,255,255,.06)` | `rgba(15,23,42,.06)` |
| `--pop` | superfície pop translúcida (tooltip, modal, chat) | `rgba(10,16,30,.82)` | `rgba(255,255,255,.92)` |

### 2.1b Camada de vidro

As superfícies do produto são **cartões de vidro translúcido** sobre um fundo
azul-marinho com três halos (`.app-glow`). O vidro dá profundidade entre
camadas: para opacidade quase total (tooltips, modais, menus, chat) usa-se
`--pop` + blur.

| Token | Papel | Escuro | Claro |
|---|---|---|---|
| `--glass` | fundo de tile/cartão/sidebar/bottom bar | `rgba(255,255,255,.05)` | `rgba(255,255,255,.72)` |
| `--glass-strong` | poço interno, hover, botão secundário | `rgba(255,255,255,.085)` | `rgba(15,23,42,.05)` |
| `--glass-border` | hairline do cartão | `rgba(255,255,255,.11)` | `rgba(15,23,42,.10)` |
| `--glass-hair` | divisor dentro de um cartão | `rgba(255,255,255,.08)` | `rgba(15,23,42,.08)` |
| `--glass-blur` | filtro (`saturate + blur 14px`) | idem | idem |
| `--shadow-card` | sombra suave do cartão + realce interno | `0 12px 32px -12px rgba(0,0,0,.55), inset 0 1px 0 …` | `0 10px 28px -14px rgba(15,23,42,.18), inset …` |
| `--shadow-lift` | sombra no hover (translateY -2px) | `0 18px 44px -14px rgba(0,0,0,.68), inset …` | `0 16px 38px -14px rgba(15,23,42,.26), inset …` |
| `--glow-a/b/c` | três halos do fundo, usados **uma vez** | ciano .14 / azul .13 / rosa .07 | ciano .10 / azul .09 / rosa .06 |
| `--overlay` | véu atrás de modais/sheets | `rgba(4,8,18,.7)` | `rgba(20,28,40,.35)` |
| `--focus` | anel de foco (`:focus-visible`) | `#7dd3fc` | `#0b63c5` |

Regras do vidro:

1. `backdrop-filter` em `.tile`, sidebar, bottom bar e `--pop`. Nunca em
   elementos que scrollam por cima de tudo sem ser o próprio overlay.
2. No tema claro a hairline é **escura**: branco sobre branco não tem rebordo.
3. Os halos do fundo são um pseudo-elemento fixo com `z-index:-1`: existem
   para o blur ter o que desfocar, não como enfeite.
4. Proibido: vidro sobre vidro sobre vidro. Máximo duas camadas translúcidas
   (cartão + poço).
5. Todo `.tile` faz hover lift (`translateY(-2px)` + `--shadow-lift`) — só
   `transform`/`box-shadow`, coberto pelo reduced-motion global.

A base é **azul-marinho profundo no escuro** (referência visual do produto,
v3) e papel azulado no claro: a cor dos acentos informa, não decora.

### 2.2 Acentos (semânticos, não decorativos) — vívidos, estilo reel

| Token | Papel | Escuro | Claro |
|---|---|---|---|
| `--cyan` | herói (HRV, recursos, percursos, previsões da prova) | `#22d3ee` | `#0891b2` |
| `--teal` | ação primária, séries "marca", estado selecionado | `#2dd4bf` | `#0d9488` |
| `--sky` | Z1 recovery, esteira | `#38bdf8` | `#0284c7` |
| `--blue` | informação neutra, passos, elevação, sono profundo, TSB | `#3b82f6` | `#2563eb` |
| `--green` | sucesso, feito, dentro da banda | `#4ade80` | `#16a34a` |
| `--orange` | atenção, atraso, carga média, sugestão | `#fb923c` | `#ea580c` |
| `--purple` | REM, maratona, sono | `#a78bfa` | `#7c3aed` |
| `--pink` | prova-alvo, carga semanal (TSS) | `#f472b6` | `#db2777` |
| `--red` | erro, esforço máximo, carga alta, FC | `#f87171` | `#dc2626` |

Cada acento tem par `--*-soft` (fundo de chip/pílula) e `--glow-*` (drop-shadow
de anéis e numerais herói — uso restrito a `Ring`, numerais herói e marcadores
de timeline; ver §17). `--accent-ink` é a tinta sobre preenchimentos vívidos.
Nunca usar acento como decor.

### 2.3 Forma

| Token | Valor | Uso |
|---|---|---|
| `--radius-card` | `18px` (~rounded-2xl) | tiles, cartões, modais, sidebar |
| `--radius-sm` | `10px` | poços, inputs, botões, tooltip, mapa thumb |
| `--radius-pill` | `999px` | barras de progresso e pills |
| `--sidebar-w` | `216px` | largura da sidebar em desktop |
| `--shadow-card` / `--shadow-lift` | ver §2.1b | sombra suave + lift no hover |

Escala de espaçamento em uso (Tailwind v3): `2/4/8/12/16/24/32` px
(`gap-1 … gap-8`, `p-3/p-4/p-5/p-6`). Um corte novo escolhe um destes valores;
não se inventam nudges de 10px/13px.

---

## 3. Cor: semântica de estado

- **Feito / dentro do plano** → `--green` (+ `--green-soft` de fundo).
- **Detetado automaticamente** → `--teal` (distingue do feito manual, que é
  verde com ✓).
- **Atraso / sugestão / carga média** → `--orange`.
- **Erro / excesso** → `--red`.
- **Estimativas** têm sempre uma linha em `--muted` a dizer que são estimativas
  (carga por zona corporal, estrutura do treino, predições).

Proibido: gradientes roxo→azul (ou roxo→rosa) em superfícies,
`background-clip: text`, `#000`/`#fff` puros. **Exceção v3 (brief do reel,
§17):** `drop-shadow` colorido (`--glow-*`) é permitido e encorajado em anéis
(`Ring`), numerais herói e marcadores de timeline; preenchimentos de gráfico
em gradiente translúcido são o padrão de todas as séries. Halos decorativos
em restante superfície continuam proibidos.

---

## 4. Tipografia

Família única do sistema (`ui-sans-serif, system-ui, …`), pesos:
400/450 (corpo), 600 (títulos, etiquetas e numerais), 700 (só o wordmark).

Duas classes utilitárias (definidas em `index.css`, `@layer components`)
substituem combinações repetidas de Tailwind:

- `.micro` — 10px, 600, `letter-spacing .1em` (tracking-widest, look do reel),
  uppercase, `--muted`. É a
  **única** forma sancionada de caixa alta no produto, e só para etiquetas de
  dado (nomes de métrica, cabeçalhos de tabela, unidades de contexto).
- `.numeral` — tabular, `letter-spacing -.02em`, 600, `--text`. Todo o número
  que é herói de um tile ou célula de tabela usa esta classe, não `font-bold`.

| Passo | px | Uso |
|---|---|---|
| `.micro` | 10 | etiqueta de caixa alta (única exceção abaixo de 11px) |
| `text-[11px]` | 11 | mínimo absoluto: legendas, unidades, notas de rodapé de cartão |
| `text-xs` | 12 | etiquetas, metadados, eixos de gráfico |
| `text-sm` | 14 | corpo de cartão, itens de lista, botões |
| `text-base` | 16 | **inputs em mobile** (abaixo disto o iOS faz zoom) |
| `text-lg` | 18 | título de modal |
| `text-[13px]` | 13 | título de cartão (`SectionHead`) e navegação lateral |
| `text-[26px]` | 26 | título de página (h1) |
| `28–30px` | — | numeral herói de tile e de cartão (`fontSize` inline em `.numeral`) |

Regras:

- **Caixa alta só via `.micro`.** A regra anterior (banir uppercase + tracking
  em ≤15px) foi substituída: a referência de produto usa etiquetas micro-caps e
  sem elas a grelha fica sem hierarquia. Fica restrita: `.micro` para etiquetas
  de dado, nunca para frases, títulos de cartão ou botões.
- Numerais que se comparam levam `font-variant-numeric: tabular-nums`
  (`body` já o define por omissão).
- Datas e números em pt-PT via `toLocaleString("pt-PT")` / helpers de
  `lib/garmin.js`; nunca reimplementar o separador.
- Sem emoji como ícone. Ícones são SVG inline, traço 2, um só estilo.

---

## 5. Elevação: a escada de superfícies

Em cada costura, sobe-se **um** degrau — e degraus diferentes em costuras
diferentes:

```
espaço branco → hairline (--border) → poço tingido (--card2, sem borda) → cartão (--card + hairline)
```

- **Nunca cartão dentro de cartão.** Um agrupamento dentro de um cartão é um
  poço tingido sem borda (foi assim que os painéis do detalhe do treino e do
  preditor deixaram de ser caixas com borda dentro de caixas com borda).
- Cartões de vidro têm sombra suave (`--shadow-card`) + hairline; no hover
  sobem 2px com `--shadow-lift` (§2.1b, regra 5). Superfícies opacas (`--card`,
  `--pop` em claro) mantêm a sombra mínima. A sombra nunca aparece no véu dos
  modais com offset duro — sempre suave e deslocada.
- Profundidade vem do vidro (blur) + halos do fundo + passos de luminosidade.

## 6. Componentes

Todos em `frontend/src/components/ui.jsx` — não reimplementar localmente.

### `Card`
Superfície base de vidro: classe `.tile` (`--glass` + blur + `--glass-border`
+ `--shadow-card` + hover lift), radius `--radius-card` (18px). Padding `p-4`
(denso) ou `p-5/p-6` (cartão principal). `Card` não leva `onClick`: se for
clicável, o filho é um `<button>`.

### `Modal` (bottom sheet em mobile)
`role="dialog"`, `aria-modal`, fecha com **Escape**, foca o painel ao abrir e
devolve o foco ao fechar. Em mobile cola ao fundo (`max-sm:`), com pega e scroll
próprio. Qualquer novo modal usa este componente — não voltar a montar
`fixed inset-0` à mão.

### `Tile` — o bloco de construção de tudo
`label` (micro-caps), `value` (numeral 28px), `unit`, `hint` (11px, uma linha,
`truncate`), `chip` (estado), `series` (sparkline opcional de 28px). Com
`onClick` renderiza `<button>` (ganha foco, teclado e hover de hairline); sem
`onClick` renderiza `<div>`. `bodyClass` permite afinar o padding quando o tile
é sobretudo gráfico.

Grelha: `grid-cols-2 md:grid-cols-3 xl:grid-cols-4`, `gap-2.5`. Nunca mais de
quatro por linha — acima disso o numeral e a sparkline competem.

### `Sparkline`
Área de 28–44px, traço 1.5px vívido, preenchimento em gradiente 32%→0
(`AreaGradient`). Decorativa
(`aria-hidden`): o número no tile é que informa. Nunca usar para séries que o
utilizador tem de ler em detalhe — para isso há `MetricDetail`.

### `Chip`
A única forma de cor "cheia" em texto. Tons: `ok`, `warn`, `bad`, `accent`,
`neutral`. Um chip diz estado, não decora — no máximo dois por cartão.

### `ProgressTrack`
Barra de 4px (5px em hidratação), poço `--track`, preenchimento animado por
`scaleX` (nunca `width`) com `glow` opcional (`--glow-*`). `label` gera
`role="img"` + `aria-label` com a percentagem; sem `label` é `aria-hidden`.

### `DataTable`
`columns` (label + align) e `rows` (`cells[]`). Cabeçalho `.micro`, hairline
entre linhas, `tabular-nums`, colunas numéricas à direita. É o formato para
listas de números comparáveis (atividades recentes, preditor, splits).

### `Micro`, `SectionHead`
`Micro` é a etiqueta micro-caps; `SectionHead` é o cabeçalho de cartão
(título 13px + ação à direita). Não escrever `<h3 className="text-sm font-semibold">`
noutro sítio.

### `StatCard`
Fachada fina sobre `Tile` (mantida para as grelhas de 4 em `BodyTab`/`TrainingTab`).
`delta` só quando há período de comparação explícito em `deltaLabel`.

### `Ring` — herói do ecrã (reintroduzido em v3, §17)
Anel SVG com arco animado por `stroke-dashoffset` e `drop-shadow(0 0 12px
--glow-*)`. Usado apenas nos heróis: prontidão (verde/âmbar/vermelho por
estado) e sono. `role="img"` + `aria-label` com o valor. Não voltar a usar
anéis para metas pequenas — aí é `ProgressTrack`.

### Cartões do bento (`BentoCards.jsx`)
- `PlanProgressCard` — numeral herói `X` + "de Y sessões planeadas feitas",
  barra de progresso, atrasos, e o badge de sugestão do sync.
- `RaceCountdownCard` — `N dias para {prova}`, timeline de pontos (um por
  treino planeado até à prova) e as quatro previsões Riegel, com a distância
  alvo destacada em `--teal`.
- `WeeklyLoadCard` — barras empilhadas por tipo (TSS/dia, 7 dias).
- `BodyLoadCard` — silhueta frente/costas, regiões coloridas por carga
  relativa, legenda verde→laranja→vermelho, **rotulada como estimativa**.
- `MapThumbCard` — Leaflet 150px, sem controlos, atribuição visível.

Ordem no ecrã (v3, 2026-12-25): **linha herói** (anel de prontidão + sono com
estágios + hoje/plano com progresso) → faixa de 6 tiles (passos, calorias, HRV,
FC repouso, SpO₂, recursos) → calendário do plano → prova | carga 7d | zona
corporal → forma 14d (áreas em gradiente) + forma/hidratação → preditor |
atividades → sono vs FC | mapa → VO₂ máx.
Em mobile tudo empilha a 1 coluna e os modais são bottom sheets.

---

## 7. Tema escuro e claro

- O escuro é o tema por omissão; a classe `light` no `<html>` troca as vars
  (`theme.js: setTheme`, persistido em `hc-theme`; `theme-color` do browser
  acompanha).
- O claro **não é inversão**: superfícies mais claras que o fundo, tinta escura,
  acentos com mais saturação e contraste (`--teal` mais escuro, `--red` mais
  escuro).
- Gráficos leem `C.*` em cada render, por isso trocar de tema já repinta eixos,
  grelhas e tooltips.
- Tiles do mapa: claro → `World_Light_Gray_Base`, escuro →
  `World_Dark_Gray_Base` (`lib/mapTiles.js`).
- Ao acrescentar uma variável: define-a **nos dois blocos** (`:root` e
  `:root.light`) e adiciona o getter em `C`.

## 8. Movimento

- Só `transform` e `opacity` (barras de progresso animam `scaleX`, não `width`).
- 120ms micro, 220ms hover, 420ms modal/anel.
- `prefers-reduced-motion: reduce` desliga animações e transições globalmente
  (`index.css`).
- Sem fade-in em foco. Uma só revelação por ecrã.

## 9. Acessibilidade (não negociável)

- `:focus-visible` em tudo, anel `--focus` de 2px, imediato.
- Alvos interativos ≥44px em toque (bottom tab bar tem 56px de altura).
- Cor nunca é o único sinal: "feito" tem texto, a carga tem legenda e números.
- Contraste ≥4.5:1 para texto (`--muted` sobre `--card` ≈ 4.9:1 no escuro).
- Gráficos são suplementares: o valor numérico existe sempre em texto.
- Séries com `aria-hidden` quando decorativas; a barra de estágios tem
  `aria-label` com os minutos por estágio.

## 10. Regras adotadas do Hallmark

1. Todo o token num só bloco; literais proibidos fora dele (Floor 1/48).
2. Sem gradientes roxo→azul/rosa, sem gradiente em texto, sem halos (Floor 11).
3. Sem cartão dentro de cartão: uma camada de contenção (Floor 4).
4. Sem emoji como ícone: SVG ou tipografia (Floor 30a).
5. Caixa alta só na etiqueta micro (`.micro`), nunca em texto corrido.
6. Escadas de espaçamento discretas; nada de nudges inventados.
7. Escada de superfícies (espaço → hairline → poço → cartão) usada com variedade.
8. Antes de publicar: passar os gates — tokens, slop, alvos de toque, foco,
   contraste, ambos os temas.
9. `DESIGN.md` é pré-requisito de qualquer trabalho de UI (este ficheiro).

## 11. Workflow adotado do Impeccable

1. **Audit** antes de mexer: acessibilidade, responsivo, tema, hierarquia,
   integridade → severidade **P0** (bloqueia) / **P1** (AA, corrige já) /
   **P2** (menor) / **P3** (polish).
2. **Critique** em passe separado do audit (para um não ancorar o outro).
3. **Polish**: corrigir P0/P1 primeiro, depois restraint (o design não é
   "bland", portanto bolder não se aplica).
4. Um "fresh-context review" no fim — quem construiu é o pior revisor do que
   construiu.

---

## 12. Conflitos e porquê

| Regra da skill | Conflito no repo | Resolução |
|---|---|---|
| Tokens em `@theme` do Tailwind v4 | Tailwind 3.4 + CSS vars | Tokens ficam em `index.css`, lidos por `theme.js (C.*)`. Sem migração de framework. |
| `--space-*` em escala completa (144px) | dashboard denso, mobile-first | Escala reduzida a 2–32px; secções separadas por 16–24px, não 120px. |
| 80 palavras/ecrã, hero, um CTA | é uma app, não uma landing | `--scope app`: densidade e números primeiro. |
| Tokens para tudo (inclusive cada nudge) | o repo tem muitos valores próximos | Tokens só para valores semânticos e reutilizáveis; px únicos em layout são aceitáveis. |
| Tipografia com duas famílias | UI interna pt-PT, PWA leve | Uma só família do sistema; hierarquia por peso/tamanho. |
| Etiquetas em caps (convenção nalguns produtos) | Hallmark 67 é Floor | **exceção assumida**: `.micro` (10.5px, tracking .07em) só para etiquetas de dado. É a gramática da referência de produto e sem ela a grelha perde hierarquia. Aplicada com parcimónia: nunca em frases, títulos ou botões. |
| Mais movimento/ambição visual | é um painel de saúde, não um portefólio | Restraint: hierarquia, numerais, sparklines e barras. Nada de "bolder". |
| Sidebar de navegação (padrão dos dashboards da referência) | a app nasceu com pílulas no topo + bottom bar | sidebar em desktop (`--sidebar-w`), bottom bar mantida em mobile. Pílulas removidas. |
| Base monocromática (papel/carvão) | tema do projeto era azul-marinho com 6 acentos | fundo e superfícies neutras; acentos só como estado e em séries que carregam informação (sono, zonas do corpo, carga). **v3 (brief explícito do reel): a base volta a azul-marinho profundo e o vidro fica translúcido — ver §17.** |
| Sem halos/brilhos (Hallmark Floor 11) | o reel pede anéis e numerais com glow | exceção registada: `--glow-*` só em `Ring`, numerais herói e marcadores de timeline (§17). |
| Sem sombras em cartões | o reel usa sombra suave nos cartões de vidro | `--shadow-card`/`--shadow-lift` suaves (offset + blur, nunca offset duro); só em `.tile` e `--pop`. |
| `Ring` eliminado | o reel tem o anel herói "84" | `Ring` reintroduzido só para os heróis (prontidão, sono); metas continuam com `ProgressTrack`. |
| `.micro` a 10.5px/.07em e mínimo de 11px | o reel usa `text-[10px] uppercase tracking-widest` | `.micro` passa a 10px/.1em (única exceção abaixo de 11px, só etiquetas de dado). |
| radius de cartão 10px | o reel usa ~rounded-2xl | `--radius-card: 18px`, `--radius-sm: 10px`. |
| Datas/números no formato da skill | UI é pt-PT | `toLocaleString("pt-PT")` em todo o lado; nunca swaps manuais de `,`/`.`. |

## 13. Drift conhecido (por migrar)

Estes pontos ainda violam as regras acima e estão fora do âmbito da passagem
de 2026-10 (mexer neles é um trabalho à parte, ficheiro a ficheiro):

- ~~`text-[10px]`~~ — migrado para 11px em 2026-12-25 (`sed` global em
  `frontend/src`), incluindo os badges das abas. O que resta abaixo de 11px é
  só `.micro` (10px desde v3, §17), que é intencional.
- ~~`uppercase tracking-wide`~~ — substituído por `.micro` onde era etiqueta.
- Inputs com `text-xs` (12px) fora dos formulários novos — em iOS provocam zoom
  ao focar. Corrigir para `text-base sm:text-xs` à medida que cada formulário
  for tocado (o formulário da prova-alvo já o faz).
- `TrainingTab.jsx` mantém cabeçalhos de tabela a 11px com `font-semibold` em
  vez de `.micro`; trocar à medida que cada tabela for tocada.
- `BodyTab`, `NutritionTab`, `ShoesTab`, `CoachChat`, `LoginScreen` ainda têm
  grelhas de 4 `StatCard`/`Card` com paddings antigos; herdam tokens e
  primitivos, mas não passaram pela grelha densa.
- `Ring` foi removido; se reaparecer num ficheiro antigo é regressão.

## 14. Audit 2026-10 — antes/depois

Audit de código (sem render em browser — ver nota final). Nenhum **P0**
encontrado. Corrigidos:

| # | Sev | Achado (antes) | Correção |
|---|---|---|---|
| 1 | P1 | Modais (`ActivityDetail`, `MetricDetail`, evolução das predições) eram `div` com `onClick`: sem `role="dialog"`, sem Escape, sem foco | componente `Modal` com semântica, Escape, foco inicial e devolução do foco |
| 2 | P1 | Anéis e cartões clicáveis da Visão geral eram `<div onClick>` — inacessíveis por teclado | passaram a `<button>` com `aria-label` |
| 3 | P1 | Emoji 👟 como ícone de ténis | etiqueta "Ténis ·" em texto |
| 4 | P1 | Etiquetas `uppercase tracking-wide` a 10–12px (métricas, cabeçalhos de tabela, chips) | sentence case, sem tracking |
| 5 | P1 | Texto funcional a 10px | mínimo 11px nos ficheiros tocados |
| 6 | P1 | Cores literais em componentes (`#04141a`, `rgba(74,222,128,.15)`, `rgba(0,0,0,.6)`, `#00b4b3`, `#7a8290`) | `--accent-ink`, `--*-soft`, `--overlay`, `C.*` |
| 7 | P1 | Cartão dentro de cartão nos poços internos (detalhe do treino, preditor, placas do MetricDetail) | poços tingidos sem borda |
| 8 | P1 | Barras de progresso animavam `width` | `transform: scaleX()` com `transform-origin: left` |
| 9 | P1 | Nenhum estilo de foco visível definido | `:focus-visible` global com `--focus`, sem fade-in |
| 10 | P1 | `animate-pulse` e transições sem fallback | `@media (prefers-reduced-motion: reduce)` global |
| 11 | P2 | Numeral do `Ring` fixo em 20px (pequeno em anéis de 120px) | numeral derivado do `size` (15–34px), tabular |
| 12 | P2 | Inputs novos a 12px (zoom automático no iOS) | `text-base sm:text-xs` |
| 13 | P2 | Números sem `tabular-nums` em tabelas e anéis | `font-variant-numeric: tabular-nums` |
| 14 | P2 | Scroll lateral possível em ecrãs estreitos | `overflow-x: clip` em `html`/`body` |
| 15 | P3 | `StatCard` sem contexto temporal | sparkline opcional dos últimos 14 dias |

Ficou em aberto (P2/P3, documentado em [Drift](#13-drift-conhecido-por-migrar)):
os ficheiros não tocados nesta passagem.

**Revisão independente (pós-commit):** um revisor de contexto fresco leu o
diff e encontrou 7 bugs reais, todos corrigidos — preset de métricas a apontar
para uma chave inexistente (`CMP["sleep_hours"]`), `any(text[])` contra uma
coluna `date` na automação, `--days N` a apagar o histórico de `training_load`,
cadência dos splits sem o fator de bicicleta, `min_hr` a ler a FC mínima do
utilizador, "desmarcar" um feito automático a ser revertido pelo sync, e
sugestões a aparecerem como remarcações. Mais 6 riscos corrigidos (sesta no dia
errado, transação abortada a matar os detalhes seguintes, foco do `Modal` a
saltar a cada render, labels do mapa no tema claro, `--dry-run` a escrever no
preflight, `--days` e validações do countdown).

**Nota de verificação:** a auditoria foi feita por leitura de código e
`npm run build`; não houve render em browser (nem captura nos oito larguras que
o Hallmark pede). Os itens 9–14 são verificáveis por inspeção; o aspeto visual
final do bento em ambos os temas merece uma passagem manual.

## 15. Camada visual v2 (2026-12-25) — a grelha densa

Motivo: as tarefas 1–7 tinham entrado como **conteúdo** (plano, prova-alvo,
carga 7d, corpo, sono, mapa) sobre o sistema antigo. O pedido era a *gramática
do ecrã*: shell com sidebar, grelha densa de tiles, numerais como herói, base
neutra. Ficou registado como um erro de leitura do brief — "polish com
restraint" não justificava manter 8 anéis a cores num ecrã.

### O que mudou

| Antes | Depois |
|---|---|
| Header + pílulas teal, `max-w-6xl` centrado | shell `flex`: sidebar de 212px (desktop) + conteúdo full-bleed; bottom bar só em mobile |
| Página sem título próprio | h1 de 26px com o nome do separador + subtítulo de 11px |
| 8 anéis grandes a cores como herói | faixa de 8 tiles: `.micro` + numeral 28px + sparkline de 28px + chip de estado |
| 4–6 cartões grandes empilhados | grelha de 2/3/4 colunas com `gap-2.5`, tudo no mesmo ritmo |
| 6 acentos a preencher anéis, barras e progressos | base neutra (carvão/papel); cor só em chips de estado e séries que distinguem dados |
| `Card` com radius 12px | `10px`, sem sombra; a hierarquia é a hairline + espaçamento |
| Listas com "cartõezinhos" dentro de cartões | `DataTable` (cabeçalho micro, hairline, tabular-nums à direita) |
| Barras de progresso de 8–12px | `ProgressTrack` de 4px em poço `--track` |
| Sparkline só em `StatCard` | sparkline em qualquer `Tile` e no rodapé do VO₂ máx |

### Números que definem o ritmo

- `.micro` 10.5px/600/tracking .07em; `.numeral` 28px nos tiles, 30px nos
  cartões herói (plano, prova, carga), 20px nos sub-numerais (CTL/ATL/TSB).
- Tiles: `px-3 pt-2.5 pb-2` de corpo + 28px de sparkline com `px-1.5 pb-1.5`.
- Grelhas: `gap-2.5` entre tiles, `space-y-5` entre blocos.
- Sidebar: nav 13px, item ativo `--card` + hairline, inativo 450/`--muted`.

### Audit v2 (impeccable) — antes/depois

Feito por leitura de código + build + **render do CSS compilado num harness
headless** (Chrome, 1400×1000, tema claro e escuro) para inspecionar densidade,
hierarquia e contraste sem sessão autenticada.

| # | Sev | Achado | Correção |
|---|---|---|---|
| 1 | P1 | Hierarquia: 8 elementos com o mesmo peso visual (anéis), nada era o herói | um só herói por bloco: faixa de tiles + cartões com numeral dominante |
| 2 | P1 | Densidade: 4 cartões por ecrã, muito espaço morto, grelha inconsistente | grelha de 2/3/4 colunas, `gap-2.5`, sem cartões de 500px para uma métrica |
| 3 | P1 | Cor como decoração: 6 hues a preencher superfícies | base neutra; acento e cores semânticas só onde distinguem estado/série |
| 4 | P1 | Texto a 10px em badges e cabeçalhos (abaixo do mínimo AA de legibilidade prática) | 11px em todo o `frontend/src`; `.micro` a 10.5px só para etiquetas de caixa alta |
| 5 | P1 | Sidebar inexistente: navegação escondida em pílulas com cor de marca | nav persistente, item ativo com superfície + hairline, `aria-current` |
| 6 | P1 | Subtítulo da sidebar truncado ("TREINOS · SONO · CO…") | encurtado para "painel pessoal" |
| 7 | P2 | Anéis duplicavam informação (valor + arco) sem acrescentar leitura | `Ring` removido; `ProgressTrack` só onde há meta real |
| 8 | P2 | Tabelas feitas de `div` com chips e bordas internas | `DataTable` semântica (`<table>`, `<th scope="col">`) |
| 9 | P2 | Hint dos tiles repetia a data em três métricas | hint passou a dizer o que interessa (média 7d, base, total) |
| 10 | P3 | Radius 12px + poços de 8–12px, sem escala | `10px` cartões, `7px` poços, `999px` trilhos |

Mantido deliberadamente: grelha de 2 colunas no bento em <1024px, bottom sheet
dos modais em mobile, e o `Modal` como única porta para detalhe de métrica.

### Verificação

- `cd frontend && npm run build` — OK.
- Harness headless com o CSS compilado, temas claro e escuro — densidade,
  hierarquia e hairline verificadas.
- **Não verificado**: render da app real com dados (exige sessão Supabase). A
  grelha foi validada com conteúdo sintético; o comportamento com séries
  vazias (ginásio sem GPS, dias sem sono) é garantido por código, não por
  observação.

## 16. Calendário do plano (2026-12-25)

O plano deixou de ser um cartão de progresso e passou a ser o **calendário de
sessões** (`components/PlanCalendar.jsx`), que é o herói do ecrã:

- 6 colunas = semanas (2 antes da atual, a atual, 3 à frente), cada semana num
  `.well`; 7 linhas = dias, com as iniciais e o dia do mês.
- Cada sessão é uma pílula: cor pelo tipo (`lib/planTypes.js`), preenchida com
  ✓ quando feita, laranja quando está em atraso.
- O dia de hoje tem hairline e fundo de acento; a semana mostra a contagem.
- Legenda por tipo + "em atraso" (a cor nunca é o único sinal: a pílula também
  tem ✓/posição e o `title` diz "feito" / "em atraso").
- Rail lateral (`.well`s): em atraso (até 4), próximo treino, sugestão do sync.
- Faixa inferior: próximos 7 dias (`grid-cols-4 sm:grid-cols-7`).
- Abaixo de `xl` o rail cai para baixo da grelha; abaixo de 700px a grelha
  faz scroll horizontal (nunca comprime as pílulas até ficarem ilegíveis).

Classificação de tipo: heurística sobre `name` + `data.genre` +
`data.course_type`, sem acentos, com ordem fixa (natação → bike → força →
plyo → corrida). Quando nada casa, "Outro". É uma etiqueta de leitura, não um
dado: nada no backend depende dela.

### Audit v3 (impeccable) — vidro e calendário

| # | Sev | Achado | Correção |
|---|---|---|---|
| 1 | P1 | No tema claro o cartão branco sobre fundo claro perdia o rebordo | hairline escura (`rgba(16,24,40,.08)`) e fundo da página a `#eceff4` |
| 2 | P1 | Poços internos invisíveis no claro (branco sobre branco) | `--glass-strong` passou a tinta escura a 5% no tema claro |
| 3 | P1 | A grelha de sessões comprimia as pílulas em ecrãs estreitos | `min-w-[700px]` + scroll horizontal; rail cai para baixo de `xl` |
| 4 | P2 | Estado "feito" só se distinguia pela cor | ✓ em SVG + `title` com "feito"/"em atraso"; laranja para atraso |
| 5 | P2 | Duplicação do "X de Y sessões" (cartão de plano + calendário) | `PlanProgressCard` removido; o calendário assume o número e os atrasos |
| 6 | P3 | Faixa dos próximos 7 dias ilegível no telemóvel | `grid-cols-4 sm:grid-cols-7` |

**Não verificado:** leitura com dados reais de `planned_workouts` (sessão
Supabase). A grelha foi validada com o CSS compilado e sessões sintéticas; a
classificação por tipo é heurística e pode precisar de ajuste quando aparecerem
nomes novos do Treinus.

---

## 17. Camada visual v3 (2026-12-25) — glassmorphism, look do reel

Brief explícito do utilizador: replicar o look de um reel de dashboard de
treino escuro — base azul-marinho profunda, cartões de vidro translúcido,
acentos vívidos, anéis com glow, gráficos com preenchimento em gradiente,
numerais grandes + etiquetas micro em caixa alta. O tema claro continua a
funcionar e coerente; o escuro é a referência.

### O que mudou (antes → depois)

| Antes (v2) | Depois (v3) |
|---|---|
| fundo `#0d0e10` grafite neutro | `#060a14` azul-marinho profundo + 3 halos (ciano/azul/rosa) |
| acentos 6 (teal #00b4b3, …) | 9 vívidos: `--cyan #22d3ee`, `--teal #2dd4bf`, `--sky #38bdf8`, `--blue #3b82f6`, `--green #4ade80`, `--orange #fb923c`, `--purple #a78bfa`, `--pink #f472b6`, `--red #f87171` (+ claro coerente) |
| vidro .045/.075/.09, blur 16px, radius 10px, sem sombra | vidro .05/.085/.11, blur **14px**, radius **18px**, sombra suave + hover lift -2px |
| `Ring` eliminado | `Ring` herói com glow por estado (prontidão 84-style, sono) |
| faixa de 8 KPI tiles + cartão "hoje" | linha herói (prontidão/sono/hoje+plano) + faixa de 6 tiles |
| gráficos Line/fill sólido 12–15% | Area com gradiente por série (`AreaGradient`), grelha `--grid-line`, eixos sem linha, tooltip `--pop`+blur |
| literais de cor em 6 ficheiros | zero literais fora de `index.css` (grep verificado); tailwind mapeia vars |
| barras de progresso animavam `width` | `scaleX` (regra Hallmark Floor 10a) |

### Regras novas do sistema

- **Glow restrito**: `--glow-*` só como `drop-shadow` em `Ring`, numerais
  herói (prontidão, dias para a prova, TSS semanal, distância prevista) e
  marcadores da timeline. Nunca em texto de corpo, botões ou superfícies.
- **Gradiente de gráfico é o padrão**: toda série Area leva
  `<AreaGradient id color from={0.2–0.45} to={0}>`; barras (carga semanal,
  macros, km) ficam com fill vívido sólido e radius 3–4.
- **Eixos limpos**: `axisLine/tickLine` false, ticks a `--muted`, grelha só
  horizontal em `--grid-line`.
- **Tooltip de vidro**: `tooltipStyle` = `--pop` + `--glass-blur` +
  `--glass-border` + `--shadow-lift`.
- **Shell em vidro**: sidebar e bottom bar translúcidas com blur; conta e
  dropdown em `--glass-strong`/`--pop`.
- **Tinta sobre tingidos**: texto de chip/pílula usa `--*-ink` (no escuro é o
  próprio acento vívido; no claro é o tom 800, contraste ≥4.5:1). O acento
  `--*` puro (`solid`) fica só para preenchimentos, bolinhas e linhas.
- **Tiles compactos**: a sparkline segue o conteúdo (sem `flex-1` no corpo) —
  nada de espaço morto entre o hint e o gráfico; o cartão estica na grelha,
  o conteúdo fica no topo.
- **Movimento**: hover lift -2px nos `.tile` (220ms), arco do `Ring` 600ms,
  barras `scaleX` 450ms — tudo `transform`/`opacity`/`stroke-dashoffset`, tudo
  desliga com `prefers-reduced-motion`.

### Conflitos assumidos (brief do utilizador ganha sobre o sistema anterior)

Hallmark Floor 11 (sem halos) e a regra antiga "sem sombras em cartões",
`Ring` removido, `.micro` a 10.5px, radius 10px e base neutra — todos
revertidos deliberadamente para o look do reel; registados na tabela de
[Conflitos](#12-conflitos-e-porquê). A regra dura que **não** foi quebrada:
nenhum literal de cor fora de `:root` (verificado por grep).

### Audit v3 (impeccable, por código + screenshots headless)

Verificação com build de raíz em `/tmp` (mock de dados local, sem tocar no
repo) servida a Chrome headless: 1440px escuro, 1440px claro e 390px escuro.

| # | Sev | Achado | Correção |
|---|---|---|---|
| 1 | P1 | tema claro não trocava no harness (mock) | causa do harness, não do código; re-testado com `hc-theme` no localStorage — OK |
| 2 | P2 | SpO₂, VO₂ máx, delta VO₂ e km do mês mostravam floats | arredondados na apresentação |
| 3 | P2 | literais `#38bdf8`, `#60a5fa`, `#00b4b3`, `#ffffff40`, `#fff`, `#052e12`, `#1a0a02`, `rgba(0,180,179,.08)` espalhados | todos migrados para tokens (`C.sky`, `C.cyan`, `C.teal`, `C.glassBorder`, `C.accentInk`, `C.tealSoft`) |
| 4 | P2 | barras de progresso animavam `width` (Floor 10a) | `scaleX` com `transform-origin: left` |
| 5 | P3 | grelha dos gráficos com dash e `--border` (pesada) | `--grid-line` sem dash, `axisLine/tickLine` false |

**Sem P0/P1 no código.** Contraste: `--muted` sobre vidro escuro ≈ 6:1, sobre
claro ≈ 5.5:1; `--accent-ink` sobre acentos vívidos ≥ 6.9:1. Mobile 390px:
bento empilha, calendário com scroll horizontal contido, bottom bar intacta,
sem overflow lateral (`overflow-x: clip` mantido).

**Não verificado**: comparação lado a lado com os screenshots do reel (o
utilizador pode anexá-los numa sessão para ajuste fino) e o render com dados
reais de Supabase (aqui usou-se mock local). A "beleza" relativa ao reel é
juízo do utilizador.

## 18. Shell v4 (2026-12-25) — janela única, pills no topo, fundo pista

- **Sem sidebar e sem bottom bar**: uma única coluna (`max-w-[1180px]`). Os
  separadores são **pills acima do título** (scroll horizontal no mobile).
  Conta/tema/export/import/atualizar passaram para o **menu de definições**
  (botão de engrenagem no canto superior direito, vidro `--pop`).
- **Fundo animado**: `TrackBackground.jsx` — pista de atletismo laranja
  (estádio SVG) fixa atrás de tudo (`-z-10`, `isolate` no root para o fundo
  opaco não a tapar) + avatar a correr uma volta (`animateMotion`, parado com
  `prefers-reduced-motion`). Tokens novos: `--track-bg`, `--track-line`,
  `--track-line-soft` (dark e light). É por isto que os cartões são vidro:
  dejan ver o fundo desfocado por detrás (transparência com propósito).
- **Tema dark por defeito mais claro**: `--bg` passou de azul-marinho
  `#060a14` para cinza-preto `#131417`; `--pop`/`--overlay` neutralizados.
- **Ícones**: conjunto único de SVG traço 1.7 sem preenchimento (TabIcon +
  menu de definições); emojis removidos dos componentes.
- **Ginásio e integração relógio removidos da UI** (GymCard, push "→ relógio",
  polling da fila). Treino manual: clicar no dia do calendário (qualquer dia)
  ou no "+" do calendário → `ManualWorkoutModal` (data/hora/tipo/nome/duração/
  km/kcal/FC/notas) → `activities` com `source='manual'` (RLS: insert/delete só
  em linhas 'manual', migração `20261229000000_manual_activities.sql`).
  Biblioteca wger acessível dentro do modal de treino manual.

## 19. Polish v5 (2026-12-25) — preto mais preto, corredor a sério, micro-animações

- **Dark mais preto e menos marrom**: `--bg:#0a0b0e`, `--card:#121318`,
  `--card2:#181a20`, `--border:#23262d`, `--pop:rgba(15,16,20,.9)`; tokens da
  pista attenuados (`--track-bg:.08`, `--track-line:.4`).
- **Corredor refeito** (`TrackBackground.jsx`): stick-figure de linhas passou a
  silhueta Material `directions_run` (path 24x24, `scale(2.4)`, centrada no
  ponto da animação), `fill` laranja com `drop-shadow(0 0 7px var(--glow-orange))`
  e bob vertical (`.runner-bob`, keyframes no `index.css`). `rotate="auto"`
  removido — nas curvas o boneco tombava e parecia estranho; agora fica sempre
  direito, com **flip horizontal na reta inferior** (`animateTransform`
  keyTimes 0.5→0.669 = reta de baixo) para não andar "de costas" — nos pontos de
  flip a velocidade é horizontal, por isso a troca não se nota.
- **Tilt 3D sem dep**: `Card` ganhou prop `tilt` — pointermove calcula
  rotateX/rotateY (perspectiva 900px, máx ~4-5deg) só com transform; respeita
  `prefers-reduced-motion`. Aplicado aos 3 cards herói da Visão geral.
- **Micro-animações**: `pop-in` no painel do menu de definições e nos modais,
  `rise-in` no conteúdo ao trocar de separador (`<div key={tab} className="anim-rise">`),
  `button:active { scale(.96) }` global, `pulse-dot` (`anim-pulse`).
  Só transform+opacity (GPU). `useCountUp(target, ms)` anima o numeral de
  prontidão (hook em `ui.jsx`, sempre antes de qualquer early return — lição #310).
- **Acessibilidade**: bloco `prefers-reduced-motion: reduce` anula todas as
  animações/transições (`0.01ms !important`); `:focus-visible` com outline
  `--focus` imediato.

## 20. Polish v6 (2026-12-25) — feedback de usabilidade + skills (stagger/hover)

Do repo `claudedesignskills` (sem novas deps — só padrões em vanilla/CSS):
**staggered cascade** (scroll-reveal-libraries: delays 50-150ms entre itens) e
**hover lift** (modern-web-design interaction_patterns: translateY(-2px) + sombra
no hover — já existia em `.tile:hover`). Aplicado: cards herói 0/70/140ms, tiles
KPI `120 + i*55ms`, tudo com `anim-rise` + `animationDelay` inline (`Tile` ganhou
prop `style`).

- **Header**: bloco da marca (HC + "Health Controller / painel pessoal") removido.
  A barra superior é só as pills dos separadores + engrenagem de Definições no
  fim da linha (`order`, `shrink-0` — fica presa à direita no mobile, as pills
  fazem scroll horizontal).
- **Pista mais subtil** (não pode parecer elemento principal): opacidade do SVG
  .9→.6 e tokens `--track-bg .045`, `--track-line .22`, `--track-line-soft .12`
  (dark; light proporcionalmente mais baixo).
- **Corredor mais pequeno e mais "real"**: scale 2.4→1.5, lean de corrida
  `rotate(-8 12 12)`, bob mantido, e **rasto de movimento**: 2 ghosts na mesma
  trajetória com `begin` negativo (-0.45s op .14, -0.9s op .06) — o corredor
  principal a laranja vivo com glow.
- **Calendário alinhado**: o regex que tirava o sufixo "sáb 12/12" dos nomes
  usava `\w{3}`, que não apanha acentos — os nomes nunca limpavam e as pílulas
  cortavam à faca na borda do cartão. Agora `cleanName()` usa `[a-zà-ú]{3}` e os
  spans truncados têm `min-w-0 flex-1` (flex não encolhe sem min-w-0).
- **Gráfico Forma (CTL·ATL·TSB)**: domínio Y dinâmico (min/max dos dados + 18%
  de padding, `allowDataOverflow`) em vez do domínio automático achatado, altura
  200→232, gradientes um pouco mais presentes. As linhas ocupam agora toda a
  altura do cartão.
- **Check-in diário**: clarificado no próprio card — título "Check-in diário" +
  hint "disposição de hoje, de 1 (péssima) a 5 (ótima)". É o registo manual de
  disposição + nota opcional (tabela `checkins`), com histórico de 7 dias em
  pontos abaixo.

## 21. Polish v7 (2026-12-25) — void do gráfico, topbar fixa, legibilidade sobre a pista

- **Hidratação + Check-in dentro do card da Forma**: o gráfico (altura fixa) deixava
  um void grande quando a coluna da direita era mais alta. O card passou a
  `flex flex-col` e os dois cards moved para uma grelha `sm:grid-cols-2` no fim
  (`mt-auto` + `border-t`). `HydrationCard`/`CheckinCard` ganharam prop `bare`
  (embrulham em `.well p-3 h-full` em vez de `Card`) para não haver moldura dupla.
- **Botões fixos**: a barra superior é agora `.topbar` — `position: sticky; top: 0;
  z-index: 30`, fundo `var(--pop)` + `backdrop-filter: var(--glass-blur)`, hairline
  inferior e margens negativas (-1rem/-2rem) para o vidro ir às bordas do ecrã.
  Pills + settings ficam sempre acessíveis ao fazer scroll.
- **Pista mais clara onde há texto**: a camada da pista tem máscara radial
  (`mask-image: radial-gradient(135% 110% at 50% 46%, rgba(0,0,0,.18) 22%,
  rgba(0,0,0,.9) 74%)`) — no centro (zona de conteúdo) as linhas ficam a ~18% de
  opacidade; nas bordas mantêm-se visíveis. O corredor e o rasto correm noutra
  camada SVG sem máscara, para não esmorecerem.
- **Fundo mais escuro e menos marrom**: `--bg:#07080b`, `--card:#0f1014`,
  `--card2:#14151b`, `--border:#1e2026`, `--pop`/`--overlay` mais fechados,
  `--track-bg .035`.
- **Calendário alinhado ao píxel**: rail com `gap-2.5` (igual à grelha de
  semanas), linha do dia com `h-[16px]` e números `tabular-nums`, pílulas de
  sessão com `height: 22` fixa, hairlines de dias vazios com o mesmo `mt-1`.

## 22. Polish v8 (2026-12-25) — zero gaps, botões fixos sem barra, corrida real

- **Gaps eliminados**: as grelhas herói e prova/carga/zona usavam
  `md:grid-cols-2 xl:grid-cols-3` — entre 1024 e 1280px o 3.º card fazia wrap e
  deixava um buraco. Passaram a `sm:grid-cols-2 lg:grid-cols-3`. O gráfico da
  Forma envolve-se agora num `div flex-1 min-h-[232px]` com
  `ResponsiveContainer height="100%"`: o gráfico estica para absorver a altura
  do card, nunca sobra void debaixo.
- **Botões fixos, sem a "linha"**: `.topbar` deixou de ter border e vidro sólido —
  é `position: sticky; top: 0` puro com um fade
  `linear-gradient(180deg, var(--bg) 55%, transparent)`. A engrenagem fica com
  `h-[34px]` (igual às pills) para alinhar ao píxel na mesma linha.
- **Corredor com movimento de corrida real**: o ícone estático Material foi
  substituído por uma figura de 3 poses (tronco, 2 braços, 2 pernas — todas com a
  mesma estrutura de path `M/L`) animadas por SMIL no atributo `d`
  (`values=pose1;pose2;pose3;pose1`, 0.5s, sincronizado com o bob de 0.5s), com
  lean de 8º para a frente. Flip na reta inferior e ghosts (rasto) mantidos;
  com `prefers-reduced-motion` mostra só a pose estática.

## 23. Fix v9 (2026-12-25) — topbar opaca + lean do corredor para a frente

- `.topbar` passou de gradiente translúcido para `background: var(--bg)` sólido:
  a faixa dos botões fixos não deixa ver a pista/boneco por dentro (sem linha,
  sem vidro — só o fundo opaco).
- O corredor tinha `rotate(-8 12 12)` = inclinado para trás. Em SVG o ângulo
  positivo é horário → `rotate(8 12 12)` inclina a cabeça para a frente, no
  sentido do movimento. O flip horizontal da reta inferior continua a espelhar
  o lean corretamente.

## 24. Fix v10 (2026-12-25) — topbar sem fundo, rail cheia, sem void na Forma

- **Topbar**: o contentor sticky ficou transparente (sem retângulo). As pills e o
  botão de settings têm `background: var(--bg)` opaco (a ativa com
  `var(--glass-strong)` por cima) — visualmente são "a cor da página", mas a
  linha da pista pára neles em vez de os atravessar.
- **Rail do calendário**: `gridTemplateRows: auto 1fr (auto)` faz a rail esticar
  até à altura do card da semana; "próximo treino" passou a lista (até 6 treinos,
  `flex-1 overflow-hidden`) em vez de um único item — o espaço abaixo desaparece.
- **Secção Forma**: o gráfico passou a full-width (sem coluna ao lado que ficava
  com void); abaixo fica uma linha `sm:grid-cols-2 lg:grid-cols-3` com o mini card
  FORMA + Hidratação + Check-in. Atenção: `ResponsiveContainer height="100%"`
  dentro de `flex-1` com altura auto não resolve (gráfico sai vazio) — usa-se
  altura fixa explícita (250). Eixo Y com `domain` dinâmico + `tickCount={5}` e sem
  `allowDataOverflow` para os ticks ficarem ordenados dentro do domínio.

## 25. Fix v11 (2026-12-25) — rail nunca excede a altura da semana

A rail do calendário (`em atraso` + `próximo treino`) tinha `1fr` puro: se o
conteúdo fosse maior que o card da semana, a linha da grelha crescia e a semana
ficava com espaço vazio. Agora a rail tem `overflow-hidden` e
`gridTemplateRows: auto minmax(0,1fr) (auto)` — a altura da linha é sempre a do
card da semana; o painel "próximo treino" (`min-h-0`) encolhe e a lista faz clip
(`overflow-hidden`), mostrando até 6 treinos sem nunca exceder a box.

## 26. Fix v12 (2026-12-25) — semanas uniformes + rail estreita

- Rail do calendário: `216px → 188px`; grelha de semanas `min-w 700 → 740px`
  (semanas ligeiramente mais largas, menos texto truncado nas pílulas).
- Alinhamento vertical: a coluna das semanas passou a `flex flex-col` com a grelha
  `h-full items-stretch` e cada card `well flex h-full flex-col` — todos os cards
  da semana ficam com a altura exata da linha (definida pela rail), em vez de cada
  um terminar onde lhe apetece.

## 27. Fix v13 (2026-12-25) — rail alinha com os cards da semana

A rail (em atraso / próximo treino) estava no fluxo da grelha e, quando o seu
conteúdo era mais alto, definia a altura da linha — os cards da semana
estentemente até à legenda e a rail passava por baixo. Agora a grelha exterior
tem `xl:relative` e a rail é `xl:absolute xl:inset-y-0 xl:right-0 xl:w-[188px]`:
não contribui para a altura da linha, cola ao bottom exato dos cards da semana
e faz clip (`overflow-hidden` + `minmax(0,1fr)` no painel "próximo treino").
A legenda por tipo saiu da coluna esquerda e ficou depois da grelha.

## 28. Fix v14 (2026-12-25) — semanas com intervalo no header + "feito" só casa com o tipo

- **Header da semana mostra o intervalo**: `07/12 – 13/12` em vez de só
  `07/12` (`dayMonth(w.from) – dayMonth(w.to)`, `whitespace-nowrap` para não
  partir dentro do card estreito).
- **Auto-detecção de "feito" por tipo de treino**: antes, qualquer atividade
  no dia marcava qualquer sessão planeada como feita — um ginásio no dia de
  uma rodagem punha a rodagem como "feito". Agora o índice passou de
  `Set<data>` para `Map<data, Set<kind>>` (`activityIndex` em BentoCards.jsx) e
  `plannedIsDone` só marca feito se houver atividade cujo kind (`activityPlanKind`
  em planTypes.js: tipo Garmin → corrida/bike/força/natação, com fallback pela
  heurística do nome) casa com o `planType` da sessão. Planos "outro" aceitam
  qualquer atividade (comportamento anterior). Override manual e `done` do
  Treinus continuam com prioridade. Aplicado em PlanCalendar, OverviewTab e
  PlannedCard (TrainingTab).

## 29. Fix v15 (2026-12-25) — quadrado atrás do anel + boneco a seguir a pista

- **Quadrado atrás do anel herói**: não era de propósito — o `drop-shadow` do
  glow estava aplicado ao `<circle>` de progresso (elemento SVG); filtros CSS
  em elementos SVG são cortados à *filter region* (bbox +10%), o que deixava
  ver a aresta quadrada do recorte. O glow passou para um wrapper HTML à volta
  do `<svg>` (em HTML o filtro não é cortado), e o fade continua igual.
- **Boneco acompanha a direção da pista**: o `animateMotion` + flip por
  `animateTransform` (keyTimes sem terminar em 1 — inválido, o flip nunca
  acontecia) foi substituído por um loop rAF com `getPointAtLength`: o avatar
  roda com a tangente da pista nas curvas e espelha no eixo vertical quando o
  movimento é para a esquerda (reta de baixo), ficando sempre direito e a
  olhar para onde corre. Os ghosts (rasto) são frações de volta atrás.
  O glow do boneco passou para `feDropShadow` com região de filtro explícita
  (o mesmo recorte quadrado apareceria à volta do avatar).

## 30. Fix v16 (2026-12-25) — botão de definições sem fundo

O wrapper do botão da roda dentada no topbar tinha `background: var(--bg)`
(para a linha da pista parar no botão) e lia-se como um quadrado escuro à
volta do ícone. Passou a transparente — o botão é só o ícone; quando o menu abre, o próprio botão ganha `var(--glass-strong)` (estado ativo). As pills
de navegação mantêm o fundo opaco porque têm texto por cima da pista.

## 31. Security hardening (2026-12-25) — auditoria completa + correções

Auditoria de segurança ao repo inteiro (frontend, backend local, edge functions,
migrations/RLS, storage, CI). Achados graves e respetivas correções aplicadas:

- **RLS aberto (`using (true)` em 25 tabelas)**: qualquer conta registada lia e
  escrevia todos os dados de saúde. Nova migração `20261230000000_rls_owner_only.sql`:
  tabela `allowed_users` (RLS sem policies, só service role) + função
  `is_allowed()` (security definer) e todas as policies reescritas para
  `using/with check = public.is_allowed()`. Bootstrap mete o primeiro user registado.
  Aplicada em producao via `supabase db push` e verificada (40 policies qual,
  25 with_check, buckets privados).
- **Buckets de fotos públicos**: `shoes` e `progress-photos` eram `public=true`
  (leitura sem auth com o URL). Passaram a privados; frontend usa
  `createSignedUrl` (7 dias) em vez de `getPublicUrl`; `deleteProgressPhoto` só
  aceita paths dentro da pasta do próprio uid; `listShoes` re-assina `photo_url`.
- **Edge functions sem verificação de JWT**: `coach-chat` e `parse-meal` aceitavam
  qualquer `Bearer x` e gastavam a chave Mistral. Agora validam o token em
  `/auth/v1/user` (equivalente a `auth.getUser`), rate limit em memória
  (20/30 por min), cap de body (100 kB), histórico do coach validado
  (roles user/assistant, 2000 chars), argumentos das tools sanitizados
  (`safeDate`/`safeWord`/valores PostgREST entre aspas) e `_debug`/detalhes de
  upstream removidos das respostas.
- **Backend local sem auth + CORS `*`**: qualquer site no browser podia ler
  tudo (drive-by). Agora todas as rotas (menos `/api/health`) exigem
  `Authorization: Bearer $BACKEND_API_TOKEN` (fail-closed se não configurado),
  CORS restrito às origens do projeto, `/docs` e `/redoc` desligados,
  `days` no sync limitado a 1–90, erros 502 genéricos (detalhe só no log),
  `MealParseRequest.text` capado a 2000 chars, ranges no `BodyMeasurement`,
  storage JSON com lock + escrita atómica, perms 0700 em `data/` e
  `~/.garminconnect`, e bug `NameError` no `login_and_sync` corrigido.
  Frontend: `backendFetch` só aceita API_BASE localhost/https e envia
  `VITE_API_TOKEN`; `encodeURIComponent` nos query params; filtros `.or()`
  entre aspas.
- **Frontend**: CSP via meta (GitHub Pages não manda headers) — `script-src
  'self'` (script inline do reload-guard passou para `public/reload-guard.js`),
  `object-src 'none'`, connect/img só aos hosts usados (supabase.co, wger.de,
  arcgisonline, localhost); `createClient` com `detectSessionInUrl: false`;
  export CSV neutraliza fórmulas (`= + - @`).
- **Verificado limpo**: sem service_role key em ficheiros tracked, `.env` nunca
  commitado (só `.env.example` e `.env.production` com a publishable key pública),
  sem XSS sinks (nada de innerHTML/dangerouslySetInnerHTML/eval), import CSV/JSON
  sem prototype pollution, SQL sempre parameterizado, sem SSRF, sem shell=True,
  `npm audit` 0 vulnerabilidades, CORS das edge functions default-deny.

Recomendações externas ao código: desativar sign-ups no dashboard do Supabase
(RLS já o neutraliza, mas evita contas-lixo), rodar `BACKEND_API_TOKEN` novo
(`openssl rand -hex 32`) em `backend/.env` + `VITE_API_TOKEN` no `frontend/.env`,
e considerar rodar as edge functions com `verify_jwt = true` no config.

## 32. Re-auditoria pós-hardening + medidas futuras (2026-12-25)

- Estado verificado: deploy 200 com CSP no HTML servido; `npm audit` 0 (prod e
  dev — vite subiu para ^6.4.6 e esbuild travado em ^0.25.0 via overrides para
  fechar os advisories de dev server); RLS no banco com 1 uid em allowed_users;
  edge functions v21/v32 ACTIVE com verify_jwt=true (testadas: 401 sem JWT,
  401 JWT inválido, CORS default-deny).
- CI endurecido: deploy usa `npm ci` (build reproduzível a partir do lockfile) e
  workflow novo `.github/workflows/security-audit.yml` (segundas 08:00 UTC) que
  corre `npm audit --audit-level=high` no frontend e `pip-audit` no backend —
  falha o job (e avisa) se aparecer high/critical.
- `frontend/public/.well-known/security.txt` + `SECURITY.md` na raiz: canal de
  reporte de vulnerabilidades e âmbito.
- Recomendado fora do código (dashboard/contas): 2FA na conta GitHub e na conta
  Supabase; branch protection em `main` (proibir force-push); Dependabot alerts +
  secret scanning ativos (grátis em repo público); "leaked password protection"
  (HIBP) e rate limits de auth no Supabase Auth settings; PITR/backups no plano
  Supabase; rotações periódicas dos tokens/passwords; logs do Supabase (Logs
  Explorer) revistos de vez em quando; `chmod 600 backend/logs/*` e
  `backend/data/*` no Mac.

## 33. Login com hCaptcha (2026-12-25) — Attack Protection do Supabase

- `LoginScreen` carrega `https://js.hcaptcha.com/1/api.js` uma vez (só quando
  `VITE_HCAPTCHA_SITEKEY` está definida) e renderiza o widget `<div class="h-captcha">`.
  Sem sitekey, o login funciona sem captcha (nada parte).
- O token resolvido no widget é lido do textarea `h-captcha-response` e enviado
  em `signInWithPassword(..., { options: { captchaToken } })`; em erro de login o
  widget faz `hcaptcha.reset()` (o token é de uso único).
- Sitekey (pública) em `frontend/.env` (dev, gitignored) e `frontend/.env.production`
  (tracked de propósito — é pública e o CI do Pages precisa dela no build);
  documentada em `.env.example`. O **secret nunca vai para o repo**: vai só para
  Supabase → Authentication → Attack Protection → "Captcha secret".
- CSP do `index.html` alargado: `script-src` + `https://js.hcaptcha.com`;
  `img-src`/`connect-src`/`frame-src` + `https://hcaptcha.com https://*.hcaptcha.com`
  (o wildcard é necessário: o api.js carrega logo/i18n de `*.w.hcaptcha.com` e
  `newassets.hcaptcha.com` — sem isto o widget renderiza mas fica em branco).
- Verificado em produção: deploy Pages success, bundle novo 200 com a sitekey
  inlined e CSP novo no HTML servido.

## 34. Reset de password (2026-12-25) — Site URL + fluxo recovery na app

- O email de reset do Supabase usa o **Site URL** do projeto; estava
  `http://localhost:3000` (dev) e o link partia para localhost. Em produção tem
  de ser `https://thiagoberesford.github.io/healthcontroller/` com esse URL na
  allow list de Redirect URLs (alteração no dashboard; a Management API recusou
  o PATCH porque o access token não tem scope `auth_config_write` — de propósito).
- A app usa `detectSessionInUrl: false`, por isso o link
  `#access_token=...&type=recovery` é tratado manualmente: `sbHandleRecoveryHash()`
  faz `setSession` e limpa o hash do URL (tokens não ficam no histórico/referrer);
  se a sessão de recovery ficar ativa, o `LoginScreen` mostra o ecrã "Nova
  password" (`sbUpdatePassword` → `updateUser`), faz signOut e volta ao login.
- Verificado: deploy success, bundle novo com o código de recovery; hash com
  token inválido não mostra o formulário (comportamento correto).

- Update (2026-12-26): o callback de recovery é tratado no App (não no LoginScreen):
  `sbHandleAuthCallback()` cobre fluxo PKCE (`?code=` → `exchangeCodeForSession`) e
  hash implícito (`#access_token=...&type=recovery` → `setSession` manual). No fluxo
  de hash o evento emitido é SIGNED_IN (não PASSWORD_RECOVERY), por isso o App usa
  o valor de retorno do callback; o evento PASSWORD_RECOVERY cobre o fluxo PKCE.
  Se recovery ativo, o App renderiza o ecrã "Nova password" mesmo com sessão criada.
  Testado de ponta a ponta com link real (admin generate_link): o ecrã aparece.

## 35. Calendário mais respirado + pista laranja no tema claro (2026-12-26)

- `PlanCalendar`: gaps entre colunas de semana 1.5→2.5, padding das colunas
  1.5→2, linhas de dia space-y 1→1.5 e cabeçalho de dia 16→18px, pílulas de sessão
  22→24px (px-2), faixa "Próximos 7 dias" gap 1.5→2 e padding 1.5→2. Identidade de
  "mapa" mantida, só mais ar.
- Tema claro (`index.css` light): `--track-line` .12→.34, `--track-line-soft`
  .06→.18, `--track-bg` .03→.085 — a pista laranja deixava de se ver sobre branco.
- Verificado em screenshots dark + light (harness com mock): calendário espaçado
  nos dois temas e pista laranja visível no claro. Cores só via CSS vars.

## 36. Calendário estilo "board" (2026-12-26)

- `SessionPill` passou de pílula 24px single-line (com texto truncado) para
  **barra full-width em duas linhas**: label (12px semibold, truncate só se
  inevitável) + linha de meta (minutos ou tipo + check de feito). Feito/a em
  atraso ganha contorno na cor do tipo/laranja.
- Células de dia com mais respiro (space-y-2, py-0.5); grelha das semanas com
  gap 2.5. Hoje continua com contorno teal. Legenda e rail laterais mantidas.
- Verificado em screenshots dark + light no harness (mock): lê-se como board de
  colunas com barras coloridas, sem truncamento. Commit d6d0ba9, deploy success.

## 37. Unslop global (2026-12-26) — look & feel com mais transparência

- Auditoria (signs.md) sobre todos os tabs dark+light: o principal achado foi o
  vidro demasiado opaco (a pista mal se via através dos painéis) e sparklines
  nos stat tiles.
- `index.css`: dark `--glass` .065→.045, `--glass-strong` .1→.075, blur 14→18px;
  pista dark `--track-bg` .035→.06, `--track-line` .22→.3, `--track-line-soft`
  .12→.17; light `--glass` .78→.68 + blur 18px. Topbar agora é vidro fosco
  (background glass + backdrop blur + hairline inferior) — sticky.
- `ui.jsx` Tile: removida a sparkline; stat cards = label + numeral + unidade +
  hint. Gráficos grandes continuam nos cartões próprios. Props `series`/`color`
  limpas dos kpis do OverviewTab (helper `spark` mantido para o gráfico VO₂).
- Conteúdo e features intactos; cores só via CSS vars; verificado em
  screenshots dark+light (overview/training). Commit 103902e, deploy success.
- Direção (5 linhas): produto = controlador pessoal de saúde/treino; caráter =
  exato, calmo, atlético; mundo = pista de atletismo à noite (laranja) atrás de
  vidro; momentos = anel de prontidão/sono e o board do plano; assinatura = o
  avatar a correr na pista atrás do vidro.

## 38. Redesign massivo (2026-12-26) — azul-marinho default, nav sem caixa, "Hoje", calendário em linhas

Pedido do utilizador (unslop + impeccable + hallmark, conteúdo/features mantidos):
- **Tema default = azul-marinho escuro** (`:root` bg #081226, card #0e1c38,
  glass com tint azul rgba(140,170,255,...)); light mode continua como toggle.
- **Topbar sem caixa**: `.topbar` transparente (sem background/border/blur) —
  as pills de navegação flutuam sobre a pista.
- **Tab "Visão geral" → "Hoje"** ("estatísticas de hoje e da última noite"); a
  faixa de KPIs (passos, calorias, HRV, FC, SpO2, VO2) fica como o bloco de
  stats diarios logo abaixo do cabeçalho.
- **Calendário por semanas em corpo único**: cada semana é uma linha
  (label + nº sessões à esquerda, 7 células de dia grid-cols-7), barras de
  sessão dentro das células, hoje com contorno teal; rail (em atraso /
  próximo treino / sugestão) passou para 3 colunas abaixo das semanas.
- Verificado em screenshots dark (navy) + light: nav limpa, "Hoje", calendário
  legível em linhas. Commit 5699784, deploy success. Cores só via CSS vars.

- Update §38 (2026-12-26): no calendário em linhas, cada dia mostra **só a sessão
  mais recente** (ordenada por data+hora; se houver mais, aparece "+N"), para todas
  as semanas ficarem com a mesma altura; semanas sem nenhuma sessão marcada são
  escondidas (`weeksShown`), com estado vazio "sem sessões planeadas neste período".
  Commit 9941602, deploy success.
- Update §38 (2026-12-28): a janela do calendário **começa sempre na semana atual**
  (nada de semanas passadas). Por defeito mostram-se **apenas 2 semanas** (atual +
  seguinte, sempre — nem mais nem menos); se houver treinos carregados além disso,
  aparece o botão "ver mais semanas" (expande para todas as semanas com sessões,
  escondendo as vazias) / "ver menos". "Em atraso" passou a ser global (qualquer
  planeado antes de hoje não feito), chip e rail mantêm-se. Header mostra o intervalo
  visível (ex.: 28/12 — 10/01). Commit bf96526, deploy success.

## 39. Várias provas-alvo (2026-12-26)

Pedido do utilizador: a tabela `race_targets` e o card deixaram de suportar só uma
prova (id fixo `'target'`).

- **Migração** `20261231000000_race_targets_multi.sql`: drop da constraint
  `race_targets_single`, `id` passa a `gen_random_uuid()::text`, policies RLS
  recriadas com `public.is_allowed()`.
- **API**: `listRaceTargets()` (ordenado por `race_date`), `addRaceTarget()`,
  `deleteRaceTarget(id)` — substituem `get/set/clearRaceTarget`.
- **Export**: `race_targets` (array) em vez de `race_target`.
- **Card "Provas-alvo"** (tab "Hoje"): countdown + timeline + previsões usam a
  prova futura mais próxima (se não houver futura, a última passada); botão
  "+ prova" abre o form (nome/data/km); lista de todas as provas abaixo com
  indicador da ativa (ponto teal) e "remover" por prova.
- Update (2026-12-26): é possível **escolher qual prova o contador mostra** — clicar numa
  prova da lista seleciona-a (ponto teal cheio); clicar outra vez volta à automática
  (futura mais próxima, marcada com "· automática" e ponto vazado). Verificado com
  clique simulado em headless. Commit 913f165, deploy success.

## 40. Coach com datas exatas + parser de refeições estilo chat (2026-12-28)

- **coach-chat**: `today()`/`addDays()` passam a usar Europe/Lisbon (dia exato,
  não UTC); o system prompt injeta a data atual do servidor e proíbe usar
  04/10/2026 (fim do arquivo Garmin) como âncora "agora". Todas as ferramentas
  usam `clampWindow`: `end` nunca passa de hoje, `days` calcula a janela no
  servidor (últimos 10 dias = 19/12–28/12), `start > end` corrigido.
  Bug corrigido: "média de sono nos últimos 10 dias" devolvia registos de
  outubro porque o modelo ancorava a 04/10/2026.
- **parse-meal**: aceita `history` (sanitizado) e usa-o nas chamadas ao Mistral;
  nova fase de seleção — candidatos por item (base local top 8, com filtro de
  loja na `category` quando há store_hint, + FatSecret/OFF quando há marca/loja)
  e o modelo escolhe o melhor candidato ou devolve `question` (pergunta de
  esclarecimento). Frontend: `nlHistory` na tab Nutrição mostra a pergunta
  numa bolha acima do input e a conversa continua no envio seguinte.
- Edge functions `parse-meal` e `coach-chat` deployadas via CLI; frontend
  commit f9f36d9, deploy success.
- Update (2026-12-28, 2): anti match errado por marca no parse-meal — marca que
  bate mas nome sem a palavra-chave do produto (1ª palavra do termo) leva -150 no
  ranking; `product_search` obrigatório conter o nome do produto; candidatos
  ordenados (locais fortes -> remoto -> fracos) e seleção aceita c=-1 (usa remoto
  ou estimate com needs_review). Caso "natilha de chocolate pingo doce" deixava
  de devolver "Chocolate Com Biscoito". Commit a29a6df, function redeployada.
- Update (2026-12-28, 3): o resultado do parser em linguagem natural passou a
  abrir num **modal de confirmação** ("Encontrei isto — confirma?"): cada item
  com badge da fonte (BD/FS/OFF/≈), quantidade+unidade editáveis e kcal/macros,
  total no fim e botão "Confirmar e adicionar (N)" — nada entra no rascunho sem
  confirmar; clicar fora ou "fechar" cancela. Commit 085fbda, deploy success.
- Update (2026-12-28, 4): bug do "Failed to send a request to the Edge Function"
  — o mapping de candidatos fazia `c.remote!.name` com o placeholder vazio {} e
  rebentava com 500 sem cabeçalhos CORS (o browser reporta como erro de fetch).
  Corrigido (tri-state no map) e o handler passou a envolver tudo num
  try/catch que devolve sempre JSON com CORS. Testado localmente em Node com
  stubs: o pedido real do utilizador devolve 200 com os 3 itens. Commit 1ef7ee5,
  function redeployada.
- Update (2026-12-28, 5): o popup do parser aparecia espremido dentro do card
  porque `.tile` tem `backdrop-filter` (torna-se containing block de
  `position:fixed`). Novo `Portal` em ui.jsx (`createPortal` de react-dom para
  document.body) usado no `Modal` partilhado e nos overlays manuais
  (NutritionTab, CoachChat, TrainingTab, ShoeAssignModal, settings). Verificado
  em headless Chrome: modal centrado a cobrir o viewport. Commit 1564f31.
- Update (2026-12-28, 6): o Mistral devolvia 0 itens para frases com vários
  componentes e o frontend caía no fallback determinista (só apanhava a
  geleia). A edge function ganhou um **chunker determinista** (fase 1b): separa
  a frase em componentes, deteta quantidade/unidade/loja ("2 fatias de pao
  branco" | "10g de geleia ... pingo doce" | "uma natilha de doce de leite") e
  pesquisa cada um na BD local -> FatSecret -> OFF, cobrindo também componentes
  que o LLM esqueça; devolve `unknown` com as palavras não cobertas.
  Testado em Node com stubs: LLM vazio -> 3 itens locais corretos; LLM normal ->
  3 itens sem duplicados. Frontend: fix escala no rascunho (kcal total era
  tratado como per-100g: 25 kcal -> 3 kcal). Commit f0b79bf, function redeployada.
- Update (2026-12-28, 7): o popup de confirmação passou a ser **dinâmico** —
  cada item tem "trocar" (abre pesquisa na base pessoal; ao escolher outro
  alimento substitui o item mantendo quantidade/unidade e recalcula
  kcal/macros/total) e "✕" (remove o item). Sem resultados na pesquisa,
  o painel oferece "+ criar alimento novo" (guarda na base via addFood e
  aplica ao item). Verificado em headless Chrome (caso "pão cacetinho":
  trocar pão rústico -> pesquisa "cacetinho" -> "Pão cacetinho 270 kcal/100g").
  Commit 40b98b4.
- Update (2026-12-28): o coach passou a **desenhar gráficos inline no chat**:
  se a pergunta pede gráfico/evolução ("monta um gráfico com os dias"), o
  `coach-chat` envia um evento SSE `{type:"chart", metric, label, values}` com a
  série do último `query_daily` antes do texto; o frontend (`CoachChat.jsx`)
  renderiza um `MiniChart` (recharts, barras teal por dia, sem animação) dentro
  da bolha da resposta. Commit 4e8c6da, function redeployada, deploy success.

## 41. Sono: detalhe ao clicar no card + anel da nota + evolução acumulada (2026-12-29)

- Card "Sono · última noite" (OverviewTab) passou a ter **dois anéis**: horas
  (roxo, vs meta 9h) e **nota/pontuação do sono** (azul, /100), com data,
  eficiência e FC repouso ao lado; a barra de estágios continua em baixo.
- O card é agora **clicável** (Card faz forward de onClick em ui.jsx — antes o
  onClick era descartado) e abre o modal `SleepDetail.jsx`: anéis horas+nota,
  eficiência, latência para adormecer, HRV da noite, FC repouso, **horas em
  cada intervalo** (profundo/leve/REM/acordado em h:mm e %, com barras) e as
  **últimas 10 noites** acumuladas (horas + nota por dia). Dados vêm do sync
  Suunto (deep_min/light_min/rem_min/awake_min/sleep_score/sleep_efficiency/
  sleep_onset_min já guardados em daily).
- O botão **evolução** do sono abre o MetricDetail já com a comparação
  "Sono vs. pontuação" (preset existente), acumulado em 7d/30d/90d/1ano/tudo.
- Verificado em headless Chrome com mock de 14 dias: card com 7:24/82 e modal
  com intervalos 1h10/3h30/1h30/0h25 + lista de noites. Commit 143a6fb.

## 42. Atraso fora do card Hoje + painel Plano · Treinus à altura do calendário (2026-12-29)

- O card **"Hoje"** (OverviewTab) deixou de mostrar o contador laranja
  "N sessões em atraso" — mostra só "X de Y sessões feitas" com barra teal.
- A tab **Treinos** (painel "Plano · Treinus") **mantém** as sessões não feitas
  visíveis: cabeçalho "em atraso — não feitos (N)" + badge "não feito" por linha
  (quem não faz um treino, reenvia/replana pelo calendário/relógio).
- Altura: o card do plano passou a `h-full` dentro da coluna `flex flex-col` da
  grelha, ficando com a mesma altura do calendário ao lado.
- Commits 48ba057 (primeira tentativa, revertida na parte do atraso) e 196b01b
  (correção final). Verificado em headless Chrome nas duas páginas.
- Update (2026-12-29, 2): o contador do plano no card "Hoje" passou a contar
  **só as sessões do mês corrente** (label "plano · <mês>") — antes eram todas as
  31 sessões Treinus do plano inteiro (13/10/2026–02/01/2027). Quando começar o
  bloco de maratona, o filtro troca para os treinos acumulados de corrida.

## 43. CI: security audit verde (2026-12-29)

O job `backend` do "Security audit (agendado)" falhava porque
`pip-audit --skip-editable` varria o ambiente inteiro do runner (pip/setuptools
com CVEs de tooling e pacotes órfãos locais). Agora o job instala o projeto e
audita só o `pip freeze` filtrado das dependências reais. `PYSEC-2026-3467`
(garminconnect 0.3.2) está ignorado com comentário porque a fix (0.3.5) ainda
não existe no PyPI — o cron semanal continua a vigiar. Actions v4 (node20,
deprecated) -> v6 nos workflows deploy e security-audit. Commit 6dd3236;
reproduzido em venv fresco local (exit 0) e deploy com v6 a passar.

## 44. Redesign "pista à noite" — onda P0: tokens, paleta única, cartões opacos, fontes próprias (2026-12-29)

Seguindo o relatório design-hallmark-unslop (scratch), a pele v3/v4 ("dark glass
reel") dá lugar à direção "pista de atletismo à noite":

- **Base near-black neutro-quente** (`--bg #0b0c0e`, `--card #131418`,
  `--card2 #1a1c22`, hairline `rgba(255,255,255,.08)`); tema claro próprio:
  papel osso `#f6f3ee` + acento `#e04e0f`.
- **Um acento de marca** (laranja pista `#ff5c1a` / `--accent`, `--route` para
  as polylines dos mapas) + **4 semânticas** (ok/warn/bad/info). Os tokens
  legados foram remapeados por valor (`teal`→acento, `orange`→warn,
  `green`→ok, `red`→bad, `blue`→info) para não tocar em dezenas de usos;
  `cyan/sky/purple/pink` ficam só como cores de série de gráfico.
- **Cartões opacos** (`.tile` = `--card` + border + raio 10px, sem
  backdrop-filter); vidro (`--glass*`) reservado a chrome flutuante (topbar,
  modal, menu, FAB). Halos radiais `.app-glow` eliminados. Sombras neutras,
  sem inset highlight. Raio único 10px.
- **Glow só no anel herói de prontidão**: todos os `--glow-*` menos o do acento
  ficaram transparentes e os usos pontuais foram removidos (FAB do coach,
  numerais do bento, anéis do sono, barras de progresso, timeline da prova).
- **Fontes próprias self-hosted** (OFL, em `src/fonts/`, servidas pelo Vite com
  a base `/healthcontroller/`): Space Grotesk (UI, pesos 400–700) + IBM Plex
  Mono 400/500/600 (`.numeral` e eixos dos gráficos). CSP já tinha
  `font-src 'self'`.
- **Sem tilt 3D** nos cartões (`Card` perdeu o pointermove), FAB sem
  `hover:scale`, `transition-all`→nomeado nas pills, hover do menu de
  Definições por classe, `IconButton` 32→40px, footer sem "build …".
- Mapa: linha do percurso em `--route` (halo largo + linha fina).

Regras duras respeitadas: zero literais de cor fora dos dois blocos `:root`;
`npm run build` passa; fontes verificadas no dist com a base correta.

## 45. Redesign "pista à noite" — onda P1: tipografia, a11y, herói único, login hero, manifest (2026-12-29)

- **Tipografia**: `.micro` passou a 11px sentence case (sem uppercase/tracking);
  todos os `text-[10px]`/`text-[9px]` → 11px; `font-bold` → `font-semibold`
  (21sítios); desvios manuais `uppercase` removidos (PlanCalendar, TrainingTab
  ×2, SleepDetail ×2); `letter-spacing` manual do calendário removido.
- **A11y/toque**: `IconButton` 32→40px; botões de humor 32→44px; apagar foto
  20→32px; botões com glifo ✕/✎/× passaram para SVG (`icons.jsx`, traço 1.5,
  alvos 32px) — ActivityDetail, NutritionTab ×5, TrainingTab ×2, BodyTab.
- **Copy**: setas "→" fora do copy (PlanCalendar, TrainingTab ×2 — "para …",
  "a …"); literal `rgba(0,180,179,.12)` → `C.tealSoft`.
- **Eixo duplo sono vs FC**: domínios fixos [4,9]/[45,70] → dinâmicos a partir
  dos dados (padrão `formDomain`); MOOD_COLORS sky→info.
- **Herói único por ecrã** (Overview): prontidão ocupa 2 colunas com o plano do
  dia + progresso do plano dentro do mesmo cartão; sono na coluna da direita;
  card "Hoje" separado eliminado. Stagger de entrada 120+i·55 → i·40ms.
- **Gaps** em escala de 4px: `gap-2.5` → `gap-2` global.
- **Runner** do fundo: 22s → 32s por volta.
- **Login como hero**: ecrã público com TrackBackground, wordmark
  "Health Controller" (Space Grotesk 600, 26px) + copy "Sete anos dos teus
  treinos, sono e nutrição — num painel só teu."; cartão de login (e recovery)
  é o único vidro da página (`--glass` + blur sobre a pista).
- **Manifest**: `theme_color`/`background_color` → #0b0c0e; `short_name`
  "Health"→"HC" (colidia com a app Saúde); ícone maskable; `orientation`
  removido (dashboard em landscape não bloqueado); `shortcuts` Hoje/Treinos/
  Plano — o separador passou a viver no hash (`#overview`, …) via
  `history.replaceState`, sem hashchange listener. `index.html`:
  `lang="pt-BR"`→"pt-PT", theme-color atualizado, apple title "HC".

Build passa. Commits: 3a585be (P0) + este (P1).

## 46. Redesign "pista à noite" — ondas P2/P3: tabs no detalhe, mini-pista, estados vazios (2026-12-29)

- **ActivityDetail**: os 6 gráficos de séries (ritmo, elevação, cadência,
  potência, SpO₂, HRV) passaram de grelha 2-col para **tabs** (uma série
  grande, 220px, de cada vez) — o modal tinha 8 gráficos num só scroll.
- **Mini-pista no countdown da prova** (`RaceTimeline`): a barra reta deu
  lugar a um **oval SVG** — corredor (acento) em "hoje" à esquerda, pontos
  dos treinos planeados ao longo do arco, bandeira rosa na prova à direita.
- **Estados vazios com ação**: "Ainda sem dados — corre o import do snapshot
  Garmin no menu (Definições → Importar CSV)"; sono vazio explica que o
  relógio sincroniza de manhã; preditor vazio diz o que falta acumular.
- P3 parcialmente: mapa do percurso como cartão largo ficou de fora (mudaria
  a grelha bento inteira); tema claro já tem personalidade própria via tokens.

Build passa. Commit desta onda a seguir a 8ed0927.

## 47. perspetiva-utilizador onda 1 — "comparar": heatmap, my week, A vs B, deltas, banda HRV, monotonia/strain, sleep debt (2026-12-29)

Backend:
- `training_load` ganhou `monotonia` e `strain` (Foster, janela 7d de TSS) —
  calculada em `training_load_sync.py` e populada no histórico todo (2744 dias).
  Migração `20261229100000_training_load_monotonia.sql` aplicada em produção.

Frontend:
- **Heatmap de 365 dias** (novo `AnalysisViews.jsx`, pill "Heatmap" em Treinos):
  grelha 53 semanas × 7 dias, intensidade = TSS/dia em níveis de `color-mix` do
  acento (sem literais de cor), total anual no topo (sessões, km, tempo, dias
  ativos, TSS), clique num dia abre as atividades desse dia.
- **Comparar períodos A vs B** (pill "Comparar períodos"): tabela sessões/km/
  kcal/tempo/TSS total/TSS-dia com Δ%, atalhos "B = período anterior" e
  "B = mesmo período do ano passado".
- **My week** no cartão de carga semanal: TSS da semana atual vs. média das 5
  semanas anteriores, com Δ%.
- **Deltas nos tiles do Overview**: cada KPI mostra `±x% vs. 7d antes`
  (média dos últimos 7d vs. média dos 7d anteriores).
- **Banda HRV 60d** pintada como ReferenceArea no gráfico de evolução do HRV
  (MetricDetail).
- **Monotonia · strain** no cartão "forma" (junto a CTL/ATL/TSB/sequência).
- **Dívida de sono 7d** no cartão do sono (meta 8h, em laranja quando > 0).

Nota: um useMemo colocado depois de um early return partiu o Overview com
React error #310 — corrigido (hooks antes de qualquer return). Build passa;
screenshots headless verificados (heatmap + overview sem erros).

## 48. perspetiva-utilizador onda 2 — resumos de período, partilha PNG, .ics (2026-12-29)

- Vista **Relatório** em Treinos passou a ter Semana / Mês / Ano (o anual é o
  `AnnualReport` existente). Semana/mês mostram grelha de métricas (km, sessões,
  tempo, kcal, TSS, CTL fim, prontidão média, sono médio, HRV médio vs base 60d,
  plano cumprido), destaque da maior carga do período e uma sugestão simples
  (carga >15% acima da média das 5 semanas anteriores / prontidão média <50).
- **Partilhar imagem**: cartão-resumo 1080×1350 em canvas (cores lidas das CSS vars
  em runtime — sem literais), exportado como PNG.
- **Exportar .ics**: botão no relatório gera `healthcontroller-plano.ics` com
  os treinos planeados (Treinus) e as provas-alvo — importável no calendário do
  telemóvel.

Build passa. Commit a seguir a d323f10.

## 49. perspetiva-utilizador onda 3 — análise por atividade (backend) + best efforts (2026-12-29)

Backend (novo `backend/scripts/analysis_sync.py`, ligado ao `suunto_sync.py`
com `--missing` incremental; migrações `..._best_efforts.sql` e
`..._activity_analysis.sql` aplicadas em produção):
- **Zonas por FC máx do utilizador** (184 bpm, env `TRAINING_HR_MAX`) — corrige o
  cálculo por sessão; 1178 atividades com zonas persistidas em `activity_analysis`.
- **Best efforts** 30s–2h a partir de dist_series (Suunto) ou derivado de
  speed+elevation (arquivo Garmin — t em epoch, normalizado). Só grava recordes
  (running max) na tabela `best_efforts`: 30s 147m … 2h 23,6 km.
- **GAP médio** (heurística 3,3%/100m de rampa) e **HR drift** (FC último quarto
  vs primeiro) por atividade.
- O cálculo corre com séries amostradas no SQL (ord % 10) — o jsonb completo era
  demasiado pesado; e grava em tabela própria porque reescrever o jsonb grande do
  `activity_details` por campo era caro (~2,8s/linha).

Frontend:
- ActivityDetail lê `activity_analysis` (api `getActivityAnalysis`): zonas
  persistidas (fallback: cálculo local), "GAP médio /km (Δ)" e "HR drift bpm" no
  resumo da atividade.
- Nova vista **Best efforts** em Treinos: curva tempo→distância (eixo log) +
  tabela de recordes com ritmo e data (clique abre a atividade).
- `api.listBestEfforts` nova.

Build passa; screenshot headless da curva verificado. Commit a seguir a f642dc8.

## 50. perspetiva-utilizador onda 4 — rotas recorrentes (2026-12-29)

Backend (`backend/scripts/routes_sync.py`, ligado ao `suunto_sync.py` após o
`analysis_sync`):
- Deteção de rotas recorrentes: grelha ~200 m no ponto de partida + bucket de
  distância 0,5 km; rota conta a partir de ≥3 repetições. Tabelas `routes` +
  `activity_routes` (migração `20261229130000_routes.sql`). Polylines do
  ponto médio da grelha. Backfill: 94 rotas detetadas (ex.: rota ~6,0 km com 66x).
- API: `listRoutes()` (id, label, dist_bucket_km, count, best_s, last_date,
  polyline) e `listRouteActivities(routeId)` (join `activities!inner`).

Frontend:
- Nova vista **Rotas** em Treinos (pill própria): tabela de rotas (label,
  vezes, melhor tempo, pace, última data) + ao clicar, mini-mapa Leaflet com o
  traçado (halo laranja de marca) e lista de efforts nessa rota
  (data/duração/km/pace — clique abre o ActivityDetail).

Build passa; screenshot headless da vista verificado (tabela + mapa + efforts).

## 51. perspetiva-utilizador onda 5 — análise de força (2026-12-29)

Nova vista **Força** na tab Treinos (pill própria), só com dados existentes:
- Tiles 90d: sessões de força, minutos, TSS (de `activities` type
  strength_training/gym — 260 no histórico) e nº de séries registadas.
- Gráfico semanal (12 semanas, barras de sessões) — `isAnimationActive={false}`
  como nos restantes gráficos.
- Carga por zona muscular (7d): reutiliza `computeBodyLoad` (bodyLoad.js) com
  as séries registadas por atividade.
- Por exercício (`strength_sets`, novo `api.listStrengthSetsAll`): volume
  (sets×reps×peso), melhor carga, e1RM (Epley w×(1+reps/30)), zona via
  `zoneOfExercise`, última vez (join cliente com `activities.start`) + gráfico
  de progressão do e1RM dos top 5. Estado vazio com instrução: as séries
  registam-se no detalhe do treino de força (UI já existente).

Dados reais: `strength_sets` está vazia (o utilizador ainda não registou séries),
pelo que a secção de exercícios mostra o estado vazio — o resto funciona.

Build passa; screenshot headless verificado (tiles, barras, zonas, e1RM, tabela).

## 52. perspetiva-utilizador onda 6 — correlações automáticas 90d (2026-12-29)

Novo card **Correlações (90d)** no Overview (grelha com prova/carga/corpo):
- Só cliente, sobre dados existentes: `daily` (sono, HRV, FC repouso),
  `training_load` (TSS) e `activities` (pace médio das corridas do dia).
- Pearson r por par (sono×HRV, sono×FC, HRV×FC, TSS×sono, HRV×pace,
  sono×pace, TSS×HRV); mostra as 5 mais fortes com n≥14 e |r|≥0,25, ordenadas
  por |r|, com badge colorido ( laranja <0,4 ≤ teal <0,6 ≤ green ) e frase de
  direção ("mais sono ↔ hrv mais alto · n=90").
- `activity_notes` (RPE) e `checkins` (disposição) existem mas estão vazias —
  sem pares possíveis; não incluídos por agora.

Build passa; screenshot headless verificado (badges e direções corretas).

## 53. perspetiva-utilizador onda 7 — insight diário com LLM (2026-12-29)

- Migração `20260101000000_insights.sql`: tabela `insights(date pk, text, created_at)`
  com RLS padrão (aplicada em produção).
- Edge function `supabase/functions/daily-insight/index.ts` (padrão coach-chat):
  valida o JWT do utilizador, agrega com esse JWT (RLS aplica-se) — daily 7d
  (sono/HRV/FC), training_load 28d (TSS/CTL/ATL/TSB), atividades 7d (km, nº),
  plano de hoje + feito, próxima prova — chama o Mistral (mistral-small, 1
  chamada, sem streaming) com prompt fixo em pt-PT e grava upsert por date.
  **Deploy manual pendente** (dashboard → Edge Functions, como a coach-chat);
  o cliente chama-a lazy: se não há insight de hoje, botão "Gerar insight".
- Frontend: `api.getInsight` / `api.generateInsight`; `InsightCard` no topo do
  Overview (Hoy) com botão atualizar.

Build passa; screenshot headless verificado (card com texto e botão).

## 54. perspetiva-utilizador onda 8 — meteorologia histórica por atividade (2026-12-29)

- Migração `20260101010000_weather.sql`: coluna `activities.weather jsonb`
  (índice parcial nas sem weather). Aplicada em produção.
- `backend/scripts/weather_sync.py` (ligado ao `suunto_sync.py` após routes_sync):
  Open-Meteo Archive (grátis, sem key), 1 chamada por grupo (local grelha 0.01º × dia),
  guarda no instante de início da atividade `{temp_c, humidity_pct, wind_kmh,
  wind_dir_deg, precip_mm, cloud_pct}`. Backfill: 1146/1178 atividades com
  meteorologia (as restantes falharam na API para datas antigas).
- UI: tile "Meteo" no resumo do ActivityDetail (temp · vento · chuva), ao lado
  de GAP médio e HR drift.

Build passa; backfill corrido em fatias contra a BD real; screenshot headless
verificado (tile Meteo no detalhe da atividade).

## 55. perspetiva-utilizador onda 9 — forma prevista na prova + modo dia de prova (2026-12-29)

No card **Provas-alvo** (Overview):
- Previsão de forma no dia da prova: simula CTL/ATL dia a dia desde o CTL/ATL
  atual até à data da prova, com o TSS estimado dos treinos planeados
  (time_min × 1.1); mostra "CTL x · TSB y (hoje CTL a · TSB b)".
- Modo dia de prova (faltam ≤7 dias): painel destacado com pace alvo (Riegel na
  distância da prova), checklist de nutrição/ténis/hidratação/último duro.

Build passa; screenshot headless verificado (prova a 5 dias: CTL 59 · TSB +9,
painel dia de prova com pace alvo 1:35:00).

## 56. perspetiva-utilizador onda 10 — tags/pesquisa, dashboard personalizável, lembretes, extras §10 (2026-12-29)

- **Tags + pesquisa** (item 19): migração `20260101020000_activity_tags.sql`
  (aplicada em produção); api `listActivityTags/addActivityTag/deleteActivityTag`;
  chips + input com sugestões (datalist) no ActivityDetail; campo de pesquisa no
  topo da tab Treinos filtra histórico por nome, tipo ou tag.
- **Dashboard personalizável** (item 17): botão "Personalizar" no Overview com
  checkboxes para mostrar/ocultar cartões (provas, carga semanal, carga
  corporal, correlações, lembretes, forma, hidratação, check-in); persistido em
  localStorage (`hc-hidden-cards`).
- **Lembretes in-app** (itens 6/28, sem push): `RemindersCard` no Overview —
  deteta último treino sem RPE, última pesagem há >7d e hidratação de hoje
  abaixo dos 3L; só aparece quando há algo por fazer.
- **Extras §10**: resumo semanal ganhou "Dias perfeitos" (prontidão≥80 +
  check-in 5 + treino no dia); resumo mensal ganhou "Plano por bloco"
  (corrida/força/outro %); relatório anual ganhou "rotas/sítios diferentes"
  (rotas detetadas com última vez no ano); sugestão de ténis para o próximo
  treino de corrida planeado (par ativo com menor % de vida útil usada) acima do
  cartão do plano. Eficiência de sono e body_resources já existiam como métricas.

Build passa; screenshots headless verificados (lembretes, personalizar, pesquisa).

## 57. correções pós-onda 10 — tema claro, layout do Hoje, correlações, eixo de predições (2026-12-29)

- **Tema claro no arranque**: `setTheme` só corria no toggle; havia um
  `useEffect` de mount que aplica a classe `light` no `<html>` assim que a app
  carrega (colocado antes dos early returns de login, por causa das regras dos
  hooks). Verificado em screenshot headless com tema claro forçado.
- **Hidratação + check-in no topo do Hoje**: `HydrationCard` e `CheckinCard`
  movidos para uma grelha própria logo abaixo do `PlanCalendar` (ainda
  respeitam o "Personalizar"); a grelha inferior ficou só com o cartão de
  números de forma.
- **Correlações visíveis**: ordem da grelha principal do Overview passou a
  prova-alvo, carga semanal, correlações, carga corporal, lembretes —
  as correlações ficam na 1.ª linha em vez de "perdidas" no fim.
- **Eixo do gráfico "Evolução das predições"**: novo `fmtRaceAxis` compacto
  ("6:40", "1h23", sem hora zero à esquerda) no `tickFormatter` do eixo Y
  do modal do preditor, com `width` 40 — deixa de cortar o "0" de "0:06:40".
  O `fmtRace` da tabela não mudou.

Build passa; push para main (deploy automático).

## 58. correções ao cartão do plano e grelha do Hoje (2026-12-29)

- **Forma ao lado dos lembretes**: o cartão de números da forma (CTL/ATL/TSB,
  sequência, monotonia/strain, meta mensal) foi extraído para
  `FormaNumbersCard` e colocado na grelha principal do Overview, depois dos
  Lembretes (6 cartões = 2 linhas de 3). O gráfico "Forma (CTL·ATL·TSB, 14d)"
  continua em largura total; ambos respeitam o toggle "Forma (14d)" do
  Personalizar.
- **"Em atraso" fora do cartão Hoje**: removidos o chip "N em atraso" do
  cabeçalho e o painel "em atraso" do rail do PlanCalendar. As sessões não
  feitas continuam visíveis nas próprias células dos dias (pill laranja),
  como pedido — o que desaparece é só o agregado/lista de em atraso.
- **"Próximos 7 dias" removido**: a faixa inferior duplicava as células do
  calendário; eliminada (junto com o useMemo `next7`).

Build passa; screenshot headless verificado; push para main.

## 59. menu de definições desbloqueado (2026-12-29)

- **Causa raiz**: `.topbar` é `position: sticky; z-index: 30`, o que cria um
  contexto de empilhamento. O menu de definições (z-50) vivia dentro dela,
  portanto o backdrop do Portal (`fixed inset-0 z-40`, no body) pintava por
  cima de todo o menu — visível, mas todos os cliques caíam no backdrop, que
  apenas fechava o menu. Resultado: tema, "Atualizar dados", exportar/importar
  e "sair" pareciam mortos.
- **Fix**: backdrop e menu passaram a viver no mesmo `<Portal>`, com o menu em
  `position: fixed` ancorado ao botão da engrenagem (`gearWrapRef` +
  `menuPos` calculado no open). z-50 > z-40 no mesmo contexto → cliques chegam.
- **Etiqueta do tema**: row passou a "Tema" + estado atual ("claro"/"escuro")
  em vez de "Tema escuro/claro" + "on" fixo.
- O fix do tema claro no arranque (useEffect de mount, §57) já estava correto —
  o utilizador não conseguia era clicar no toggle.

Build passa; screenshot headless do menu aberto verificado; push para main.

## 60. grelha única de 8 cards + ordem forma/lembretes + feedback do insight (2026-12-30)

- **8 cards a 4 por linha**: hidratação e check-in fundiram-se na grelha dos KPI
  (`grid-cols-2 sm:grid-cols-4`), acima do PlanCalendar. Como são filhos diretos
  da mesma grelha, ficam com a mesma altura por linha (stretch automático).
- **Ordem da grelha principal**: prova, carga semanal, correlações, carga
  corporal, forma, lembretes (lembretes passou para o fim, onde estava a forma).
- **Título da forma**: `Micro` → `SectionHead title="Forma"`, igual aos restantes.
- **Gerar insight**: o botão chamava `POST /functions/v1/daily-insight`, que
  devolve 404 — a edge function nunca foi deployada (parse-meal e coach-chat
  estão no ar, 401 sem auth). Sem token Supabase não dá para deployar daqui;
  deploy manual: dashboard Supabase → Edge Functions → daily-insight (colar
  `supabase/functions/daily-insight/index.ts`) + secret `MISTRAL_API_KEY`.
 Entretanto o cartão mostra aviso quando a geração falha, em vez de silêncio.

Build passa; screenshot headless verificado; push para main.

## 61. alturas uniformes dos cards + gráfico de carga 7d sem margens laterais (2026-12-30)

- **Grelha dos 8 cards** (KPI + hidratação + check-in, 4 por linha): passa a
  `sm:auto-rows-[minmax(88px,auto)]` e os dois cards foram compactados para uma
  linha de controlos cada (hidratação: valor + botões + barra fina; check-in:
  botões 1-5 + input de nota na mesma linha, histórico de 7 dias como pontos no
  cabeçalho). Resultado: os 8 cartões com exatamente a mesma altura.
- **Grelha principal de 6 cards**: `lg:auto-rows-[minmax(250px,auto)]`. Provas-alvo,
  carga 7d e correlações foram comprimidos (timeline da prova mais baixa, numeral
  26, correlações numa linha por par, gráfico da carga a 110px) e ficam com a
  mesma altura de carga corporal / forma / lembretes. O minmax deixa a linha
  crescer se algum conteúdo exceder (ex.: formulário "+ prova" aberto).
- **Gráfico "Carga dos últimos 7 dias"**: eixo X categórico (meias bandas vazias
  nas bordas) → eixo numérico `domain={[-0.6, 6.6]}` com `ticks` 0..6 e `barSize`
  fixo: barras de borda a borda, espaçamento simétrico. YAxis 24px. Barras com
  `isAnimationActive={false}`.

Build passa; screenshots headless verificados (grelha 8 cards uniforme, grelha de
6 uniforme, gráfico de carga sem margens laterais); push para main.

## 62. grelha principal com as duas linhas à mesma altura (2026-12-30)

- O card Provas-alvo era o que esticava a 1.ª linha (lista de provas, timeline,
  notas). Foi comprimido (numeral 24, timeline `viewBox 300x44`, grelha de
  distâncias mais pequena, nota Riegel fundida com a projeção CTL/TSB, lista de
  provas em linhas compactas) e a grelha passou a
  `lg:auto-rows-[minmax(270px,auto)]` — as duas linhas ficam com a mesma altura
  (a linha cresce só se o conteúdo exceder, ex.: formulário "+ prova" aberto).
- Gráfico da carga 7d: altura 110 → 100.

Build passa; screenshot headless verificado (linhas iguais); push para main.

## 63. daily-insight no ar (2026-12-30)

- **Causa do 404**: a função criada no dashboard tinha nome `daily-insight` mas
  slug `bright-action` — o endpoint usa o slug. Apagada e redeployada via CLI
  (`supabase functions deploy daily-insight`) a partir de
  `supabase/functions/daily-insight/index.ts` → slug `daily-insight`, ACTIVE,
  responde 401 com JWT inválido (como parse-meal/coach-chat).
- **Bugs de query corrigidos**: `race_targets` tem `race_date` (não `date`) e
  `planned_done` é chaveado por `id` do workout (sem coluna `date`) — o cálculo
  de `feito` no plano de hoje passou a comparar ids.
- Secret `MISTRAL_API_KEY` já existia. RLS permite SELECT nas tabelas lidas e
  ALL em `insights` para authenticated.

Verificado: POST /functions/v1/daily-insight → 401 (existe); bright-action → 404.
