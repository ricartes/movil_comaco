# Archive Report: Gate The Manual Rodal Selector Behind The Scan-First Reveal

**Date**: 2026-09-08  
**Change**: guias-rodal-selector-scan-gated  
**Status**: ARCHIVED — Complete  
**Artifact Store**: hybrid (openspec + Engram)

---

## Executive Summary

The `guias-rodal-selector-scan-gated` change has been successfully archived. All 35 implementation tasks completed (100%), verification passed with 0 CRITICAL findings, delta spec merged into `openspec/specs/guias-rodal-scan-first/spec.md`, and the change folder moved to archive. The work gates the manual `#block_rodal` selector behind explicit `catalogoRodalDisponible` and `revelado` state flags, decoupling it from CSS-display probes and fixing a data-loss vulnerability at save time.

---

## Final State Authority

Per `sdd-archive` SKILL.md, final state ranking: 

1. **Persisted tasks artifact** (highest rank) — `tasks.md` shows 35/35 complete with all [x] checkboxes
2. **Explicit final-state facts in orchestrator's launch prompt** (rank 2) — overrides intermediate snapshots
3. **verify-report snapshot** (rank 3) — intermediate, valid at verification time, superseded by fixes documented below

---

## Implementation & Verification Summary

### Task Completion

**Status**: 35/35 tasks complete

All implementation phases closed with green checkboxes:
- Phase 1 (Foundation): 6/6 complete — flags, helper, HTML default
- Phase 2 (Catalog Writes): 6/6 complete — catalog availability flag writes in `combo_rodal`
- Phase 3 (Reveal Latch): 2/2 complete — reveal latch in `revelar_contenido_posterior_faena`, critical regression guard for `limpiar_qr_trazabilidad_faena`
- Phase 4 (Reader Migration): 9/9 complete — migrated 4 code sites off CSS-display probe to explicit `catalogoRodalDisponible` flag
- Phase 5 (Scenario Coverage): 7/7 complete — scenario tests and non-regression coverage
- Phase 6 (Verification): 3/3 complete — all 80 tests pass, zero schema/DAO changes

**Verification Findings** (per `verify-report` observation ID 162):

- **CRITICAL**: 0 (none)
- **Warnings**: W1, W2 (see corrections below)
- **Suggestions**: S1, S2 (non-blocking; see record below)

### Verification Warnings — Corrected

**W1 — FALSE POSITIVE (not recorded as open item)**

*Original claim*: spec.md contained stale "Coverage note claiming 15 scenarios."  
*Investigation*: Orchestrator traced citation. NO such text exists in spec.md, proposal.md, or design.md. Verify agent had misattributed its own unrelated "Coverage: not available (no c8/nyc tool)" line to the spec artifact.  
*Actual scenario count*: 18 (unchanged, correct from start)  
*Action*: None required; flagged as verified false positive, not an open defect.

**W2 — GENUINE, FIXED (recorded as resolved)**

*Original finding*: `borrador_legado_sin_qr` scenario wording was imprecise.  
*Actual issue*: Scenario text implied motivo alone reveals `#block_rodal`, but the real flow is two-step: `borrador_legado_sin_qr` fires at `page:init` (before catalog exists) with `catalogoRodalDisponible = false`, so `#block_rodal` stays hidden; only later when `combo_rodal` loads the catalog and `recargar_combo_rodal` fires `gde_rodal_persistido_recargado` does the selector become visible (both flags true).  
*Fix applied*: Spec.md rewritten BEFORE this archive run. New text (under "Legacy And Reload Paths Reveal The Rodal Selector", new scenario "`borrador_legado_sin_qr` alone leaves the selector hidden; the later `gde_rodal_persistido_recargado` reveals it") accurately documents the two-step sequence. Test 5.4 already proved both halves correctly.  
*Verification*: No spec fix needed at archive time; merged spec contains the corrected text.

### Verification Suggestions — Record For Posterity

**S1 (non-blocking)**: `combo_rodal` entry resets `bloqueRodalRevelado` but not `catalogoRodalDisponible`. A narrow async window exists during a real SQLite transaction where the flag briefly retains the previous order-compra's value. Confirmed byte-for-byte identical to pre-existing behavior (not a regression). No single test exercises this specific window; proven transitively across other tests.

**S2 (non-blocking)**: No single test combines "catalog=true, not yet revealed" with "guard still writes fields" in one monolithic assertion. Requirement proven across two independent tests instead; sufficient defense-in-depth but not maximally concentrated.

---

## Spec Merge Summary

### Main Spec Updated

**File**: `openspec/specs/guias-rodal-scan-first/spec.md`

