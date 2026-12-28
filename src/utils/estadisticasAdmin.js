// src/utils/estadisticasAdmin.js
// Resumen del panel admin (/admin-dashboard) a partir de snapshots de Realtime Database:
// las clases de hoy y mañana por turno y lo que hay que atender. Sin imports de Firebase:
// solo usa forEach, exists, val y key.
// Ojo: en forEach, devolver un valor verdadero corta la enumeración; por eso
// los callbacks llevan llaves.

import { esReservaValida } from "./plazasOcupadas.js";
import { aforoDeFranja, plazasLibresFranja, recorrerOcupacion, sumarSolapadas } from "./aforo.js";
import { carpetaReservasBono } from "./estadoBono.js";
import { hoyMadrid } from "./formatoFecha.js";
import { calcularIngresosMes } from "./ingresosMes.js";
import { edicionesReservables, esMonografico, primeraFecha } from "./monografico.js";
import { bloqueoAfectaTurno, bloqueoEsParcial } from "./rangosHora.js";
import { estadoPublico } from "../catalogoBase.js";

// Días antes de que termine el plazo para volver a reservar en que se avisa
const DIAS_AVISO_RECUPERACION = 30;
const DIAS_SEMANA = 7;
// Monográficos con sitio que empiezan en estos días
const DIAS_AVISO_MONOGRAFICO = 45;

const minusculas = (valor) => String(valor || "").trim().toLowerCase();
const estaCancelada = (r) => r?.cancelada === true || minusculas(r?.estado).startsWith("cancelada");
const turnoLimpio = (turno) => String(turno || "").replaceAll(" a ", "-").replace(/\s+/g, "");

export function sumarDias(fechaISO, dias) {
  const [anio, mes, dia] = fechaISO.split("-").map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia + dias)).toISOString().slice(0, 10);
}

function pareceReservaDirecta(obj) {
  return (
    "fecha" in obj ||
    "estado" in obj ||
    "estadoPago" in obj ||
    "uid" in obj ||
    "orderId" in obj
  );
}

// reservas/{carpeta}/{fecha}/{turno}[/{metodo}]/{reservaId}
export function recorrerReservas(reservasSnap, alEncontrar) {
  if (!reservasSnap?.exists()) return;

  reservasSnap.forEach((carpetaSnap) => {
    carpetaSnap.forEach((fechaSnap) => {
      fechaSnap.forEach((turnoSnap) => {
        const encontrar = (snap, valor) =>
          alEncontrar({
            carpeta: carpetaSnap.key,
            fecha: fechaSnap.key,
            turno: turnoSnap.key,
            id: snap.key,
            reserva: valor,
          });

        turnoSnap.forEach((nivelSnap) => {
          const valor = nivelSnap.val();
          if (!valor || typeof valor !== "object") return;

          if (pareceReservaDirecta(valor)) {
            encontrar(nivelSnap, valor);
            return;
          }

          nivelSnap.forEach((reservaSnap) => {
            const reserva = reservaSnap.val();
            if (reserva && typeof reserva === "object") encontrar(reservaSnap, reserva);
          });
        });
      });
    });
  });
}

// Nombre del taller por su id o, en reservas antiguas sin `claseId`, por su carpeta
export function nombresDeTalleres(clases) {
  const porCarpeta = {};
  Object.values(clases).forEach((ficha) => {
    if (ficha?.reservasPath && ficha.nombre) porCarpeta[ficha.reservasPath] ||= ficha.nombre;
  });
  return (claseId, carpeta = "") =>
    clases[claseId]?.nombre || clases[carpeta]?.nombre || porCarpeta[carpeta] || carpeta || "Taller";
}

// Ocupación desde hoy: { fecha: { turno: { total, torno, reservas, talleres } } }. Cuenta lo
// mismo que el aforo: confirmadas, grupos y pendientes que aún guardan su plaza.
function ocupacionDetallada({ reservasSnap, reservasGruposSnap, desde, ahoraMs, nombreTaller }) {
  const dias = {};
  recorrerOcupacion(
    reservasSnap,
    reservasGruposSnap,
    (e) => {
      const dia = (dias[e.fecha] ||= {});
      const turno = (dia[turnoLimpio(e.turno)] ||= { total: 0, torno: 0, reservas: 0, talleres: {} });
      const nombre = `${nombreTaller(e.claseId, e.carpeta)}${e.grupo ? " (grupo)" : ""}`;
      turno.total += e.plazas;
      if (e.torno) turno.torno += e.plazas;
      turno.reservas += 1;
      turno.talleres[nombre] = (turno.talleres[nombre] || 0) + e.plazas;
    },
    { desde, ahoraMs }
  );
  return dias;
}

