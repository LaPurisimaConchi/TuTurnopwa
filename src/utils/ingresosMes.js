// src/utils/ingresosMes.js
// Dinero cobrado este mes para el resumen del panel, comparado con los mismos días del mes
// anterior, y lo cobrado que aún está por dar (tarjetas sin canjear, clases de bono). Sin SDK.
//
// Cada venta cuenta una vez, el día que se cobró:
// - Una tarjeta regalo cuenta al venderse: lo que se canjea con ella (`desdeTarjeta`, bonos
//   con `tarjetaRegaloId`) no vuelve a sumar.
// - Un bono cuenta desde el propio bono, no desde sus reservas (`desdeBono`).
// - Un monográfico guarda el precio entero en cada sesión: cuenta una vez por pedido.
// - Lo pagado y luego cancelado sigue contando: el dinero no se devuelve (decisión del
//   taller). Solo resta el descuento apuntado al cancelar una tarjeta.
import { importeIngresado, ingresoDeTarjeta } from "./ventaAdmin.js";
import { hoyMadrid } from "./formatoFecha.js";
import { obtenerEstadoVisibleBono } from "./estadoBono.js";
import { situacionDe } from "./estadoTarjetaRegalo.js";

export const TIPOS_INGRESO = ["talleres", "grupos", "bonos", "tarjetas"];

const minusculas = (valor) => String(valor || "").trim().toLowerCase();
const pagado = (r) => ["pagado", "pagado_manual"].includes(minusculas(r?.estadoPago));
const importeDe = (r) => Number(r.precioTotal || r.precio || 0) || 0;

// Momento de una marca de tiempo: ISO, milisegundos o el texto «19/11/2026, 15:48:20» que
// guardaba el panel. null si no vale.
export function momentoDeMarca(valor) {
  if (!valor) return null;
  const antiguo = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,?\s+(\d{1,2}):(\d{2}))?/.exec(String(valor));
  const fecha = antiguo
    ? new Date(antiguo[3], antiguo[2] - 1, antiguo[1], antiguo[4] ?? 12, antiguo[5] ?? 0)
    : new Date(valor);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

const CAMPOS_COBRO = ["pagadoEn", "pagadoManualEn", "fechaCompra", "webhookRecibidoEn", "timestamp", "creadoEn", "creadaEnMs"];

// Cuándo se cobró. Las ventas antiguas no guardan `pagadoEn`: vale cuándo se hicieron
export function momentoDeCobro(venta) {
  for (const campo of CAMPOS_COBRO) {
    const momento = momentoDeMarca(venta?.[campo]);
    if (momento) return momento;
  }
  return momentoDeMarca(venta?.ventaAdmin?.registradaEn);
}

// Todas las ventas pagadas, cada una una vez:
// [{ tipo, id, venta, momento, dia, cobrado, importe, fecha, uid, grupo? }]
// `cobrado` es lo que se pagó; `importe`, lo que cuenta en los ingresos (sin el descuento de
// una tarjeta cancelada). Incluye las del panel que no se cobran (cortesía, prueba), a 0 €.
// `reservas` es la lista [{ fecha, turno, id, carpeta, reserva }] y `tarjetas`, { id: tarjeta }
export function ventasPagadas({ reservas, grupos, usuarios, tarjetas }) {
  const ventas = [];
  const anotar = (tipo, id, venta, cobrado, extra = {}) => {
    if (!(cobrado > 0) && !venta.ventaAdmin) return;
    const momento = momentoDeCobro(venta);
    ventas.push({
      tipo,
      id,
      venta,
      momento,
      dia: momento ? hoyMadrid(momento) : "",
      cobrado,
      importe: cobrado,
      fecha: "",
      uid: String(venta.uid || ""),
      ...extra,
    });
  };

  const cursos = new Map();
  reservas.forEach(({ fecha, turno, id, carpeta, reserva }) => {
    if (!pagado(reserva) || reserva.desdeTarjeta || reserva.tarjetaRegaloId || reserva.desdeBono) return;
    const cobrado = importeIngresado(reserva, importeDe(reserva));
    // En un taller de varias sesiones el precio va en una; las demás no son otra compra
    if (!(cobrado > 0) && (reserva.precioEnSesion1 || Number(reserva.sesionCurso) > 1)) return;
    const datos = { id: `${carpeta}|${id}`, reserva, cobrado, extra: { fecha, turno, carpeta } };
    if (reserva.edicionId && reserva.orderId) {
      const anterior = cursos.get(reserva.orderId);
      const antes = anterior && (cobrado < anterior.cobrado || (cobrado === anterior.cobrado && fecha >= anterior.extra.fecha));
      if (!antes) cursos.set(reserva.orderId, datos);
      return;
    }
    anotar("talleres", datos.id, reserva, cobrado, datos.extra);
  });
  cursos.forEach(({ id, reserva, cobrado, extra }) => anotar("talleres", id, reserva, cobrado, extra));

  Object.entries(grupos).forEach(([id, grupo]) => {
    if (!grupo || typeof grupo !== "object") return;
    const extra = { fecha: String(grupo.fecha || ""), uid: String(grupo.uid || ""), grupoId: id, grupo };
    // Grupos antiguos con pago individual: cada asistente pagó lo suyo, quizá en meses distintos
    const pagos = Object.entries(grupo.pagosIndividuales || {}).filter(([, pago]) => pagado(pago));
    if (pagos.length) {
      pagos.forEach(([pagoId, pago]) => anotar("grupos", `${id}|${pagoId}`, pago, Number(pago.importe) || 0, extra));
    } else if (pagado(grupo)) {
      anotar("grupos", id, grupo, importeIngresado(grupo, importeDe(grupo)), extra);
    }
  });

  Object.entries(usuarios).forEach(([uid, usuario]) => {
    Object.entries(usuario?.bonos || {}).forEach(([id, bono]) => {
      if (!pagado(bono) || bono.tarjetaRegaloId || bono.creadaDesde === "tarjeta_regalo") return;
      anotar("bonos", id, bono, importeIngresado(bono, importeDe(bono)), { uid });
    });
  });

  Object.entries(tarjetas).forEach(([id, tarjeta]) => {
    if (!pagado(tarjeta)) return;
    anotar("tarjetas", id, tarjeta, importeIngresado(tarjeta, tarjeta.precioTotal), {
      importe: ingresoDeTarjeta(tarjeta),
      uid: String(tarjeta.uidComprador || tarjeta.uid || ""),
    });
  });

  return ventas;
}

