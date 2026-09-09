# Qr Trace Server Upload Specification

## Purpose

Binds the client-persisted `QR_TRAZABILIDAD_*` trace (written by `qr-trace-on-save`) to the server row. Confirms — by inspecting the real upload payload and the real server persistence path, not by simulation — that the out-of-rodal warning signal (point outside the resolved rodal's geocerca boundary, continued under warning) already reaches `GDE` on production, with zero new columns and zero new stored procedures.

## Requirements

### Requirement: Upload Payload Carries The Full Trace Field Set Unmodified

The system MUST include every persisted `QR_TRAZABILIDAD_*` column, verbatim and unmodified, in the guía upload payload sent to `Recibe_Guia_v2`, regardless of association state (present or absent).

#### Scenario: Scan-first guía upload carries the trace

- GIVEN a guía saved with a QR trace and no active association
- WHEN the upload reader hydrates the record for `Recibe_Guia_v2` and serializes it
- THEN the JSON payload carries all persisted `QR_TRAZABILIDAD_*` field values unchanged from the local `GDE` row

#### Scenario: Dropping a trace field breaks the contract

- GIVEN a regression test asserting the full `QR_TRAZABILIDAD_*` field set is present in the serialized upload object
- WHEN any one of those fields is removed from the upload-hydration path
- THEN the test fails

### Requirement: Out-Of-Rodal Warning Reaches The Server Row Coherently

When a guía was saved with `QR_TRAZABILIDAD_VALIDADO = 0`, `QR_TRAZABILIDAD_FLAG_CONTROL = 1`, and `QR_TRAZABILIDAD_RESULTADO = 'PERMITIDO_CON_ADVERTENCIA'` — the client-side signal for "point fell outside the resolved rodal's geocerca boundary, continued under a warning that rodal's configuration permits" — the server MUST persist that exact combination to the `GDE` row via the existing `GFE_GDE_ACTUALIZA_QR_TRAZABILIDAD` stored procedure.

#### Scenario: Outside-rodal-with-warning guía persists server-side

- GIVEN an uploaded guía whose payload carries `QR_TRAZABILIDAD_VALIDADO=0`, `QR_TRAZABILIDAD_FLAG_CONTROL=1`, `QR_TRAZABILIDAD_RESULTADO='PERMITIDO_CON_ADVERTENCIA'`, and no `QR_ASOCIACION_ID`
- WHEN `MD_GDE.vb` parses the JSON and `DT_GDE_QrTrazabilidad.Actualizar` runs
- THEN `GFE_GDE_ACTUALIZA_QR_TRAZABILIDAD` executes and the row's `QR_TRAZABILIDAD_VALIDADO`/`QR_TRAZABILIDAD_FLAG_CONTROL` columns hold `0`/`1`

#### Scenario: Server accepts the combination without an association present

- GIVEN the uploaded guía has no `QR_ASOCIACION_ID` (scan-first, not the association/liberation flow)
- WHEN `DT_GDE_QrTrazabilidad.ValidarCoherencia` runs before the update
- THEN it returns without throwing, because its strict `VALIDADO`/`FLAG_CONTROL` coherence checks only engage when `QR_ASOCIACION_ID` is non-empty

### Requirement: No New Storage Is Introduced

The system MUST reuse the existing `QR_TRAZABILIDAD_FLAG_CONTROL` storage end to end (client SQLite column, JSON field, server table column, stored-procedure parameter). The system MUST NOT introduce a `GDE_ADVERTENCIA_FUERA_RODAL` column, any `ALTER TABLE`, or any new stored procedure.

#### Scenario: Probe confirms existing storage, no DDL needed

- GIVEN a read-only query against production `app_gde` for `GFE_GDE_ACTUALIZA_QR_TRAZABILIDAD` and the `GDE.QR_TRAZABILIDAD_*` columns
- WHEN the probe runs
- THEN the procedure and all 13 server-side columns already exist, and no DDL statement is issued by this change