function resumenDia(fecha, delDia = {}, cuposDia, config) {
  const turnos = Object.entries(delDia)
    .map(([turno, datos]) => {
      // Los turnos que se solapan comparten plazas y tornos
      const juntas = sumarSolapadas(delDia, turno);
      return {
        turno,
        personas: datos.total,
        ocupadas: juntas.total,
        aforo: aforoDeFranja(config.aforoTotal, cuposDia, turno),
        tornos: juntas.torno,
        maxTorno: config.maxTorno,
        talleres: Object.entries(datos.talleres)
          .map(([nombre, personas]) => ({ nombre, personas }))
          .sort((a, b) => b.personas - a.personas),
      };
    })
    .sort((a, b) => a.turno.padStart(11, "0").localeCompare(b.turno.padStart(11, "0")));

  return {
    fecha,
    personas: turnos.reduce((suma, t) => suma + t.personas, 0),
    reservas: Object.values(delDia).reduce((suma, t) => suma + t.reservas, 0),
    turnos,
  };
}

// Los próximos 7 días, hoy incluido: personas y el turno más lleno de cada uno
function resumenSemana({ hoy, ocupacion, cupos, bloqueos, config }) {
  return Array.from({ length: DIAS_SEMANA }, (_, i) => {
    const fecha = sumarDias(hoy, i);
    const dia = resumenDia(fecha, ocupacion[fecha], cupos?.[fecha], config);
    const ocupacionDe = (t) => (t.aforo > 0 ? t.ocupadas / t.aforo : 1);
    const lleno = dia.turnos.reduce((max, t) => (!max || ocupacionDe(t) > ocupacionDe(max) ? t : max), null);
    const bloqueo = bloqueos?.[fecha];
    return {
      fecha,
      personas: dia.personas,
      cerrado: !!bloqueo?.bloqueado && !bloqueoEsParcial(bloqueo),
      lleno: lleno && { turno: lleno.turno, ocupadas: lleno.ocupadas, aforo: lleno.aforo },
    };
  });
}

