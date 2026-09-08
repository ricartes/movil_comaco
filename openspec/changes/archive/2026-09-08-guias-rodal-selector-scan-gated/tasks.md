# Tasks: Gate The Manual Rodal Selector Behind The Scan-First Reveal

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | ~191 (HTML +1/-1, JS ~+35/-12, tests ~+130/-12) |
| 400-line budget risk | Low |
| Chained PRs recommended | No |
| Suggested split | Single PR |
| Delivery strategy | ask-on-risk |
| Chain strategy | pending |

Decision needed before apply: No
Chained PRs recommended: No
Chain strategy: pending
400-line budget risk: Low

### Suggested Work Units

| Unit | Goal | Likely PR | Focused test command | Runtime harness | Rollback boundary |
|------|------|-----------|----------------------|-----------------|-------------------|
| 1 | Gate `#block_rodal` behind catalog+reveal flags | PR 1 | `npm test -- tests/scan-first-faena.test.js` | `node --test tests/scan-first-faena.test.js` | Revert PR; one file family |

Target repo: `movil_comaco_gde`, branch `desarrollo`, tip `ebc22964`. No `movil_comaco` edits.

## Phase 1: Foundation — Flags, Helper, HTML Default

- [x] 1.1 RED: test `#block_rodal` has `style="display: none;"` at `www/pages/EmisionDesdeFaena.html:113`
- [x] 1.2 RED: test `actualizar_visibilidad_block_rodal()` sets display `block` only when both flags true, else `none`
- [x] 1.3 GREEN: add `style="display: none;"` to `www/pages/EmisionDesdeFaena.html:113` (match `#contenido_posterior_qr_trazabilidad_faena`)
- [x] 1.4 GREEN: declare `var catalogoRodalDisponible = false; var bloqueRodalRevelado = false;` beside `motivoUltimaRevelacionQrTrazabilidadFaena` in `www/js/Vistas/EmisionDesdeFaena.js:37`
- [x] 1.5 GREEN: add `actualizar_visibilidad_block_rodal()` helper (conjunction) to `www/js/Vistas/EmisionDesdeFaena.js`
- [x] 1.6 Confirm `tests/scan-first-faena.test.js`'s `createDom` (`stateFor`/`cssProps`/`getCss`) already supports per-selector CSS state — no mock extension needed

## Phase 2: Catalog Flag Write Points (`combo_rodal`)

- [x] 2.1 RED: test `combo_rodal` success branch sets `catalogoRodalDisponible = true`
- [x] 2.2 RED: test `combo_rodal` failure branch sets `catalogoRodalDisponible = false`
- [x] 2.3 RED: test `combo_rodal` entry resets `bloqueRodalRevelado = false` before `DATOS_seleccionar_rodales`
- [x] 2.4 GREEN: set `catalogoRodalDisponible = true` in `combo_rodal` success branch (`www/js/Vistas/EmisionDesdeFaena.js:~2390/2402`, same block writing `<option>`s), call helper
- [x] 2.5 GREEN: set `catalogoRodalDisponible = false` in `combo_rodal` failure branch (`:~2412`), call helper
- [x] 2.6 GREEN: at `combo_rodal` entry, add `bloqueRodalRevelado = false;` + helper call before `DATOS_seleccionar_rodales` — new catalog load is a new gate cycle

## Phase 3: Reveal Latch (`revelar_contenido_posterior_faena`)

