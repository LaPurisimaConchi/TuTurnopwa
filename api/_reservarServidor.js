// api/_reservarServidor.js
// Crea reservas pendientes comprobando el aforo real en el servidor (no cuenta
// como función de Vercel: empieza por _). La llama api/codigo-reserva.js con
// tipo "reservar".
//
// Cómo evita pasarse del aforo: escribe las reservas con una marca de llegada
// (creadaEnMs) y una hora límite (reservadaHasta, mientras se paga), y después
// cuenta la franja considerando solo las reservas que llegaron antes o a la vez.
// Si no cabe, las borra y avisa. Dos personas a la vez nunca superan el aforo.
import { clasesPorTipoDeFicha } from "../src/utils/estadoBono.js";
import {
  aforoDeFranja,
  contarFranja,
  ordenDeReserva,
  usaTorno,
} from "../src/utils/aforo.js";
import { normalizarConfigEspacio } from "../src/utils/configEspacio.js";
import { hoyMadrid } from "../src/utils/formatoFecha.js";
import { turnoYaEmpezado } from "../src/utils/cambioFecha.js";
import { bloqueoAfectaTurno } from "../src/utils/rangosHora.js";
import { normalizarMetodo } from "../src/utils/plazasOcupadas.js";
import { calcularDiasAbiertos, puedeAbrirDia } from "../src/utils/diasAbiertos.js";
import { conTurnosExtra, limpiarTurno, turnoAbiertoSinMinimo, turnosDelDia, turnosMinimoDeClase } from "../src/utils/turnosFecha.js";
import { turnosExtraDesde } from "../src/utils/turnosExtra.js";
import { edicionPorId, edicionReservable, esMonografico } from "../src/utils/monografico.js";
import {
  camposTornoSesion,
  diasEntreSesionesDe,
  fichaDeSesion,
  motivoSesionesNoValidas,
  sesionesDeTaller,
  tornoPorSesionDe,
} from "../src/utils/sesionesTaller.js";

