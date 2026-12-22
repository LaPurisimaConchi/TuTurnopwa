// src/utils/estadoBono.js
// Estado visible de un bono y campos de su primera sesión, sin SDK de Firebase:
// los usan el navegador (utils/bonos.js) y el servidor (api/_canjeServidor.js).

export const obtenerEstadoVisibleBono = (bono) => {
  if (!bono) return "—";

  const restantes = Number(bono.clasesRestantes || 0);
  const estadoGuardado = String(
    bono.estadoBono || bono.estado || ""
  ).toLowerCase();

  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);

  let fechaCaducidad = null;
  if (bono.fechaCaducidadBono) {
    fechaCaducidad = new Date(`${bono.fechaCaducidadBono}T00:00:00`);
  }

  const estaCaducado =
    fechaCaducidad instanceof Date &&
    !isNaN(fechaCaducidad.getTime()) &&
    hoy > fechaCaducidad;

  if (estadoGuardado === "caducado" || estaCaducado) {
    return "Caducado";
  }

  if (
    estadoGuardado === "agotado" ||
    estadoGuardado === "completado" ||
    restantes <= 0
  ) {
    return "Agotado";
  }

  return "Activo";
};

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;

// Carpetas de reservas de los bonos de siempre (como en UsarBono); los del panel usan
// el reservasPath de su ficha y, si no tienen, su id
export const CARPETA_BONO_ANTIGUO = {
  modelamano4clases: "ModelaAManoYDecoraTusPiezasFavoritas",
  tornodesdecero4clases: "TornoAlfareroEmpezarDesdeCero",
  tornodecoracion4clases: "TornoAlfareroYDecoracion",
  tornoperfeccionamiento6clases: "TornoAlfareroPerfeccionaLoQueYaSabes",
};

export const carpetaReservasBono = (claseId, ficha = null) =>
  String(ficha?.reservasPath || CARPETA_BONO_ANTIGUO[claseId] || claseId || "");

// Datos del bono al devolverle la clase de una sesión (la sesión se quita de la lista).
// null si esa sesión ya no está en el bono (nada que devolver).
export function bonoSinSesion(bono, claveSesion, actualizadoEn = new Date().toISOString()) {
  const sesiones = bono?.sesionesConsumidas && typeof bono.sesionesConsumidas === "object" ? bono.sesionesConsumidas : {};
  if (!sesiones[claveSesion]) return null;

  const { [claveSesion]: _quitada, ...resto } = sesiones;
  const restantes = Number(bono.clasesRestantes || 0) + 1;
  const estado = String(bono.estadoBono || "").toLowerCase();

  return {
    ...bono,
    clasesRestantes: restantes,
    clasesConsumidas: Math.max(Number(bono.clasesConsumidas || 0) - 1, 0),
    estadoBono: estado === "agotado" ? "activo" : bono.estadoBono || "activo",
    sesionesConsumidas: Object.keys(resto).length ? resto : null,
    actualizadoEn,
  };
}

// Clases que el panel ha sumado o quitado a mano a un bono: { anadidas, descontadas }.
// - descontadas: las usadas que no tienen una sesión apuntada en el bono.
// - anadidas: el contador `clasesAnadidas` que guarda «Añadir una clase» o, en bonos tocados
//   antes de que existiera, las incluidas de más respecto a las que se vendieron (el reparto
//   `clasesPorTipo`, que esos botones no cambian, o `clasesVendidas`, las de su pedido).
//   null si no hay con qué compararlo.
export function clasesCambiadasAMano(bono, clasesVendidas = 0) {
  const sesiones = Object.values(bono?.sesionesConsumidas || {}).filter((s) => s && typeof s === "object").length;
  const tipos = bono?.clasesPorTipo;
  const vendidas = Number(tipos?.torno || 0) + Number(tipos?.sinTorno || 0) || Number(clasesVendidas) || 0;
  const guardadas = Number(bono?.clasesAnadidas);
  let anadidas = null;
  if (guardadas > 0) anadidas = guardadas;
  else if (vendidas > 0) anadidas = Math.max(Number(bono?.numeroClases || 0) - vendidas, 0);
  return { anadidas, descontadas: Math.max(Number(bono?.clasesConsumidas || 0) - sesiones, 0) };
}

