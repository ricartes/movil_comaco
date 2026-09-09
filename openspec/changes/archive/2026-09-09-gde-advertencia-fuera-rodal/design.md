# Design: Out-Of-Rodal Warning Flag Reaching The Server

## Technical Approach

**Central question resolved: NO computational gap.** The deployed pipeline already carries the signal. Work is verification, contract documentation, and removal of one latent trap. Zero new computation, zero DDL, zero VB.NET edits.

Traced end to end (all line numbers verified this phase):

| Link | Evidence | Verdict |
|---|---|---|
| `FLAG_CONTROL` origin | `GDE_GEOCERCA_RODAL.FLAG_CONTROL` (`Versiones.js:96`, TEXT) → `GeocercaRodalService.js:248` | Config flag of the *rodal*, not "point was outside" |
| Warning branch | `GeocercaRodalService.js:246-259` fires only when that flag is 1 | Outside + control-enabled |
| Result object | `EmisionDesdeFaena.js:862-875` copies `geocerca.FLAG_CONTROL` verbatim; `:899` passes `validado=0` | Pair carries the meaning |
| Gate | `resultado_qr_trazabilidad_permite_avanzar` `:1437-1452` admits `validado=0` only with `FLAG_CONTROL===1` | |
| Mapper | `QrAsociacionGdeService.js:186-193` → `escribir_traza_completa_gde:137` | Writes both columns |
| Hydration | `GDE.js:5-33` copies all 15 + 5 fields onto the upload object | |
| Transport | `WebServices.js:1385` `JSON.stringify(gde)` → `Recibe_Guia_v2` | |
| Parse | `JsonValueHelper.vb:41-45` `Integer.TryParse` accepts the **string** `"1"` SQLite TEXT produces | No coercion gap |
| Persist | `DT_GDE.vb:934` returns the *same* object → `MD_GDE.vb:78` → `DT_GDE_QrTrazabilidad.Actualizar:79` | No field loss |

### The semantic trap that MUST be written down

`QR_TRAZABILIDAD_FLAG_CONTROL = 1` **alone does not mean "outside"**. `EmisionDesdeFaena.js:841` copies the same rodal flag on the *inside-geocerca* path. The unambiguous signal is the **pair**:

    QR_TRAZABILIDAD_VALIDADO = 0  AND  QR_TRAZABILIDAD_FLAG_CONTROL = 1

Uniqueness proof: `rechazar_qr_trazabilidad_faena` (`:534-540`) nulls `qrTrazabilidadResultadoValidacion`, so the mapper's precedence-2 branch cannot emit a live `FLAG_CONTROL=1` from a rejected evaluation; `esResultadoQrAceptado` (`QrAsociacionGdeService.js:73-74`) admits only `(1, VALIDADO_GEOCERCA)` or `(0, fc=1, PERMITIDO_CON_ADVERTENCIA)`; rehydration (`:599-631`) reconstructs the state from exactly that pair. Any dispatcher report filtering on `FLAG_CONTROL` alone will be wrong.

## Architecture Decisions

| Decision | Choice | Rejected | Rationale |
|---|---|---|---|
| D1 Signal slot | Reuse the `(VALIDADO, FLAG_CONTROL)` pair | New `GDE_ADVERTENCIA_FUERA_RODAL` column | Already deployed both sides; a new column repeats the `GDE_ALERTA_PUNTO_*` local-only failure |
| D2 Server code | Change nothing in `GFE_comaco` | Fix `TieneDatos` "false is not data" (`DT_GDE_QrTrazabilidad.vb:20,29`) | Unreachable here — `QR_TRAZABILIDAD_ID` is always non-empty in the warning case. No test infra + `Recibe_Guia_v2:644-646` rolls back the **whole guía** on any throw ⇒ unjustifiable blast radius. Record as a known latent defect |
| D3 Proof order | Retrospective read-only query **first**, controlled emission only if it returns zero rows | Emit a test guía immediately | A real emission consumes an SII folio and creates a non-deletable business document |
| D4 Dead code | Delete `DATOS_finalizarLiberacionQrGde` | Fix it to also clear `QR_ASOCIACION_ID`/`_RESULTADO` | Zero production callers (re-verified: only `QrAsociacionGde.js:296` defines it, `qr_backward_compat.test.js:339` calls it; no dynamic/string/event references). Deleting removes the `LIBERADA` coherence trap by construction; production uses `...YDescartarQrGde`, which deletes the row |
| D5 Platform | No Cordova/Android/Gradle surface touched | — | `cordova-android ^13.0.0`, target Android 13+, `plugins-local/` and `config.xml` untouched; JS-only change, no rebuild constraint beyond the normal `www/` bundle |

