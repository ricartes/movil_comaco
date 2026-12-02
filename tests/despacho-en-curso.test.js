const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { DatabaseSync } = require('node:sqlite');
const { cordovaSqlite } = require('./support/spatial-sqlite');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const SERVICE = 'www/js/Services/DespachoEnCurso.js';

function createDatabase() {
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE GDE (GDE_COD_DESPACHADOR TEXT, GDE_ESTADO_MOVIL TEXT, ID_UNICO_MOVIL TEXT,
        GDE_PATENTE_CAMION TEXT, GDE_HORA_PUNTO_INICIO TEXT, GDE_HORA_PUNTO_FINAL TEXT,
        GDE_CAPTURA_FOTO_CAMION_VACIO INTEGER DEFAULT 0)`);
    db.exec('CREATE TABLE GDE_EVIDENCIA (ID_GDE INTEGER, TIPO_EVIDENCIA INTEGER)');
    return db;
}

function insertDraft(db, values = {}) {
    const row = {
        GDE_COD_DESPACHADOR: '79883210-7',
        GDE_ESTADO_MOVIL: 'B',
        ID_UNICO_MOVIL: 'uuid-1',
        GDE_PATENTE_CAMION: 'TT0000',
        GDE_HORA_PUNTO_INICIO: '2026-12-02 13:20:05',
        GDE_HORA_PUNTO_FINAL: null,
        GDE_CAPTURA_FOTO_CAMION_VACIO: 0,
        ...values,
    };
    const columns = Object.keys(row);
    const result = db.prepare(`INSERT INTO GDE (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`)
        .run(...columns.map((c) => row[c]));
    return String(result.lastInsertRowid);
}

function addEvidence(db, idGde, ...types) {
    for (const type of types) db.prepare('INSERT INTO GDE_EVIDENCIA (ID_GDE, TIPO_EVIDENCIA) VALUES (?, ?)').run(Number(idGde), type);
}

function loadService(db, initialStorage = {}) {
    const storage = new Map(Object.entries(initialStorage));
    const calls = { navigate: [], dialogs: [] };
    const context = {
        console,
        JSON,
        Promise,
        String,
        Number,
        constantes: { tipoEvidencia: { camionVacio1: 1, camionVacio2: 3, camionCargado1: 2, camionCargado2: 4, padronVehiculo: 5 } },
        window: { sqlitePlugin: cordovaSqlite(db) },
        Guardar_dato_local: (name, value) => storage.set(name, String(value)),
        Obtener_dato_local: (name) => (storage.has(name) ? storage.get(name) : null),
        Borrar_dato_local: (name) => storage.delete(name),
        mainView: { router: { navigate: (url) => calls.navigate.push(url) } },
        app: {
            dialog: {
                create: (options) => {
                    calls.dialogs.push(options);
                    return { open() {} };
                },
            },
        },
    };
    vm.createContext(context);
    vm.runInContext(read(SERVICE), context, { filename: SERVICE });
    return { context, storage, calls };
}

const RUT = '79883210-7';

test('1 resolverRutaPasoDespacho opens the step where the draft stopped', () => {
    const { context } = loadService(createDatabase());
    const route = (gde, tipos) => context.resolverRutaPasoDespacho('15', gde, tipos);
    assert.equal(route({ GDE_CAPTURA_FOTO_CAMION_VACIO: 0 }, []), '/CamionVacio/0/15/2');
    assert.equal(route({ GDE_CAPTURA_FOTO_CAMION_VACIO: 0 }, [1, 3]), '/CamionVacio/0/15/2');
    assert.equal(route({ GDE_CAPTURA_FOTO_CAMION_VACIO: 1 }, [1, 3]), '/PuntosGDE/0/15/0');
    assert.equal(route({ GDE_CAPTURA_FOTO_CAMION_VACIO: 1, GDE_HORA_PUNTO_FINAL: '2026-12-02 13:40:00' }, [1, 3]), '/CamionCargado/0/15/0');
    assert.equal(route({ GDE_CAPTURA_FOTO_CAMION_VACIO: 1, GDE_HORA_PUNTO_FINAL: '2026-12-02 13:40:00' }, [1, 3, 2]), '/CamionCargado/0/15/0');
    assert.equal(route({ GDE_CAPTURA_FOTO_CAMION_VACIO: 1, GDE_HORA_PUNTO_FINAL: '2026-12-02 13:40:00' }, [1, 3, 2, 4]), '/PadronVehiculo/0/15/0');
    assert.equal(route({ GDE_CAPTURA_FOTO_CAMION_VACIO: 1, GDE_HORA_PUNTO_FINAL: '2026-12-02 13:40:00' }, [1, 3, 2, 4, 5]), '/EvidenciaGuia/0/15/0');
});

test('2 marcarDespachoEnCurso remembers the draft and the user, and ignores a new dispatch id', () => {
    const { context, storage } = loadService(createDatabase(), { rut_activo: RUT });
    context.marcarDespachoEnCurso('-1', 'uuid-x');
    assert.equal(storage.has('despacho_en_curso'), false);
    context.marcarDespachoEnCurso(15, 'uuid-1');
    assert.deepEqual(JSON.parse(storage.get('despacho_en_curso')), { id_gde: '15', id_unico_movil: 'uuid-1', rut: RUT });
    context.olvidarDespachoEnCurso();
    assert.equal(storage.has('despacho_en_curso'), false);
});

test('3 obtenerDespachoEnCursoValido returns a draft of the same user with its step route', async () => {
    const db = createDatabase();
    const id = insertDraft(db, { GDE_CAPTURA_FOTO_CAMION_VACIO: 1 });
    addEvidence(db, id, 1, 3);
    const { context } = loadService(db, { rut_activo: RUT });
    context.marcarDespachoEnCurso(id, 'uuid-1');
    const draft = await context.obtenerDespachoEnCursoValido();
    assert.equal(draft.id_gde, id);
    assert.equal(draft.ruta, `/PuntosGDE/0/${id}/0`);
    assert.equal(draft.gde.GDE_PATENTE_CAMION, 'TT0000');
});

test('4 an informed, annulled, missing, foreign or replaced draft is forgotten instead of offered', async () => {
    const cases = [
        { name: 'informed', row: { GDE_ESTADO_MOVIL: 'I' } },
        { name: 'annulled', row: { GDE_ESTADO_MOVIL: 'N' } },
        { name: 'sent', row: { GDE_ESTADO_MOVIL: 'E' } },
        { name: 'other user', row: {}, rut: '11111111-1' },
        { name: 'replaced row', row: { ID_UNICO_MOVIL: 'uuid-other' } },
        { name: 'missing row', row: null },
    ];
    for (const c of cases) {
        const db = createDatabase();
        const id = c.row ? insertDraft(db, c.row) : '99';
        const { context, storage } = loadService(db, { rut_activo: RUT });
        context.marcarDespachoEnCurso(id, 'uuid-1');
        if (c.rut) storage.set('rut_activo', c.rut);
        assert.equal(await context.obtenerDespachoEnCursoValido(), null, c.name);
        assert.equal(storage.has('despacho_en_curso'), c.rut ? true : false, `${c.name}: key kept only for another user`);
    }
});

test('5 abrirEmisionDespacho starts a new dispatch when nothing is in progress', async () => {
    const { context, calls } = loadService(createDatabase(), { rut_activo: RUT });
    await context.abrirEmisionDespacho();
    assert.deepEqual(calls.navigate, ['/EmisionDesdeFaena/0/-1/0']);
    assert.equal(calls.dialogs.length, 0);
});

test('6 Continuar restores the active process and opens the step where the draft stopped', async () => {
    const db = createDatabase();
    const id = insertDraft(db, { GDE_CAPTURA_FOTO_CAMION_VACIO: 1, GDE_HORA_PUNTO_FINAL: '2026-12-02 13:40:00' });
    addEvidence(db, id, 1, 3, 2, 4);
    const { context, storage, calls } = loadService(db, { rut_activo: RUT });
    context.marcarDespachoEnCurso(id, 'uuid-1');
    await context.abrirEmisionDespacho();
    assert.equal(calls.navigate.length, 0, 'nothing opens before the user chooses');
    assert.equal(calls.dialogs.length, 1);
    const dialog = calls.dialogs[0];
    assert.equal(dialog.title, 'GFE');
    assert.equal(dialog.text, 'Tiene un despacho en curso sin informar (camión TT0000, iniciado 2026-12-02 13:20). ¿Desea continuarlo donde quedó?');
    assert.deepEqual(Array.from(dialog.buttons, (b) => b.text), ['Nuevo', 'Continuar']);
    dialog.buttons[1].onClick();
    assert.deepEqual(calls.navigate, [`/PadronVehiculo/0/${id}/0`]);
    assert.equal(storage.get('id_proceso_activo'), id);
    assert.equal(storage.get('id_unico_proceso_activo'), 'uuid-1');
    assert.ok(Number(storage.get('hora_inicio_proceso')) > 0);
    assert.ok(storage.has('despacho_en_curso'));
});

test('7 Nuevo forgets the draft and starts a new dispatch', async () => {
    const db = createDatabase();
    const id = insertDraft(db);
    const { context, storage, calls } = loadService(db, { rut_activo: RUT });
    context.marcarDespachoEnCurso(id, 'uuid-1');
    await context.abrirEmisionDespacho();
    calls.dialogs[0].buttons[0].onClick();
    assert.deepEqual(calls.navigate, ['/EmisionDesdeFaena/0/-1/0']);
    assert.equal(storage.has('despacho_en_curso'), false);
    assert.equal(storage.has('id_proceso_activo'), false);
});

test('8 a database error never blocks starting a new dispatch', async () => {
    const { context, calls, storage } = loadService(createDatabase(), { rut_activo: RUT });
    storage.set('despacho_en_curso', '{not json');
    await context.abrirEmisionDespacho();
    assert.deepEqual(calls.navigate, ['/EmisionDesdeFaena/0/-1/0']);
    context.window.sqlitePlugin = { openDatabase() { throw new Error('db down'); } };
    context.marcarDespachoEnCurso('7', 'uuid-1');
    calls.navigate.length = 0;
    await context.abrirEmisionDespacho();
    assert.deepEqual(calls.navigate, ['/EmisionDesdeFaena/0/-1/0']);
});

test('9 the draft is marked when it is saved or reopened, and forgotten only when it ends or is left', () => {
    const emision = read('www/js/Vistas/EmisionDesdeFaena.js');
    assert.match(emision, /Guardar_dato_local\("id_proceso_activo", id_gde\);\s*marcarDespachoEnCurso\(id_gde, gde_actual\.ID_UNICO_MOVIL\);/);
    assert.match(emision, /Guardar_dato_local\("id_proceso_activo", result_guardado\.insertId\);\s*marcarDespachoEnCurso\(result_guardado\.insertId, gde\.ID_UNICO_MOVIL\);/);
    assert.match(emision, /function volver_menu\(\) \{[\s\S]*?inicializarDatosGde\(\);\s*olvidarDespachoEnCurso\(\);/);
    assert.match(read('www/js/Vistas/EvidenciaGuia.js'), /function confirmEmisionDespacho\(id_gde, gde\) \{\s*inicializarDatosGde\(\);\s*olvidarDespachoEnCurso\(\);/);
    const control = read('www/js/Services/ControlService.js');
    const anular = control.slice(control.indexOf('function ControlServiceAnular'), control.indexOf('function seleccionarGdeProveedor'));
    assert.match(anular, /DATOS_motivo_anulacion_gde\(id, mensaje, function \(result3\) \{\s*olvidarDespachoEnCurso\(\);/);
});

test('10 a cold start still clears the active process but keeps the dispatch in progress', () => {
    const comunes = read('www/js/Comunes.js');
    const body = comunes.slice(comunes.indexOf('function inicializarVariables'), comunes.indexOf('function manejarIntentosCapturaEvidencias'));
    assert.match(body, /Borrar_dato_local\("id_proceso_activo"\);\s*Borrar_dato_local\("id_unico_proceso_activo"\);\s*Borrar_dato_local\("hora_inicio_proceso"\);/);
    assert.doesNotMatch(body, /despacho_en_curso|olvidarDespachoEnCurso/);
});

test('11 INFORMAR DESPACHO and the login offer the dispatch in progress', () => {
    const principal = read('www/js/Vistas/Principal.js');
    const click = principal.slice(principal.indexOf('async function clickEmisionFaena'), principal.indexOf('function login()'));
    assert.match(click, /if \(isAutomatic\) \{\s*abrirEmisionDespacho\(\);/);
    assert.doesNotMatch(click, /navigate\("\/EmisionDesdeFaena\/0\/-1\/0"\)/);
    assert.match(principal, /controlarTrackingDinamico\(\);\s*advertirSiEquipoNoOptimo\(\)\.then\(ofrecerDespachoEnCursoTrasLogin\);/);
    const index = read('www/index.html');
    const serviceAt = index.indexOf('js/Services/DespachoEnCurso.js');
    assert.ok(serviceAt > 0 && serviceAt < index.indexOf('js/Vistas/Principal.js'));
});

test('12 after login the offer only appears when a draft is really in progress', async () => {
    const db = createDatabase();
    const id = insertDraft(db);
    const { context, calls } = loadService(db, { rut_activo: RUT });
    let opened = 0;
    context.clickEmisionFaena = () => { opened += 1; };
    await context.ofrecerDespachoEnCursoTrasLogin();
    assert.equal(opened, 0);
    context.marcarDespachoEnCurso(id, 'uuid-1');
    await context.ofrecerDespachoEnCursoTrasLogin();
    assert.equal(opened, 1, 'goes through clickEmisionFaena so the GPS and clock checks still run');
    assert.equal(calls.dialogs.length, 0);
});
