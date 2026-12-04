const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const pluginDir = 'plugins-local/cordova-plugin-comaco-webview-recovery/';
const javaSource = read(pluginDir + 'src/android/ComacoWebViewRecoveryPlugin.java');
const pluginXml = read(pluginDir + 'plugin.xml');
const projectPackage = JSON.parse(read('package.json'));
const fotosSource = read('www/js/Fotos.js');

function loadFotos() {
    const storage = new Map();
    const listeners = {};
    const calls = { getPicture: [], resolveUrl: [], alerts: [], dialogAlerts: [] };
    const context = {
        console,
        JSON,
        Date,
        localStorage: null,
        Guardar_dato_local: (name, value) => storage.set(name, String(value)),
        Obtener_dato_local: (name) => (storage.has(name) ? storage.get(name) : null),
        Borrar_dato_local: (name) => storage.delete(name),
        document: { addEventListener: (name, handler) => { listeners[name] = handler; } },
        Camera: { DestinationType: { FILE_URI: 1 } },
        navigator: { camera: { getPicture: (ok, fail, options) => calls.getPicture.push({ ok, fail, options, storedContext: storage.get('camera_pending_context') }) } },
        window: { resolveLocalFileSystemURL: (file) => calls.resolveUrl.push(file) },
        alert: (message) => calls.alerts.push(message),
        app: { dialog: { alert: (message, title) => calls.dialogAlerts.push({ message, title }) } },
    };
    vm.createContext(context);
    vm.runInContext(fotosSource, context, { filename: 'Fotos.js' });
    return { context, storage, listeners, calls };
}

test('1 plugin.xml registers the recovery plugin at startup with the Java class it ships', () => {
    assert.match(pluginXml, /id="cordova-plugin-comaco-webview-recovery"/);
    assert.match(pluginXml, /<feature name="ComacoWebViewRecovery">/);
    assert.match(pluginXml, /value="io\.gestionasi\.comaco\.webview\.ComacoWebViewRecoveryPlugin"/);
    assert.match(pluginXml, /<param name="onload" value="true" \/>/);
    assert.match(pluginXml, /target-dir="app\/src\/main\/java\/io\/gestionasi\/comaco\/webview"/);
    assert.match(javaSource, /^package io\.gestionasi\.comaco\.webview;/m);
});

test('2 the project installs the plugin from plugins-local', () => {
    assert.equal(projectPackage.devDependencies?.['cordova-plugin-comaco-webview-recovery']
        ?? projectPackage.dependencies?.['cordova-plugin-comaco-webview-recovery'],
        'file:plugins-local/cordova-plugin-comaco-webview-recovery');
    assert.ok(Object.prototype.hasOwnProperty.call(projectPackage.cordova.plugins, 'cordova-plugin-comaco-webview-recovery'));
});

test('3 onRenderProcessGone reports the loss as handled and recreates the activity', () => {
    const body = javaSource.slice(javaSource.indexOf('public boolean onRenderProcessGone'));
    assert.match(javaSource, /@Override\s+public boolean onRenderProcessGone\(WebView view, RenderProcessGoneDetail detail\)/);
    assert.match(body, /activity\.runOnUiThread\(activity::recreate\)/);
    assert.doesNotMatch(body, /return false;/, 'returning false lets Chromium abort the whole app');
    assert.equal((body.match(/return true;/g) || []).length, 3);
});

test('4 a second renderer loss within the guard window finishes the activity instead of looping', () => {
    assert.match(javaSource, /static final long MIN_RECOVERY_INTERVAL_MS = 10_000L;/);
    assert.match(javaSource, /private static long lastRecoveryAtMs/);
    assert.match(javaSource, /now - lastRecoveryAtMs < MIN_RECOVERY_INTERVAL_MS\) \{[\s\S]*?activity\.runOnUiThread\(activity::finish\);[\s\S]*?return true;/);
});

