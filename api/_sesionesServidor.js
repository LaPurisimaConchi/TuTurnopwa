// api/_sesionesServidor.js
// Siguientes sesiones de un taller de varias sesiones que se reservó solo con la primera
// (la reserva guarda `segundaSesion` con la fecha a partir de la cual se puede reservar la
// siguiente). Con más de dos sesiones, cada sesión que se reserva deja a su vez pendiente
// la siguiente en el mismo campo, hasta completar el taller.
// Lo llama api/codigo-reserva.js:
//   tipo "sesionesPendientes"  lista las sesiones por reservar del usuario
//   tipo "siguienteSesion"     reserva la siguiente sesión de un pedido (sin coste: ya
//                              se pagó con la primera) comprobando el aforo real
import { diasAbiertosPerezosos, escribirConAforo, fallo, motivoDiaCerrado } from "./_reservarServidor.js";
import { conTurnosExtra } from "../src/utils/turnosFecha.js";
import { turnosExtraDesde } from "../src/utils/turnosExtra.js";
import { normalizarConfigEspacio } from "../src/utils/configEspacio.js";
import { hoyMadrid } from "../src/utils/formatoFecha.js";
import { turnoYaEmpezado } from "../src/utils/cambioFecha.js";
import { bloqueoAfectaTurno } from "../src/utils/rangosHora.js";
import { esReservaValida, normalizarMetodo } from "../src/utils/plazasOcupadas.js";
import {
  camposTornoSesion,
  diasEntreSesionesDe,
  fichaDeSesion,
  planTornoDe,
  sesionUsaTorno,
  sesionesDeTaller,
  sumarDias,
} from "../src/utils/sesionesTaller.js";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const PEDIDO = /^\d{4,20}$/;
const TURNO = /^[^./$#[\]]{1,60}$/;
const sinControl = (texto) => [...texto].every((c) => c.charCodeAt(0) >= 32);

// Campos de la primera reserva que no pasan a la nueva sesión
const NO_COPIAR = [
  "uid", "estado", "estadoPago", "reservadaHasta", "creadaEnMs", "incluyeTorno", "tornoSesion", "tornoSesiones", "sobreaforo",
  "codigoReserva", "pagoAdmin", "ventaAdmin", "segundaSesion", "fechaPrimeraSesion", "reprogramada",
  "reprogramadaEn", "fechaOriginal", "turnoOriginal", "ultimaFechaAnterior", "procesado",
  "pagadoEn", "timestamp", "actualizadoEn", "recuperada", "recuperableHasta",
  "correoCancelacionEnviadoEn", "cancelacionEstudio", "canceladaPor", "canceladaEn",
  "motivoCancelacion", "fechasSesiones", "sesionCurso", "sesionesCurso",
];

// Reservas de un usuario (con su ruta) que cumplen `filtro`, recorriendo el árbol de reservas
function buscar(nodo, filtro, ruta = "reservas", halladas = []) {
  if (!nodo || typeof nodo !== "object") return halladas;

  for (const [clave, valor] of Object.entries(nodo)) {
    if (!valor || typeof valor !== "object") continue;
    const rutaHija = `${ruta}/${clave}`;

    if (typeof valor.uid === "string" && valor.orderId !== undefined) {
      if (filtro(valor)) halladas.push({ ruta: rutaHija, reserva: valor });
      continue;
    }
    buscar(valor, filtro, rutaHija, halladas);
  }

  return halladas;
}

const pendiente = (r) =>
  r.segundaSesion && typeof r.segundaSesion === "object" && r.segundaSesion.reservada !== true && esReservaValida(r);

// Fecha a partir de la que se puede reservar la siguiente sesión: se calcula con los días
// que fija la ficha del taller ahora (no con la que se guardó al reservar), así cambiar
// el ajuste vale también para las reservas ya hechas. Sin ficha, la guardada.
function fechaDisponibleDe(r, clase) {
  const guardada = String(r.segundaSesion.fechaDisponible || "");
  if (!clase || !FECHA.test(String(r.fecha || ""))) return guardada;
  const total = Math.max(sesionesDeTaller(clase), 2);
  const hueco = diasEntreSesionesDe(clase, total)[Math.max((Number(r.sesionCurso) || 1) - 1, 0)];
  return hueco ? sumarDias(r.fecha, hueco) : guardada;
}

// La reserva de la sesión anterior es del método torno (aunque esa sesión no lo use)
const esDeTorno = (r) => r.incluyeTorno === true || normalizarMetodo(r) === "torno";

function tornoDeSiguiente(r, clase) {
  if (!esDeTorno(r)) return false;
  const total = Math.max(clase ? sesionesDeTaller(clase) : Number(r.sesionesCurso) || 2, 2);
  return sesionUsaTorno(planTornoDe(r, clase, total), (Number(r.sesionCurso) || 1) + 1);
}

async function clasesDe(db, ids) {
  const mapa = {};
  await Promise.all(
    [...new Set(ids.filter(Boolean))].map(async (id) => {
      const snap = await db.ref(`clases/${id}`).get();
      mapa[id] = snap.exists() ? snap.val() : null;
    })
  );
  return mapa;
}

// --- tipo "sesionesPendientes" --------------------------------------------------

export async function sesionesPendientes(db, uid) {
  const snap = await db.ref("reservas").get();
  const hallazgos = buscar(snap.exists() ? snap.val() : {}, (r) => r.uid === uid && pendiente(r));

  const clases = await clasesDe(db, hallazgos.map(({ reserva: r }) => String(r.claseId || "")));

  return {
    ok: true,
    status: 200,
    hoy: hoyMadrid(),
    sesiones: hallazgos.map(({ reserva: r }) => ({
      orderId: String(r.orderId),
      clase: String(r.clase || ""),
      claseId: String(r.claseId || ""),
      numeroSesion: (Number(r.sesionCurso) || 1) + 1,
      fechaSesionAnterior: String(r.fecha || ""),
      fechaDisponible: fechaDisponibleDe(r, clases[String(r.claseId || "")]),
      plazas: Number(r.plazas || 1),
      // ¿Ocupa torno la sesión que falta? (método torno y, si la ficha lo reparte, esa sesión)
      torno: tornoDeSiguiente(r, clases[String(r.claseId || "")]),
    })),
  };
}

// --- tipo "siguienteSesion" -----------------------------------------------------

export async function reservarSiguienteSesion(db, uid, { orderId, fecha, turno } = {}) {
  orderId = String(orderId || "");
  fecha = String(fecha || "");
  turno = String(turno || "").replaceAll(" a ", "-").trim();

  if (!PEDIDO.test(orderId)) return fallo(400, "Pedido no válido");
  if (!FECHA.test(fecha)) return fallo(400, "Fecha no válida");
  if (!TURNO.test(turno) || !sinControl(turno)) return fallo(400, "Turno no válido");

  const [reservasSnap, bloqueosSnap, espacioSnap, habilitadasSnap, extrasSnap] = await Promise.all([
    db.ref("reservas").get(),
    db.ref("bloqueosFechas").get(),
    db.ref("configuracionEspacio").get(),
    db.ref("fechasHabilitadas").get(),
    db.ref("turnosExtra").get(),
  ]);

  const propias = buscar(
    reservasSnap.exists() ? reservasSnap.val() : {},
    (r) => r.uid === uid && String(r.orderId) === orderId
  );
  const conSiguiente = propias.filter(
    ({ reserva }) => reserva.segundaSesion && typeof reserva.segundaSesion === "object"
  );
  if (!conSiguiente.length) return fallo(404, "No se ha encontrado la reserva.");

  // La sesión de este pedido que tiene la siguiente por reservar
  const primera = conSiguiente.find(({ reserva }) => reserva.segundaSesion.reservada !== true);
  if (!primera) {
    return fallo(409, "No quedan sesiones por reservar en este pedido.", { codigo: "ya_reservada" });
  }

  const origen = primera.reserva;
  if (!esReservaValida(origen)) {
    return fallo(409, "Esta reserva no está confirmada y pagada.", { codigo: "no_valida" });
  }

  const claseOrigen = (await clasesDe(db, [String(origen.claseId || "")]))[String(origen.claseId || "")];
  const disponible = fechaDisponibleDe(origen, claseOrigen);
  // Solo se puede reservar cuando ya ha llegado la fecha de habilitación (como en la
  // pantalla) y en una fecha igual o posterior a ella
  const hoy = hoyMadrid();
  if (FECHA.test(disponible) && (hoy < disponible || fecha < disponible)) {
    return fallo(409, "Todavía no se puede reservar esta sesión.", { codigo: "pronto", fechaDisponible: disponible });
  }
  if (fecha < hoy) return fallo(409, "Esa fecha ya ha pasado", { codigo: "fecha_pasada" });
  if (turnoYaEmpezado(fecha, turno)) {
    return fallo(409, "Ese turno ya ha empezado. Elige otro turno u otro día.", { codigo: "fecha_pasada" });
  }

  const bloqueos = bloqueosSnap.exists() ? bloqueosSnap.val() || {} : {};
  if (bloqueoAfectaTurno(bloqueos[fecha], turno)) {
    return fallo(409, "Ese día no está disponible", { codigo: "bloqueado" });
  }

  // Misma carpeta que la primera sesión (con su método, si lo tiene), en la nueva fecha y turno
  const tramos = primera.ruta.split("/"); // reservas/{taller}/{fecha}/{turno}[/{método}]/{clave}
  const carpeta = ["reservas", tramos[1], fecha, turno, ...(tramos.length > 5 ? [tramos[4]] : [])].join("/");
  const clave = db.ref(carpeta).push().key;

  const claseSnap = await db.ref(`clases/${origen.claseId}`).get();
  const fechasHabilitadas = habilitadasSnap.exists() ? habilitadasSnap.val() || {} : {};
  const turnosExtra = turnosExtraDesde(extrasSnap.val() || {}, hoyMadrid());
  // La ficha con sus turnos extra (los creados desde el panel para fechas concretas)
  const claseTaller = claseSnap.exists() ? conTurnosExtra(claseSnap.val(), turnosExtra[origen.claseId]) : null;
  // Los turnos de esta sesión: si dura distinto que la primera, con su propia hora de fin
  const clase = fichaDeSesion(claseTaller, (Number(origen.sesionCurso) || 1) + 1);

  // El turno tiene que existir ese día y, si pide el mínimo de personas, estar abierto
  // o que esta reserva llegue a él (como al reservar la primera sesión)
  const cerrado = await motivoDiaCerrado({
    clase,
    fecha,
    turno,
    plazas: Number(origen.plazas || 1),
    fechasHabilitadas,
    diasAbiertos: diasAbiertosPerezosos(db, fechasHabilitadas, turnosExtra),
  });
  if (cerrado) return fallo(409, cerrado, { codigo: "dia_cerrado" });
  const totalSesiones = Math.max(clase ? sesionesDeTaller(clase) : 2, 2);
  const numeroSesion = (Number(origen.sesionCurso) || 1) + 1;
  if (numeroSesion > totalSesiones) return fallo(409, "Ya están todas las sesiones reservadas.", { codigo: "ya_reservada" });
  // Torno: el método de la primera y, si el taller lo reparte, el plan que guardó al reservarse
  const camposTorno = camposTornoSesion(planTornoDe(origen, clase, totalSesiones), numeroSesion, esDeTorno(origen));
  const torno = camposTorno.incluyeTorno;

  const datos = { ...origen };
  NO_COPIAR.forEach((campo) => delete datos[campo]);

  const ahora = new Date();
  const timestamp = ahora.toISOString();
  const reserva = {
    ...datos,
    uid,
    fecha,
    turno,
    plazas: Number(origen.plazas || 1),
    precio: 0,
    precioUnitario: 0,
    precioTotal: 0,
    precioEnSesion1: true,
    sesionCurso: numeroSesion,
    sesionesCurso: totalSesiones,
    // Si quedan más sesiones, esta deja pendiente la siguiente
    ...(numeroSesion < totalSesiones
      ? {
          segundaSesion: {
            habilitada: false,
            fechaDisponible: sumarDias(fecha, diasEntreSesionesDe(clase || {}, totalSesiones)[numeroSesion - 1]),
            reservada: false,
            fechaReserva: null,
          },
        }
      : {}),
    estado: "Confirmada",
    estadoPago: "pagado",
    procesado: true,
    ...camposTorno,
    orderId,
    timestamp,
    creadaEnMs: timestamp,
  };

  const config = normalizarConfigEspacio(espacioSnap.exists() ? espacioSnap.val() : null);
  const resultado = await escribirConAforo(
    db,
    [{ fecha, turno, torno, ruta: `${carpeta}/${clave}`, clave, datos: reserva }],
    config,
    ahora.getTime()
  );
  if (!resultado.ok) return resultado;

  // La primera reserva queda con su siguiente sesión marcada como reservada, y la
  // nueva sesión aparece en el perfil
  const listaClave = db.ref(`usuarios/${uid}/listaReservas`).push().key;
  await db.ref().update({
    [`${primera.ruta}/segundaSesion/habilitada`]: true,
    [`${primera.ruta}/segundaSesion/reservada`]: true,
    [`${primera.ruta}/segundaSesion/fechaReserva`]: fecha,
    [`${primera.ruta}/segundaSesion/turnoReserva`]: turno,
    [`usuarios/${uid}/listaReservas/${listaClave}`]: {
      clase: String(reserva.clase || ""),
      claseId: String(reserva.claseId || ""),
      fecha,
      turno,
      metodo: String(reserva.metodo || ""),
      plazas: reserva.plazas,
      precio: 0,
      precioUnitario: 0,
      precioTotal: 0,
      estado: "Confirmada",
      estadoPago: "pagado",
      orderId,
      timestamp,
      actualizadoEn: timestamp,
      desdeTarjeta: !!origen.desdeTarjeta,
      nombreTipoClase: String(origen.nombreTipoClase || ""),
      tipoClase: String(origen.tipoClase || ""),
      sesionCurso: numeroSesion,
      reservaId: clave,
    },
  });

  return { ok: true, status: 200, reservaId: clave, orderId };
}