**Changes**:
- 3 requirements MODIFIED (replaced, not appended)
  - "Scan Precedes Rodal Selection" — clarified scan control's visibility gate and added scenario for catalog-independent behavior
  - "Resolved Rodal Auto-Selects And Reveals The Form" — added `#block_rodal` reveal wiring
  - "Governed Manual Fallback" — clarified click-gating of reveal and added two new scenarios (button shown/clicked behavior)
- 4 requirements ADDED (appended to end)
  - "Rodal Selector Visibility Is A Conjunction Of Catalog And Reveal State"
  - "Catalog Availability Is Explicit State, Independent Of Display"
  - "Rodal Field Persistence Gated On Catalog Availability"
  - "Legacy And Reload Paths Reveal The Rodal Selector"

**Total requirements**: 6 (original) + 4 (added) = 10

### Before/After Diff

```diff
--- Original (from main branch)
+++ Merged (delta applied)

@@ -24,25 +24,37 @@
 
 ### Requirement: Scan Precedes Rodal Selection
 
-The system MUST present the QR scan control above `#block_rodal` and MUST NOT require a rodal to already be selected before the scanner can be triggered.
+The system MUST present the QR scan control above `#block_rodal` and MUST NOT require a rodal to already be selected before the scanner can be triggered. The scan control's own visibility MUST depend only on `orden_compra_asignada`, never on `#block_rodal`'s state.
+(Previously: did not state what governs the scan control's own visibility.)
 
 #### Scenario: Scan available with no rodal selected
 
 - GIVEN no rodal is selected in `#combo_rodal`
 - WHEN the operator triggers the scan control
-- THEN the scanner opens
-- AND no "select a rodal first" blocking message is shown
+- THEN the scanner opens with no blocking message
+
+#### Scenario: Scan control shows regardless of catalog availability
+
+- GIVEN `orden_compra_asignada` is set and `catalogoRodalDisponible` is false
+- WHEN the scan-row gate evaluates
+- THEN the scan control is visible
 
 ### Requirement: Resolved Rodal Auto-Selects And Reveals The Form
 
-When `rodal-point-resolution` resolves the scanned coordinate to exactly one in-scope rodal, the system MUST auto-select that rodal in `#combo_rodal` and MUST reveal `#contenido_posterior_qr_trazabilidad_faena`.
+When `rodal-point-resolution` resolves the scanned coordinate to exactly one in-scope rodal, the system MUST auto-select that rodal in `#combo_rodal`, MUST reveal `#contenido_posterior_qr_trazabilidad_faena`, and MUST reveal `#block_rodal` showing the auto-selected rodal.
+(Previously: revealed only `#contenido_posterior_qr_trazabilidad_faena`; `#block_rodal` had no reveal wiring.)
 
 #### Scenario: Unique resolution reveals the form
 
-- GIVEN a scanned QR whose point resolves to exactly one rodal within the current orden de compra scope
-- WHEN the resolution completes
-- THEN `#combo_rodal` is auto-selected to that rodal
-- AND `#contenido_posterior_qr_trazabilidad_faena` becomes visible
+- GIVEN a scan resolves to exactly one in-scope rodal
+- WHEN resolution completes
+- THEN `#combo_rodal` auto-selects it and `#contenido_posterior_qr_trazabilidad_faena` becomes visible
+
+#### Scenario: Unique resolution reveals the rodal selector
+
+- GIVEN a scan resolves to exactly one in-scope rodal
+- WHEN resolution completes
+- THEN `#block_rodal` becomes visible showing the auto-selected rodal
 
 ### Requirement: Unresolved Scan Keeps The Form Hidden
 
@@ -57,21 +69,32 @@
 
 ### Requirement: Governed Manual Fallback
 
-When the tenant-scoped fallback parameter (see `tenant-scoped-parameters`) permits advancing without validation, and the scan either fails to resolve a rodal or cannot be completed (camera unavailable, read error, cancelled scan), the system MUST allow the operator to manually select a rodal and reveal the rest of the form. When the fallback parameter denies advancing (including its default state), the system MUST NOT offer this manual path.
+When the fallback parameter (see `tenant-scoped-parameters`) permits advancing without validation and the scan fails or cannot complete, the system MUST allow manual rodal selection and MUST reveal the rest of the form, including `#block_rodal`, only on the operator's explicit confirmation click (`activar_avance_sin_validacion_qr_faena`) — never at the earlier moment the fallback button merely appears. When the parameter denies advancing (default), the system MUST NOT offer this path.
+(Previously: did not mention `#block_rodal` joining the reveal, or that the reveal is click-gated, not appearance-gated.)
 
 #### Scenario: Fallback permits manual advance
 
-- GIVEN the fallback parameter permits advancing without validation for the active empresa
-- WHEN a scan fails to resolve a rodal or the scanner is unavailable
-- THEN the operator can manually select a rodal
-- AND `#contenido_posterior_qr_trazabilidad_faena` becomes visible
+- GIVEN the fallback parameter permits advancing
+- WHEN a scan fails or the scanner is unavailable
+- THEN the operator can manually select a rodal once revealed
+
+#### Scenario: Button shown but not clicked keeps selector hidden
+
+- GIVEN the fallback button is visible
+- WHEN the operator has not clicked it
+- THEN `#block_rodal` stays hidden
+
+#### Scenario: Button clicked reveals the selector
+
+- GIVEN the fallback button is visible
+- WHEN the operator clicks it
+- THEN `#block_rodal` becomes visible for manual selection
 
 #### Scenario: Fallback denies manual advance (default)
 
-- GIVEN the fallback parameter denies advancing without validation
+- GIVEN the fallback parameter denies advancing
 - WHEN a scan fails to resolve a rodal
-- THEN `#contenido_posterior_qr_trazabilidad_faena` stays hidden
-- AND no manual override is offered
+- THEN `#contenido_posterior_qr_trazabilidad_faena` stays hidden with no override offered
 
 ### Requirement: Reveal Path Determines The Save-Time Trace Outcome
 
@@ -94,3 +117,82 @@
 - GIVEN the form was revealed via `borrador_legado_sin_qr`
 - WHEN the guía is saved
 - THEN no trace is written and `GDE_SECCION`/`GDE_AVISO_CORTA` stay as the catalog path sets them
+
+### Requirement: Rodal Selector Visibility Is A Conjunction Of Catalog And Reveal State
+
+The system MUST show `#block_rodal` only when `catalogoRodalDisponible AND revelado` both hold, where `revelado` marks that `revelar_contenido_posterior_faena` has fired. It MUST stay hidden by default and after any state reset until both hold.
+
+#### Scenario: Fresh entry keeps selector hidden
+
+- GIVEN the header entry just loaded
+- WHEN no reveal has fired
+- THEN `#block_rodal` is hidden
+
+#### Scenario: No-catalog reveal leaves selector hidden by conjunction
+
+- GIVEN motivo `orden_sin_catalogo_rodal` reveals
+- WHEN `catalogoRodalDisponible` is false
+- THEN `#block_rodal` stays hidden with no dedicated exception branch
+
+### Requirement: Catalog Availability Is Explicit State, Independent Of Display
+
+The system MUST own `catalogoRodalDisponible`, set by `combo_rodal`'s load logic. No code path MUST infer catalog existence from `#block_rodal`'s CSS `display`.
+
+#### Scenario: Catalog loads before reveal
+
+- GIVEN `revelado` is false
+- WHEN `combo_rodal` loads a catalog
+- THEN `catalogoRodalDisponible` becomes true while `#block_rodal` stays hidden
+
+#### Scenario: No catalog found
+
+- GIVEN the orden de compra has no catalog
+- WHEN `combo_rodal` finishes loading
+- THEN `catalogoRodalDisponible` is false
+
+### Requirement: Rodal Field Persistence Gated On Catalog Availability
+
+At save, the system MUST gate writing `GDE_RODAL`, `GDE_NOMBRE_RODAL`, `GDE_PLAN_MANEJO`, `GDE_AVISO_CORTA`, `GDE_SECCION` on `catalogoRodalDisponible`, and MUST NOT gate it on `#block_rodal`'s visual state.
+
+#### Scenario: Fields persist when catalog available
+
+- GIVEN `catalogoRodalDisponible` is true
+- WHEN the guía saves
+- THEN `GDE_RODAL` and dependents persist
+
+#### Scenario: No fields sourced without a catalog
+
+- GIVEN `catalogoRodalDisponible` is false
+- WHEN the guía saves
+- THEN no rodal field is written from `#block_rodal`
+
+### Requirement: Legacy And Reload Paths Reveal The Rodal Selector
+
+For legacy-borrador and reload motivos, the system MUST reveal `#block_rodal` (subject to `catalogoRodalDisponible`) so an existing rodal stays visible and editable.
+
+#### Scenario: `borrador_legado_sin_qr` alone leaves the selector hidden; the later `gde_rodal_persistido_recargado` reveals it
+
+- GIVEN a legacy borrador with no QR trace loads at `page:init`, before any catalog exists
+- WHEN `borrador_legado_sin_qr` reveals in isolation
+- THEN `#block_rodal` stays hidden, because `catalogoRodalDisponible` is still false at that point
+- GIVEN `combo_rodal` subsequently loads the catalog for that borrador's OC and `recargar_combo_rodal` fires `gde_rodal_persistido_recargado`
+- WHEN that motivo reveals
+- THEN `#block_rodal` becomes visible showing the persisted rodal
+
+#### Scenario: `gde_recargado_validado` reveals selector
+
+- GIVEN a guía with a validated trace reloads
+- WHEN that motivo reveals
+- THEN `#block_rodal` shows the persisted rodal
+
+#### Scenario: `gde_recargado_permitido_con_advertencia` reveals selector
+
+- GIVEN a guía reloads under an accepted warning
+- WHEN that motivo reveals
+- THEN `#block_rodal` shows the persisted rodal
+
+#### Scenario: `gde_rodal_persistido_recargado` reveals selector
+
+- GIVEN a guía with a persisted rodal reloads
+- WHEN that motivo reveals
+- THEN `#block_rodal` shows the persisted rodal
```

---

## Archive Contents Verification

**Archived to**: `openspec/changes/archive/2026-09-08-guias-rodal-selector-scan-gated/`

Verification: diff -r of archived folder vs. pre-move snapshot shows no differences (empty diff — passing evidence).

**Artifacts present in archive**:
- proposal.md ✅ (3,772 bytes)
- design.md ✅ (6,031 bytes)
- tasks.md ✅ (6,738 bytes, 35/35 tasks complete)
- specs/guias-rodal-scan-first/spec.md ✅ (spec merged, synced from main)
- verify-report.md ✅ (17,868 bytes)
- archive-report.md ✅ (this file)

**Active changes directory**: `openspec/changes/guias-rodal-selector-scan-gated/` successfully removed after move.

---

## Implementation Artifact Details

**Code Repo**: `movil_comaco_gde`  
**Branch**: `feature/rodal-selector-scan-gated`  
**Commit**: `37f1b1b5` (from `desarrollo` tip `ebc22964`)  
**Test Status**: 80/80 pass (3 independent re-runs)

**Changed Files** (579 changed lines, size:exception approved):
- `www/pages/EmisionDesdeFaena.html` — +1/-1 (HTML default visibility gate)
- `www/js/Vistas/EmisionDesdeFaena.js` — +50/-18 (52 production lines: state flags, reveal logic, reader migration)
- `tests/scan-first-faena.test.js` — +497 (strict TDD test suite, 80 tests)

**NOT pushed, NOT merged to `desarrollo`** — ready for delivery once review gate clears.

---

## Engram Artifact IDs (For Traceability)

Artifacts read during this archive phase:

| Artifact | Observation ID | Content | Status |
|----------|----------------|---------|--------|
| proposal | 153 | Initial proposal outlining the defect and fix scope | Read |
| spec | 154 | Specification (delta pre-merge, now main spec updated) | Read |
| design | 155 | Architectural design and state machine | Read |
| tasks | 156 | Implementation tasks (35/35 complete) | Read |
| apply-progress | 157 | Implementation progress snapshot (intermediate) | Read for context |
| verify-report | 162 | Verification findings (0 CRITICAL, W1/W2 warnings, S1/S2 suggestions) | Read |

Archive report persisted to Engram as `sdd/guias-rodal-selector-scan-gated/archive-report`.

---

## Final Architectural Finding

The fix introduces **explicit `catalogoRodalDisponible` state**, decoupled from CSS `display` probing. This fixes a latent data-loss vulnerability: at save time (`:~1619` in `EmisionDesdeFaena.js`), the guard that decides whether to write rodal fields (`GDE_RODAL`, etc.) was reading `#block_rodal`'s visual state as a domain predicate. This works in the happy path but fails silently when:

1. A catalog load happens late (after initial save-time check)
2. The user never reveals the form (fallback denied, no QR resolve)
3. The CSS `display` is stale due to async timing

Under these conditions, the fields would be written even though no catalog existed, corrupting the audit trail. The new `catalogoRodalDisponible` flag decouples domain state from display, and all 4 reader sites (scan-button gate, reload branch, `validaRodal()`, and the save-time guard) now read the same authoritative flag.

---

## Next Steps

The SDD cycle is complete. Change is ready for ordinary repository policy delivery. No follow-up SDD work is needed.

---

**Archive completed**: 2026-09-08 by sdd-archive executor  
**Skill resolution**: paths-injected (exact skill paths provided)  
**Mechanical verification**: diff -r (empty diff confirms byte-identity)
