# Delta for Qr Trace On Save

## ADDED Requirements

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

## REMOVED Requirements

### Requirement: `DATOS_finalizarLiberacionQrGde` Dead Function

(Reason: `DATOS_finalizarLiberacionQrGde` (`QrAsociacionGde.js:296`) sets `GDE.QR_ASOCIACION_ESTADO='LIBERADA'` via `UPDATE` while leaving `QR_ASOCIACION_ID` and `QR_ASOCIACION_RESULTADO` on the row. Because `QR_ASOCIACION_ESTADO_LIBERADA` is neither `ACTIVA` nor `PENDIENTE_LIBERACION`, `aplicar_trazabilidad_qr_en_guardado`'s guard no longer skips the save-time mapper, so a later rodal scan could persist a `QR_TRAZABILIDAD_VALIDADO`/`_FLAG_CONTROL` combination incoherent with the surviving `QR_ASOCIACION_RESULTADO`, and the next upload would throw server-side in `ValidarCoherencia`. It has zero production callers today — the only reference is `tests/qr_backward_compat.test.js:339` — so it is not reachable in production, but it must not remain callable.)
(Migration: None. Production code already uses `DATOS_finalizarLiberacionYDescartarQrGde`, which deletes the `GDE` row instead of updating it in place. The one test reference (`tests/qr_backward_compat.test.js:339`) MUST be removed or rewritten to stop calling the removed function.)