## Data Flow

    GDE_GEOCERCA_RODAL.FLAG_CONTROL (rodal config, TEXT)
             │
             ▼
    validarPuntoQrContraGeocercaRodal ── point inside? ──yes──► validado=1, FLAG_CONTROL copied
             │ no
             ▼  flag=1 only
    ADVERTENCIA_REQUERIDA ──user: CONTINUAR──► validado=0, FLAG_CONTROL=1   ◄── THE SIGNAL
             │
             ▼
    asignar_trazabilidad_qr_a_gde ──► local GDE (TEXT cols) ──► hidratarCamposCoordinacionQrGde
             │
             ▼
    JSON.stringify ──► Recibe_Guia_v2 ──► GetOptionalBoolean("1"→True) ──► SqlDbType.Bit
             │
             ▼  (single transaction; any throw rolls back the entire guía)
    GFE_GDE_ACTUALIZA_QR_TRAZABILIDAD ──► app_gde.dbo.GDE

## File Changes

| File | Action | Description |
|---|---|---|
| `movil_comaco_gde/www/js/Datos/QrAsociacionGde.js` | Delete | Remove `DATOS_finalizarLiberacionQrGde` (lines 296-327 + blank line), −32 lines |
| `movil_comaco_gde/tests/qr_backward_compat.test.js` | Modify | Drop the `:339` array entry and the `:338` trailing comma; remaining two operations keep the assertion meaningful |
| `movil_comaco_gde/tests/qr-trace-upload-payload.test.js` | Create | Regression contract, ~140 lines (see Testing Strategy) |
| `movil_comaco_gde/package.json` | Modify | Wire the new file into `"test"` (rules.tasks flag: this touches the test script) |
| `GFE_comaco/**` | None | No VB.NET change. Branch of record if that ever changes: `mejoras-ingreso-datos` |

**Authored-line estimate: ~190-200 (additions + deletions). 400-line budget risk: Low. Single PR.**

## Interfaces / Contracts

Server-observable contract, stated normatively for the spec and any dispatcher query:

```sql
-- Out-of-rodal, permitted with warning:
QR_TRAZABILIDAD_VALIDADO = 0 AND QR_TRAZABILIDAD_FLAG_CONTROL = 1
-- Inside geocerca (flag may still be 1 — rodal config):
QR_TRAZABILIDAD_VALIDADO = 1
-- Never emitted by the client: VALIDADO = 0 AND FLAG_CONTROL = 1 without user acceptance.
```

## Testing Strategy

| Layer | What | Approach |
|---|---|---|
| Contract (automated) | `hidratarCamposCoordinacionQrGde` carries all 15 `QR_TRAZABILIDAD_*` + 5 `QR_ASOCIACION_*` fields onto the upload object, and `("0","1")` survive unmutated | `node --test`, new `tests/qr-trace-upload-payload.test.js`; RED first (assert a field the current code drops ⇒ fails only if hydration regresses) |
| Contract (automated) | `asignar_trazabilidad_qr_a_gde` emits `(0,1)` **only** on the `permiteAvanzar` path; the `ADVERTENCIA_SIN_CONTROL` path never produces the pair | Same file, pure-mapper table test over the 4 precedences |
| Contract (automated) | `DATOS_finalizarLiberacionQrGde` is gone (`typeof === "undefined"`) | Guard in `qr_backward_compat.test.js` |
| Integration (manual) | Real device emits an out-of-geocerca guía on a control-enabled rodal, accepts CONTINUAR, uploads | Manual — **no automated path exists**; `GFE_comaco` is an App_Code Website with no `.sln`/`.vbproj` |
| Proof (read-only DB) | The pair lands on the correct `app_gde.dbo.GDE` row | `sqlcmd`, queries below, orchestrator-run after explicit user sign-off |

### Verification queries — orchestrator-run, read-only, require explicit sign-off before execution

**V0 — column types (confirms `= 0`/`= 1` comparisons are valid):**

```sql
SET NOCOUNT ON;
SELECT c.name AS COLUMNA, t.name AS TIPO, c.is_nullable
FROM sys.columns c JOIN sys.types t ON t.user_type_id = c.user_type_id
WHERE c.object_id = OBJECT_ID('app_gde.dbo.GDE') AND c.name LIKE 'QR[_]%'
ORDER BY c.name;
```
Expected: 13 rows; `QR_TRAZABILIDAD_VALIDADO` and `QR_TRAZABILIDAD_FLAG_CONTROL` typed `bit`, nullable.