test('5 capturePhotoWithFile stores the pending context before opening the camera at quality 70', () => {
    const { context, storage, calls } = loadFotos();
    context.capturePhotoWithFile('gde-1', 3);
    assert.equal(calls.getPicture.length, 1);
    const call = calls.getPicture[0];
    assert.deepEqual(
        { quality: call.options.quality, destinationType: call.options.destinationType, targetWidth: call.options.targetWidth, targetHeight: call.options.targetHeight },
        { quality: 70, destinationType: 1, targetWidth: 1920, targetHeight: 1080 });
    const stored = JSON.parse(call.storedContext);
    assert.equal(stored.id_gde, 'gde-1');
    assert.equal(stored.tipo_evidencia, 3);
    assert.equal(typeof stored.fecha_ms, 'number');
    assert.ok(storage.has('camera_pending_context'));
});

test('6 a normal camera success still moves the picture and clears the pending context', () => {
    const { context, storage, calls } = loadFotos();
    context.capturePhotoWithFile('gde-1', 1);
    calls.getPicture[0].ok('file:///cache/photo.jpg');
    assert.deepEqual(calls.resolveUrl, ['file:///cache/photo.jpg']);
    assert.equal(storage.has('camera_pending_context'), false);
});

test('7 cancelling the camera shows nothing and clears the pending context', () => {
    const { context, storage, calls } = loadFotos();
    context.capturePhotoWithFile('gde-1', 1);
    calls.getPicture[0].fail('No Image Selected');
    assert.deepEqual(calls.alerts, []);
    assert.deepEqual(calls.dialogAlerts, []);
    assert.equal(storage.has('camera_pending_context'), false);
});

test('8 resolverResultadoCamaraPendiente ignores other plugins, discards errors and warns on a lost photo', () => {
    const { context } = loadFotos();
    const resolve = context.resolverResultadoCamaraPendiente;
    assert.equal(resolve(undefined, null).accion, 'ignorar');
    assert.equal(resolve({ pluginServiceName: 'Geolocation', pluginStatus: 'OK' }, null).accion, 'ignorar');
    assert.equal(resolve({ pluginServiceName: 'Camera', pluginStatus: 'Error', result: 'No Image Selected' }, null).accion, 'descartar');
    const decision = resolve({ pluginServiceName: 'Camera', pluginStatus: 'OK', result: 'file:///cache/a.jpg' }, { id_gde: 'gde-1', tipo_evidencia: 3 });
    assert.equal(decision.accion, 'avisar');
    assert.equal(decision.mensaje, 'El teléfono cerró la aplicación mientras la cámara estaba abierta y la fotografía no se guardó. Vuelva a ingresar al despacho y capture nuevamente la evidencia.');
    assert.equal(decision.contexto.id_gde, 'gde-1');
});

test('9 the resume listener warns once and clears the context for a lost camera photo', () => {
    const { context, storage, listeners, calls } = loadFotos();
    context.capturePhotoWithFile('gde-1', 3);
    assert.equal(typeof listeners.resume, 'function');
    listeners.resume({ pendingResult: { pluginServiceName: 'Camera', pluginStatus: 'OK', result: 'file:///cache/a.jpg' } });
    assert.equal(calls.dialogAlerts.length, 0, 'the warning waits for deviceready');
    listeners.deviceready();
    assert.equal(calls.dialogAlerts.length, 1);
    assert.equal(calls.dialogAlerts[0].title, 'GFE');
    assert.equal(storage.has('camera_pending_context'), false);
    assert.deepEqual(calls.resolveUrl, [], 'the orphan photo must not be processed outside its page');
});

test('11 a lost photo delivered before the app UI exists never blocks the page with a native alert', () => {
    const { context, listeners, calls } = loadFotos();
    delete context.app; // Principal.js (which creates `app`) has not run yet
    listeners.resume({ pendingResult: { pluginServiceName: 'Camera', pluginStatus: 'OK', result: 'file:///cache/a.jpg' } });
    assert.deepEqual(calls.alerts, [], 'a native alert during page load blocks it and Cordova reports a load TIMEOUT');
    context.app = { dialog: { alert: (message, title) => calls.dialogAlerts.push({ message, title }) } };
    listeners.deviceready();
    assert.equal(calls.dialogAlerts.length, 1);
    assert.deepEqual(calls.alerts, []);
});

test('10 a plain resume without pendingResult does nothing', () => {
    const { context, storage, listeners, calls } = loadFotos();
    context.capturePhotoWithFile('gde-1', 3);
    listeners.resume({});
    assert.equal(calls.dialogAlerts.length, 0);
    assert.ok(storage.has('camera_pending_context'));
});
