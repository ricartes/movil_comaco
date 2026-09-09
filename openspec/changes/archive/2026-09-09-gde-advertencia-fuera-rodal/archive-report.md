# Archive Report: Out-Of-Rodal Warning Flag Reaching The Server

**Change**: gde-advertencia-fuera-rodal  
**Status**: Complete and archived  
**Date**: 2026-09-09  
**Artifact Store**: Hybrid (filesystem + Engram)  
**Engram Observations**: proposal #186, spec #188, design #187, tasks #190, apply-progress #191, verify-report #192

---

## Executive Summary

Change `gde-advertencia-fuera-rodal` has been fully planned, implemented, verified, and archived. This change delivered **investigation and verification** (not new computation) to prove that the out-of-rodal warning signal already reaches the server coherently via existing infrastructure. All 18 implementation tasks complete. 86/86 tests passing. Zero CRITICAL findings in verification. Ready for delivery.

---

## Final State Summary

### Scope and Approach

**Three repositories investigated; one repository modified:**
- `movil_comaco_gde` (client) — **single source**: dead function removal + 5 contract tests + test wiring (~190 loc)
- `movil_comaco` (trazabilidad producer) — **zero source changes**: confirmed to be the correct dependency
- `GFE_comaco` (VB.NET server) — **zero source changes**: read-only manual verification via `sqlcmd` of production stored procedure and columns; no test infrastructure exists for automated verification

**Business intent satisfied by already-shipped code**, not new logic. The unambiguous signal for "QR-scanned point outside the resolved rodal's geocerca, continued under warning" is the triple:
```
QR_TRAZABILIDAD_VALIDADO = 0 
AND QR_TRAZABILIDAD_FLAG_CONTROL = 1 
AND QR_TRAZABILIDAD_RESULTADO = 'PERMITIDO_CON_ADVERTENCIA'
```

Traced end-to-end this session:
1. Client computation in `GeocercaRodalService.js:246-259`
2. Local persistence via `QrAsociacionGdeService.js:186-193` → `escribir_traza_completa_gde:137`
3. Upload hydration via `GDE.js:5-33`
4. JSON serialization via `WebServices.js:1385`
5. Server deserialization via `JsonValueHelper.vb:41-45` (accepts string `"1"` from SQLite TEXT)
6. Server persistence via `MD_GDE.vb:78` → `DT_GDE_QrTrazabilidad.Actualizar:79` → production `GFE_GDE_ACTUALIZA_QR_TRAZABILIDAD` stored procedure

**Read-only probe result (prior session, orchestrator-run)**: V1 query confirmed ≥1 existing row in production `app_gde.dbo.GDE` with the coherent triple already persisted. No mutation needed. Contract proven.

---

## Code State

| Attribute | Value |
|-----------|-------|
| **Repository** | `movil_comaco_gde` |
| **Branch** | `desarrollo` |
| **Main commit** | `e11033ab` (dead function removal + 5 contract tests, ~260 loc) |
| **Corrective commit** | `c66695c5` (1 additional test, +38/-0) |
| **Base** | `8732980d` |
| **Test status** | 86/86 passing (85 prior + 1 corrective) |
| **Pushed?** | No — local `desarrollo` only |

**Dead code removed**: `DATOS_finalizarLiberacionQrGde` (QrAsociacionGde.js:296-327, 32 lines deleted + trailing comma).  
**Justification**: Zero production callers. Only reference is the test guard at `qr_backward_compat.test.js:339`. Deletion closes the coherence trap by construction — the production discard path `DATOS_finalizarLiberacionYDescartarQrGde` deletes the entire `GDE` row, which is the correct behavior.

---

## Verification Summary

**Native verdict**: FAIL (mechanical gate requires 5/5 requirements and 7/7 scenarios for pass; this spec has 4/7 scenarios automated due to deliberate structural limitations)  
**CRITICAL findings**: 0  
**Blockers**: 0

### Completeness

| Metric | Value |
|--------|-------|
| Tasks total | 17 original + 1 corrective = **18** |
| Tasks complete | **18/18** ✅ (all checked in persisted tasks.md) |
| Requirements (qr-trace-on-save) | **8** (7 original + 1 new from this change) |
| Requirements (qr-trace-server-upload) | **3** |
| Scenarios total | **7** |
| Scenarios automated | **4/7** |
| Scenarios manual verification | **3/7** (accepted by user, no VB.NET test infrastructure exists) |

### Test Execution

Full test suite re-run this session (sdd-verify phase):
```
1..86
# tests 86
# suites 0
# pass 86
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 207.7961
```