// Para el calendario, que suma por día de clase. Cada sesión de un monográfico guarda el precio
// entero: solo suma la primera del pedido y las demás quedan a 0 con `cobradaEl`, su fecha.
// Recibe [{ fecha, turno, orderId, edicionId, precioTotal, ventaAdmin… }] y las devuelve en el
// mismo orden con `ingreso` añadido.
export function conIngresoPorSesion(reservas) {
  const cursos = new Map();
  const cuando = (r) => `${r.fecha} ${r.turno}`;
  const esDeCurso = (r) => Boolean(r.edicionId && r.orderId);
  reservas.filter(esDeCurso).forEach((r) => {
    const importe = importeIngresado(r, r.precioTotal);
    const curso = cursos.get(r.orderId);
    if (!curso) return cursos.set(r.orderId, { primera: r, importe });
    if (cuando(r) < cuando(curso.primera)) curso.primera = r;
    // En una venta del panel solo una de las sesiones lleva el importe
    curso.importe = Math.max(curso.importe, importe);
  });
  return reservas.map((r) => {
    if (!esDeCurso(r)) return { ...r, ingreso: importeIngresado(r, r.precioTotal) };
    const { primera, importe } = cursos.get(r.orderId);
    return r === primera ? { ...r, ingreso: importe } : { ...r, ingreso: 0, cobradaEl: primera.fecha };
  });
}

// Las de /tarjetasRegalo y, si faltan allí, las copias (muy antiguas) de cada comprador
export function todasLasTarjetas(raiz, usuarios) {
  const tarjetas = { ...raiz };
  Object.entries(usuarios).forEach(([uid, usuario]) => {
    Object.entries(usuario?.tarjetasRegalo || {}).forEach(([id, tarjeta]) => {
      tarjetas[id] ??= tarjeta && typeof tarjeta === "object" ? { uidComprador: uid, ...tarjeta } : tarjeta;
    });
  });
  return tarjetas;
}

const sumaVacia = () => ({ total: 0, ...Object.fromEntries(TIPOS_INGRESO.map((t) => [t, 0])) });

export function calcularIngresosMes({ reservas, grupos, usuarios, tarjetas: raiz, hoy }) {
  const [anio, mes] = hoy.split("-").map(Number);
  const esteMes = hoy.slice(0, 7);
  const mesAnterior = new Date(Date.UTC(anio, mes - 2, 1)).toISOString().slice(0, 7);
  const ultimoDia = new Date(Date.UTC(anio, mes - 1, 0)).getUTCDate();
  const hastaDia = Math.min(Number(hoy.slice(8)), ultimoDia);
  const hastaAnterior = `${mesAnterior}-${String(hastaDia).padStart(2, "0")}`;

  const tarjetas = todasLasTarjetas(raiz, usuarios);
  const actual = sumaVacia();
  const anterior = sumaVacia();
  // Ventas sin ninguna fecha de cobro que podrían ser de estos dos meses
  let sinFecha = 0;

  ventasPagadas({ reservas, grupos, usuarios, tarjetas }).forEach(({ tipo, dia, importe, fecha }) => {
    if (!(importe > 0)) return;
    if (!dia) {
      if (!fecha || fecha >= `${mesAnterior}-01`) sinFecha += 1;
      return;
    }
    const suma =
      dia.startsWith(esteMes) && dia <= hoy
        ? actual
        : dia.startsWith(mesAnterior) && dia <= hastaAnterior
        ? anterior
        : null;
    if (!suma) return;
    suma[tipo] += importe;
    suma.total += importe;
  });

  const sinCanjear = Object.values(tarjetas).filter(
    (t) =>
      t &&
      typeof t === "object" &&
      !t.canjeado &&
      !t.usado &&
      situacionDe({ ...t, estado: t.estadoCanje || "pendiente" }, hoy) === "disponible"
  );

  let clasesBono = 0;
  let bonosActivos = 0;
  Object.values(usuarios).forEach((usuario) => {
    Object.values(usuario?.bonos || {}).forEach((bono) => {
      if (!pagado(bono) || minusculas(bono.estadoBono) === "cancelado") return;
      if (obtenerEstadoVisibleBono(bono) !== "Activo") return;
      bonosActivos += 1;
      clasesBono += Number(bono.clasesRestantes) || 0;
    });
  });

  return {
    actual,
    anterior,
    hastaAnterior,
    sinFecha,
    porDar: {
      tarjetas: sinCanjear.length,
      importeTarjetas: sinCanjear.reduce((suma, t) => suma + ingresoDeTarjeta(t), 0),
      clasesBono,
      bonosActivos,
    },
  };
}
