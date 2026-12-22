// src/utils/aforo.js
// Aforo real: las plazas ocupadas en una franja (fecha + turno) sumando todos los
// talleres y los grupos. Sin React ni Firebase: lo usan el navegador y las
// funciones de Vercel, con snapshots de cualquiera de los dos SDK (forEach, key,
// val, exists).
//
// Cuentan las reservas confirmadas y pagadas, las reservas de grupo confirmadas y
// las reservas pendientes de pago que aún guardan su plaza (`reservadaHasta` en el
// futuro). Las pendientes sin ese campo (pantallas antiguas) no cuentan, como antes.
import { esReservaValida, normalizarMetodo } from "./plazasOcupadas.js";
import { bloqueoAfectaTurno, turnosSeSolapan } from "./rangosHora.js";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

const esReserva = (obj) =>
  !!obj &&
  typeof obj === "object" &&
  ("fecha" in obj || "estado" in obj || "estadoPago" in obj || "uid" in obj || "orderId" in obj);

// Confirmada y pagada, o pendiente con la plaza aún guardada
export function reservaVigente(data = {}, ahoraMs = Date.now()) {
  if (esReservaValida(data)) return true;

  const estado = String(data.estado || "").trim().toLowerCase();
  const hasta = Date.parse(data.reservadaHasta || "");

  return estado === "pendiente" && Number.isFinite(hasta) && hasta > ahoraMs;
}

// Los grupos guardan `metodo: "grupo"` y el método del taller en `metodoTaller`. Una
// sesión de un taller de varias que no usa el torno lleva `tornoSesion: false` aunque su
// método sea el torno (src/utils/sesionesTaller.js)
export const usaTorno = (data = {}) =>
  data.tornoSesion !== false &&
  (data.incluyeTorno === true ||
  normalizarMetodo(data) === "torno" ||
  normalizarMetodo({ metodo: data.metodoTaller }) === "torno");

// Un grupo ocupa plazas si está confirmado o si está pendiente de pago con la plaza
// guardada: el servidor le pone `reservadaHasta` al preparar el pago (api/_pedidoServidor.js)
export function grupoVigente(grupo, ahoraMs = Date.now()) {
  if (!grupo || typeof grupo !== "object") return false;
  const estado = String(grupo.estado || "");
  if (estado === "Confirmada") return true;
  const hasta = Date.parse(grupo.reservadaHasta || "");
  return estado === "Pendiente" && Number.isFinite(hasta) && hasta > ahoraMs;
}

// Orden de llegada: las reservas antiguas, sin marca de creación, van primero. Sin marca
// empiezan por "0|", que va antes que cualquier fecha ISO ("2026-…"); con "" + "|" irían
// después (el "|" es mayor que las cifras) y no contarían al reservar con `hasta`.
export const ordenDeReserva = (data = {}, clave = "") => {
  const marca = String(data.creadaEnMs || data.creadaEn || "");
  return `${marca || "0"}|${clave}`;
};

// Recorre /reservas (taller → fecha → turno → [método →] reserva) y los grupos
// confirmados. Llama a `alEncontrar({ fecha, turno, plazas, torno, orden, clave, id })`
// por cada reserva vigente. En forEach, devolver algo verdadero corta el recorrido,
// por eso los callbacks llevan llaves.
export function recorrerOcupacion(reservas, reservasGrupos, alEncontrar, { desde = "", ahoraMs = Date.now() } = {}) {
  const contar = (carpeta, fecha, turno, id, data) => {
    if (!data || typeof data !== "object" || !reservaVigente(data, ahoraMs)) return;

    alEncontrar({
      fecha,
      turno,
      plazas: Math.max(1, Number(data.plazas || 1)),
      torno: usaTorno(data),
      orden: ordenDeReserva(data, id),
      clave: id,
      orderId: data.orderId || "",
      claseId: String(data.claseId || ""),
      carpeta,
      // Sesión de un taller de varias (sus turnos pueden durar distinto que los del horario)
      sesion: Number(data.sesionCurso) || 1,
    });
  };

  if (reservas && reservas.exists()) {
    reservas.forEach((tallerSnap) => {
      tallerSnap.forEach((fechaSnap) => {
        const fecha = fechaSnap.key;
        if (!FECHA.test(fecha) || (desde && fecha < desde)) return;

        fechaSnap.forEach((turnoSnap) => {
          turnoSnap.forEach((hijo) => {
            const valor = hijo.val();
            if (!valor || typeof valor !== "object") return;

            if (esReserva(valor)) {
              contar(tallerSnap.key, fecha, turnoSnap.key, hijo.key, valor);
              return;
            }

            hijo.forEach((reservaSnap) => {
              contar(tallerSnap.key, fecha, turnoSnap.key, reservaSnap.key, reservaSnap.val());
            });
          });
        });
      });
    });
  }

  if (reservasGrupos && reservasGrupos.exists()) {
    reservasGrupos.forEach((grupoSnap) => {
      const grupo = grupoSnap.val();
      if (!grupoVigente(grupo, ahoraMs)) return;
      if (!FECHA.test(String(grupo.fecha || "")) || !grupo.turno) return;
      if (desde && grupo.fecha < desde) return;

      alEncontrar({
        fecha: grupo.fecha,
        turno: String(grupo.turno),
        plazas: Math.max(1, Number(grupo.plazas || 1)),
        torno: usaTorno(grupo),
        orden: ordenDeReserva(grupo, grupoSnap.key),
        clave: grupoSnap.key,
        orderId: grupo.orderId || "",
        claseId: String(grupo.tallerId || ""),
        grupo: true,
      });
    });
  }
}

