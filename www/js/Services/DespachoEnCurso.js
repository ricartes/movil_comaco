/**
 * Dispatch in progress (local GDE draft) that the user can resume.
 *
 * Android may kill or recreate the app while the camera is open or memory is
 * low. inicializarVariables() clears the active-process keys on every cold
 * start, so without this record the user had to start a new dispatch and the
 * half-done draft was abandoned. This key survives cold starts on purpose and
 * is cleared only when the dispatch is informed, annulled or deliberately left.
 */
var DESPACHO_EN_CURSO_KEY = "despacho_en_curso";
var ESTADO_GDE_BORRADOR = "B";
var RUTA_NUEVO_DESPACHO = "/EmisionDesdeFaena/0/-1/0";

function marcarDespachoEnCurso(idGde, idUnicoMovil) {
    if (idGde === undefined || idGde === null || String(idGde) === "-1") {
        return;
    }
    Guardar_dato_local(DESPACHO_EN_CURSO_KEY, JSON.stringify({
        id_gde: String(idGde),
        id_unico_movil: idUnicoMovil || null,
        rut: Obtener_dato_local("rut_activo") || null
    }));
}

function olvidarDespachoEnCurso() {
    Borrar_dato_local(DESPACHO_EN_CURSO_KEY);
}

function leerDespachoEnCurso() {
    var raw = Obtener_dato_local(DESPACHO_EN_CURSO_KEY);
    if (!raw) {
        return null;
    }
    try {
        var registro = JSON.parse(raw);
        return registro && registro.id_gde ? registro : null;
    } catch (e) {
        return null;
    }
}

/**
 * Route of the first step the draft has not completed yet, deduced from the
 * same data each step's "continue" guard checks.
 */
function resolverRutaPasoDespacho(idGde, gde, tiposEvidencia) {
    var tipos = constantes.tipoEvidencia;
    var tiene = function (tipo) {
        return tiposEvidencia.some(function (t) { return Number(t) === tipo; });
    };
    if (tiene(tipos.padronVehiculo)) {
        return "/EvidenciaGuia/0/" + idGde + "/0";
    }
    if (tiene(tipos.camionCargado1) && tiene(tipos.camionCargado2)) {
        return "/PadronVehiculo/0/" + idGde + "/0";
    }
    if (gde.GDE_HORA_PUNTO_FINAL) {
        return "/CamionCargado/0/" + idGde + "/0";
    }
    if (Number(gde.GDE_CAPTURA_FOTO_CAMION_VACIO) === 1) {
        return "/PuntosGDE/0/" + idGde + "/0";
    }
    return "/CamionVacio/0/" + idGde + "/2";
}

function DATOS_seleccionar_despacho_en_curso(idGde) {
    return new Promise(function (resolve, reject) {
        var db = window.sqlitePlugin.openDatabase({ name: "bd.db", location: 'default', androidDatabaseImplementation: 2 });
        var resultado = null;
        db.transaction(function (tr) {
            tr.executeSql(
                "SELECT GDE_COD_DESPACHADOR, GDE_ESTADO_MOVIL, ID_UNICO_MOVIL, GDE_PATENTE_CAMION, GDE_HORA_PUNTO_INICIO, GDE_HORA_PUNTO_FINAL, GDE_CAPTURA_FOTO_CAMION_VACIO FROM GDE WHERE rowid=?",
                [idGde],
                function (tr, rs) {
                    if (rs.rows.length === 0) {
                        return;
                    }
                    var gde = rs.rows.item(0);
                    tr.executeSql(
                        "SELECT DISTINCT TIPO_EVIDENCIA FROM GDE_EVIDENCIA WHERE ID_GDE=?",
                        [idGde],
                        function (tr2, rsEvidencias) {
                            var tipos = [];
                            for (var i = 0; i < rsEvidencias.rows.length; i++) {
                                tipos.push(rsEvidencias.rows.item(i).TIPO_EVIDENCIA);
                            }
                            resultado = { gde: gde, tipos: tipos };
                        });
                });
        }, reject, function () {
            resolve(resultado);
        });
    });
}

/**
 * The remembered draft when it still belongs to the current user and is still
 * a draft; otherwise null. A record that can never be resumed is forgotten.
 */
async function obtenerDespachoEnCursoValido() {
    var registro = leerDespachoEnCurso();
    if (!registro) {
        olvidarDespachoEnCurso();
        return null;
    }
    if (registro.rut !== (Obtener_dato_local("rut_activo") || null)) {
        return null;
    }
    var datos = await DATOS_seleccionar_despacho_en_curso(registro.id_gde);
    var vigente = datos
        && datos.gde.GDE_ESTADO_MOVIL === ESTADO_GDE_BORRADOR
        && (!registro.id_unico_movil || datos.gde.ID_UNICO_MOVIL === registro.id_unico_movil);
    if (!vigente) {
        olvidarDespachoEnCurso();
        return null;
    }
    return {
        id_gde: registro.id_gde,
        gde: datos.gde,
        ruta: resolverRutaPasoDespacho(registro.id_gde, datos.gde, datos.tipos)
    };
}

function restaurarProcesoActivo(despacho) {
    Guardar_dato_local("id_proceso_activo", despacho.id_gde);
    Guardar_dato_local("id_unico_proceso_activo", despacho.gde.ID_UNICO_MOVIL);
    Guardar_dato_local("hora_inicio_proceso", Date.now());
}

function textoDespachoEnCurso(gde) {
    var detalle = "camión " + (gde.GDE_PATENTE_CAMION || "sin patente");
    if (gde.GDE_HORA_PUNTO_INICIO) {
        detalle += ", iniciado " + String(gde.GDE_HORA_PUNTO_INICIO).slice(0, 16);
    }
    return "Tiene un despacho en curso sin informar (" + detalle + "). ¿Desea continuarlo donde quedó?";
}

async function buscarDespachoEnCursoSinFallar() {
    try {
        return await obtenerDespachoEnCursoValido();
    } catch (e) {
        console.error("[DESPACHO] No se pudo revisar el despacho en curso:", e);
        return null;
    }
}

/**
 * Entry point of INFORMAR DESPACHO: offers the draft in progress, if any,
 * before starting a new dispatch.
 */
async function abrirEmisionDespacho() {
    var despacho = await buscarDespachoEnCursoSinFallar();
    if (!despacho) {
        mainView.router.navigate(RUTA_NUEVO_DESPACHO);
        return;
    }
    app.dialog.create({
        title: "GFE",
        text: textoDespachoEnCurso(despacho.gde),
        buttons: [
            {
                text: "Nuevo",
                onClick: function () {
                    olvidarDespachoEnCurso();
                    mainView.router.navigate(RUTA_NUEVO_DESPACHO);
                }
            },
            {
                text: "Continuar",
                bold: true,
                onClick: function () {
                    restaurarProcesoActivo(despacho);
                    mainView.router.navigate(despacho.ruta);
                }
            }
        ]
    }).open();
}

/**
 * After login (typically after Android recreated the app) the user is taken
 * straight to the offer, through clickEmisionFaena so the GPS and automatic
 * date/time checks still run.
 */
async function ofrecerDespachoEnCursoTrasLogin() {
    var despacho = await buscarDespachoEnCursoSinFallar();
    if (despacho) {
        clickEmisionFaena();
    }
}
