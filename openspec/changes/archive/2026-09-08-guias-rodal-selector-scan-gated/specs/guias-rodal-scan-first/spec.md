# Delta for Guias Rodal Scan-First

## ADDED Requirements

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

## MODIFIED Requirements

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
