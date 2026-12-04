var id_gde_actual;

var gde_actual = null;
let intentosCamionVacio1;
let intentosCamionVacio2;
let intentosMaximos = constantes.cantidadMaximaIntentosCaptura;
let encuentraFotoFueraGeocerca;
let permiteIngresoFotografias;
$$(document).on('page:init', '.page[data-name="camion-vacio"]', async function (e, page) {

    gde_actual = null;
    encuentraFotoFueraGeocerca = false;
    permiteIngresoFotografias = true;
    intentosCamionVacio1 = 0;
    intentosCamionVacio2 = 0;
    id_gde_actual = mainView.router.currentRoute.params.idgde;
    app.dialog.progress("Cargando...")
    const gde = await seleccionarGdeProveedor(id_gde_actual);
    gde_actual = gde;
    let datos = await generarDataTrazabilidad(
        TipoAccionTypes.INGRESO_CAMION_VACIO,
        Obtener_dato_local('user_activo'),
        {
            rol: gde_actual?.GDE_COD_ORIGEN ?? null,
            destino: gde_actual?.GDE_COD_DESTINO ?? null,
            despacho: gde_actual,
            id_unico_movil_gde: gde_actual?.ID_UNICO_MOVIL ?? null
        }

    );


    await obtenerUbicacionEInsertarLog(
        Obtener_dato_local('user_activo'),
        datos
    );

    const parametro = await Datos_seleccionarParametroGeneralAsync(constantes.empresaPredeterminada, constantes.parametroIntentosMaximoCamionPadron);
    intentosMaximos = parametro && !isNaN(parseInt(parametro.PAG_VALOR)) ? parseInt(parametro.PAG_VALOR) : constantes.cantidadMaximaIntentosCaptura;

    app.dialog.close();
    DATOS_seleccionar_evidencia_guia(id_gde_actual, constantes.tipoEvidencia.camionVacio1, function (datos_evidencia) {
        if (datos_evidencia != "-1") {
            intentosCamionVacio1 = datos_evidencia[0].CANTIDAD_INTENTOS;
            const resss = manejarIntentosCapturaEvidencias(intentosCamionVacio1, intentosMaximos);
            intentosCamionVacio1 = resss.intentosActualizados;
            permiteIngresoFotografias = !resss.debeAnular ? true : false;

            $$("#imagen_camion_vacio").attr("src", datos_evidencia[0].ARCHIVO);



        }
        DATOS_seleccionar_evidencia_guia(id_gde_actual, constantes.tipoEvidencia.camionVacio2, function (datos_evidencia_2) {

            if (datos_evidencia_2 != "-1") {

                intentosCamionVacio2 = datos_evidencia_2[0].CANTIDAD_INTENTOS;
                const resss = manejarIntentosCapturaEvidencias(intentosCamionVacio2, intentosMaximos);
                intentosCamionVacio2 = resss.intentosActualizados;

                permiteIngresoFotografias = !resss.debeAnular ? true : false;
                $$("#imagen_camion_vacio_2").attr("src", datos_evidencia_2[0].ARCHIVO);
            }

        });
    });


    $$("#btn_puntos").click(async function () {
        if (encuentraFotoFueraGeocerca || !permiteIngresoFotografias) {
            app.dialog.alert("Existen fotografías que se encuentran fuera de la geocerca. Favor corregir e intentar nuevamente.", "GFE");
            return false;
        } else {
            const estadoGPS = await verificarEstadoGPS();
            if (!estadoGPS) {
                app.dialog.alert(`Se ha detectado que el GPS se encuentra apagado. Favor habilítelo.`, "GFE");
            } else {

                DATOS_seleccionar_evidencia_guia(id_gde_actual, constantes.tipoEvidencia.camionVacio1, function (datos_evidencia) {
                    DATOS_seleccionar_evidencia_guia(id_gde_actual, constantes.tipoEvidencia.camionVacio2, async function (datos_evidencia_2) {
                        if (datos_evidencia != "-1" && datos_evidencia_2 != "-1") {

                            if (gde_actual.GDE_CAPTURA_FOTO_CAMION_VACIO == 0) {
                                const resultado = await DATOS_cambiaEstadoCamionVacio(id_gde_actual, 1);
                            }
                            if (configuracionGeocercas.habilitado && configuracionGeocercas.habilitadoPorAccion.avanzaHaciaPuntosGde) {
                                app.dialog.preloader("Guardando...")
                                validarGeocerca(gde_actual.GDE_COD_ORIGEN).then((resultadoGeocerca) => {

                                    let resultadoValidacion = resultadoGeocerca.validacion;
                                    validarCierreControl(resultadoValidacion, id_gde_actual, constantes.tipoPunto.inicial).then(async (resultado) => {


                                        let intentos = 0;
                                        let resultadoUbicacionSimulada = await detectarUbicacionSimulada();


                                        do {

                                            if (resultadoUbicacionSimulada.esUbicacionSimulada) {
                                                if (intentos === 0) {
                                                    // Solo registramos trazabilidad en el primer intento
                                                    let datos = await generarDataTrazabilidad(
                                                        TipoAccionTypes.UTILIZA_UBICACION_SIMULADA,
                                                        Obtener_dato_local('user_activo'),
                                                        {
                                                            rol: gde_actual?.GDE_COD_ORIGEN ?? null,
                                                            destino: gde_actual?.GDE_COD_DESTINO ?? null,
                                                            despacho: gde_actual,
                                                            id_unico_movil_gde: gde_actual?.ID_UNICO_MOVIL ?? null,
                                                            resultadoUbicacionSimulada: resultadoUbicacionSimulada
                                                        }
                                                    );

                                                    await obtenerUbicacionEInsertarLog(
                                                        Obtener_dato_local('user_activo'),
                                                        datos
                                                    );
                                                }

                                                // Cerramos cualquier diálogo previo para evitar errores
                                                try {
                                                    app.dialog.close();
                                                } catch (e) {
                                                    console.warn("No había diálogos abiertos.");
                                                }

                                                // Mostramos el cuadro de diálogo y esperamos hasta que el usuario presione "Confirmar"
                                                await new Promise((resolve) => {
                                                    app.dialog.alert(
                                                        'Se detectó ubicación adulterada... Debe utilizar la ubicación real para poder continuar.',
                                                        "GFE Proveedores",
                                                        async function () {
                                                            app.dialog.progress("Cargando..."); // Mostrar progreso mientras se verifica la nueva ubicación
                                                            setTimeout(async () => {
                                                                resultadoUbicacionSimulada = await detectarUbicacionSimulada();
                                                                //app.dialog.close(); // Cerramos el progreso después de validar
                                                                resolve(); // Salimos del Promise y el ciclo continúa si sigue siendo Fake GPS
                                                            }, 1500); // Pequeña espera para evitar consultas instantáneas
                                                        }
                                                    );
                                                });

                                                intentos++; // Contamos los intentos
                                            }

                                        } while (resultadoUbicacionSimulada.esUbicacionSimulada); // Solo salimos cuando la ubicación es real

                                        // 🔹 Aquí el flujo principal continúa una vez que la ubicación es válida

                                        //si debe cerrar control
                                        if (resultado.cierra) {
                                            ControlServiceAnular(id_gde_actual, resultadoGeocerca.latitud, resultadoGeocerca.longitud, "", `${constantes.mensajeGeocercaNoValida} (ACCIÓN IR A PUNTOS GDE)`).then((anula) => {
                                                (async () => {
                                                    let datos = await generarDataTrazabilidad(
                                                        TipoAccionTypes.GEOCERCA_INVALIDA,
                                                        Obtener_dato_local('user_activo'),
                                                        {
                                                            rol: gde_actual?.GDE_COD_ORIGEN ?? null,
                                                            destino: gde_actual?.GDE_COD_DESTINO ?? null,
                                                            despacho: gde_actual,
                                                            id_unico_movil_gde: gde_actual?.ID_UNICO_MOVIL ?? null
                                                        }
                                                    );

                                                    await obtenerUbicacionEInsertarLog(
                                                        Obtener_dato_local('user_activo'),
                                                        datos
                                                    );
                                                    app.dialog.close();
                                                    app.dialog.alert(resultado.mensaje, "GFE", function () {
                                                        mainView.router.navigate("/");
                                                    });

                                                })();
                                            });
                                        }
                                        else {
                                            if (resultado.advertencia) {
                                                (async () => {
                                                    let datos = await generarDataTrazabilidad(
                                                        TipoAccionTypes.GEOCERCA_ADVERTENCIA,
                                                        Obtener_dato_local('user_activo'),
                                                        {
                                                            rol: gde_actual?.GDE_COD_ORIGEN ?? null,
                                                            destino: gde_actual?.GDE_COD_DESTINO ?? null,
                                                            despacho: gde_actual,
                                                            id_unico_movil_gde: gde_actual?.ID_UNICO_MOVIL ?? null
                                                        }
                                                    );

                                                    await obtenerUbicacionEInsertarLog(
                                                        Obtener_dato_local('user_activo'),
                                                        datos
                                                    );
                                                    app.dialog.close();
                                                    app.dialog.alert(resultado.mensaje, "GFE", function () {
                                                        mainView.router.navigate('/PuntosGDE/' + 0 + '/' + id_gde_actual + '/' + 0);
                                                    });

                                                })();
                                            } else {
                                                app.dialog.close();
                                                mainView.router.navigate('/PuntosGDE/' + 0 + '/' + id_gde_actual + '/' + 0);
                                            }
                                        }

                                    });


                                }).catch((e) => {
                                    app.dialog.close();
                                    app.dialog.alert(e, "GFE");
                                    reject(e);
                                });


                            } else {
                                mainView.router.navigate('/PuntosGDE/' + 0 + '/' + id_gde_actual + '/' + 0);
                            }

                        } else {
                            app.dialog.alert("Antes de continuar. Debe capturar las imágenes del camión vacio", "Evidencia", function () {
                                return false;
                            });
                        }

                    });


                });

            }

        }



    });
});