// Dos turnos comparten plazas si son el mismo o se solapan en el tiempo (un turno
// 10:00-12:00 y otro 11:00-13:00 ocupan el mismo espacio entre las 11 y las 12).
// Los turnos sin horas («Horario a consultar») solo coinciden si son iguales.
export const turnosCompartenPlazas = (a, b) => a === b || turnosSeSolapan(a, b);

// Plazas de una franja, contando también las de los turnos que se solapan con ella.
// Con `hasta` (orden de una reserva) solo cuentan las que
// llegaron antes o a la vez: así dos reservas simultáneas no se tapan una a otra.
// `excluir` (clave de una reserva o un grupo) no cuenta esa: la que se está moviendo.
export function contarFranja(
  reservas,
  reservasGrupos,
  fecha,
  turno,
  { hasta = "", ahoraMs = Date.now(), excluir = "" } = {}
) {
  let total = 0;
  let torno = 0;

  recorrerOcupacion(
    reservas,
    reservasGrupos,
    (e) => {
      if (e.fecha !== fecha || !turnosCompartenPlazas(e.turno, turno)) return;
      if (hasta && e.orden > hasta) return;
      if (excluir && e.clave === excluir) return;

      total += e.plazas;
      if (e.torno) torno += e.plazas;
    },
    { desde: fecha, ahoraMs }
  );

  return { total, torno };
}

// Plazas de un turno dentro de la ocupación de un día ({ turno: { total, torno } }),
// sumando también los turnos que se solapan con él
export function sumarSolapadas(delDia = {}, turno) {
  let total = 0;
  let torno = 0;

  Object.entries(delDia).forEach(([otro, plazas]) => {
    if (!turnosCompartenPlazas(otro, turno)) return;
    total += plazas.total;
    torno += plazas.torno;
  });

  return { total, torno };
}

// Ocupación de cada turno que tiene reservas, desde una fecha, sin sumar solapes
// (para eso, sumarSolapadas): { "2026-11-14": { "11:30-14:30": { total, torno } } }
export function ocupacionPorFranja(reservas, reservasGrupos, desde = "", ahoraMs = Date.now()) {
  const resultado = {};

  recorrerOcupacion(
    reservas,
    reservasGrupos,
    (e) => {
      const dia = (resultado[e.fecha] ||= {});
      const franja = (dia[e.turno] ||= { total: 0, torno: 0 });
      franja.total += e.plazas;
      if (e.torno) franja.torno += e.plazas;
    },
    { desde, ahoraMs }
  );

  return resultado;
}

// Cupo que el admin fija para una franja concreta (`cuposFranja/{fecha}/{turno}`): un tope
// por debajo del aforo total del espacio, solo para ese turno (cuenta, como siempre, los
// turnos que se solapan con él). Sin cupo vale el aforo total.
const claveTurno = (turno) =>
  String(turno || "")
    .replace(/(\d{1,2}:\d{2})\s+a\s+(\d{1,2}:\d{2})/i, "$1-$2")
    .trim();

// Clave del cupo que vale para todos los turnos de un día
export const CUPO_TODO_EL_DIA = "todoElDia";

const cupoValido = (valor) => {
  if (valor === null || valor === undefined || valor === "") return null;
  const cupo = Number(valor);
  return Number.isFinite(cupo) && cupo >= 0 ? Math.floor(cupo) : null;
};

// El de ese turno y el de todo el día: vale el más bajo de los que haya
export function cupoDeFranja(cuposDia, turno) {
  const topes = [cupoValido(cuposDia?.[claveTurno(turno)]), cupoValido(cuposDia?.[CUPO_TODO_EL_DIA])].filter(
    (c) => c !== null
  );
  return topes.length ? Math.min(...topes) : null;
}

export function aforoDeFranja(aforoTotal, cuposDia, turno) {
  const cupo = cupoDeFranja(cuposDia, turno);
  return cupo === null ? aforoTotal : Math.min(aforoTotal, cupo);
}

// Plazas libres con los límites de la configuración del espacio
export function plazasLibresFranja({ total = 0, torno = 0 }, config, { conTorno = false } = {}) {
  const libresTotal = Math.max(config.aforoTotal - total, 0);
  const libresTorno = Math.max(config.maxTorno - torno, 0);

  return {
    total: libresTotal,
    torno: libresTorno,
    reservables: conTorno ? Math.min(libresTotal, libresTorno) : libresTotal,
  };
}

// Plazas ya ocupadas (reservas vigentes y grupos confirmados) en unos días y, si el
// bloqueo es por horas, solo en los turnos que tocan esos rangos. Para avisar antes
// de bloquear: el bloqueo no cancela ni avisa a quien ya ha reservado.
// Devuelve { plazas, porFecha: { "2026-11-25": plazas } }.
export function plazasEnBloqueo(reservas, reservasGrupos, fechas = [], rangos = [], ahoraMs = Date.now()) {
  const lista = [...fechas].sort();
  if (!lista.length) return { plazas: 0, porFecha: {} };

  const dias = new Set(lista);
  const bloqueo = { bloqueado: true, turnosBloqueados: rangos };
  const porFecha = {};
  let plazas = 0;

  recorrerOcupacion(
    reservas,
    reservasGrupos,
    (e) => {
      if (!dias.has(e.fecha) || !bloqueoAfectaTurno(bloqueo, e.turno)) return;
      plazas += e.plazas;
      porFecha[e.fecha] = (porFecha[e.fecha] || 0) + e.plazas;
    },
    { desde: lista[0], ahoraMs }
  );

  return { plazas, porFecha };
}
