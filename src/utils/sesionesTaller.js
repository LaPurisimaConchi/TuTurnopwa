// src/utils/sesionesTaller.js
// Talleres de dos o más sesiones (campo `sesiones` de la ficha, sin ser monográficos):
// se pueden reservar todas las sesiones de una vez, cada una en su día y turno, con un
// mínimo de días entre ellas. Sin SDK: lo usan el navegador y las funciones de api/.
import { esMonografico } from "./monografico.js";
import { duracionDeFicha, duracionValida, inicioDeTurno, textoDuracion, turnoDesdeInicio } from "./duracionTurno.js";
import { normalizarTurnos } from "./turnosFecha.js";

// Días mínimos entre una sesión y la siguiente si el taller no fija otros
export const DIAS_ENTRE_SESIONES = 28;

const diaValido = (valor) => {
  const n = Math.round(Number(valor));
  return Number.isFinite(n) && n >= 1 && n <= 365 ? n : 0;
};

// Días mínimos entre cada sesión y la siguiente, según la ficha (`diasEntreSesiones`):
// una lista [entre la 1 y la 2, entre la 2 y la 3…] o, en fichas anteriores, un solo número
// para todas. Lo que falte son los 28 de siempre. Devuelve una lista de `n - 1` huecos.
export function diasEntreSesionesDe(clase = {}, sesiones = 0) {
  const total = sesiones || Math.max(Math.round(Number(clase.sesiones)) || 1, 1);
  const guardado = clase.diasEntreSesiones;
  const lista = Array.isArray(guardado) ? guardado : guardado && typeof guardado === "object" ? Object.values(guardado) : [guardado];

  return Array.from({ length: Math.max(total - 1, 0) }, (_, i) => {
    const propio = diaValido(lista[i]);
    if (propio) return propio;
    // Un solo número vale para todos los huecos
    return lista.length === 1 ? diaValido(lista[0]) || DIAS_ENTRE_SESIONES : DIAS_ENTRE_SESIONES;
  });
}