// Días que dura un bono desde su primera clase si la ficha no dice otra cosa
export const DIAS_CADUCIDAD_BONO = 31;

// Días de validez de la ficha del taller (bono), entre 1 y 365
export function diasCaducidadBono(ficha) {
  const n = Math.round(Number(ficha?.diasCaducidad));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 365) : DIAS_CADUCIDAD_BONO;
}

// Último día en que se puede usar el bono: la fecha de inicio más esos días
export function fechaCaducidadBono(fechaInicio, dias = DIAS_CADUCIDAD_BONO) {
  if (!FECHA_ISO.test(String(fechaInicio || ""))) return "";
  const [anio, mes, dia] = fechaInicio.split("-").map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia + Number(dias))).toISOString().slice(0, 10);
}
const turnoLimpio = (turno) => String(turno || "").replaceAll(" a ", "-").replace(/\s+/g, "");

// Fechas en las que se pueden reservar clases de un bono: desde su inicio hasta su
// caducidad, ambos incluidos ("" si el bono no tiene esa fecha guardada)
export function rangoFechasBono(bono) {
  const desde = String(bono?.fechaInicio || "");
  const hasta = String(bono?.fechaCaducidadBono || bono?.fechaFinMes || "");
  return { desde: FECHA_ISO.test(desde) ? desde : "", hasta: FECHA_ISO.test(hasta) ? hasta : "" };
}

// Con un bono se puede elegir cualquier clase futura mientras el bono no caduque (sin el
// margen de 24 h ni la ventana de días de las reservas normales). Sin caducidad, un año.
// La ventana solo acota el recorrido: el inicio y la caducidad exactos del bono los
// comprueba motivoFechaFueraDeBono. `ahoraMs`: ahoraMadridMs() de src/utils/cambioFecha.js.
// Lo usan reprogramar una sesión (api/_bonoSesionServidor.js) y volver a reservar una
// sesión cancelada por el estudio (api/cambiar-fecha.js).
export function reglasFechaBono(bono, ahoraMs) {
  const caducidad = String(bono?.fechaCaducidadBono || "");
  let dias = 365;
  if (FECHA_ISO.test(caducidad)) {
    const [anio, mes, dia] = caducidad.split("-").map(Number);
    dias = Math.ceil((Date.UTC(anio, mes - 1, dia, 23, 59) - ahoraMs) / 86_400_000);
  }
  return { margenHoras: 0, ventanaDias: Math.min(Math.max(dias, 0), 730) };
}

// Por qué una fecha no vale para un bono ("" si vale)
export function motivoFechaFueraDeBono(bono, fecha) {
  const { desde, hasta } = rangoFechasBono(bono);
  if (desde && fecha < desde) return "Tu bono empieza el " + desde.split("-").reverse().join("-") + ". Elige una fecha a partir de ese día.";
  if (hasta && fecha > hasta) return "Tu bono caduca el " + hasta.split("-").reverse().join("-") + ". Elige una fecha anterior.";
  return "";
}

// ¿Esa persona ya tiene una clase de bono ese día y en ese turno? `bonos` es el nodo
// usuarios/{uid}/bonos; `exceptoReservaId` deja fuera la sesión que se está moviendo
export function sesionBonoRepetida(bonos, fecha, turno, { exceptoReservaId = "" } = {}) {
  const buscado = turnoLimpio(turno);
  return Object.values(bonos && typeof bonos === "object" ? bonos : {}).some((bono) =>
    Object.values(bono?.sesionesConsumidas && typeof bono.sesionesConsumidas === "object" ? bono.sesionesConsumidas : {}).some(
      (s) =>
        s &&
        String(s.fecha || "") === fecha &&
        turnoLimpio(s.turno) === buscado &&
        (!exceptoReservaId || String(s.reservaId || "") !== exceptoReservaId)
    )
  );
}

