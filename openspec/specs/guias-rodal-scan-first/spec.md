# Guias Rodal Scan-First Specification

## Purpose

In `movil_comaco_gde`'s `EmisionDesdeFaena` header entry, invert the current flow (manual rodal selection, QR validated against it) into scan-first: the operator scans the origin QR before selecting a rodal, `rodal-point-resolution` resolves which rodal the scanned point belongs to, that rodal is auto-selected, and only then does the rest of the header entry become visible. This capability governs the header-entry visibility state machine and the scan-trigger placement; it does not govern the point-to-rodal matching logic itself (see `rodal-point-resolution`) or the parameter tenancy fix (see `tenant-scoped-parameters`).

## Requirements

### Requirement: Hidden By Default On Header Entry

The system MUST keep `#contenido_posterior_qr_trazabilidad_faena` hidden when the `EmisionDesdeFaena` header entry loads and MUST keep it hidden through any state reset, until a rodal is resolved (auto-selected) or the governed manual fallback permits revealing it.

#### Scenario: Fresh entry, nothing scanned yet

- GIVEN the operator opens the `EmisionDesdeFaena` header entry
- WHEN the form initializes and no QR has been scanned
- THEN `#contenido_posterior_qr_trazabilidad_faena` is hidden

#### Scenario: State reset keeps content hidden

- GIVEN QR trazabilidad state is cleared (equivalent of `limpiar_qr_trazabilidad_faena`)
- WHEN the reset runs
- THEN `#contenido_posterior_qr_trazabilidad_faena` remains hidden, not shown

### Requirement: Scan Precedes Rodal Selection

