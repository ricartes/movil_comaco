const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const SERVICE = 'www/js/Services/CapacidadEquipo.js';

function fixedDate(iso) {
    const RealDate = Date;
    return class extends RealDate {
        constructor(...args) {
            super(...(args.length ? args : [iso]));
        }
        static now() { return new RealDate(iso).getTime(); }
    };
}

function loadService({ diagnostico, today = '2026-12-02T10:00:00', storage = new Map(), plugin = true } = {}) {
    const calls = { alerts: [], diagnosticReasons: [], warnings: [] };
    const context = {
        console: { ...console, warn: (...args) => calls.warnings.push(args.join(' ')) },
        JSON,
        Promise,
        Math,
        Number,
        String,
        Date: fixedDate(today),
        Guardar_dato_local: (name, value) => storage.set(name, String(value)),
        Obtener_dato_local: (name) => (storage.has(name) ? storage.get(name) : null),
        app: {
            dialog: {
                alert: (text, title, callback) => {
                    calls.alerts.push({ text, title });
                    if (callback) callback();
                },
            },
        },
    };
    if (plugin) {
        context.ComacoTracking = {
            obtenerDiagnosticoPolitica: async (motivo) => {
                calls.diagnosticReasons.push(motivo);
                if (diagnostico instanceof Error) throw diagnostico;
                return diagnostico;
            },
        };
    }
    vm.createContext(context);
    vm.runInContext(read(SERVICE), context, { filename: SERVICE });
    return { context, storage, calls };
}

const OPTIMO = { model: 'moto g35 5G', androidRelease: '14', sdkInt: 34, totalMemMb: 3700, lowRamDevice: false };
const GAMA_BAJA = { model: 'moto e13', androidRelease: '9', sdkInt: 28, totalMemMb: 1800, lowRamDevice: true };

test('1 evaluarCapacidadEquipo applies RAM < 4 GB, Android low-RAM flag and Android < 10', () => {
    const { context } = loadService();
    const evaluate = (device) => {
        const r = context.evaluarCapacidadEquipo(device);
        return { optimo: r.optimo, motivos: Array.from(r.motivos) };
    };
    assert.deepEqual(evaluate(OPTIMO), { optimo: true, motivos: [] });
    assert.deepEqual(evaluate({ ...OPTIMO, totalMemMb: 2800 }), { optimo: false, motivos: ['RAM_INSUFICIENTE'] });
    assert.deepEqual(evaluate({ ...OPTIMO, totalMemMb: 3071 }), { optimo: false, motivos: ['RAM_INSUFICIENTE'] });
    assert.deepEqual(evaluate({ ...OPTIMO, totalMemMb: 3072 }), { optimo: true, motivos: [] });
    // Real reading of a 4 GB moto g35 5G: 4 GB nominal meets the requirement.
    assert.deepEqual(evaluate({ ...OPTIMO, totalMemMb: 3383 }), { optimo: true, motivos: [] });
    assert.deepEqual(evaluate({ ...OPTIMO, lowRamDevice: true }), { optimo: false, motivos: ['GAMA_BAJA_ANDROID'] });
    assert.deepEqual(evaluate({ ...OPTIMO, sdkInt: 28 }), { optimo: false, motivos: ['ANDROID_ANTIGUO'] });
    assert.deepEqual(evaluate({ ...OPTIMO, sdkInt: 29 }), { optimo: true, motivos: [] });
    assert.deepEqual(evaluate(GAMA_BAJA), { optimo: false, motivos: ['RAM_INSUFICIENTE', 'GAMA_BAJA_ANDROID', 'ANDROID_ANTIGUO'] });
});

test('2 missing hardware data never produces a false warning', () => {
    const { context } = loadService();
    for (const device of [null, undefined, {}, { totalMemMb: null, lowRamDevice: null, sdkInt: null }]) {
        assert.equal(context.evaluarCapacidadEquipo(device).optimo, true);
    }
});

