# Design: Gate The Manual Rodal Selector Behind The Scan-First Reveal

Code repo: `movil_comaco_gde`, branch `desarrollo`, tip `ebc22964`. Line numbers re-verified against that tip.

## Technical Approach

`#block_rodal`'s CSS `display` is currently a domain predicate ("this OC has a rodal catalog"), written at `:2390`/`:2412` and read at `:630`, `:1076`, `:1469`, `:1619`. Split that overload into two explicit module globals and derive the DOM from them, so display becomes an output only.

```js
var catalogoRodalDisponible = false;   // owned by combo_rodal
var bloqueRodalRevelado = false;       // latched by revelar_contenido_posterior_faena

function actualizar_visibilidad_block_rodal() {
    $$("#block_rodal").css("display",
        (catalogoRodalDisponible && bloqueRodalRevelado) ? "block" : "none");
}
```

Declared with `var` beside `motivoUltimaRevelacionQrTrazabilidadFaena` (`:37`) — the file's `let` globals need the test harness's `setGlobal` workaround (`scan-first-faena.test.js:165-175`).

## Architecture Decisions

### Decision: Two flags, not one

**Choice**: separate catalog predicate from reveal latch.
**Rejected**: one `mostrarBlockRodal` boolean; keep reading CSS.
**Rationale**: `:1619` writes `GDE_RODAL`/`GDE_NOMBRE_RODAL`/`GDE_PLAN_MANEJO`/`GDE_AVISO_CORTA`/`GDE_SECCION`. Once display also encodes "not revealed yet", a catalog-backed guía saved from a not-yet-revealed state would skip that block and persist `CL_GDE` defaults over catalog-owned columns — a `qr-trace-on-save` violation. Only `catalogoRodalDisponible` may reach `:1619`.

### Decision: `limpiar_qr_trazabilidad_faena` does NOT clear the latch

**Choice**: latch is reset only at `page:init` and at `combo_rodal` entry.
**Rejected**: reset inside `limpiar_qr_trazabilidad_faena` alongside the motivo.
**Rationale**: `#combo_rodal`'s change handler calls `limpiar_qr_trazabilidad_faena()` (`:256`). Clearing the latch there would make the selector hide itself the instant the operator picks a rodal — reintroducing the dead end this change removes. `#contenido_posterior_qr_trazabilidad_faena` keeps its existing reset semantics untouched.

### Decision: `combo_rodal` entry resets the latch

**Choice**: `bloqueRodalRevelado = false; actualizar_visibilidad_block_rodal();` before `DATOS_seleccionar_rodales`.
**Rejected**: latch persists until `page:init`.
**Rationale**: a new catalog load is a new gate cycle; a stale latch from a prior OC would expose the selector unscanned. `catalogoRodalDisponible` is written only in the two callback branches, preserving exact parity with today's two CSS writes.

## Data Flow

    combo_rodal ──set catalogoRodalDisponible──┐
    revelar_contenido_posterior_faena ──latch──┤
                                               ▼
                        actualizar_visibilidad_block_rodal  →  #block_rodal
    readers → catalogoRodalDisponible (:1076, :1469, :1619)
    scan-row gate (:630) → !!orden_compra_asignada  (no longer coupled)

**Async ordering (no race).** `revelar_contenido_posterior_faena("qr")` (`:818`) is reachable only after `auto_seleccionar_rodal_resuelto_qr_trazabilidad` (`:771`) matched a real `#combo_rodal option`, which exists only because `combo_rodal`'s success branch ran (`:2402`). The flag is therefore already true. `.trigger("change")` (`:778`) fires `limpiar_...` synchronously *before* the reveal, so the latch is set last. Final state: visible.

**Legacy reload.** `borrador_legado_sin_qr` (`:582`) fires at `page:init` before any catalog load; its latch is discarded by the later `combo_rodal` entry reset, then re-latched by `recargar_combo_rodal`'s `gde_rodal_persistido_recargado` reveal (`:1065`), which runs on every reload branch (`:2408` and `:2420`). Editability preserved.

**`orden_sin_catalogo_rodal` needs no special case.** `:2412` sets the flag false, then `:2417` reveals; the conjunction is false, so `#block_rodal` stays hidden and `:1619` skips the catalog block exactly as today. No `if (motivo !== ...)` anywhere.

## File Changes

| File | Action | Description |
|------|--------|-------------|
| `www/pages/EmisionDesdeFaena.html:113` | Modify | add `style="display: none;"`, matching `#contenido_posterior_qr_trazabilidad_faena:136` |
| `www/js/Vistas/EmisionDesdeFaena.js` | Modify | 2 globals, 1 helper, 2 writers, 4 readers, 2 reset points |
| `tests/scan-first-faena.test.js` | Modify | rewrite the `:275` CTA test; add gating + non-regression rows |

Already wired: `movil_comaco_gde/package.json` `test` runs this file. No `package.json`/CI edit.

## Testing Strategy

| Layer | What to Test | Approach |
|-------|--------------|----------|
| Contract | fresh form hidden; reveal shows; `orden_sin_catalogo_rodal` stays hidden; 4 legacy motivos reveal | `node:vm` + existing stateful DOM mock, `dom.getCss("#block_rodal","display")` |
| Contract | **`:1619` guard keyed to `catalogoRodalDisponible`, never to reveal state — a catalog-backed save must still write the five rodal columns while `#block_rodal` reads `none`** | seed flag true, latch false, assert columns written |
| Contract | manual selection does not self-hide the block | trigger `#combo_rodal` change after reveal |
| Structural | `:630` body no longer mentions `#block_rodal` | source scrape |

The DOM mock already stores per-selector `cssProps` (`createDom`, `:26-37`); **no mock extension is required**.

## Threat Matrix

N/A — no routing, shell, subprocess, VCS/PR automation, executable-file classification, or process-integration boundary.

## Migration / Rollout

No migration. Pure `www/` presentation-layer change: no schema, DAO, `PARAMETRO_GENERAL`, `plugins-local/`, `config.xml`, Gradle or `firebase/` edit — **no high-risk area touched**. Cordova constraints (`cordova-android ^13.0.0`, target Android 13+) unaffected; no GPS/offline-first flow touched, so no sequence diagram applies. **Rollback: revert the single PR** — one file family, fully covered by `npm test`.

## Open Questions

None.
