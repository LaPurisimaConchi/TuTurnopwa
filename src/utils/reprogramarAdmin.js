// src/utils/reprogramarAdmin.js
// Reprogramar desde el panel (detalle de reserva y de grupo). El calendario y los turnos
// salen con los mismos colores que ve el cliente (disponible, mínimo de personas, completo
// o sin tornos, cerrado, no se imparte), pero el admin puede elegir cualquier día y turno:
// lo que el cliente no podría elegir lleva un aviso, que se confirma al guardar.
import { minPersonasHabilitar } from "../catalogoBase";
import { aforoDeFranja, contarFranja, ocupacionPorFranja, plazasLibresFranja, sumarSolapadas } from "./aforo";
import { turnoYaEmpezado, turnosElegibles } from "./cambioFecha";
import { bloqueoAfectaTurno } from "./rangosHora";
import { limpiarTurno, normalizarTurnos, turnosDelDia } from "./turnosFecha";
import { estadoDiaTaller } from "./turnosTaller";
import { horaAMinutos, inicioDeTurno } from "./duracionTurno";

// Plazas libres de cada franja ({ total, torno, reservables }) para la reserva o el grupo que
// se mueve. `excluir` es su clave: en su propio día sus plazas no cuentan (`fechaPropia`).
// `cupos` son los de `cuposFranja`. Lee la ocupación una vez; null si aún no ha llegado.
export function crearSitioAdmin({ reservas, grupos, config, cupos = {}, conTorno = false, excluir = "", fechaPropia = "", desde = "" }) {
  if (!reservas || !grupos || !config) return null;
  const indice = ocupacionPorFranja(reservas, grupos, desde);
  return (fecha, turno) => {
    const ocupadas =
      excluir && fecha === fechaPropia
        ? contarFranja(reservas, grupos, fecha, turno, { excluir })
        : sumarSolapadas(indice[fecha], turno);
    const limites = { ...config, aforoTotal: aforoDeFranja(config.aforoTotal, cupos?.[fecha], turno) };
    return plazasLibresFranja(ocupadas, limites, { conTorno });
  };
}

// Color del día en el calendario, como lo vería el cliente con estas plazas
export function estadoDiaAdmin({ clase, fecha, plazas, fechasBloqueadas, fechasHabilitadas, diasAbiertos, sitio }) {
  const estado = estadoDiaTaller({
    clase,
    fecha,
    fechasBloqueadas,
    fechasHabilitadas,
    permiteAbrir: true,
    diasAbiertos,
    completo: sitio ? (f, t) => sitio(f, t).reservables < plazas : null,
  });
  // Con personas de sobra, esta reserva abre ella misma los turnos que piden el mínimo
  return estado.estado === "solo-grupo" && estado.minimo && plazas >= estado.minimo ? { estado: "disponible" } : estado;
}

// Todos los turnos del horario semanal del taller (para un día en que no se imparte)
const turnosDeLaSemana = (clase) => {
  const todos = new Set();
  Object.values(clase?.horarios || {}).forEach((delDia) =>
    normalizarTurnos(delDia).forEach((t) => todos.add(limpiarTurno(t)))
  );
  return [...todos];
};

const minutos = (turno) => horaAMinutos(inicioDeTurno(turno)) ?? Number.MAX_SAFE_INTEGER;
// «no quedan tornos libres», «queda 1 torno libre», «quedan 3 tornos libres»
const quedan = (n, uno, varios) => (n <= 0 ? `no quedan ${varios}` : n === 1 ? `queda 1 ${uno}` : `quedan ${n} ${varios}`);

const porHora = (a, b) => minutos(a) - minutos(b) || a.localeCompare(b);

// Turnos de un día para el panel, cada uno con su estado y, si el cliente no podría elegirlo,
// el aviso: { turno, estado, libres, aviso }. Estados: "disponible", "minimo", "completo",
// "sin-torno", "bloqueado", "empezado", "sin-taller". Un día sin turnos del taller enseña los
// de su horario semanal (y el turno actual de la reserva) como «no se imparte».
export function turnosDelDiaAdmin({
  clase,
  fecha,
  plazas,
  conTorno = false,
  fechasBloqueadas = {},
  fechasHabilitadas = {},
  diasAbiertos = {},
  sitio = null,
  turnoActual = "",
}) {
  if (!fecha) return [];
  const delDia = turnosDelDia(clase, fecha).map(limpiarTurno);
  const sinTaller = delDia.length === 0;
  const lista = sinTaller
    ? [...new Set([...turnosDeLaSemana(clase), ...(turnoActual ? [limpiarTurno(turnoActual)] : [])])]
    : delDia;
  const elegibles = turnosElegibles({ clase, fecha, fechasHabilitadas, diasAbiertos, plazas });
  const bloqueo = fechasBloqueadas?.[fecha];
  const motivoBloqueo = bloqueo?.motivo ? ` (${bloqueo.motivo})` : "";

  return lista.sort(porHora).map((turno) => {
    const s = sitio ? sitio(fecha, turno) : null;
    const libres = s ? s.reservables : null;
    const base = { turno, libres };

    if (bloqueoAfectaTurno(bloqueo, turno)) {
      return { ...base, estado: "bloqueado", aviso: `Ese turno está cerrado desde el panel${motivoBloqueo}.` };
    }
    if (sinTaller) return { ...base, estado: "sin-taller", aviso: "Este taller no se imparte ese día." };
    if (turnoYaEmpezado(fecha, turno)) return { ...base, estado: "empezado", aviso: "Ese turno ya ha empezado." };
    if (!elegibles.includes(turno)) {
      return {
        ...base,
        estado: "minimo",
        aviso: `Ese turno sigue cerrado: para abrirlo hacen falta al menos ${minPersonasHabilitar(clase)} personas (aquí hay ${plazas}).`,
      };
    }
    if (s && s.reservables < plazas) {
      const sinTorno = conTorno && s.total >= plazas;
      return {
        ...base,
        estado: sinTorno ? "sin-torno" : "completo",
        aviso: sinTorno
          ? `En ese turno ${quedan(s.torno, "torno libre", "tornos libres")} y hacen falta ${plazas}.`
          : `En ese turno ${quedan(s.reservables, "plaza libre", "plazas libres")} y hacen falta ${plazas}.`,
      };
    }
    return { ...base, estado: "disponible", aviso: "" };
  });
}
