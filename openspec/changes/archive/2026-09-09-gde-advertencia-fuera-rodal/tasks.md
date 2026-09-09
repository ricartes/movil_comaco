# Tasks: Out-Of-Rodal Warning Flag Reaching The Server

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | ~190-200 (additions + deletions) |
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
| 1 | Delete dead function; add contract tests locking in the verified chain | PR 1 | `node --test tests/qr_backward_compat.test.js tests/qr-trace-upload-payload.test.js` | N/A — no live emission (SII folio); DB proof was a one-time read-only `sqlcmd` probe | `git revert` on `movil_comaco_gde@desarrollo` |

Single PR; no chaining decision needed before `sdd-apply`.

## Phase 1: Dead Code Removal (RED → GREEN)

- [x] 1.1 RED — In `movil_comaco_gde/tests/qr_backward_compat.test.js:339`, replace the `DATOS_finalizarLiberacionQrGde` call with an `undefined`-after-load assertion (drop the now-orphan trailing comma); confirm it fails
- [x] 1.2 GREEN — Delete `DATOS_finalizarLiberacionQrGde` from `movil_comaco_gde/www/js/Datos/QrAsociacionGde.js:296-327`; confirm 1.1 passes
- [x] 1.3 Broad grep `movil_comaco_gde/**` (read-only) (`.js`/`.html`/dynamic lookups) — confirm zero remaining references, don't trust the prior grep alone
- [x] 1.4 Note in PR: only `DATOS_finalizarLiberacionYDescartarQrGde` is production-called — satisfies spec `qr-trace-on-save` scenario "No production path sets LIBERADA without discarding the row"

## Phase 2: Contract Test — `FLAG_CONTROL` Ambiguity Trap (RED → GREEN)

- [x] 2.1 RED — Create `movil_comaco_gde/tests/qr-trace-upload-payload.test.js`, `node:vm` bootstrap copied from `tests/qr-trace-on-save.test.js` (read-only); placeholder call to `crear_resultado_evaluacion_qr_trazabilidad` (`EmisionDesdeFaena.js:862`, read-only); confirm it fails
- [x] 2.2 GREEN — Real calls with `validado=0` (outside+warning) and `validado=1` (inside) on the SAME `geocercaRodal.FLAG_CONTROL="1"`; assert both keep `FLAG_CONTROL` equal — flag alone is ambiguous, the pair with `validado` disambiguates
- [x] 2.3 One-line doc comment above 2.2: `FLAG_CONTROL=1` means rodal has control enabled, never "was outside" — only `validado=0`+`FLAG_CONTROL=1` means outside-with-warning

## Phase 3: Contract Test — Save-Time Mapper Writes The Unambiguous Triple (RED → GREEN)

- [x] 3.1 RED — Placeholder call to `asignar_trazabilidad_qr_a_gde` (`QrAsociacionGdeService.js:179`, read-only) in the same test file; confirm it fails
- [x] 3.2 GREEN — Real invocation for the outside-with-warning case; assert the returned `gde` carries exactly `QR_TRAZABILIDAD_VALIDADO=0`, `QR_TRAZABILIDAD_FLAG_CONTROL=1`, `QR_TRAZABILIDAD_RESULTADO='PERMITIDO_CON_ADVERTENCIA'` — satisfies `qr-trace-server-upload` scenario "Outside-rodal-with-warning guía persists server-side"

## Phase 4: Contract Test — Upload Hydration Carries The Full Field Set (RED → GREEN)

- [x] 4.1 RED — Placeholder call to `hidratarCamposCoordinacionQrGde` (`Datos/GDE.js:5-33`, read-only); confirm it fails
- [x] 4.2 GREEN — Real call with all 15 `QR_TRAZABILIDAD_*` + 5 `QR_ASOCIACION_*` sentinel fields (incl. Phase 3's triple); assert all 20 survive unmutated — satisfies "Scan-first guía upload carries the trace"
- [x] 4.3 Companion test: omit one `QR_TRAZABILIDAD_*` field from `datos`, assert it comes back `undefined` — satisfies "Dropping a trace field breaks the contract"

## Phase 5: Regression Guard — Advance Gate (GREEN only, already-shipped)

- [x] 5.1 Real invocation of `resultado_qr_trazabilidad_permite_avanzar()` (`EmisionDesdeFaena.js:1437`, read-only): asserts `true` for `validado=0`+`FLAG_CONTROL=1`, `false` for `validado=0`+`FLAG_CONTROL=0`

## Phase 6: Server Contract Documentation (comment only)

- [x] 6.1 Header comment in `tests/qr-trace-upload-payload.test.js` citing `GFE_comaco` (read-only): `GFE_GDE_ACTUALIZA_QR_TRAZABILIDAD` targets `EMP_ID`+`GDE_FOLIO`+`ID_UNICO_MOVIL`, throws on `@@ROWCOUNT<>1`, coherence check gated on non-empty `@QR_ASOCIACION_ID` — short paragraph, no T-SQL dump

## Phase 7: Wiring & Cleanup

- [x] 7.1 Add `tests/qr-trace-upload-payload.test.js` to `"test"` in `movil_comaco_gde/package.json` — new file, wiring required
- [x] 7.2 Run full `npm test`; all green, including 1.1 and the new file
- [x] 7.3 Confirm zero changes to `movil_comaco` (read-only) and `GFE_comaco` (read-only); record in PR description

## Threat Matrix

N/A — no routing/shell/subprocess/VCS-PR-automation boundary in this change.

## Corrective Re-Run (Gate Failure)

- [x] C.1 RED → GREEN — `sdd-verify` found the spec scenario "Discarding a released association clears the trap by removing the row" (`specs/qr-trace-on-save/spec.md:9-13`) had zero automated runtime proof. Added `tests/qr_backward_compat.test.js` test "finalización de descarte elimina la GDE cuando no hay bloqueo de escritura (gde-advertencia-fuera-rodal)": real invocation of the production discard path `DATOS_finalizarLiberacionYDescartarQrGde` (`www/js/Datos/QrAsociacionGde.js:296-345`) under normal (non-write-locked) conditions, asserting the `DELETE FROM GDE WHERE ROWID ...` statement actually ran. RED confirmed (`true !== false`) against a deliberately-wrong assertion before flipping to the correct GREEN assertion. `movil_comaco_gde@desarrollo`, no new commit yet at time of this note — see apply-progress for commit decision. `npm test`: 85 → 86, all green. No `package.json` change needed (file already wired).