export function sumarDias(fechaISO, dias) {
  const d = new Date(`${fechaISO}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

// Primer día en que puede caer la sesión siguiente a una fecha
export const fechaMinimaSiguiente = (fechaISO, dias = DIAS_ENTRE_SESIONES) => sumarDias(fechaISO, dias);

// «4 semanas», «10 días»…
export const textoDias = (dias) =>
  dias % 7 === 0 ? `${dias / 7} semana${dias === 7 ? "" : "s"}` : `${dias} día${dias === 1 ? "" : "s"}`;

// Número de sesiones del taller que se reservan de una vez (1 si no es de varias)
export function sesionesDeTaller(clase = {}) {
  const n = Math.round(Number(clase.sesiones));
  return n > 1 && !esMonografico(clase) ? n : 1;
}

// Comprueba las fechas de las sesiones, en orden: [{ fecha, turno }]. Devuelve el
// motivo del error o "" si están bien.
export function motivoSesionesNoValidas(sesiones, dias = []) {
  for (let i = 1; i < sesiones.length; i += 1) {
    const hueco = Array.isArray(dias) ? dias[i - 1] || DIAS_ENTRE_SESIONES : dias;
    const minimo = fechaMinimaSiguiente(sesiones[i - 1].fecha, hueco);
    if (sesiones[i].fecha < minimo) {
      return `Entre la sesión ${i} y la ${i + 1} tienen que pasar al menos ${hueco} días.`;
    }
  }
  return "";
}

// --- Torno en cada sesión ---------------------------------------------------------
// En un taller de varias sesiones con el método torno, la ficha puede decir qué sesiones
// usan el torno (`tornoPorSesion`: [true, false, true…], pestaña «Sesiones» del panel).
// Sin el campo, o en lo que falte, la sesión lo usa (como antes de existir el ajuste).
// Al reservar, la primera sesión guarda el plan en la reserva (`tornoSesiones`) y las
// siguientes lo copian: cambiar la ficha después no cambia las reservas ya hechas.
// Una sesión que no usa el torno guarda `tornoSesion: false` (e `incluyeTorno: false`):
// sigue siendo del método torno (precio, carpeta), pero no cuenta en el tope de tornos.

const listaDe = (valor) =>
  Array.isArray(valor) ? valor : valor && typeof valor === "object" ? Object.values(valor) : [];

// Plan de la ficha: un booleano por sesión
export function tornoPorSesionDe(clase = {}, sesiones = 0) {
  const total = sesiones || sesionesDeTaller(clase);
  const guardado = listaDe(clase.tornoPorSesion);
  return Array.from({ length: total }, (_, i) => guardado[i] !== false);
}

// ¿Usa el torno la sesión `numero` (1, 2…) según un plan? Sin plan, sí.
export function sesionUsaTorno(plan, numero = 1) {
  return listaDe(plan)[Math.max(Number(numero) || 1, 1) - 1] !== false;
}

// Plan de una reserva: el que guardó al reservarse o, si no tiene, el de la ficha
export function planTornoDe(reserva = {}, clase = null, sesiones = 0) {
  const guardado = listaDe(reserva.tornoSesiones);
  if (guardado.length) return guardado.map((v) => v !== false);
  return clase ? tornoPorSesionDe(clase, sesiones) : [];
}

// Campos de torno de la reserva de una sesión. `conTorno`: el método elegido es el torno.
export function camposTornoSesion(plan, numero, conTorno) {
  if (!conTorno) return { incluyeTorno: false };
  const lista = listaDe(plan).map((v) => v !== false);
  const usa = sesionUsaTorno(lista, numero);
  return {
    incluyeTorno: usa,
    ...(lista.length > 1 ? { tornoSesiones: lista } : {}),
    ...(usa ? {} : { tornoSesion: false }),
  };
}

// Sesiones que usan el torno, para los textos: «la sesión 1», «las sesiones 1 y 3»,
// «ninguna sesión». Vacío si todas lo usan (o si es de una sola sesión).
export function textoSesionesConTorno(plan) {
  const lista = listaDe(plan).map((v) => v !== false);
  const con = lista.map((v, i) => (v ? i + 1 : 0)).filter(Boolean);
  if (lista.length < 2 || con.length === lista.length) return "";
  if (!con.length) return "ninguna sesión";
  if (con.length === 1) return `la sesión ${con[0]}`;
  return `las sesiones ${con.slice(0, -1).join(", ")} y ${con[con.length - 1]}`;
}

// --- Duración de cada sesión ------------------------------------------------------
// Cada sesión de un taller de varias puede durar distinto (`duracionesSesiones` de la ficha,
// en minutos: [180, 120…]; pestaña «Sesiones» del panel). La primera es siempre la del
// taller (`duracionMinutos`), que es la que da los turnos del horario semanal. La sesión N
// usa las mismas horas de inicio con su propia duración: «11:30-14:30» pasa a «11:30-13:30»
// si dura 2 horas. `fichaDeSesion` devuelve la ficha con los turnos de esa sesión, y es lo
// que hay que pasar a cualquier cálculo de turnos de una sesión (siguiente sesión, cambio de
// fecha, reprogramar, el servidor). Sin el campo, todas duran como la primera.

// Duración de cada sesión, en minutos: una por sesión
export function duracionesSesionesDe(clase = {}, sesiones = 0) {
  const total = sesiones || sesionesDeTaller(clase);
  const primera = duracionDeFicha(clase);
  const guardadas = listaDe(clase.duracionesSesiones);
  return Array.from({ length: total }, (_, i) => (i === 0 ? primera : duracionValida(guardadas[i]) || primera));
}

// Duración de la sesión `numero` (1, 2…)
export function duracionDeSesion(clase = {}, numero = 1) {
  const n = Math.max(Number(numero) || 1, 1);
  return duracionesSesionesDe(clase, Math.max(sesionesDeTaller(clase), n))[n - 1];
}

// Un turno con la duración dada, desde su misma hora de inicio ("" si acabaría pasada la medianoche)
const conDuracion = (turno, minutos) => {
  const inicio = inicioDeTurno(turno);
  return inicio ? turnoDesdeInicio(inicio, minutos) : turno;
};

const turnosConDuracion = (lista, minutos) =>
  normalizarTurnos(lista)
    .map((t) => conDuracion(t, minutos))
    .filter(Boolean);

// Ficha con los turnos de la sesión `numero`: horario semanal, marcas «Mín.» y turnos extra
// con la duración de esa sesión. Si dura como la primera, la ficha tal cual.
export function fichaDeSesion(clase, numero = 1) {
  if (!clase || typeof clase !== "object" || esMonografico(clase)) return clase;
  const n = Math.max(Number(numero) || 1, 1);
  if (n === 1) return clase;
  const minutos = duracionDeSesion(clase, n);
  if (!minutos || minutos === duracionDeFicha(clase)) return clase;

  const porDia = (horarios) =>
    horarios && typeof horarios === "object"
      ? Object.fromEntries(Object.entries(horarios).map(([dia, lista]) => [dia, turnosConDuracion(lista, minutos)]))
      : horarios;

  return {
    ...clase,
    horarios: porDia(clase.horarios),
    horariosMinimo: porDia(clase.horariosMinimo),
    ...(clase.turnos ? { turnos: [...new Set(turnosConDuracion(clase.turnos, minutos))] } : {}),
    ...(clase.turnosExtraPorFecha
      ? {
          turnosExtraPorFecha: Object.fromEntries(
            Object.entries(clase.turnosExtraPorFecha).map(([fecha, extras]) => [
              fecha,
              (Array.isArray(extras) ? extras : [])
                .map((e) => ({ ...e, turno: conDuracion(e.turno, minutos) }))
                .filter((e) => e.turno),
            ])
          ),
        }
      : {}),
    duracionMinutos: minutos,
  };
}

// ¿Duran distinto las sesiones?
export function sesionesConDuracionDistinta(clase = {}) {
  const lista = duracionesSesionesDe(clase);
  return lista.length > 1 && new Set(lista).size > 1;
}

// «Sesión 1: 3 horas · Sesión 2: 2 horas»; vacío si todas duran lo mismo
export function textoDuracionesSesiones(clase = {}) {
  if (!sesionesConDuracionDistinta(clase)) return "";
  return duracionesSesionesDe(clase)
    .map((m, i) => `Sesión ${i + 1}: ${textoDuracion(m)}`)
    .join(" · ");
}