// Campos del bono cuando su primera sesión se reserva con la compra: cuenta como
// una clase usada (igual que al reservar las demás con el bono, api/_canjeServidor.js)
export const datosPrimeraSesionBono = ({
  numeroClases,
  fecha,
  turno,
  taller,
  clase = "",
  reservaId = "",
  timestamp = new Date().toISOString(),
  clave = "primeraSesion",
  torno = null, // con clases por tipo: si la primera clase es con torno
}) => {
  const restantes = Math.max(Number(numeroClases || 0) - 1, 0);

  return {
    clasesConsumidas: 1,
    clasesRestantes: restantes,
    estadoBono: restantes === 0 ? "agotado" : "activo",
    ultimaSesionReservada: fecha,
    sesionesConsumidas: {
      [clave]: {
        fecha,
        turno,
        taller,
        clase: clase || taller,
        reservaId,
        timestamp,
        primeraSesion: true,
        ...(typeof torno === "boolean" ? { torno } : {}),
      },
    },
  };
};

// --- Clases con y sin torno ---------------------------------------------------------
// La ficha del bono puede decir qué clases usan el torno (`tornoPorClase`: [true, false…],
// tabla «Clases del bono» del panel). Lo que cuenta es cuántas hay de cada tipo: al comprar,
// el bono guarda `clasesPorTipo` = { torno, sinTorno } (con el «cambio a torno» pagado, una
// sin torno pasa a torno) y cada clase reservada guarda su tipo (`torno` en su sesión de
// `sesionesConsumidas` e `incluyeTorno` en la reserva). Las que quedan de cada tipo se
// calculan restando las sesiones gastadas, así una clase cancelada vuelve sola a su tipo.
// Sin `tornoPorClase` en la ficha (o en bonos anteriores) todo sigue como antes: manda la
// modalidad del bono.

const listaDe = (valor) =>
  Array.isArray(valor) ? valor : valor && typeof valor === "object" ? Object.values(valor) : [];

// Clases de cada tipo según la ficha: { torno, sinTorno } o null si la ficha no lo reparte
export function clasesPorTipoDeFicha(ficha, { numeroClases = 0, cambioTorno = false } = {}) {
  const plan = listaDe(ficha?.tornoPorClase);
  if (!plan.length) return null;
  const total = Math.max(Math.round(Number(numeroClases || ficha?.numeroClases)) || plan.length, 1);
  let torno = Array.from({ length: total }, (_, i) => plan[i] === true).filter(Boolean).length;
  let sinTorno = total - torno;
  // El cambio a torno pagado convierte una clase sin torno en una con torno
  if (cambioTorno && sinTorno > 0) {
    torno += 1;
    sinTorno -= 1;
  }
  return { torno, sinTorno };
}

// Clases que le quedan al bono de cada tipo: { torno, sinTorno } o null si no reparte
export function restantesPorTipo(bono) {
  const tipos = bono?.clasesPorTipo;
  if (!tipos || typeof tipos !== "object") return null;
  const usadas = listaDe(bono.sesionesConsumidas).filter((s) => s && typeof s === "object");
  const conTorno = usadas.filter((s) => s.torno === true).length;
  return {
    torno: Math.max(Number(tipos.torno || 0) - conTorno, 0),
    sinTorno: Math.max(Number(tipos.sinTorno || 0) - (usadas.length - conTorno), 0),
  };
}

// ¿Se puede reservar ya una clase de ese tipo? "" si sí, o el motivo
export function motivoTipoNoDisponible(bono, torno) {
  const quedan = restantesPorTipo(bono);
  if (!quedan) return "";
  if (torno && quedan.torno <= 0) return "Ya no te quedan clases con torno en este bono.";
  if (!torno && quedan.sinTorno <= 0) return "Ya no te quedan clases sin torno en este bono.";
  return "";
}

// «2 con torno y 2 sin torno», «4 con torno»…
export function textoClasesPorTipo(tipos) {
  if (!tipos) return "";
  const partes = [];
  if (tipos.torno) partes.push(`${tipos.torno} con torno`);
  if (tipos.sinTorno) partes.push(`${tipos.sinTorno} sin torno`);
  return partes.join(" y ") || "ninguna";
}