**V1 — retrospective proof (zero mutation; run this FIRST):**

```sql
SET NOCOUNT ON;
SELECT TOP 20 g.EMP_ID, g.GDE_FOLIO, g.ID_UNICO_MOVIL, g.QR_TRAZABILIDAD_ID,
       g.QR_TRAZABILIDAD_VALIDADO, g.QR_TRAZABILIDAD_FLAG_CONTROL,
       g.QR_TRAZABILIDAD_ROL_PREDIO_VALIDADO, g.QR_TRAZABILIDAD_RODAL_VALIDADO,
       g.QR_TRAZABILIDAD_LATITUD_CARGA, g.QR_TRAZABILIDAD_LONGITUD_CARGA,
       g.QR_TRAZABILIDAD_FECHA_VALIDACION
FROM app_gde.dbo.GDE AS g
WHERE g.QR_TRAZABILIDAD_VALIDADO = 0 AND g.QR_TRAZABILIDAD_FLAG_CONTROL = 1
ORDER BY g.GDE_FOLIO DESC;
```
Expected: **≥1 row ⇒ contract PROVEN in production, no emission needed.** Zero rows ⇒ inconclusive, go to V2/V3.

**V2 — pipeline liveness (distinguishes "never happened" from "signal dropped"):**

```sql
SET NOCOUNT ON;
SELECT CAST(g.QR_TRAZABILIDAD_VALIDADO AS INT) AS VALIDADO,
       CAST(g.QR_TRAZABILIDAD_FLAG_CONTROL AS INT) AS FLAG_CONTROL,
       COUNT(*) AS FILAS, MAX(g.GDE_FOLIO) AS ULTIMO_FOLIO
FROM app_gde.dbo.GDE AS g
WHERE g.QR_TRAZABILIDAD_ID IS NOT NULL
GROUP BY CAST(g.QR_TRAZABILIDAD_VALIDADO AS INT), CAST(g.QR_TRAZABILIDAD_FLAG_CONTROL AS INT)
ORDER BY 1, 2;
```
Expected: at least one group with non-null `QR_TRAZABILIDAD_ID`. If the table has zero such rows, the QR feature has never reached production and V1's emptiness proves nothing.

**V3 — targeted confirmation, only if V1 was empty and the user authorised a controlled emission:**

```sql
SET NOCOUNT ON;
SELECT g.EMP_ID, g.GDE_FOLIO, g.ID_UNICO_MOVIL,
       g.QR_TRAZABILIDAD_VALIDADO, g.QR_TRAZABILIDAD_FLAG_CONTROL,
       g.QR_TRAZABILIDAD_ROL_PREDIO_VALIDADO, g.QR_TRAZABILIDAD_RODAL_VALIDADO,
       g.QR_ASOCIACION_ESTADO, g.QR_ASOCIACION_RESULTADO
FROM app_gde.dbo.GDE AS g
WHERE g.ID_UNICO_MOVIL = '<ID_UNICO_MOVIL of the controlled test guía>';
```
Expected: exactly 1 row, `QR_TRAZABILIDAD_VALIDADO = 0`, `QR_TRAZABILIDAD_FLAG_CONTROL = 1`.

**Production-mutation flag (requires the user's sign-off, not the design's):** V0/V1/V2/V3 are all `SELECT`-only. The **V3 precondition is not**: emitting a controlled guía consumes a real SII folio and writes a permanent `app_gde.dbo.GDE` row that cannot be deleted by rollback — only annulled through the business's normal `anula_guia` path. This design does **not** authorise it and does **not** fabricate or delete test rows. Route V1 first; escalate to the user only if V1 is empty and V2 shows the pipeline is live.

## Threat Matrix

N/A — no routing, shell, subprocess, VCS/PR automation, executable-file classification, or process-integration boundary. The production database interaction is tracked as a risk item, not a threat-matrix row.

## Migration / Rollout

No migration. No DDL. No stored-procedure change. No `App_Code` redeploy. Client change ships with the normal `movil_comaco_gde@desarrollo` build; devices pick it up on the next APK.

**Rollback**: single `git revert` of one commit on `movil_comaco_gde@desarrollo` (deleted function + test edits + `package.json` line). No schema, data, or server state to undo. If a controlled test guía was emitted under V3, git cannot undo it — annul it through the application's normal guía-annulment flow.

## Open Questions

- [ ] Does V1 return rows? Everything downstream branches on this; it is a read, so answer it before writing code.
- [ ] Should the `TieneDatos` "false is not data" latent defect (D2) become its own change, or stay documented-only?