async function capturar_evidencia_camion_vacio(tipo_evidencia) {

    if (permiteIngresoFotografias === false) {

        app.dialog.alert(`No puede capturar mas evidencias debido a que el despacho ha sido anulado.`, "GFE");

    } else {

        const estadoGPS = await verificarEstadoGPS();
        if (!estadoGPS) {
            app.dialog.alert(`Se ha detectado que el GPS se encuentra apagado. Favor habilítelo.`, "GFE");
        } else {

            if (gde_actual.GDE_CAPTURA_FOTO_CAMION_VACIO == 0) {


                if (tipo_evidencia == constantes.tipoEvidencia.camionVacio1) {
                    capturePhotoWithFile(id_gde_actual, tipo_evidencia);
                }
                if (tipo_evidencia == constantes.tipoEvidencia.camionVacio2) {
                    capturePhotoWithFile(id_gde_actual, tipo_evidencia);
                }
            }
            else {
                app.dialog.alert("Ya ha capturado las evidencias necesarias para el camión vacio", "GFE", function () {
                    return false;
                });
            }

        }
    }



}




async function cargar_evidencia_camion_vacio(evidencia, tipo) {
    try {
        await cargar_evidencia_camion_vacio_interno(evidencia, tipo);
    } catch (error) {
        manejarErrorProcesoEvidencia("EVIDENCIA_CAMION_VACIO", error);
    }
}