test('3 the warning names the model, the RAM in nominal GB and the Android version', () => {
    const { context } = loadService();
    const text = (device) => context.textoAdvertenciaEquipo(device, context.evaluarCapacidadEquipo(device).motivos);
    assert.equal(text({ ...OPTIMO, model: 'moto e13', totalMemMb: 1800 }),
        'Este equipo (moto e13) no es óptimo para la aplicación: tiene 2 GB de RAM. El sistema podría cerrar la aplicación al usar la cámara. Se recomienda un equipo con al menos 4 GB de RAM y Android 10 o superior.');
    assert.equal(text({ ...OPTIMO, model: 'A1', totalMemMb: 2800, sdkInt: 28, androidRelease: '9' }),
        'Este equipo (A1) no es óptimo para la aplicación: tiene 3 GB de RAM y usa Android 9. El sistema podría cerrar la aplicación al usar la cámara. Se recomienda un equipo con al menos 4 GB de RAM y Android 10 o superior.');
    assert.equal(text(GAMA_BAJA),
        'Este equipo (moto e13) no es óptimo para la aplicación: tiene 2 GB de RAM, Android lo clasifica como equipo de gama baja y usa Android 9. El sistema podría cerrar la aplicación al usar la cámara. Se recomienda un equipo con al menos 4 GB de RAM y Android 10 o superior.');
});

test('4 a low-end phone is warned once per day after login', async () => {
    const storage = new Map();
    const first = loadService({ diagnostico: { device: GAMA_BAJA }, storage });
    await first.context.advertirSiEquipoNoOptimo();
    assert.equal(first.calls.alerts.length, 1);
    assert.equal(first.calls.alerts[0].title, 'GFE');
    assert.match(first.calls.alerts[0].text, /^Este equipo \(moto e13\) no es óptimo/);
    assert.deepEqual(first.calls.diagnosticReasons, ['capacidad_equipo']);
    assert.equal(storage.get('equipo_no_optimo_aviso'), '2026-12-02');

    const sameDay = loadService({ diagnostico: { device: GAMA_BAJA }, storage, today: '2026-12-02T18:30:00' });
    await sameDay.context.advertirSiEquipoNoOptimo();
    assert.equal(sameDay.calls.alerts.length, 0);

    const nextDay = loadService({ diagnostico: { device: GAMA_BAJA }, storage, today: '2026-12-03T08:00:00' });
    await nextDay.context.advertirSiEquipoNoOptimo();
    assert.equal(nextDay.calls.alerts.length, 1);
    assert.equal(storage.get('equipo_no_optimo_aviso'), '2026-12-03');
});

test('5 an optimal phone, a missing plugin or a native error never shows a dialog nor blocks login', async () => {
    const optimal = loadService({ diagnostico: { device: OPTIMO } });
    await optimal.context.advertirSiEquipoNoOptimo();
    assert.equal(optimal.calls.alerts.length, 0);
    assert.equal(optimal.storage.has('equipo_no_optimo_aviso'), false);

    const noPlugin = loadService({ plugin: false });
    await noPlugin.context.advertirSiEquipoNoOptimo();
    assert.equal(noPlugin.calls.alerts.length, 0);

    const failing = loadService({ diagnostico: new Error('native down') });
    await failing.context.advertirSiEquipoNoOptimo();
    assert.equal(failing.calls.alerts.length, 0);
    assert.equal(failing.calls.warnings.length, 1);
});

test('6 the dispatch-in-progress offer waits until the warning is closed', async () => {
    let close;
    const storage = new Map();
    const { context } = loadService({ diagnostico: { device: GAMA_BAJA }, storage });
    context.app.dialog.alert = (text, title, callback) => { close = callback; };
    let resolved = false;
    const pending = context.advertirSiEquipoNoOptimo().then(() => { resolved = true; });
    await new Promise((r) => setImmediate(r));
    assert.equal(resolved, false, 'still waiting for the user');
    close();
    await pending;
    assert.equal(resolved, true);
});

test('7 the native inspector reports RAM, the Android low-RAM flag, memory class and CPU cores', () => {
    const inspector = read('plugins-local/cordova-plugin-comaco-tracking/src/android/PowerPolicyInspector.java');
    const deviceBlock = inspector.slice(inspector.indexOf('JSONObject device = new JSONObject();'), inspector.indexOf('JSONObject application = applicationInfo();'));
    for (const key of ['totalMemMb', 'lowRamDevice', 'memoryClassMb', 'cpuCores']) {
        assert.match(deviceBlock, new RegExp(`device\\.put\\("${key}"`), key);
    }
    assert.match(inspector, /ActivityManager\.MemoryInfo/);
    assert.match(inspector, /isLowRamDevice\(\)/);
});

test('8 login warns about the phone before offering the dispatch in progress', () => {
    const principal = read('www/js/Vistas/Principal.js');
    assert.match(principal, /controlarTrackingDinamico\(\);\s*advertirSiEquipoNoOptimo\(\)\.then\(ofrecerDespachoEnCursoTrasLogin\);/);
    const index = read('www/index.html');
    const at = index.indexOf('js/Services/CapacidadEquipo.js');
    assert.ok(at > 0 && at < index.indexOf('js/Vistas/Principal.js'));
});
