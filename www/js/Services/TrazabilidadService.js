// Upper bound for each step of the trace (location and local insert). The trace is an audit
// log: it must never keep the driver waiting on "Cargando..." (Crashlytics, 2026-12).
var TRAZABILIDAD_LIMITE_MS = 15000;

function reportarErrorNoFatal(codigo, error) {
    console.warn("[" + codigo + "]", error);
    try {
        if (window.COMACO_OBS && typeof window.COMACO_OBS.recordError === "function") {
            window.COMACO_OBS.recordError(codigo, error instanceof Error ? error : new Error(String(error)));
        }
    } catch (e) {
        // Reporting must never break the caller.
    }
}

function esperarConLimite(promesa, limiteMs, codigo) {
    return new Promise(function (resolve, reject) {
        var temporizador = setTimeout(function () {
            reject(new Error(codigo + ": sin respuesta en " + limiteMs + " ms"));
        }, limiteMs);
        Promise.resolve(promesa).then(function (valor) {
            clearTimeout(temporizador);
            resolve(valor);
        }, function (error) {
            clearTimeout(temporizador);
            reject(error);
        });
    });
}

// Gets the location and inserts the user trace. It always resolves with `datos`
// (`ubicacionObtenida` and `registroGuardado` tell what happened) and never waits forever:
// 83 of its 84 callers await it without a catch while a progress dialog is open.
async function obtenerUbicacionEInsertarLog(userUsuario, datos, location = null) {
    let ubicacionObtenida = false;
    try {
        if (!location || esUbicacionAntigua(location.time)) {
            const position = await esperarConLimite(new Promise((positionResolve, positionReject) => {
                navigator.geolocation.getCurrentPosition(
                    positionResolve,
                    positionReject,
                    {
                        enableHighAccuracy: true,
                        timeout: 10000,
                        maximumAge: 0
                    }
                );
            }), TRAZABILIDAD_LIMITE_MS, "TRAZABILIDAD_UBICACION");

            datos.latitud = position.coords.latitude;
            datos.longitud = position.coords.longitude;
            datos.timestamp = position.timestamp;
        } else {
            // Use the last known location
            datos.latitud = location.latitude;
            datos.longitud = location.longitude;
            datos.timestamp = location.time;
            datos.provider = location.provider;
        }
        ubicacionObtenida = true;
    } catch (error) {
        console.error('Error al obtener la ubicación:', error && error.message ? error.message : error);
    }

    datos.ubicacionObtenida = ubicacionObtenida;
    try {
        // The trace is inserted even when no location was obtained
        await esperarConLimite(insertLogUsuario(userUsuario, datos), TRAZABILIDAD_LIMITE_MS, "TRAZABILIDAD_INSERCION");
        datos.registroGuardado = true;
    } catch (error) {
        datos.registroGuardado = false;
        reportarErrorNoFatal("TRAZABILIDAD_INSERCION", error);
    }
    return datos;
}



async function generarDataTrazabilidad(accionParametro, userParametro, metadata = {}) {

    let user_agent = {
        device: typeof device !== "undefined" ? device : null,
        versionApp: Obtener_dato_local("version_app")
    }
    const datos = {
        accion: accionParametro,
        usu_usuario_sistema: String(userParametro || "").toLowerCase().trim(),
        versionApp: Obtener_dato_local("version_app"),
        user_agent: user_agent,
        ip_address: null,
        ubicacionObtenida: false,
        latitud: null,
        longitud: null,
        timestamp: null,
        metadata: metadata,
        fechaHora: moment().format('YYYY-MM-DD HH:mm:ss.SSS')
    };
    return datos;
}



async function getPublicIPAddress() {
    const url = "https://api.ipify.org?format=json";
    try {
        const response = await axios.get(url);
        const data = response.data;
        const publicIP = data.ip;
        return publicIP;
    } catch (error) {
        throw new Error(error.message);
    }
}



async function listarTrazabilidad() {
    let respuesta = new ResponseDTO();
    return new Promise((resolve, reject) => {
        DATOS_ListarTrazabilidad().then((listaTrazabilidad) => {
            respuesta.data = {
                listaTrazabilidad: listaTrazabilidad
            };
            respuesta.status = true;
            resolve(respuesta);
        }).catch((error) => {
            reject(error);
        });
    });
}



function enviarTrazabilidad(trazabilidad) {
    let respuesta = new ResponseDTO();
    return new Promise(async (resolve, reject) => {

        enviarTrazabilidadWebService(trazabilidad).then(async (response) => {
            if (response.STATUS) {
                await Datos_eliminarLogUsuario(trazabilidad.ID);
                respuesta.data = trazabilidad;
                respuesta.status = true;
                resolve(respuesta);

            } else {
                respuesta.error = error.ERROR_MSJ;
                resolve(respuesta);
            }
        }).catch((error) => {
            respuesta.error = error.message;
            resolve(respuesta);
        });
    });

}


function enviarListadoTrazabilidad(listaTrazabilidad) {
    let respuesta = new ResponseDTO();
    return new Promise((resolve, reject) => {

        if (listaTrazabilidad.length > 0) {
            if (checkConnection() != "No network connection") {

                comprueba_conexion("0", async function (result_conexion) {
                    if (result_conexion == 1) {

                        let ip = null;
                        try {
                            ip = await getPublicIPAddress();
                        } catch (ex) {
                            console.error("Error al obtener la dirección IP pública:", ex);
                            ip = null; // No es estrictamente necesario porque ya es null, pero es explícito
                        }



                        //al validar conexion, se procede a enviar datos
                        let resumen = {
                            enviados: 0,
                            errores: 0,
                        };
                        Promise.all(
                            //itera por cada inventario
                            listaTrazabilidad.map((e) => {
                                let datos = JSON.parse(e.DATOS);
                                // Modificar el objeto
                                datos.ip_address = ip;

                                // Codificar nuevamente el objeto a JSON string
                                e.DATOS = JSON.stringify(datos);
                                // Llamar a enviarTrazabilidad y devolver el Promise
                                return enviarTrazabilidad(e);
                            })
                        )
                            .then((responses) => {
                                responses.forEach((r) => {
                                    if (r.status) {
                                        resumen.enviados++;
                                    } else {
                                        resumen.errores++;
                                    }
                                });
                                respuesta.data = resumen;
                                respuesta.status = true;
                                resolve(respuesta);
                            })
                            .catch((err) => {
                                reject(err);
                            });


                    } else {
                        reject("No se puede establecer conexión con el servidor");
                    }
                });
            } else {
                reject("No hay conexión a internet");
            }
        } else {
            respuesta.data = listaTrazabilidad;
            respuesta.status = true;
            resolve(respuesta);
        }


    });

}

