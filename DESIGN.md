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
| `--bg` | fundo da página | `#0e1116` | `#f2f5f9` |
| `--card` | superfície do cartão | `#171c24` | `#ffffff` |
| `--card2` | poço dentro do cartão (sem borda) | `#1e242f` | `#e9edf3` |
| `--border` | hairline / eixo de gráfico | `#2a3140` | `#d3dbe6` |
| `--text` | texto principal e numerais | `#e7ecf3` | `#16202e` |
| `--muted` | texto secundário, legendas | `#8b97a8` | `#5c6b7e` |
| `--overlay` | véu atrás de modais/sheets | `rgba(5,8,12,.72)` | `rgba(20,28,40,.42)` |
| `--focus` | anel de foco (`:focus-visible`) | `#7cc7ff` | `#0b63c5` |

### 2.2 Acentos (semânticos, não decorativos)

| Token | Papel | Nunca usar para |
|---|---|---|
| `--teal` | ação primária, séries "marca", estado selecionado | alerta |
| `--blue` | informação neutra, passos, elevação, sono profundo | ação primária |
| `--green` | sucesso, feito, dentro da banda | carga alta |
| `--orange` | atenção, atraso, carga média, sugestão | erro |
| `--red` | erro, esforço máximo, carga alta, FC | decoração |
| `--purple` | REM, maratona, uma série entre muitas | ênfase de UI |

Tints (fundos suaves de etiquetas de estado, para não escrever `rgba(…)` em
componentes): `--teal-soft`, `--green-soft`, `--orange-soft`, `--red-soft`, e
`--accent-ink` (tinta por cima de um preenchimento de acento — o antigo
`#04141a` espalhado pelos botões).

### 2.3 Forma

| Token | Valor | Uso |
|---|---|---|
| `--radius-card` | `12px` | cartões, modais, painéis de gráfico |
| `--radius-pill` | `999px` | chips de estado |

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

Proibido: gradientes roxo→azul (ou roxo→rosa, ou ciano sobre escuro),
`background-clip: text`, brilhos/halos, `#000`/`#fff` puros.

---

## 4. Tipografia

Família única do sistema (`ui-sans-serif, system-ui, …`), três pesos:
400 (corpo), 600 (títulos e etiquetas), 700 (numerais grandes).

| Passo | px | Uso |
|---|---|---|
| `text-[11px]` | 11 | mínimo absoluto: legendas, unidades, notas de rodapé de cartão |
| `text-xs` | 12 | etiquetas, metadados, eixos de gráfico |
| `text-sm` | 14 | corpo de cartão, itens de lista, botões |
| `text-base` | 16 | **inputs em mobile** (abaixo disto o iOS faz zoom) |
| `text-lg` | 18 | título de modal |
| `text-3xl` | 30 | numeral herói do bento (dias para a prova, sessões feitas) |
| `Ring` | 15–34 (derivado) | numeral dentro do anel: `size × 0.26` |

Regras:

- **Sem `uppercase` + tracking em texto ≤15px.** Etiquetas, cabeçalhos de
  tabela e chips são sentence case, sem tracking. (Custou uma passagem em
  `OverviewTab`, `ActivityDetail` e `MetricDetail`.)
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
- Borda **ou** sombra, nunca as duas.
- Profundidade vem de passos de luminosidade, não de filtros.

## 6. Componentes

Todos em `frontend/src/components/ui.jsx` — não reimplementar localmente.

### `Card`
Superfície base: `--card`, hairline, `--radius-card`. Padding `p-4` (denso) ou
`p-5/p-6` (cartão principal). `Card` não leva `onClick`: se for clicável, o
filho é um `<button>` (o cartão mantém-se estático, o alvo é o botão).

### `Modal` (bottom sheet em mobile)
`role="dialog"`, `aria-modal`, fecha com **Escape**, foca o painel ao abrir e
devolve o foco ao fechar. Em mobile cola ao fundo (`max-sm:`), com pega e scroll
próprio. Qualquer novo modal usa este componente — não voltar a montar
`fixed inset-0` à mão.

### `Ring`
`value`/`max` (o `max` nunca é 0 — é normalizado), `label`, `unit`, `color`,
`size`. O numeral deriva do `size`. `display` sobrepõe o valor formatado
(útil para `9:59` ou `—`). Nunca pôr dois anéis a competir na mesma linha com
o mesmo peso: o herói é o da prontidão.

### `StatCard`
Quatro por linha no máximo (`grid-cols-2 lg:grid-cols-4`). `series` opcional
desenha uma sparkline de 30px dos últimos 14 dias — decorativa
(`aria-hidden`), o número é que conta. `delta` só quando há período de
comparação explícito em `deltaLabel`.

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

Ordem no ecrã: Morning Report → bento (2 colunas ≥1024px) → anéis do dia →
restantes cartões. Em mobile tudo empilha a 1 coluna.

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
5. Sem `uppercase`/tracking em labels ≤15px — sentence case, sem tracking.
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
| Etiquetas em caps (convenção nalguns produtos) | Hallmark 67 é Floor | sentence case em todas as etiquetas pequenas. |
| Mais movimento/ambição visual | é um painel de saúde, não um portefólio | Restraint: hierarquia, anéis e barras. Nada de "bolder". |
| Datas/números no formato da skill | UI é pt-PT | `toLocaleString("pt-PT")` em todo o lado; nunca swaps manuais de `,`/`.`. |

## 13. Drift conhecido (por migrar)

Estes pontos ainda violam as regras acima e estão fora do âmbito da passagem
de 2026-10 (mexer neles é um trabalho à parte, ficheiro a ficheiro):

- `TrainingTab.jsx`, `NutritionTab.jsx`, `ShoesTab.jsx`, `BodyTab.jsx`,
  `CoachChat.jsx`, `LoginScreen.jsx`: `text-[10px]`, `uppercase tracking-wide`
  em cabeçalhos de tabela e `rgba(…)` literais em badges. (`#04141a` já foi
  substituído por `C.accentInk` em todos os componentes.)
- Inputs com `text-xs` (12px) fora dos formulários novos — em iOS provocam zoom
  ao focar. Corrigir para `text-base sm:text-xs` à medida que cada formulário
  for tocado.
- `Ring` com `size` fixo em pontos antigos (o numeral já escala sozinho).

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
