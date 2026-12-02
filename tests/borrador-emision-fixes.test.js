const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

function fakeDom() {
    const fields = new Map();
    const styles = new Map();
    const element = (selector) => {
        const api = {
            val(value) {
                if (value === undefined) return fields.has(selector) ? fields.get(selector) : '';
                fields.set(selector, value);
                return api;
            },
            css(name, value) {
                styles.set(`${selector}|${name}`, value);
                return api;
            },
            on() { return api; },
            prop() { return api; },
            find(child) { return element(`${selector} ${child}`); },
            text() { return api; },
            each() { return api; },
        };
        return api;
    };
    return { $$: element, fields, styles };
}

function loadEmision(overrides = {}) {
    const dom = fakeDom();
    const calls = { transportLookups: [], comboProductos: [] };
    const context = {
        console,
        Promise,
        Date,
        $$: dom.$$,
        Dom7: dom.$$,
        CL_Transporte: function CL_Transporte() {},
        document: {},
        TipoAccionTypes: { INICIA_INFORMAR_DESPACHO: 1, INICIA_INFORMAR_DESPACHO_BORRADOR: 6 },
        generarDataTrazabilidad: async () => ({ metadata: {} }),
        obtenerUbicacionEInsertarLog: async () => {},
        Guardar_dato_local() {},
        Obtener_dato_local: () => null,
        marcarDespachoEnCurso() {},
        app: { dialog: { progress() {}, close() {}, alert() {} } },
        combo_productos: (...args) => calls.comboProductos.push(args),
        DATOS_seleccionar_transportePorPatente: (patente, callback) => {
            calls.transportLookups.push(patente);
            callback(overrides.transportes?.[patente] ?? -1);
        },
        ...overrides.context,
    };
    vm.createContext(context);
    vm.runInContext(read('www/js/Vistas/EmisionDesdeFaena.js'), context, { filename: 'EmisionDesdeFaena.js' });
    return { context, dom, calls };
}

const DRAFT = {
    ID_UNICO_MOVIL: 'gde_pro_1',
    GDE_COD_ORIGEN: 'OP-00855',
    GDE_COD_PROYECTO: 'P1',
    DocEntry: 10,
    GDE_PATENTE_CAMION: 'TT0000',
    GDE_PATENTE_CARRO: 'TT0001',
    GDE_NOMBRE_TRANSPORTISTA: 'PRUEBA',
    GDE_COD_TRANSPORTISTA: 'C-9',
    GDE_RUT_CONDUCTOR: '11111111-1',
    GDE_NOM_CONDUCTOR: 'PRUEBA',
};

test('1 reopening a draft restores the predio role used by the geofence check', async () => {
    const { context } = loadEmision({ context: { seleccionarGdeProveedor: async () => ({ ...DRAFT }) } });
    context.idgde_acutal = '15';
    context.gdeRol = null;
    await context.recargarr_datos_gde('15');
    assert.equal(context.gdeRol, 'OP-00855');
});

test('2 a new dispatch does not inherit the predio role of the previous one', async () => {
    const { context } = loadEmision();
    context.idgde_acutal = '-1';
    context.gdeRol = 'OP-00001';
    await context.recargarr_datos_gde('-1');
    assert.equal(context.gdeRol, null);
});

test('3 a reopened draft shows the RUT of the registered transport, not the truck plate', () => {
    const { context, dom, calls } = loadEmision({
        transportes: { TT0000: [{ RUT_TRANSPORTISTA: '76543210-K' }] },
    });
    context.gde_actual = { ...DRAFT };
    context.recargar_combo_transportista2();
    assert.deepEqual(calls.transportLookups, ['TT0000']);
    assert.equal(dom.fields.get('#lb_rut_transportista'), '76543210-K');
    assert.equal(dom.styles.get('#datos_transportista|display'), undefined);
});

test('4 a draft with an unregistered transport asks for the RUT again instead of showing the plate', () => {
    const { context, dom } = loadEmision();
    context.gde_actual = { ...DRAFT, GDE_PATENTE_CAMION: 'tt0000' };
    context.recargar_combo_transportista2();
    assert.equal(dom.fields.get('#lb_rut_transportista'), '');
    assert.equal(dom.styles.get('#datos_transportista|display'), 'block', 'the RUT field must be visible to be filled');
});

test('5 recargar_combo_transportista2 still restores the other transport fields from the draft', () => {
    const { context, dom } = loadEmision();
    context.gde_actual = { ...DRAFT };
    context.recargar_combo_transportista2();
    assert.equal(dom.fields.get('#lb_patente'), 'TT0000');
    assert.equal(dom.fields.get('#tx_patente_carro'), 'TT0001');
    assert.equal(dom.fields.get('#lb_nombre_transportista'), 'PRUEBA');
    assert.equal(dom.fields.get('#lb_cod_transportista'), 'C-9');
    assert.equal(dom.fields.get('#tx_rut_chofer'), '11111111-1');
    assert.equal(dom.fields.get('#tx_nom_chofer'), 'PRUEBA');
});

test('6 the dispatch screen records geofence alerts on its own draft', () => {
    const source = read('www/js/Vistas/EmisionDesdeFaena.js');
    assert.doesNotMatch(source, /id_gde_actual/, 'id_gde_actual belongs to the step pages and may hold another dispatch');
    assert.equal((source.match(/validarCierreControl\(resultadoValidacion, idgde_acutal, constantes\.tipoPunto\.inicial\)/g) || []).length, 3);
});

test('7 exceeding the padron geofence attempts annuls the dispatch shown on that page', () => {
    const source = read('www/js/Vistas/padronVehiculo.js');
    assert.doesNotMatch(source, /idgde_acutal/, 'idgde_acutal belongs to the dispatch screen ("-1" for a new dispatch)');
    assert.match(source, /ControlServiceAnular\(id_gde_actual, resultado\.latitud, resultado\.longitud, "", `\$\{constantes\.mensajeGeocercaNoValida\} \(CAPTURA EVIDENCIA PADRÓN VEHÍCULO\)`\)/);
});

test('8 the GPS-on trace loads the dispatch of the active process', async () => {
    const listeners = {};
    const loaded = [];
    const context = {
        console,
        Promise,
        document: { addEventListener: (name, handler) => { listeners[name] = handler; } },
        TipoAccionTypes: { DETECCION_GPS_ENCENDIDO: 1 },
        Obtener_dato_local: (name) => (name === 'id_proceso_activo' ? '15' : null),
        seleccionarGdeProveedor: async (id) => { loaded.push(id); return { ...DRAFT }; },
        generarDataTrazabilidad: async () => ({ metadata: {} }),
        obtenerUbicacionEInsertarLog: async () => {},
    };
    vm.createContext(context);
    vm.runInContext(read('www/js/Handler/gpsHandler.js'), context, { filename: 'gpsHandler.js' });
    await listeners.gpsOnDetected({});
    assert.deepEqual(loaded, ['15']);
});