**Critical test coverage** (empirically verified via mutation testing in sdd-verify):
- **tests/qr_backward_compat.test.js:424-460**: Real production `DATOS_finalizarLiberacionYDescartarQrGde` invocation under genuinely non-locked conditions (`GDE_ESTADO_MOVIL='B'`). Asserts exact DELETE statement. Mutation test: temporarily replaced DELETE with SELECT, test failed as expected, reverted and confirmed 86/86 green.
- **tests/qr-trace-upload-payload.test.js:4.2**: Real `hidratarCamposCoordinacionQrGde` call. All 20 fields (15 trace + 5 association) asserted present and unmutated in upload object.

### Verification Findings

**No CRITICAL issues remain** (was CRITICAL-1 in prior verify, closed by corrective commit).

**Accepted limitations** (unchanged from prior verify, user-confirmed):
- WARNING-1: Task 4.3 uses input simulation rather than literal hydration-path code removal; coverage is complete via test 4.2's field loop, no functional gap.
- WARNING-2: Three scenarios rely entirely on prior-session manual `sqlcmd` verification (Engram obs #189), not automated re-testable code. **By design** — `GFE_comaco` is an App_Code Website with no `.sln`/`.vbproj`, no test infrastructure possible. User declined live emission (justified: every folio is a real SII tax document, no sandbox exists). Documented in design.md Testing Strategy.
- WARNING-3: Test 4.2's field-presence loop over static object has no independent key-count assertion; low likelihood but noted.

**No live production test was performed**, by deliberate, informed user decision (documented in Final-State Facts). System has zero SII test/sandbox environment; all available folios trace to real tax document CAF files. Investigation confirmed via Engram obs #189 (prior session) that existing production data already proves the contract, eliminating need for new emission.

---

## Spec Merge Report

### qr-trace-server-upload (NEW capability)

**Action**: Created  
**Path**: `openspec/specs/qr-trace-server-upload/spec.md`  
**Diff**: Empty (file copied mechanically via shell)

Content:
- 3 requirements
- 5 scenarios
- Documents the client-to-server end-to-end contract
- Confirms reuse of existing `QR_TRAZABILIDAD_FLAG_CONTROL` (no DDL needed)

### qr-trace-on-save (DELTA merge)

**Action**: Updated  
**Path**: `openspec/specs/qr-trace-on-save/spec.md`  
**Requirements before**: 7  
**Requirements after**: 8 (7 preserved + 1 added)  
**Diff below**: Shows the new requirement added

**Note on REMOVED requirement**: The delta names a requirement "`DATOS_finalizarLiberacionQrGde` Dead Function" for removal. This requirement does not exist in the current main spec (not present in the file prior to merge). This is likely an inconsistency from the prior merge of `guias-qr-trace-on-save`. The reason documented in the delta is clear: the dead function is deleted in this change (task 1.2), so that requirement becomes irrelevant. No action taken to remove a non-existent requirement.

#### Before/After Diff for qr-trace-on-save

**ADDED at end of Requirements section:**

```markdown
### Requirement: Coherence Invariant Stays Reachable-Safe By Construction

The server's `DT_GDE_QrTrazabilidad.ValidarCoherencia` enforces, whenever `QR_ASOCIACION_ID` is non-empty, that `QR_ASOCIACION_RESULTADO='VALIDADO_GEOCERCA'` requires `QR_TRAZABILIDAD_VALIDADO=1`, and `QR_ASOCIACION_RESULTADO='PERMITIDO_CON_ADVERTENCIA'` requires `QR_TRAZABILIDAD_VALIDADO=0` AND `QR_TRAZABILIDAD_FLAG_CONTROL=1`. The system MUST NOT expose a production code path that terminates an association while leaving `QR_ASOCIACION_ID`/`QR_ASOCIACION_RESULTADO` populated on a `GDE` row whose `QR_ASOCIACION_ESTADO` no longer blocks `aplicar_trazabilidad_qr_en_guardado`'s guard, because a later save could then rewrite `QR_TRAZABILIDAD_VALIDADO`/`_FLAG_CONTROL` to a combination inconsistent with the surviving `QR_ASOCIACION_RESULTADO` and trigger a server `InvalidOperationException` on the next upload.

#### Scenario: Discarding a released association clears the trap by removing the row

- GIVEN an association reaches its terminal `LIBERADA` state through the production discard path
- WHEN `DATOS_finalizarLiberacionYDescartarQrGde` runs
- THEN the `GDE` row is deleted, so no stale `QR_ASOCIACION_ID`/`QR_ASOCIACION_RESULTADO` can survive to conflict with a later save

#### Scenario: No production path sets LIBERADA without discarding the row

- GIVEN the codebase after this change
- WHEN searching for callers that set `GDE.QR_ASOCIACION_ESTADO='LIBERADA'` without deleting the row and without clearing `QR_ASOCIACION_ID`/`QR_ASOCIACION_RESULTADO`
- THEN none exist in production code
```

**Summary**: 2 scenarios added, both passed via automated test (corrective phase). Spec now fully documents the latent coherence trap and its closure.

---

## Archive Operations

### Filesystem Operations

| Operation | Source | Destination | Verification |
|-----------|--------|-------------|--------------|
| Copy spec | `openspec/changes/gde-advertencia-fuera-rodal/specs/qr-trace-server-upload/spec.md` | `openspec/specs/qr-trace-server-upload/spec.md` | Empty diff ✅ |
| Move folder | `openspec/changes/gde-advertencia-fuera-rodal` | `openspec/changes/archive/2026-09-09-gde-advertencia-fuera-rodal` | Source removed, destination verified ✅ |
| Update spec | `openspec/specs/qr-trace-on-save/spec.md` | (in-place) | 8 requirements (7 + 1 new) ✅ |

### Archive Contents

```
openspec/changes/archive/2026-09-09-gde-advertencia-fuera-rodal/
├── proposal.md
├── design.md
├── tasks.md (18/18 tasks checked ✅)
├── verify-report.md (0 CRITICAL, 86/86 tests ✅)
├── specs/
│   ├── qr-trace-server-upload/
│   │   └── spec.md (NEW, 3 requirements)
│   └── qr-trace-on-save/
│       └── spec.md (DELTA, 1 requirement added)
└── archive-report.md (this file)
```

---

## Lineage and Dependencies

**Builds on**: `guias-qr-trace-on-save` (archived earlier this session)  
- qr-trace-on-save spec merged from prior change
- This change adds coherence requirement to the same spec
- Marks the dead-function requirement as removed (via delta documentation)

**Change lineage** (within this session):
- `sdd-propose` → `sdd-spec` → `sdd-design` → `sdd-tasks` → `sdd-apply` → `sdd-verify` (corrective) → `sdd-archive`

---

## Known Open Items (Accepted, No Follow-Up)

1. **VB.NET test infrastructure**: `GFE_comaco` is a Website project (App_Code) with no compiled test harness. Three scenarios verified by manual `sqlcmd` inspection only. **Status**: Accepted by user (design.md, testing strategy). Reason: no test infrastructure in VB.NET runtime-compiled model.

2. **Live test emission**: Not performed. **Reason documented**: System has no SII test environment; every folio is a real tax document. User decision explicitly declined this based on evidence (Web.config, App_Code inspection, SII_RANGO_FOLIO audit). **Alternative**: Retrospective `sqlcmd` probe confirmed contract already proven in production data. **Status**: Closed by evidence, no follow-up needed.

3. **Latent defect D2** (design.md, decision table): `DT_GDE_QrTrazabilidad.vb:20,29` has a "false is not data" bug (TieneDatos treating 0 as falsy). **Why not fixed here**: Unreachable in the warning case (QR_TRAZABILIDAD_ID always non-empty). Blast radius of fixing it: whole-guía rollback on exception throw. **Status**: Documented as separate technical debt, no follow-up in this change.

---

## Risk Assessment

| Risk | Status | Mitigation |
|------|--------|-----------|
| Stored proc missing/mismatched in prod | ✅ Closed | Read-only `sqlcmd` probe confirmed procedure exists and columns present |
| Latent coherence trap reachable | ✅ Closed | Dead function deleted; production path uses row-deletion discard |
| VB.NET test infrastructure unavailable | ✅ Accepted | Manual verification via `sqlcmd`; documented in design |
| Live test emission impact | ✅ Accepted | Declined per user decision; production data proof substitutes |

---

## Delivery Readiness

- ✅ All implementation tasks complete (18/18)
- ✅ All tests passing (86/86)
- ✅ Zero CRITICAL findings
- ✅ Specs merged into main (both new capability and delta)
- ✅ Change archived with date prefix
- ✅ No DDL required
- ✅ No server code changes needed
- ✅ No breaking changes to existing requirements
- ✅ Rollback plan simple (single `git revert` on `movil_comaco_gde@desarrollo`)

**Ready for the next change.**

---

## Observations Referenced

| Observation | Content |
|---|---|
| Engram #186 | sdd/gde-advertencia-fuera-rodal/proposal |
| Engram #188 | sdd/gde-advertencia-fuera-rodal/spec |
| Engram #187 | sdd/gde-advertencia-fuera-rodal/design |
| Engram #190 | sdd/gde-advertencia-fuera-rodal/tasks |
| Engram #191 | sdd/gde-advertencia-fuera-rodal/apply-progress (merged main+corrective) |
| Engram #192 | sdd/gde-advertencia-fuera-rodal/verify-report (prior session, superseded by this verify) |
| Engram #189 | sdd/gde-advertencia-fuera-rodal/sqlcmd-probe-results (read-only, prior session) |