const ID = /^[A-Za-z0-9_-]{1,60}$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const PEDIDO = /^\d{4,20}$/;
const TURNO = /^[^./$#[\]]{1,60}$/;
const METODO = /^[\p{L}0-9 _-]{0,40}$/u;
const MAX_FRANJAS = 30;

// Campos que decide el servidor, no el navegador
const RESERVADOS = [
  "uid",
  "estado",
  "estadoPago",
  "reservadaHasta",
  "creadaEnMs",
  "incluyeTorno",
  "tornoSesion",
  "tornoSesiones",
  "sobreaforo",
  "codigoReserva",
  "pagoAdmin",
  "ventaAdmin",
];

export const fallo = (status, error, extra = {}) => ({ ok: false, status, error, codigo: "error", ...extra });

const sinControl = (texto) => [...texto].every((c) => c.charCodeAt(0) >= 32);

// ¿Esta reserva usa torno? Solo si el método elegido es el torno; las sesiones de
// un monográfico traen su propia marca (item.torno).
function reservaUsaTorno(metodo) {
  return normalizarMetodo({ metodo }) === "torno";
}

// Escribe las reservas preparadas y comprueba cada franja con lo que llegó antes o
// a la vez que ellas; si alguna no cabe, las borra todas. `alExito` (rutas → null)
// se aplica solo si todo cabe (por ejemplo, borrar las reservas que se sustituyen).
export async function escribirConAforo(db, preparadas, config, ahoraMs, alExito = null) {
  // 1) Se escriben todas las franjas de golpe
  const escritura = {};
  preparadas.forEach((p) => {
    escritura[p.ruta] = p.datos;
  });
  await db.ref().update(escritura);

  // 2) Se cuenta cada franja con lo que llegó antes o a la vez que esta reserva
  const retirar = async () => {
    const borrado = {};
    preparadas.forEach((p) => {
      borrado[p.ruta] = null;
    });
    await db.ref().update(borrado);
  };

  try {
    const [reservas, grupos, cuposSnap] = await Promise.all([
      db.ref("reservas").get(),
      db.ref("reservasGrupos").get(),
      db.ref("cuposFranja").get(),
    ]);
    const cupos = cuposSnap.exists() ? cuposSnap.val() || {} : {};

    for (const p of preparadas) {
      const aforo = aforoDeFranja(config.aforoTotal, cupos[p.fecha], p.turno);
      const { total, torno } = contarFranja(reservas, grupos, p.fecha, p.turno, {
        hasta: ordenDeReserva(p.datos, p.clave),
        ahoraMs,
      });

      if (total > aforo || (p.torno && torno > config.maxTorno)) {
        await retirar();
        const porTorno = p.torno && torno > config.maxTorno && total <= aforo;
        return fallo(
          409,
          porTorno
            ? "Se acaban de ocupar los últimos tornos de ese turno. Elige otro turno u otro día."
            : "Esa franja se acaba de llenar. Elige otro turno u otro día.",
          {
          codigo: porTorno ? "torno_lleno" : "franja_llena",
          fecha: p.fecha,
          turno: p.turno,
          }
        );
      }
    }

    if (alExito && Object.keys(alExito).length) await db.ref().update(alExito);
  } catch (err) {
    await retirar().catch(() => {});
    throw err;
  }

  return { ok: true };
}

// Mensaje para una reserva o un grupo que no cabe en su franja
export function textoGrupoNoCabe({ libres, plazas, torno, grupo = true }) {
  if (libres <= 0) {
    return torno
      ? "En ese turno ya no quedan tornos libres. Elige otro turno u otro día."
      : "Ese turno ya está completo. Elige otro turno u otro día.";
  }
  const quien = grupo ? `el grupo es de ${plazas} personas` : `la reserva es de ${plazas} ${plazas === 1 ? "plaza" : "plazas"}`;
  const queda = libres === 1 ? "queda" : "quedan";
  return torno
    ? `En ese turno solo ${queda} ${libres} ${libres === 1 ? "torno libre" : "tornos libres"} y ${quien}. Elige otro turno u otro día.`
    : `En ese turno solo ${queda} ${libres} ${libres === 1 ? "plaza libre" : "plazas libres"} y ${quien}. Elige otro turno u otro día.`;
}

// Guarda (o renueva) la plaza de reservas o grupos pendientes justo antes de cobrarlos
// o confirmarlos, igual que escribirConAforo al crearlas: les pone `reservadaHasta` y una
// marca de llegada (`creadaEnMs`) y cuenta cada franja con lo que llegó antes o a la vez
// (aforo del espacio, cupo de la franja y, si usan torno, el tope de torno). Si alguna no
// cabe, deja las marcas como estaban y devuelve el fallo con las plazas que quedan.
// Una plaza que sigue guardada conserva su orden de llegada; una caducada (o una reserva
// que no creó el servidor) se vuelve a guardar desde ahora, así que solo entra si cabe.
// `items`: [{ ruta, datos }] con rutas `reservas/…/{fecha}/{turno}[/{metodo}]/{id}` o
// `reservasGrupos/{id}`.
export async function guardarPlazas(db, items, config, ahoraMs = Date.now()) {
  if (!items.length) return { ok: true };
  const reservadaHasta = new Date(ahoraMs + config.minutosReserva * 60000).toISOString();

  const marcas = items.map(({ ruta, datos = {} }) => {
    const seg = String(ruta).split("/");
    const esGrupo = seg[0] === "reservasGrupos";
    const vigente = Date.parse(datos.reservadaHasta || "") > ahoraMs;
    return {
      ruta,
      clave: seg[seg.length - 1],
      esGrupo,
      // Las reservas cuentan por la carpeta en la que están (aforo.js usa sus claves)
      fecha: esGrupo ? String(datos.fecha || "") : seg[2],
      turno: esGrupo ? String(datos.turno || "") : seg[3],
      plazas: Math.max(1, Number(datos.plazas || 1)),
      torno: usaTorno(datos),
      creadaEnMs: vigente && datos.creadaEnMs ? String(datos.creadaEnMs) : new Date(ahoraMs).toISOString(),
      antes: { creadaEnMs: datos.creadaEnMs ?? null, reservadaHasta: datos.reservadaHasta ?? null },
    };
  });

  const escritura = {};
  marcas.forEach((m) => {
    escritura[`${m.ruta}/creadaEnMs`] = m.creadaEnMs;
    escritura[`${m.ruta}/reservadaHasta`] = reservadaHasta;
  });
  await db.ref().update(escritura);

  const deshacer = () => {
    const vuelta = {};
    marcas.forEach((m) => {
      vuelta[`${m.ruta}/creadaEnMs`] = m.antes.creadaEnMs;
      vuelta[`${m.ruta}/reservadaHasta`] = m.antes.reservadaHasta;
    });
    return db.ref().update(vuelta);
  };

  try {
    const [reservas, grupos, cuposSnap] = await Promise.all([
      db.ref("reservas").get(),
      db.ref("reservasGrupos").get(),
      db.ref("cuposFranja").get(),
    ]);
    const cupos = cuposSnap.exists() ? cuposSnap.val() || {} : {};

    for (const m of marcas) {
      const aforo = aforoDeFranja(config.aforoTotal, cupos[m.fecha], m.turno);
      // Cuenta también esta reserva (ya tiene la plaza guardada)
      const ocupadas = contarFranja(reservas, grupos, m.fecha, m.turno, {
        hasta: ordenDeReserva({ creadaEnMs: m.creadaEnMs }, m.clave),
        ahoraMs,
      });
      const sinSitio = ocupadas.total > aforo;
      const sinTorno = m.torno && ocupadas.torno > config.maxTorno;
      if (!sinSitio && !sinTorno) continue;

      await deshacer();
      const libresTotal = Math.max(aforo - (ocupadas.total - m.plazas), 0);
      const libresTorno = m.torno ? Math.max(config.maxTorno - (ocupadas.torno - m.plazas), 0) : Infinity;
      const libres = Math.min(libresTotal, libresTorno);
      const porTorno = sinTorno && libresTorno <= libresTotal;
      return fallo(409, textoGrupoNoCabe({ libres, plazas: m.plazas, torno: porTorno, grupo: m.esGrupo }), {
        codigo: porTorno ? "torno_lleno" : "franja_llena",
        libres,
        fecha: m.fecha,
        turno: m.turno,
      });
    }
  } catch (err) {
    await deshacer().catch(() => {});
    throw err;
  }

  return { ok: true, reservadaHasta };
}

// La plaza de un grupo pendiente mientras paga (guardarPlazas con su nodo)
export function guardarPlazaGrupo(db, grupoId, grupo, config, ahoraMs = Date.now()) {
  return guardarPlazas(db, [{ ruta: `reservasGrupos/${grupoId}`, datos: grupo }], config, ahoraMs);
}

// Días abiertos (src/utils/diasAbiertos.js), calculados solo si alguien los pide y una vez
export function diasAbiertosPerezosos(db, fechasHabilitadas, turnosExtra = {}) {
  let cache = null;
  return async () => {
    if (!cache) {
      const [reservas, grupos, clases] = await Promise.all([
        db.ref("reservas").get(),
        db.ref("reservasGrupos").get(),
        db.ref("clases").get(),
      ]);
      cache = calcularDiasAbiertos({
        reservas,
        grupos,
        clases: clases.val() || {},
        turnosExtra,
        fechasHabilitadas,
        desde: hoyMadrid(),
      });
    }
    return cache;
  };
}

// Un taller del panel solo da clase los días y turnos de su horario semanal (más los turnos
// extra creados desde el panel para esa fecha: `clase` ya los lleva, ver `conTurnosExtra`). Un turno
// marcado como «requiere el mínimo de personas» solo se reserva si ya está abierto (otra
// reserva con el mínimo en una franja que lo abre, o una franja habilitada desde
// administración) o si esta llega al mínimo de personas del taller. Devuelve el motivo si
// no se puede, o "" si sí. `diasAbiertos` es la función de diasAbiertosPerezosos.
export async function motivoDiaCerrado({ clase, fecha, turno, plazas, fechasHabilitadas, diasAbiertos }) {
  if (!clase || clase.dinamica !== true || esMonografico(clase)) return "";

  const delDia = turnosDelDia(clase, fecha);
  if (!delDia.length) return "Ese día no hay taller.";
  const soloConsulta = delDia.length === 1 && delDia[0].toLowerCase().includes("consultar");
  if (soloConsulta) return "";

  const turnoLimpio = limpiarTurno(turno);
  // Solo valen los turnos de ese día (el navegador manda el turno)
  if (!delDia.includes(turnoLimpio)) return "Ese turno no existe ese día.";

  if (!turnosMinimoDeClase(clase, fecha).includes(turnoLimpio)) return "";
  if (puedeAbrirDia(clase, plazas)) return "";
  const habilitacion = fechasHabilitadas?.[fecha];
  if (turnoAbiertoSinMinimo({ turno: turnoLimpio, habilitacion })) return "";
  if (turnoAbiertoSinMinimo({ turno: turnoLimpio, diaAbierto: (await diasAbiertos())[fecha] || false })) return "";
  return "Ese turno está cerrado: hace falta una reserva con el mínimo de personas del taller para abrirlo.";
}

export async function reservarConAforo(db, uid, claseId, items, { edicionId = "" } = {}) {
  if (!ID.test(String(claseId || ""))) return fallo(400, "Taller no válido");
  if (!Array.isArray(items) || !items.length || items.length > MAX_FRANJAS) {
    return fallo(400, "Reserva no válida");
  }

  const [claseSnap, bloqueosSnap, espacioSnap, habilitadasSnap, extrasSnap] = await Promise.all([
    db.ref(`clases/${claseId}`).get(),
    db.ref("bloqueosFechas").get(),
    db.ref("configuracionEspacio").get(),
    db.ref("fechasHabilitadas").get(),
    db.ref("turnosExtra").get(),
  ]);
  const fechasHabilitadas = habilitadasSnap.exists() ? habilitadasSnap.val() || {} : {};
  const turnosExtra = turnosExtraDesde(extrasSnap.val() || {}, hoyMadrid());
  // Días sin horario abiertos por otras reservas: se calculan solo si hace falta
  const diasAbiertos = diasAbiertosPerezosos(db, fechasHabilitadas, turnosExtra);

  // La ficha con sus turnos extra (los creados desde el panel para fechas concretas)
  const clase = claseSnap.exists() ? conTurnosExtra(claseSnap.val(), turnosExtra[claseId]) : null;
  const activa = clase && (clase.estado ? clase.estado === "activa" : clase.activa !== false);
  // Monográfico: se reserva una edición entera. Las fechas y los turnos los pone el
  // servidor a partir de la edición; del navegador solo se toman plazas y datos.
  if (clase && esMonografico(clase)) {
    const edicion = edicionPorId(clase, String(edicionId || ""));
    if (!edicion) return fallo(400, "Edición no válida");
    if (!edicionReservable(edicion, hoyMadrid())) {
      return fallo(409, "Esa edición ya ha empezado", { codigo: "fecha_pasada" });
    }

    const base = items?.[0];
    if (!base?.reserva || typeof base.reserva !== "object") return fallo(400, "Reserva no válida");

    items = edicion.fechas.map((f, indice) => ({
      fecha: f.fecha,
      turno: f.turno,
      metodo: "",
      plazas: base.plazas,
      torno: f.torno === true,
      reserva: {
        ...base.reserva,
        edicionId: edicion.id,
        sesionEdicion: indice + 1,
        sesionesEdicion: edicion.fechas.length,
        fechasEdicion: edicion.fechas,
      },
    }));
  } else if (edicionId) {
    return fallo(400, "Este taller no tiene ediciones");
  }

  // Taller de varias sesiones reservadas de una vez: una reserva por sesión, con el mismo
  // pedido, en orden y con los días mínimos entre ellas (con una sola, se reserva la
  // primera y el resto se acuerda más adelante)
  const numSesiones = clase ? sesionesDeTaller(clase) : 1;
  if (clase && numSesiones > 1 && items.length > 1) {
    if (items.length !== numSesiones) return fallo(400, "Faltan sesiones por elegir");
    if (!items.every((i) => FECHA.test(String(i?.fecha || "")))) return fallo(400, "Fecha no válida");

    const motivoSesiones = motivoSesionesNoValidas(
      items.map((i) => ({ fecha: String(i.fecha) })),
      diasEntreSesionesDe(clase, numSesiones)
    );
    if (motivoSesiones) return fallo(400, motivoSesiones);

    const pedido = String(items[0]?.reserva?.orderId || "");
    if (!items.every((i) => String(i?.reserva?.orderId || "") === pedido)) return fallo(400, "Pedido no válido");

    const fechasSesiones = items.map((i) => ({ fecha: String(i.fecha), turno: String(i.turno || "") }));
    items = items.map((item, indice) => ({
      ...item,
      reserva: {
        ...(item.reserva || {}),
        sesionCurso: indice + 1,
        sesionesCurso: numSesiones,
        fechasSesiones,
      },
    }));
  }

  // Un bono solo se reserva con su primera sesión (desdeBono); el resto, talleres
  const esPrimeraSesionBono = items.every((i) => i?.reserva?.desdeBono === true);
  if (!clase || !activa || (clase.tipoProducto === "bono") !== esPrimeraSesionBono) {
    return fallo(404, "Este taller no está disponible para reservar");
  }

  // Bono con clases con y sin torno: la primera tiene que ser de un tipo que tenga
  // (con el cambio a torno, una sin torno puede pasar a con torno)
  if (esPrimeraSesionBono) {
    const tipos = clasesPorTipoDeFicha(clase);
    const conTornoPrimera = items[0]?.torno === true;
    const puedeTorno = tipos && (tipos.torno > 0 || (clase.permiteCambioTorno === true && tipos.sinTorno > 0));
    if (tipos && (conTornoPrimera ? !puedeTorno : !tipos.sinTorno)) {
      return fallo(409, conTornoPrimera ? "Este bono no tiene clases con torno." : "Este bono no tiene clases sin torno.", {
        codigo: "tipo_clase",
      });
    }
  }

  const config = normalizarConfigEspacio(espacioSnap.exists() ? espacioSnap.val() : null);
  const bloqueos = bloqueosSnap.exists() ? bloqueosSnap.val() || {} : {};
  const hoy = hoyMadrid();
  const ahora = new Date();
  const creadaEnMs = ahora.toISOString();
  const reservadaHasta = new Date(ahora.getTime() + config.minutosReserva * 60000).toISOString();
  const rutaTaller = String(clase.reservasPath || claseId);

  if (!ID.test(rutaTaller)) return fallo(400, "Taller no válido");

  const preparadas = [];
  for (const item of items) {
    const fecha = String(item?.fecha || "");
    const turno = String(item?.turno || "");
    const metodo = String(item?.metodo || "");
    const plazas = Number(item?.plazas);
    const orderId = String(item?.reserva?.orderId || "");

    if (!FECHA.test(fecha)) return fallo(400, "Fecha no válida");
    if (!TURNO.test(turno) || !sinControl(turno)) return fallo(400, "Turno no válido");
    if (!METODO.test(metodo)) return fallo(400, "Método no válido");
    if (!Number.isInteger(plazas) || plazas < 1 || plazas > config.aforoTotal) {
      return fallo(400, "Número de plazas no válido");
    }
    if (!PEDIDO.test(orderId)) return fallo(400, "Pedido no válido");
    if (!item.reserva || typeof item.reserva !== "object" || JSON.stringify(item.reserva).length > 6000) {
      return fallo(400, "Reserva no válida");
    }

    if (fecha < hoy) {
      return fallo(409, "Esa fecha ya ha pasado", { codigo: "fecha_pasada", fecha, turno });
    }
    if (turnoYaEmpezado(fecha, turno)) {
      return fallo(409, "Ese turno ya ha empezado. Elige otro turno u otro día.", { codigo: "fecha_pasada", fecha, turno });
    }
    if (bloqueoAfectaTurno(bloqueos[fecha], turno)) {
      return fallo(409, "Ese día no está disponible", { codigo: "bloqueado", fecha, turno });
    }

    // Día sin horario del taller: solo se reserva si ya está abierto por otra reserva o
    // si esta llega al mínimo de personas del taller (y entonces lo abre)
    // Cada sesión con sus turnos (si dura distinto que la primera, con su propia hora de fin)
    const claseSesion = numSesiones > 1 ? fichaDeSesion(clase, Number(item.reserva.sesionCurso) || 1) : clase;
    const cerrado = await motivoDiaCerrado({ clase: claseSesion, fecha, turno, plazas, fechasHabilitadas, diasAbiertos });
    if (cerrado) return fallo(409, cerrado, { codigo: "dia_cerrado", fecha, turno });

    // En un taller de varias sesiones, la ficha dice qué sesiones usan el torno (la
    // reserva guarda el plan para las siguientes: src/utils/sesionesTaller.js)
    const conTorno = item.torno === true || reservaUsaTorno(metodo);
    const camposTorno =
      numSesiones > 1
        ? camposTornoSesion(tornoPorSesionDe(clase, numSesiones), Number(item.reserva.sesionCurso) || 1, conTorno)
        : { incluyeTorno: conTorno };
    const torno = camposTorno.incluyeTorno;
    const carpeta = metodo
      ? `reservas/${rutaTaller}/${fecha}/${turno}/${metodo}`
      : `reservas/${rutaTaller}/${fecha}/${turno}`;
    const clave = db.ref(carpeta).push().key;

    const datos = { ...item.reserva };
    RESERVADOS.forEach((campo) => delete datos[campo]);

    preparadas.push({
      fecha,
      turno,
      torno,
      ruta: `${carpeta}/${clave}`,
      clave,
      datos: {
        ...datos,
        uid,
        claseId,
        fecha,
        turno,
        metodo: metodo || String(item.reserva.metodo || ""),
        plazas,
        orderId,
        estado: "Pendiente",
        estadoPago: "pendiente",
        ...camposTorno,
        creadaEnMs,
        reservadaHasta,
      },
    });
  }

  const resultado = await escribirConAforo(db, preparadas, config, ahora.getTime());
  if (!resultado.ok) return resultado;

  return {
    ok: true,
    status: 200,
    reservadaHasta,
    reservas: preparadas.map((p) => ({ ruta: p.ruta, id: p.clave, fecha: p.fecha, turno: p.turno })),
  };
}

// Un pago puede llegar cuando la plaza guardada ya caducó y otra persona la ha
// ocupado. No se puede rechazar un pago hecho: la reserva se confirma igualmente y
// se marca `sobreaforo` para que el admin lo vea en el panel. Nunca rompe el pago.
// `confirmadas`: [{ ruta, fecha, turno, reservadaHasta, torno }] ya confirmadas.
export async function marcarSobreaforo(db, confirmadas) {
  try {
    const ahoraMs = Date.now();
    const caducadas = (confirmadas || []).filter((c) => {
      const hasta = Date.parse(c.reservadaHasta || "");
      return Number.isFinite(hasta) && hasta < ahoraMs;
    });
    if (!caducadas.length) return;

    const [reservas, grupos, espacio, cuposSnap] = await Promise.all([
      db.ref("reservas").get(),
      db.ref("reservasGrupos").get(),
      db.ref("configuracionEspacio").get(),
      db.ref("cuposFranja").get(),
    ]);
    const config = normalizarConfigEspacio(espacio.exists() ? espacio.val() : null);
    const cupos = cuposSnap.exists() ? cuposSnap.val() || {} : {};

    const marcas = {};
    caducadas.forEach((c) => {
      const { total, torno } = contarFranja(reservas, grupos, c.fecha, c.turno, { ahoraMs });
      if (total > aforoDeFranja(config.aforoTotal, cupos[c.fecha], c.turno) || (c.torno && torno > config.maxTorno)) {
        marcas[`${c.ruta}/sobreaforo`] = true;
      }
    });

    if (Object.keys(marcas).length) await db.ref().update(marcas);
  } catch (error) {
    console.error("No se pudo comprobar el sobreaforo:", error);
  }
}
