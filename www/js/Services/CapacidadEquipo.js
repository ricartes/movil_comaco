/**
 * Warns when the phone does not meet the recommended hardware.
 *
 * On low-memory phones Android kills the app while the camera is open, so the
 * user is told once a day (after login) that the device is not optimal.
 * Criteria: less than 4 GB of RAM, flagged by Android as a low-RAM device, or
 * Android older than 10. Missing data never counts against the device.
 */
var EQUIPO_AVISO_KEY = "equipo_no_optimo_aviso";
// ActivityManager.MemoryInfo.totalMem reports less than the nominal size (the
// kernel and firmware reserve part of it: a 4 GB moto g35 reports 3383 MB).
// A 3 GB phone always reports under 3072 MB and a 4 GB one above it.
var EQUIPO_RAM_MINIMA_MB = 3072;
var EQUIPO_SDK_MINIMO = 29; // Android 10

function evaluarCapacidadEquipo(device) {
    var motivos = [];
    var d = device || {};
    if (typeof d.totalMemMb === "number" && d.totalMemMb < EQUIPO_RAM_MINIMA_MB) {
        motivos.push("RAM_INSUFICIENTE");
    }
    if (d.lowRamDevice === true) {
        motivos.push("GAMA_BAJA_ANDROID");
    }
    if (typeof d.sdkInt === "number" && d.sdkInt < EQUIPO_SDK_MINIMO) {
        motivos.push("ANDROID_ANTIGUO");
    }
    return { optimo: motivos.length === 0, motivos: motivos };
}

function unirConY(partes) {
    if (partes.length <= 1) {
        return partes.join("");
    }
    return partes.slice(0, -1).join(", ") + " y " + partes[partes.length - 1];
}

function textoAdvertenciaEquipo(device, motivos) {
    var d = device || {};
    var partes = [];
    if (motivos.indexOf("RAM_INSUFICIENTE") >= 0) {
        partes.push("tiene " + Math.ceil(d.totalMemMb / 1024) + " GB de RAM");
    }
    if (motivos.indexOf("GAMA_BAJA_ANDROID") >= 0) {
        partes.push("Android lo clasifica como equipo de gama baja");
    }
    if (motivos.indexOf("ANDROID_ANTIGUO") >= 0) {
        partes.push("usa Android " + (d.androidRelease || d.sdkInt));
    }
    return "Este equipo (" + (d.model || "sin modelo") + ") no es óptimo para la aplicación: "
        + unirConY(partes) + ". El sistema podría cerrar la aplicación al usar la cámara. "
        + "Se recomienda un equipo con al menos 4 GB de RAM y Android 10 o superior.";
}

function fechaHoyEquipo() {
    var d = new Date();
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
}

/**
 * Shows the warning at most once a day. Resolves when the dialog is closed,
 * or right away when nothing is shown; it never rejects.
 */
async function advertirSiEquipoNoOptimo() {
    try {
        if (typeof ComacoTracking === "undefined" || typeof ComacoTracking.obtenerDiagnosticoPolitica !== "function") {
            return;
        }
        var diagnostico = await ComacoTracking.obtenerDiagnosticoPolitica("capacidad_equipo");
        var device = diagnostico && diagnostico.device;
        var evaluacion = evaluarCapacidadEquipo(device);
        var hoy = fechaHoyEquipo();
        if (evaluacion.optimo || Obtener_dato_local(EQUIPO_AVISO_KEY) === hoy) {
            return;
        }
        Guardar_dato_local(EQUIPO_AVISO_KEY, hoy);
        await new Promise(function (resolve) {
            app.dialog.alert(textoAdvertenciaEquipo(device, evaluacion.motivos), "GFE", resolve);
        });
    } catch (e) {
        console.warn("[EQUIPO] No se pudo evaluar la capacidad del equipo:", e);
    }
}
