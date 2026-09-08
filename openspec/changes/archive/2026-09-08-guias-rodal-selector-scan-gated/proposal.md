# Proposal: Gate The Manual Rodal Selector Behind The Scan-First Reveal

## Intent

`#block_rodal` (`EmisionDesdeFaena.html:113`) was left outside the hidden-by-default treatment of `guias-rodal-scan-first` so the auto-select cascade could reach it. No reveal logic was ever wired to it: `actualizar_visibilidad_qr_trazabilidad_faena` (`EmisionDesdeFaena.js:626-633`) toggles only `#row_qr_trazabilidad_faena`. A dispatcher can pick a rodal manually and nothing happens — a dead-end control. Confirmed in the field.

## Scope

### In Scope
- `#block_rodal` hidden by default; revealed only through `revelar_contenido_posterior_faena`, at all 8 verified call sites (`:537, :582, :615, :622, :818, :882, :1065, :2417`).
- Decouple `#block_rodal` CSS display from its four current readers (see Landmine).
- Reduce `actualizar_visibilidad_qr_trazabilidad_faena` to `!!orden_compra_asignada`.
- Contract tests via the `node:vm` + stateful DOM mock pattern of `tests/scan-first-faena.test.js`.

### Out of Scope
Transport data, crypto hardening, association/liberation, `movil_comaco`, the `id_emp` backend question, schema/DAO changes.

## Capabilities

### New Capabilities
None.

### Modified Capabilities
- `guias-rodal-scan-first`: the reveal state machine now also governs `#block_rodal`; manual selection is gated behind the same confirmed fallback click, not behind the button merely appearing.

## Approach

`#block_rodal` display currently encodes **"this OC has a rodal catalog"** (set at `:2390`/`:2412` by `combo_rodal`, per design D4). Introduce an explicit `catalogoRodalDisponible` state owned by `combo_rodal`, migrate the four readers onto it, and compute visibility as `catalogoRodalDisponible && revelado`. Extend the existing single auditable reveal point rather than adding a parallel mechanism.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `www/pages/EmisionDesdeFaena.html:113` | Modified | `style="display: none;"` default |
| `www/js/Vistas/EmisionDesdeFaena.js` | Modified | Reveal fn, catalog flag, 4 readers, scan-row gate |
| `tests/scan-first-faena.test.js` | Modified | Gating + non-regression rows |

## Landmine (blocking, must be handled in design)

Four sites read `#block_rodal` CSS as the catalog predicate. Repurposing it silently breaks all four:

| Line | Today | If overloaded |
|---|---|---|
| `:630` | scan-row gate | scan button never appears — kills scan-first |
| `:1076` | reload branch | rodal lookup with empty code |
| `:1469` | `validaRodal` | save blocked with no rodal to pick |
| `:1619` | writes `GDE_RODAL`, `GDE_SECCION`, `GDE_AVISO_CORTA`, `GDE_PLAN_MANEJO` | nulls catalog-owned columns — violates `qr-trace-on-save` |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Legacy borrador becomes uneditable | Med | Reveal covers all 4 legacy/reload motivos; contract test per motivo |
| Catalog-owned columns nulled | Med | Migrate `:1619` off the CSS probe; assert columns survive |
| Hidden reader missed | Low | Enumerate every `#block_rodal` reference before edit |

## Rollback Plan

Revert the single PR. No schema, DAO, or parameter change; `PAG_ID=7` / `PAG_VALOR=0` untouched, so the fallback stays denied by default either way.

## Dependencies

None beyond current `desarrollo` tip `ebc22964`.

## Success Criteria

- [ ] Fresh form: `#block_rodal` hidden, scan button visible once the OC resolves.
- [ ] Resolved QR reveals `#block_rodal` showing the auto-selected rodal.
- [ ] `#block_rodal` appears only after the explicit fallback click, never when the button appears.
- [ ] `orden_sin_catalogo_rodal` keeps `#block_rodal` hidden.
- [ ] Legacy borrador and reload paths still expose an editable rodal.
- [ ] `npm test` green.
