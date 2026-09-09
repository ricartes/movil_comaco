# Proposal: Out-Of-Rodal Warning Flag Reaching The Server

## Intent

Business needs a queryable flag on the guía record showing the QR-scanned point fell OUTSIDE the resolved rodal's geocerca. Investigation found the mechanism already exists end-to-end and likely already carries data; the gap is **proof and contract**, not new plumbing.

Verified chain (`movil_comaco_gde` → `GFE_comaco`):

| Step | Evidence |
|---|---|
| Client reads all `QR_TRAZABILIDAD_*` from local `GDE` | `Datos/GDE.js:5-33` `hidratarCamposCoordinacionQrGde`, called by BOTH upload readers (`:1318`, `:2599`) |
| Upload serializes the whole object | `WebServices.js:1385` `JSON.stringify(gde)` → `Recibe_Guia_v2` |
| Server reads 13 fields by exact name | `MD_GDE.vb:45-65` via `JsonValueHelper`; `GetOptionalBoolean` accepts `0/1` AND `true/false` (`JsonValueHelper.vb:23-48`) |
| Server persists them | `MD_GDE.vb:78` → `DT_GDE_QrTrazabilidad.Actualizar` → `GFE_GDE_ACTUALIZA_QR_TRAZABILIDAD` |

**No DDL is required for this flag.** `QR_TRAZABILIDAD_FLAG_CONTROL` already exists on both sides.

## Scope

### In Scope
- Confirm `GFE_GDE_ACTUALIZA_QR_TRAZABILIDAD` exists in production `app_gde` and its `@QR_TRAZABILIDAD_FLAG_CONTROL` lands in a readable column (read-only `sqlcmd`, orchestrator-run).
- Specify the end-to-end contract: outside-rodal-with-warning ⇒ `QR_TRAZABILIDAD_VALIDADO=0` + `QR_TRAZABILIDAD_FLAG_CONTROL=1` reaching the server row.
- Close the latent coherence trap (see Risks) so it cannot become reachable.
- Client-side regression test asserting the upload object carries the 15 trace fields.

### Out of Scope
- New `GDE_ADVERTENCIA_FUERA_RODAL` column (superseded — see Approach).
- Any change to `movil_comaco` (trazabilidad producer): zero.
- Server-side `QR_TRAZABILIDAD_RESULTADO` property (broader vocabulary has no server home; deliberately deferred).
- Dispatcher reporting UI/queries.

## Capabilities

### New Capabilities
- `qr-trace-server-upload`: the guía upload payload carries persisted QR trace fields, and the server persists the out-of-rodal warning signal coherently.

### Modified Capabilities
- `qr-trace-on-save`: adds the coherence invariant between `QR_ASOCIACION_RESULTADO` and `QR_TRAZABILIDAD_VALIDADO`/`_FLAG_CONTROL` that the server enforces.

## Approach

**Confirmed decision (not re-litigated): reuse `QR_TRAZABILIDAD_FLAG_CONTROL`.** It exists client-side, server-side, and in the stored-procedure parameter list. Inventing `GDE_ADVERTENCIA_FUERA_RODAL` would repeat the `GDE_ALERTA_PUNTO_INICIAL/_FINAL` failure (local-only column, no server counterpart).

Work is therefore **verification-first**: prove the value lands, then harden. Do not write server code until the DB read proves a gap.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `app_gde` (read-only probe) | Verify | Proc + column existence; no DDL |
| `movil_comaco_gde/tests/` | New | Upload-payload trace-field regression test |
| `movil_comaco_gde/www/js/Datos/QrAsociacionGde.js` | Modified | Neutralize dead `DATOS_finalizarLiberacionQrGde` |
| `GFE_comaco/App_Code/**` | Contingent | Only if the DB probe proves a gap |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Stored proc missing/mismatched in prod ⇒ uploads already failing silently | Med | Read-only `sqlcmd` probe first, before any code |
| **Latent**: `DATOS_finalizarLiberacionQrGde` (`QrAsociacionGde.js:296`) sets `QR_ASOCIACION_ESTADO='LIBERADA'` but keeps `QR_ASOCIACION_ID`/`_RESULTADO`, defeating the `aplicar_trazabilidad_qr_en_guardado` guard (`EmisionDesdeFaena.js:1991`); a later rodal change would write `VALIDADO=0` under a surviving `RESULTADO='VALIDADO_GEOCERCA'` ⇒ server `InvalidOperationException` | Low | **Not reachable today** — only test code calls it; production uses `...YDescartarQrGde`, which deletes the row. Remove or fix it in this change |
| `GFE_comaco` has no test infrastructure (Website project, no `.sln`/`.vbproj`) | High | Design phase defines manual staging verification; no Strict TDD claim for VB.NET |
| Review budget (400 lines) calibrated for JS/tests, not VB.NET/DDL shapes | Med | Flagged for `sdd-tasks`; re-forecast if server code proves necessary |

## Rollback Plan

Client changes are additive JS + tests: revert the commit on `movil_comaco_gde@desarrollo`. No DDL, no data migration, nothing to undo server-side. If contingent VB.NET work happens, revert on `GFE_comaco@mejoras-ingreso-datos` and redeploy `App_Code` (runtime-compiled Website — file revert suffices).

## Dependencies

- Read-only `sqlcmd` access to `app_gde` (orchestrator-run; agents never execute DDL).
- `GFE_comaco` is a git repo on branch `mejoras-ingreso-datos`.

## Success Criteria

- [ ] Proof (query output) that an outside-rodal-with-warning guía lands server-side with `QR_TRAZABILIDAD_VALIDADO=0` and `QR_TRAZABILIDAD_FLAG_CONTROL=1`.
- [ ] Explicit written statement of whether any DDL was needed (expected: none).
- [ ] The `LIBERADA` coherence trap is unreachable by construction.
- [ ] Client test fails if a `QR_TRAZABILIDAD_*` field is dropped from the upload object.
