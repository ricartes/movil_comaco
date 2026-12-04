const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const EVIDENCE_FLOWS = [
    { file: 'www/js/Vistas/padronVehiculo.js', fn: 'cargar_evidencia_padron_vehiculo' },
    { file: 'www/js/Vistas/CamionVacio.js', fn: 'cargar_evidencia_camion_vacio' },
    { file: 'www/js/Vistas/CamionCargado.js', fn: 'cargar_evidencia_camion_cargado' },
    { file: 'www/js/Vistas/EvidenciaGuia.js', fn: 'confirmaCargaEvidencia' },
];

function functionBody(source, signature) {
    const start = source.indexOf(signature);
    assert.ok(start >= 0, `missing ${signature}`);
    let depth = 0;
    for (let i = source.indexOf('{', start); i < source.length; i++) {
        if (source[i] === '{') depth++;
        if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
    }
    throw new Error(`unterminated ${signature}`);
}

function baseContext(overrides = {}) {
    const calls = { dialogAlerts: [], nativeAlerts: [], closes: 0, reported: [], warnings: [] };
    const context = {
        console: { ...console, warn: (...args) => calls.warnings.push(args.join(' ')), error: () => {} },
        JSON, Date, Math, Promise, setTimeout, clearTimeout, Error, String,
        device: { model: 'test' },
        moment: () => ({ format: () => '2026-12-04 12:00:00.000' }),
        Obtener_dato_local: (name) => (name === 'version_app' ? '50006' : null),
        Guardar_dato_local: () => {},
        Borrar_dato_local: () => {},
        alert: (message) => calls.nativeAlerts.push(message),
        app: {
            dialog: {
                alert: (message, title, callback) => { calls.dialogAlerts.push({ message, title }); if (callback) callback(); },
                close: () => { calls.closes++; },
                progress: () => {},
                preloader: () => {},
            },
        },
        document: { addEventListener: () => {} },
        navigator: {
            geolocation: { getCurrentPosition: (ok) => ok({ coords: { latitude: -36.8, longitude: -73.0 }, timestamp: 1 }) },
            camera: { getPicture: () => {} },
        },
        Camera: { DestinationType: { FILE_URI: 1 } },
        ...overrides,
    };
    context.window = { COMACO_OBS: { recordError: (code, error) => calls.reported.push({ code, message: String(error && error.message || error) }) } };
    vm.createContext(context);
    return { context, calls };
}

function load(context, relative) {
    vm.runInContext(read(relative), context, { filename: relative });
}

// Crashlytics 2026-12-02: JS_UNHANDLED_REJECTION at generarDataTrazabilidad (TrazabilidadService.js:59)
// because the session user was null; inside an evidence flow it left "Cargando..." open forever.
test('1 generarDataTrazabilidad tolerates a missing session user', async () => {
    const { context } = baseContext();
    load(context, 'www/js/Services/TrazabilidadService.js');
    const datos = await context.generarDataTrazabilidad(6, null, { a: 1 });
    assert.equal(datos.usu_usuario_sistema, '');
    assert.equal(datos.accion, 6);
});

test('2 a failed trace insert resolves and is reported instead of blocking the caller', async () => {
    const { context, calls } = baseContext({ insertLogUsuario: () => Promise.reject('Error al insertar el registro: disk I/O') });
    load(context, 'www/js/Services/TrazabilidadService.js');
    const datos = await context.obtenerUbicacionEInsertarLog('user', { fechaHora: 'x' });
    assert.equal(datos.ubicacionObtenida, true);
    assert.equal(datos.registroGuardado, false);
    assert.equal(calls.reported.length, 1);
    assert.equal(calls.reported[0].code, 'TRAZABILIDAD_INSERCION');
});