- [x] 3.1 RED: test `bloqueRodalRevelado` becomes true after `revelar_contenido_posterior_faena(motivo)` fires (qr, fallback, one legacy motivo)
- [x] 3.2 RED: regression test — latch survives a `#combo_rodal` change event fired after reveal (manual selection doesn't self-hide)
- [x] 3.3 GREEN: inside `revelar_contenido_posterior_faena(motivo)` set `bloqueRodalRevelado = true` + call helper uniformly at all 8 call sites (`:537,:582,:615,:622,:818,:882,:1065,:2417`) — no per-motivo branching
- [x] 3.4 GREEN: confirm `limpiar_qr_trazabilidad_faena()` (called from `#combo_rodal` change handler `:~256`, incl. auto-select cascade's own `.trigger("change")` `:~778`) does NOT reset `bloqueRodalRevelado` — CRITICAL: it fires synchronously before the async reveal that would re-set it; resetting here would self-hide the selector on any rodal change

## Phase 4: Reader Migration (4 sites)

- [x] 4.1 RED: test scan-row gate (`actualizar_visibilidad_qr_trazabilidad_faena`, `:~630`) is `!!orden_compra_asignada` only, independent of catalog state
- [x] 4.2 RED: structural test — `:~630` body no longer references `#block_rodal` (source scrape)
- [x] 4.3 RED: test reload branch (`:~1076`) reads `catalogoRodalDisponible`
- [x] 4.4 RED: test `validaRodal()` (`:~1469`) reads `catalogoRodalDisponible`, rodal mandatory iff catalog exists
- [x] 4.5 RED: dedicated pair — save-time field-write guard (`:~1619`, writes into fresh `new CL_GDE()` at `:~1576`) writes `GDE_RODAL`/`GDE_NOMBRE_RODAL`/`GDE_PLAN_MANEJO`/`GDE_AVISO_CORTA`/`GDE_SECCION` when catalog exists + rodal selected, and skips them (`CL_GDE` defaults) when catalog absent — exact current behavior, not "improved"
- [x] 4.6 GREEN: reduce `:~630` to `!!orden_compra_asignada`, remove `#block_rodal` coupling
- [x] 4.7 GREEN: migrate `:~1076` to read `catalogoRodalDisponible`
- [x] 4.8 GREEN: migrate `validaRodal()` `:~1469` to read `catalogoRodalDisponible`
- [x] 4.9 GREEN: migrate `:~1619` field-write guard to read `catalogoRodalDisponible` — verify against 4.5 before closing (highest data-loss risk)

## Phase 5: Scenario & Non-Regression Coverage

- [x] 5.1 Test: `"qr"` motivo auto-select reveals `#block_rodal` with resolved rodal — sequential assertion, no race simulation (design proved no race exists)
- [x] 5.2 Test: fallback button shown-not-clicked keeps `#block_rodal` hidden
- [x] 5.3 Test: fallback button clicked (`activar_avance_sin_validacion_qr_faena` → `revelar_contenido_posterior_faena("fallback")`) reveals `#block_rodal`
- [x] 5.4 Test: 4 legacy/reload motivos reveal `#block_rodal` given a catalog, asserted against `gde_rodal_persistido_recargado`/`recargar_combo_rodal` (`:~1065`) — the real dependency, not `borrador_legado_sin_qr` in isolation (it fires at `page:init` before any catalog exists)
- [x] 5.5 Test: `orden_sin_catalogo_rodal` leaves `#block_rodal` hidden via conjunction, plus source-scrape asserting no `if (motivo !== "orden_sin_catalogo_rodal")`-shaped branch exists anywhere in the diff
- [x] 5.6 Regression test: `combo_rodal(..., 0)` from a client-initiated change on an already-reloaded borrador resets `bloqueRodalRevelado` (intended re-gate, not an accidental regression)
- [x] 5.7 Regression test: `#combo_predio` change handler (`:~186`) clears `#combo_rodal` options without touching `catalogoRodalDisponible` — preserve stale-flag parity; explicitly out of scope to fix

## Phase 6: Verification

- [x] 6.1 Run `npm test` in `movil_comaco_gde`; confirm all rows in `tests/scan-first-faena.test.js` pass green
- [x] 6.2 Confirm no `package.json` "test" script or `.github/workflows/validar-*.yml` edit needed — file is already wired
- [x] 6.3 Confirm zero `movil_comaco` changes and zero schema/DAO/`PARAMETRO_GENERAL` edits; diff scoped to `www/pages/EmisionDesdeFaena.html`, `www/js/Vistas/EmisionDesdeFaena.js`, `tests/scan-first-faena.test.js` in `movil_comaco_gde` only