async function cargar_evidencia_camion_vacio_interno(evidencia, tipo) {

    app.dialog.preloader("Cargando...");
    const accion = tipo == constantes.tipoEvidencia.camionVacio1 ? TipoAccionTypes.CAPTURA_EVIDENCIA_CAMION_VACIO1 : TipoAccionTypes.CAPTURA_EVIDENCIA_CAMION_VACIO2;
    let datos = await generarDataTrazabilidad(
        accion,
        Obtener_dato_local('user_activo'),
        {
            rol: gde_actual?.GDE_COD_ORIGEN ?? null,
            destino: gde_actual?.GDE_COD_DESTINO ?? null,
            despacho: gde_actual,
            id_unico_movil_gde: gde_actual?.ID_UNICO_MOVIL ?? null
        }
    );


    await obtenerUbicacionEInsertarLog(
        Obtener_dato_local('user_activo'),
        datos
    );

    if (tipo === constantes.tipoEvidencia.camionVacio1) {
        $$("#imagen_camion_vacio").attr("src", evidencia.ARCHIVO);
    }
    if (tipo === constantes.tipoEvidencia.camionVacio2) {
        $$("#imagen_camion_vacio_2").attr("src", evidencia.ARCHIVO);
    }


    if ((configuracionGeocercas.habilitado && configuracionGeocercas.habilitadoPorAccion.camionVacio1 && tipo == 1)
        || (configuracionGeocercas.habilitado && configuracionGeocercas.habilitadoPorAccion.camionVacion2 && tipo == 3)) {

        encuentraFotoFueraGeocerca = false;
        validarGeocerca(gde_actual.GDE_COD_ORIGEN).then((resultado) => {
            let resultadoValidacion = resultado.validacion;
            return validarCierreControl(resultadoValidacion, id_gde_actual, constantes.tipoPunto.inicial).then(async (resultado) => {

                let intentos = 0;
                let resultadoUbicacionSimulada = await detectarUbicacionSimulada();


                do {

                    if (resultadoUbicacionSimulada.esUbicacionSimulada) {
                        if (intentos === 0) {
                            // Solo registramos trazabilidad en el primer intento
                            let datos = await generarDataTrazabilidad(
                                TipoAccionTypes.UTILIZA_UBICACION_SIMULADA,
                                Obtener_dato_local('user_activo'),
                                {
                                    rol: gde_actual?.GDE_COD_ORIGEN ?? null,
                                    destino: gde_actual?.GDE_COD_DESTINO ?? null,
                                    despacho: gde_actual,
                                    id_unico_movil_gde: gde_actual?.ID_UNICO_MOVIL ?? null,
                                    resultadoUbicacionSimulada: resultadoUbicacionSimulada
                                }
                            );

                            await obtenerUbicacionEInsertarLog(
                                Obtener_dato_local('user_activo'),
                                datos
                            );
                        }

                        // Cerramos cualquier diálogo previo para evitar errores
                        try {
                            app.dialog.close();
                        } catch (e) {
                            console.warn("No había diálogos abiertos.");
                        }

                        // Mostramos el cuadro de diálogo y esperamos hasta que el usuario presione "Confirmar"
                        await new Promise((resolve) => {
                            app.dialog.alert(
                                'Se detectó ubicación adulterada... Debe utilizar la ubicación real para poder continuar.',
                                "GFE Proveedores",
                                async function () {
                                    app.dialog.progress("Cargando..."); // Mostrar progreso mientras se verifica la nueva ubicación
                                    setTimeout(async () => {
                                        resultadoUbicacionSimulada = await detectarUbicacionSimulada();
                                        //app.dialog.close(); // Cerramos el progreso después de validar
                                        resolve(); // Salimos del Promise y el ciclo continúa si sigue siendo Fake GPS
                                    }, 1500); // Pequeña espera para evitar consultas instantáneas
                                }
                            );
                        });

                        intentos++; // Contamos los intentos
                    }

                } while (resultadoUbicacionSimulada.esUbicacionSimulada); // Solo salimos cuando la ubicación es real

                // 🔹 Aquí el flujo principal continúa una vez que la ubicación es válida

                //si debe cerrar control
                if (resultado.cierra) {
                    let debeAnular = false;
                    encuentraFotoFueraGeocerca = true;
                    // Manejar intentos por tipo
                    if (tipo === constantes.tipoEvidencia.camionVacio1) {
                        intentosCamionVacio1++;
                        const resss = manejarIntentosCapturaEvidencias(intentosCamionVacio1, intentosMaximos);

                        debeAnular = resss.debeAnular;
                    } else if (tipo === constantes.tipoEvidencia.camionVacio2) {
                        intentosCamionVacio2++;
                        const resss = manejarIntentosCapturaEvidencias(intentosCamionVacio2, intentosMaximos);

                        debeAnular = resss.debeAnular;
                    }

                    await DATOS_ActualizarIntentosEvidencia(evidencia.ID_UNICO_MOVIL, tipo === constantes.tipoEvidencia.camionVacio1 ? intentosCamionVacio1 : intentosCamionVacio2);
                    if (debeAnular) {

                        permiteIngresoFotografias = false;
                        app.dialog.close();
                        ControlServiceAnular(id_gde_actual, resultado.latitud, resultado.longitud, "", `${constantes.mensajeGeocercaNoValida} (CAPTURA EVIDENCIA CAMIÓN VACIO)`).then((anula) => {
                            if (anula) {
                                (async () => {
                                    let datos = await generarDataTrazabilidad(
                                        TipoAccionTypes.GEOCERCA_INVALIDA,
                                        Obtener_dato_local('user_activo'),
                                        {
                                            rol: gde_actual?.GDE_COD_ORIGEN ?? null,
                                            destino: gde_actual?.GDE_COD_DESTINO ?? null,
                                            despacho: gde_actual,
                                            id_unico_movil_gde: gde_actual?.ID_UNICO_MOVIL ?? null
                                        }
                                    );

                                    await obtenerUbicacionEInsertarLog(
                                        Obtener_dato_local('user_activo'),
                                        datos
                                    );
                                    app.dialog.close();
                                    app.dialog.alert(resultado.mensaje, "GFE", function () {
                                        mainView.router.navigate("/");
                                    });

                                })();
                            }

                        });
                    } else {
                        const mensajeMostrado = tipo === constantes.tipoEvidencia.camionVacio1 ? "Camión vacio 1: sacar foto nuevamente porque se encuentra fuera de Geocerca." : "Camión vacio 2: sacar foto nuevamente porque se encuentra fuera de Geocerca.";
                        let datos = await generarDataTrazabilidad(
                            TipoAccionTypes.ADVERTENCIA_GEOCERCA_CAPTURA_EVIDENCIA,
                            Obtener_dato_local('user_activo'),
                            {
                                rol: gde_actual?.GDE_COD_ORIGEN ?? null,
                                destino: gde_actual?.GDE_COD_DESTINO ?? null,
                                despacho: gde_actual,
                                id_unico_movil_gde: gde_actual?.ID_UNICO_MOVIL ?? null,
                                mensajeMostrado: mensajeMostrado,
                                intentos: {
                                    camionVacio1: intentosCamionVacio1,
                                    camionVacio2: intentosCamionVacio2
                                }
                            }
                        );

                        await obtenerUbicacionEInsertarLog(
                            Obtener_dato_local('user_activo'),
                            datos
                        );
                        app.dialog.close();
                        app.dialog.alert(mensajeMostrado, "GFE");

                    }


                }
                else {
                    if (resultado.advertencia) {
                        (async () => {
                            let datos = await generarDataTrazabilidad(
                                TipoAccionTypes.GEOCERCA_ADVERTENCIA,
                                Obtener_dato_local('user_activo'),
                                {
                                    rol: gde_actual?.GDE_COD_ORIGEN ?? null,
                                    destino: gde_actual?.GDE_COD_DESTINO ?? null,
                                    despacho: gde_actual,
                                    id_unico_movil_gde: gde_actual?.ID_UNICO_MOVIL ?? null
                                }
                            );

                            await obtenerUbicacionEInsertarLog(
                                Obtener_dato_local('user_activo'),
                                datos
                            );
                            app.dialog.close();
                            app.dialog.alert(resultado.mensaje, "GFE");

                        })();
                    } else {
                        app.dialog.close();
                    }
                }

            });


        }).catch((e) => {
            manejarRechazoEvidencia("EVIDENCIA_CAMION_VACIO", e);
        });

    } else {
        app.dialog.close();
    }




}


function volver_emision() {

    mainView.router.navigate('/EmisionDesdeFaena/' + 0 + '/' + id_gde_actual + '/' + 0);

}