The system MUST present the QR scan control above `#block_rodal` and MUST NOT require a rodal to already be selected before the scanner can be triggered. The scan control's own visibility MUST depend only on `orden_compra_asignada`, never on `#block_rodal`'s state.
(Previously: did not state what governs the scan control's own visibility.)

#### Scenario: Scan available with no rodal selected

- GIVEN no rodal is selected in `#combo_rodal`
- WHEN the operator triggers the scan control
- THEN the scanner opens with no blocking message

#### Scenario: Scan control shows regardless of catalog availability

- GIVEN `orden_compra_asignada` is set and `catalogoRodalDisponible` is false
- WHEN the scan-row gate evaluates
- THEN the scan control is visible

### Requirement: Resolved Rodal Auto-Selects And Reveals The Form

When `rodal-point-resolution` resolves the scanned coordinate to exactly one in-scope rodal, the system MUST auto-select that rodal in `#combo_rodal`, MUST reveal `#contenido_posterior_qr_trazabilidad_faena`, and MUST reveal `#block_rodal` showing the auto-selected rodal.
(Previously: revealed only `#contenido_posterior_qr_trazabilidad_faena`; `#block_rodal` had no reveal wiring.)

#### Scenario: Unique resolution reveals the form

- GIVEN a scan resolves to exactly one in-scope rodal
- WHEN resolution completes
- THEN `#combo_rodal` auto-selects it and `#contenido_posterior_qr_trazabilidad_faena` becomes visible

#### Scenario: Unique resolution reveals the rodal selector

- GIVEN a scan resolves to exactly one in-scope rodal
- WHEN resolution completes
- THEN `#block_rodal` becomes visible showing the auto-selected rodal

### Requirement: Unresolved Scan Keeps The Form Hidden

When `rodal-point-resolution` reports zero matches, multiple matches, or a catalog/geometry join failure, the system MUST NOT auto-select any rodal and MUST keep `#contenido_posterior_qr_trazabilidad_faena` hidden.

#### Scenario: No match keeps the form hidden

- GIVEN a scanned QR whose point does not resolve to any in-scope rodal
- WHEN the resolution completes
- THEN no rodal is auto-selected
- AND `#contenido_posterior_qr_trazabilidad_faena` stays hidden

### Requirement: Governed Manual Fallback

When the fallback parameter (see `tenant-scoped-parameters`) permits advancing without validation and the scan fails or cannot complete, the system MUST allow manual rodal selection and MUST reveal the rest of the form, including `#block_rodal`, only on the operator's explicit confirmation click (`activar_avance_sin_validacion_qr_faena`) — never at the earlier moment the fallback button merely appears. When the parameter denies advancing (default), the system MUST NOT offer this path.
(Previously: did not mention `#block_rodal` joining the reveal, or that the reveal is click-gated, not appearance-gated.)

#### Scenario: Fallback permits manual advance

- GIVEN the fallback parameter permits advancing
- WHEN a scan fails or the scanner is unavailable
- THEN the operator can manually select a rodal once revealed

#### Scenario: Button shown but not clicked keeps selector hidden

- GIVEN the fallback button is visible
- WHEN the operator has not clicked it
- THEN `#block_rodal` stays hidden

#### Scenario: Button clicked reveals the selector

- GIVEN the fallback button is visible
- WHEN the operator clicks it
- THEN `#block_rodal` becomes visible for manual selection

#### Scenario: Fallback denies manual advance (default)

- GIVEN the fallback parameter denies advancing
- WHEN a scan fails to resolve a rodal
- THEN `#contenido_posterior_qr_trazabilidad_faena` stays hidden with no override offered

### Requirement: Reveal Path Determines The Save-Time Trace Outcome

Each reveal path this capability governs MUST determine, at save time, a defined outcome under `qr-trace-on-save`: an auto-selected resolved rodal maps to a full validated trace; the governed manual fallback, the no-catalog reveal, and a warning-accepted reveal with `FLAG_CONTROL !== 1` each map to a partial trace (`QR_TRAZABILIDAD_VALIDADO = 0` with a reason); a legacy-borrador reveal maps to no trace, guía fields left as the catalog path sets them. This capability decides which path applies; it does not write persistence — see `qr-trace-on-save`.

#### Scenario: Resolved-rodal reveal maps to a full trace at save

- GIVEN the form was revealed by an auto-selected resolved rodal
- WHEN the guía is saved
- THEN the save-time trace is the full validated trace

#### Scenario: Governed fallback reveal maps to a partial trace at save

- GIVEN the form was revealed via the governed manual fallback
- WHEN the guía is saved
- THEN the save-time trace is a reasoned partial trace

#### Scenario: Legacy-borrador reveal maps to no trace and untouched guía fields

- GIVEN the form was revealed via `borrador_legado_sin_qr`
- WHEN the guía is saved
- THEN no trace is written and `GDE_SECCION`/`GDE_AVISO_CORTA` stay as the catalog path sets them

### Requirement: Rodal Selector Visibility Is A Conjunction Of Catalog And Reveal State

The system MUST show `#block_rodal` only when `catalogoRodalDisponible AND revelado` both hold, where `revelado` marks that `revelar_contenido_posterior_faena` has fired. It MUST stay hidden by default and after any state reset until both hold.

#### Scenario: Fresh entry keeps selector hidden

- GIVEN the header entry just loaded
- WHEN no reveal has fired
- THEN `#block_rodal` is hidden

#### Scenario: No-catalog reveal leaves selector hidden by conjunction

- GIVEN motivo `orden_sin_catalogo_rodal` reveals
- WHEN `catalogoRodalDisponible` is false
- THEN `#block_rodal` stays hidden with no dedicated exception branch

### Requirement: Catalog Availability Is Explicit State, Independent Of Display

The system MUST own `catalogoRodalDisponible`, set by `combo_rodal`'s load logic. No code path MUST infer catalog existence from `#block_rodal`'s CSS `display`.

#### Scenario: Catalog loads before reveal

- GIVEN `revelado` is false
- WHEN `combo_rodal` loads a catalog
- THEN `catalogoRodalDisponible` becomes true while `#block_rodal` stays hidden

#### Scenario: No catalog found

- GIVEN the orden de compra has no catalog
- WHEN `combo_rodal` finishes loading
- THEN `catalogoRodalDisponible` is false

### Requirement: Rodal Field Persistence Gated On Catalog Availability

At save, the system MUST gate writing `GDE_RODAL`, `GDE_NOMBRE_RODAL`, `GDE_PLAN_MANEJO`, `GDE_AVISO_CORTA`, `GDE_SECCION` on `catalogoRodalDisponible`, and MUST NOT gate it on `#block_rodal`'s visual state.

#### Scenario: Fields persist when catalog available

- GIVEN `catalogoRodalDisponible` is true
- WHEN the guía saves
- THEN `GDE_RODAL` and dependents persist

#### Scenario: No fields sourced without a catalog

- GIVEN `catalogoRodalDisponible` is false
- WHEN the guía saves
- THEN no rodal field is written from `#block_rodal`

### Requirement: Legacy And Reload Paths Reveal The Rodal Selector

For legacy-borrador and reload motivos, the system MUST reveal `#block_rodal` (subject to `catalogoRodalDisponible`) so an existing rodal stays visible and editable.

#### Scenario: `borrador_legado_sin_qr` alone leaves the selector hidden; the later `gde_rodal_persistido_recargado` reveals it

- GIVEN a legacy borrador with no QR trace loads at `page:init`, before any catalog exists
- WHEN `borrador_legado_sin_qr` reveals in isolation
- THEN `#block_rodal` stays hidden, because `catalogoRodalDisponible` is still false at that point
- GIVEN `combo_rodal` subsequently loads the catalog for that borrador's OC and `recargar_combo_rodal` fires `gde_rodal_persistido_recargado`
- WHEN that motivo reveals
- THEN `#block_rodal` becomes visible showing the persisted rodal

#### Scenario: `gde_recargado_validado` reveals selector

- GIVEN a guía with a validated trace reloads
- WHEN that motivo reveals
- THEN `#block_rodal` shows the persisted rodal

#### Scenario: `gde_recargado_permitido_con_advertencia` reveals selector

- GIVEN a guía reloads under an accepted warning
- WHEN that motivo reveals
- THEN `#block_rodal` shows the persisted rodal

#### Scenario: `gde_rodal_persistido_recargado` reveals selector

- GIVEN a guía with a persisted rodal reloads
- WHEN that motivo reveals
- THEN `#block_rodal` shows the persisted rodal