// Ediciones de monográficos que empiezan pronto y aún tienen sitio en todas sus sesiones
// (las mismas cuentas que ReservaMonografico). `inscritos`: { "carpeta|edicionId": plazas }
function monograficosConSitio({ clases, ocupacion, cupos, bloqueos, config, inscritos, hoy }) {
  const limite = sumarDias(hoy, DIAS_AVISO_MONOGRAFICO);
  const lista = [];
  Object.entries(clases).forEach(([claseId, clase]) => {
    if (!esMonografico(clase) || estadoPublico(clase, hoy) !== "activa") return;
    edicionesReservables(clase, hoy).forEach((edicion) => {
      const fecha = primeraFecha(edicion);
      if (fecha > limite || edicion.fechas.some((f) => bloqueoAfectaTurno(bloqueos?.[f.fecha], f.turno))) return;
      const libres = Math.min(
        ...edicion.fechas.map(
          (f) =>
            plazasLibresFranja(
              sumarSolapadas(ocupacion[f.fecha], f.turno),
              { ...config, aforoTotal: aforoDeFranja(config.aforoTotal, cupos?.[f.fecha], f.turno) },
              { conTorno: f.torno }
            ).reservables
        )
      );
      if (libres <= 0) return;
      lista.push({
        id: `${claseId}|${edicion.id}`,
        claseId,
        nombre: clase.nombre || claseId,
        fecha,
        libres,
        inscritos: inscritos[`${clase.reservasPath || claseId}|${edicion.id}`] || 0,
      });
    });
  });
  return lista.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

// Turnos por encima del aforo o del tope de torno. Se cuenta con la ocupación de ahora y no
// con la marca `sobreaforo` de la reserva, que se queda puesta aunque ya se haya resuelto.
// Un cupo por debajo de lo ya reservado no avisa: se pone a propósito para cerrar el turno.
function turnosConSobreaforo(ocupacion, config) {
  const lista = [];
  Object.entries(ocupacion).forEach(([fecha, delDia]) => {
    Object.keys(delDia).forEach((turno) => {
      const { total, torno } = sumarSolapadas(delDia, turno);
      const plazas = Math.max(total - config.aforoTotal, 0);
      const tornos = Math.max(torno - config.maxTorno, 0);
      if (plazas || tornos) lista.push({ id: `${fecha}|${turno}`, fecha, turno, plazas, tornos });
    });
  });
  return lista.sort((a, b) => a.id.localeCompare(b.id));
}

const nombreGrupo = (grupo) =>
  String(grupo.nombreGrupo || grupo.nombreReserva || grupo.clase || "Grupo");

// Grupos que han cambiado de fecha por su cuenta y el taller aún no ha revisado
function gruposPorRevisar(gruposSnap, hoy) {
  const cambios = [];
  if (!gruposSnap?.exists()) return cambios;

  gruposSnap.forEach((grupoSnap) => {
    const grupo = grupoSnap.val();
    if (!grupo || typeof grupo !== "object" || estaCancelada(grupo)) return;

    const fecha = typeof grupo.fecha === "string" ? grupo.fecha : "";
    if (grupo.cambioClientePendienteRevision !== true || fecha < hoy) return;
    cambios.push({
      id: grupoSnap.key,
      nombre: nombreGrupo(grupo),
      fecha,
      turno: String(grupo.turno || ""),
      fechaAnterior: String(grupo.fechaAnterior || ""),
    });
  });

  return cambios.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

// Sesiones de bono de hoy en adelante sin una reserva confirmada: la clase está gastada pero
// el cliente no tiene plaza (misma comprobación que /admin-detalle-bono). Las que canceló el
// estudio y aún se pueden recuperar no salen aquí, sino en su propio aviso.
function sesionesBonoSinReserva({ usuarios, clases, reservasPorId, hoy, nombreTaller }) {
  const lista = [];
  Object.entries(usuarios).forEach(([uid, usuario]) => {
    Object.entries(usuario?.bonos || {}).forEach(([bonoId, bono]) => {
      if (!bono || typeof bono !== "object") return;
      if (minusculas(bono.estadoPago) !== "pagado" || minusculas(bono.estadoBono) === "cancelado") return;
      const carpeta = carpetaReservasBono(bono.claseId, clases[bono.claseId]);

      Object.entries(bono.sesionesConsumidas || {}).forEach(([clave, sesion]) => {
        const fecha = String(sesion?.fecha || "");
        if (!sesion || fecha < hoy) return;

        const reserva = reservasPorId.get(
          `${carpeta}|${fecha}|${turnoLimpio(sesion.turno)}|${sesion.reservaId || ""}`
        );
        if (reserva && esReservaValida(reserva) && !estaCancelada(reserva)) return;
        if (reserva && estaCancelada(reserva) && reserva.cancelacionEstudio === true) return;

        lista.push({
          id: `${bonoId}|${clave}`,
          bonoId,
          uid,
          nombre: usuario.nombre || usuario.email || "Cliente",
          taller: bono.nombreBono || nombreTaller(bono.claseId, carpeta),
          fecha,
          turno: String(sesion.turno || ""),
          problema: !reserva
            ? "Sin reserva"
            : estaCancelada(reserva)
            ? "Reserva cancelada"
            : "Reserva sin confirmar",
        });
      });
    });
  });
  return lista.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

export function calcularResumen({
  reservasSnap,
  reservasGruposSnap,
  clasesSnap,
  usuariosSnap,
  tarjetasSnap,
  cupos = {},
  bloqueos = {},
  config,
  ahora = new Date(),
}) {
  const hoy = hoyMadrid(ahora);
  const manana = sumarDias(hoy, 1);
  const clases = clasesSnap?.val() || {};
  const usuarios = usuariosSnap?.val() || {};
  const nombreTaller = nombresDeTalleres(clases);

  const ocupacion = ocupacionDetallada({
    reservasSnap,
    reservasGruposSnap,
    desde: hoy,
    ahoraMs: ahora.getTime(),
    nombreTaller,
  });

  const reservasPorId = new Map();
  const recuperaciones = [];
  const reservas = [];
  const inscritos = {};
  const limiteAviso = sumarDias(hoy, DIAS_AVISO_RECUPERACION);

  recorrerReservas(reservasSnap, ({ carpeta, fecha, turno, id, reserva }) => {
    const ruta = `${carpeta}|${fecha}|${turnoLimpio(turno)}|${id}`;
    reservasPorId.set(ruta, reserva);
    reservas.push({ fecha, turno, id, carpeta, reserva });

    if (reserva.edicionId && Number(reserva.sesionEdicion || 1) === 1 && esReservaValida(reserva)) {
      const edicion = `${carpeta}|${reserva.edicionId}`;
      inscritos[edicion] = (inscritos[edicion] || 0) + Math.max(1, Number(reserva.plazas || 1));
    }

    // Canceladas por el estudio que el cliente aún no ha vuelto a reservar
    const hasta = String(reserva.recuperableHasta || "");
    if (!estaCancelada(reserva) || reserva.cancelacionEstudio !== true || reserva.recuperada) return;
    if (!reserva.orderId || hasta < hoy || hasta > limiteAviso) return;
    const usuario = usuarios[reserva.uid] || {};
    recuperaciones.push({
      id: ruta,
      orderId: String(reserva.orderId),
      nombre: reserva.nombre || reserva.nombreReserva || usuario.nombre || reserva.email || usuario.email || "Cliente",
      taller: nombreTaller(reserva.claseId, carpeta),
      hasta,
    });
  });
  recuperaciones.sort((a, b) => a.hasta.localeCompare(b.hasta));

  return {
    hoy: resumenDia(hoy, ocupacion[hoy], cupos?.[hoy], config),
    manana: resumenDia(manana, ocupacion[manana], cupos?.[manana], config),
    gruposCambiados: gruposPorRevisar(reservasGruposSnap, hoy),
    sobreaforos: turnosConSobreaforo(ocupacion, config),
    sesionesBono: sesionesBonoSinReserva({ usuarios, clases, reservasPorId, hoy, nombreTaller }),
    recuperaciones,
    semana: resumenSemana({ hoy, ocupacion, cupos, bloqueos, config }),
    monograficos: monograficosConSitio({ clases, ocupacion, cupos, bloqueos, config, inscritos, hoy }),
    ingresos: calcularIngresosMes({
      reservas,
      grupos: reservasGruposSnap?.val() || {},
      usuarios,
      tarjetas: tarjetasSnap?.val() || {},
      hoy,
    }),
  };
}

export function formatearEuros(importe) {
  return Number(importe || 0).toLocaleString("es-ES", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: Number.isInteger(Number(importe || 0)) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}