test('3 a trace insert or a location request that never answers is abandoned after the limit', async () => {
    const never = () => new Promise(() => {});
    const { context, calls } = baseContext({
        insertLogUsuario: never,
        navigator: { geolocation: { getCurrentPosition: () => {} } },
    });
    load(context, 'www/js/Services/TrazabilidadService.js');
    context.TRAZABILIDAD_LIMITE_MS = 30;
    const datos = await context.obtenerUbicacionEInsertarLog('user', { fechaHora: 'x' });
    assert.equal(datos.ubicacionObtenida, false);
    assert.equal(datos.registroGuardado, false);
    assert.deepEqual(calls.reported.map((r) => r.code), ['TRAZABILIDAD_INSERCION']);
});

test('4 a saved trace keeps the previous result shape', async () => {
    const { context, calls } = baseContext({ insertLogUsuario: () => Promise.resolve('Registro insertado con éxito') });
    load(context, 'www/js/Services/TrazabilidadService.js');
    const datos = await context.obtenerUbicacionEInsertarLog('user', { fechaHora: 'x' });
    assert.equal(datos.latitud, -36.8);
    assert.equal(datos.longitud, -73.0);
    assert.equal(datos.registroGuardado, true);
    assert.equal(calls.reported.length, 0);
});

test('5 cancelling the camera shows nothing; a real camera error shows a Spanish dialog', () => {
    const { context, calls } = baseContext();
    load(context, 'www/js/Services/TrazabilidadService.js');
    load(context, 'www/js/Fotos.js');
    context.onFail('No Image Selected');
    context.onFail('Camera cancelled.');
    assert.equal(calls.nativeAlerts.length, 0);
    assert.equal(calls.dialogAlerts.length, 0);

    context.onFail('Error capturing image.');
    assert.equal(calls.nativeAlerts.length, 0, 'no native English alert');
    assert.equal(calls.dialogAlerts.length, 1);
    assert.equal(calls.dialogAlerts[0].message, 'No se pudo capturar la fotografía. Intente nuevamente.');
    assert.equal(calls.reported[0].code, 'CAMARA_ERROR');
});

test('6 an unexpected error after the photo closes "Cargando..." and tells the driver', async () => {
    const element = { on() {}, click() {}, val() { return ''; }, html() {}, attr() {} };
    const { context, calls } = baseContext({
        $$: () => element,
        gde_actual: { GDE_COD_ORIGEN: 'OP-1' },
        TipoAccionTypes: { CAPTURA_EVIDENCIA_ADICIONAL: 1 },
        configuracionGeocercas: { habilitado: false, habilitadoPorAccion: {} },
        DATOS_seleccionar_evidencia_guia: () => {},
    });
    load(context, 'www/js/Services/TrazabilidadService.js');
    load(context, 'www/js/Fotos.js');
    load(context, 'www/js/Vistas/EvidenciaGuia.js');
    context.generarDataTrazabilidad = async () => { throw new TypeError('boom'); };

    await context.confirmaCargaEvidencia('15');
    assert.ok(calls.closes >= 1, 'the progress dialog was closed');
    assert.equal(calls.dialogAlerts.length, 1);
    assert.match(calls.dialogAlerts[0].message, /^Ocurrió un problema al procesar la evidencia\./);
    assert.equal(calls.reported[0].code, 'EVIDENCIA_ADICIONAL');
});

for (const flow of EVIDENCE_FLOWS) {
    test(`7 ${flow.fn} never leaves its progress dialog open on an error`, () => {
        const source = read(flow.file);
        const wrapper = functionBody(source, `async function ${flow.fn}(`);
        assert.match(wrapper, /try \{/);
        assert.match(wrapper, /catch \(error\) \{\s*manejarErrorProcesoEvidencia\("EVIDENCIA_[A-Z_]+", error\);/);
        const body = functionBody(source, `async function ${flow.fn}_interno(`);
        assert.match(body, /return validarCierreControl\(/, 'the geofence chain is returned so its errors reach the catch');
        assert.doesNotMatch(body, /reject\(e\)/, 'reject is not defined in this scope');
        assert.match(body, /manejarRechazoEvidencia\("EVIDENCIA_[A-Z_]+", e\)/);
    });
}
