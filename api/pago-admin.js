import { adminAuth, adminDb } from "./_firebaseAdmin.js";
import { esTokenAdministrador } from "../src/utils/administradores.js";
import { confirmarPrimeraSesionBono } from "./_primeraSesionBono.js";
import { asegurarCodigo } from "./_codigosReserva.js";
import { enviarCorreoReserva } from "./_correoReserva.js";
import { marcarSobreaforo } from "./_reservarServidor.js";
import { usaTorno } from "../src/utils/aforo.js";
import { grupoDelPedido, rutasDelPedido } from "./_pedidoServidor.js";
import { caducidadTarjetaNueva, generarCodigoTarjetaRegaloUnico } from "./_codigosTarjeta.js";
import { aplicarVentaAdmin } from "./_ventaAdmin.js";

export const config = { runtime: "nodejs" };

const timestamp = () => new Date().toISOString();

// El administrador puede desmarcar el envío de la confirmación
const avisar = (pedido, datos) =>
  pedido.sinCorreo ? Promise.resolve(false) : enviarCorreoReserva(datos);

// Todas las reservas de un pedido (un monográfico reserva varios días con el mismo pedido)
function findReservationUpdates(reservations, orderId, basePath = "reservas", encontradas = []) {
  if (!reservations || typeof reservations !== "object") return encontradas;

  for (const [key, value] of Object.entries(reservations)) {
    if (!value || typeof value !== "object") continue;

    const path = `${basePath}/${key}`;
    if (value.orderId === orderId) {
      encontradas.push({ path, reservation: value });
      continue;
    }

    findReservationUpdates(value, orderId, path, encontradas);
  }

  return encontradas;
}

async function saveReservationToProfile(reservation, uid, orderId, paidAt) {
  if (!uid) return;

  const listRef = adminDb.ref(`usuarios/${uid}/listaReservas`);
  const listSnapshot = await listRef.get();
  let existingKey = null;

  listSnapshot.forEach((item) => {
    if (item.val()?.orderId === orderId) existingKey = item.key;
  });

  if (existingKey) {
    await adminDb.ref(`usuarios/${uid}/listaReservas/${existingKey}`).update({
      estado: "Confirmada",
      estadoPago: "pagado",
      actualizadoEn: paidAt,
    });
  } else {
    await listRef.push({
      clase: reservation.clase || "",
      claseId: reservation.claseId || "",
      fecha: reservation.fecha || "",
      turno: reservation.turno || "",
      metodo: reservation.metodo || "",
      plazas: Number(reservation.plazas || 1),
      precio: Number(reservation.precioTotal ?? reservation.precio ?? 0),
      precioUnitario: Number(reservation.precioUnitario ?? reservation.precio ?? 0),
      precioTotal: Number(reservation.precioTotal ?? reservation.precio ?? 0),
      estado: "Confirmada",
      estadoPago: "pagado",
      orderId,
      timestamp: reservation.timestamp || paidAt,
      actualizadoEn: paidAt,
      desdeTarjeta: !!reservation.desdeTarjeta,
      codigoReserva: reservation.codigoReserva || "",
      nombreTipoClase: reservation.nombreTipoClase || "",
      tipoClase: reservation.tipoClase || "",
      // La opción elegida (variante de la ficha: «tumba», «mediana»…) y su nombre
      tipoPieza: reservation.tipoPieza || "",
      nombreTipoPieza: reservation.nombreTipoPieza || "",
      nombreSuplementos: reservation.nombreSuplementos || "",
    });
  }
}

async function confirmIndividualGroupPayment(pedido, paidAt) {
  const { grupoId, pagoIndividualId } = pedido;
  if (!grupoId || !pagoIndividualId) {
    throw new Error("El pedido de grupo no contiene sus identificadores.");
  }

  const grupoRef = adminDb.ref(`reservasGrupos/${grupoId}`);
  const pagoRef = adminDb.ref(
    `reservasGrupos/${grupoId}/pagosIndividuales/${pagoIndividualId}`
  );
  const [grupoSnapshot, pagoSnapshot] = await Promise.all([
    grupoRef.get(),
    pagoRef.get(),
  ]);
  if (!grupoSnapshot.exists() || !pagoSnapshot.exists()) {
    throw new Error("No se encontró el pago individual del grupo.");
  }

  const grupo = grupoSnapshot.val() || {};
  const pago = pagoSnapshot.val() || {};
  if (pago.estadoPago !== "pagado") {
    const plazasPagadas = Number(grupo.plazasPagadas || 0) + 1;
    const totalPagado = Number(grupo.totalPagado || 0) + Number(pago.importe || 0);
    const grupoCompleto = plazasPagadas >= Number(grupo.plazas || 0);

    await adminDb.ref().update({
      [`reservasGrupos/${grupoId}/pagosIndividuales/${pagoIndividualId}/estadoPago`]: "pagado",
      [`reservasGrupos/${grupoId}/pagosIndividuales/${pagoIndividualId}/pagadoEn`]: paidAt,
      [`reservasGrupos/${grupoId}/plazasPagadas`]: plazasPagadas,
      [`reservasGrupos/${grupoId}/plazasPendientes`]: Math.max(
        0,
        Number(grupo.plazas || 0) - plazasPagadas
      ),
      [`reservasGrupos/${grupoId}/totalPagado`]: totalPagado,
      [`reservasGrupos/${grupoId}/totalPendiente`]: Math.max(
        0,
        Number(grupo.precioTotal || 0) - totalPagado
      ),
      [`reservasGrupos/${grupoId}/actualizadoEn`]: paidAt,
      ...(grupoCompleto
        ? {
            [`reservasGrupos/${grupoId}/estado`]: "Confirmada",
            [`reservasGrupos/${grupoId}/estadoPago`]: "pagado",
            [`reservasGrupos/${grupoId}/pagadoEn`]: paidAt,
          }
        : {}),
    });
  }
}

async function confirmGiftCard(orderId, pedido, paidAt) {
  const tarjetaRef = adminDb.ref(`tarjetasRegalo/${orderId}`);
  const current = await tarjetaRef.get();
  if (current.exists()) return current.val()?.codigo || "";

  const code = await generarCodigoTarjetaRegaloUnico(adminDb);

  const tarjeta = {
    id: orderId,
    orderId,
    codigo: code,
    uidComprador: pedido.uid || "",
    tipo: "tarjeta_regalo",
    clase: pedido.clase || "Tarjeta regalo",
    claseId: pedido.claseId || "",
    subtipo: pedido.subtipo || "",
    tipoPieza: pedido.tipoPieza || "",
    metodo: pedido.metodo || "",
    // Suplementos que paga la tarjeta: al canjearla pasan a la reserva
    ...(pedido.suplementos ? { suplementos: pedido.suplementos, nombreSuplementos: pedido.nombreSuplementos || "" } : {}),
    precioTotal: Number(pedido.precioTotal || 0),
    precioOriginal: Number(pedido.precioOriginal || 0),
    plazas: Number(pedido.plazas || 1),
    numeroClases: Number(pedido.numeroClases || 0),
    estadoPago: "pagado",
    estadoCanje: "pendiente",
    procesado: true,
    fechaCompra: paidAt,
    fechaCaducidad: await caducidadTarjetaNueva(adminDb, paidAt),
    creadoEn: pedido.creadoEn || paidAt,
    actualizadoEn: paidAt,
    desdeTarjeta: false,
    ...(pedido.ventaAdmin ? { ventaAdmin: pedido.ventaAdmin } : {}),
    ...(pedido.comprador ? { comprador: pedido.comprador } : {}),
    emailDestinatario: pedido.emailDestinatario || "",
    nombreDestinatario: pedido.nombreDestinatario || "",
    mensajePersonalizado: pedido.mensajePersonalizado || "",
  };

  const updates = {
    [`tarjetasRegalo/${orderId}`]: tarjeta,
    [`codigosTarjetaRegalo/${code}`]: orderId,
  };
  if (pedido.uid) updates[`usuarios/${pedido.uid}/tarjetasRegalo/${orderId}`] = tarjeta;
  await adminDb.ref().update(updates);
  await avisar(pedido, {
    tipo: "tarjeta_regalo",
    reserva: tarjeta,
    uid: pedido.uid || "",
    orderId,
  });
  return code;
}

async function confirmGroupReservation(orderId, pedido, paidAt) {
  const groupSnapshot = await adminDb.ref("reservasGrupos").get();
  // Con pedido preparado por el servidor, solo su grupo
  const soloGrupo = grupoDelPedido(pedido);
  const match = findReservationUpdates(
    groupSnapshot.val(),
    orderId,
    "reservasGrupos"
  ).find((c) => soloGrupo === null || c.path === `reservasGrupos/${soloGrupo}`);
  if (!match) {
    throw new Error("No se encontró la reserva de grupo que corresponde al pedido.");
  }

  const confirmed = {
    ...match.reservation,
    estadoPago: "pagado",
    estado: "Confirmada",
    procesado: true,
    webhookRecibidoEn: paidAt,
    actualizadoEn: paidAt,
    pagadoEn: paidAt,
  };

  await adminDb.ref(match.path).update({
    estadoPago: confirmed.estadoPago,
    estado: confirmed.estado,
    procesado: confirmed.procesado,
    webhookRecibidoEn: confirmed.webhookRecibidoEn,
    actualizadoEn: confirmed.actualizadoEn,
    pagadoEn: confirmed.pagadoEn,
  });
  // Si la plaza guardada mientras se pagaba ya había caducado y la franja se llenó
  await marcarSobreaforo(adminDb, [
    {
      ruta: match.path,
      fecha: confirmed.fecha || "",
      turno: confirmed.turno || "",
      reservadaHasta: confirmed.reservadaHasta || "",
      torno: usaTorno(confirmed),
    },
  ]);

  await saveReservationToProfile(
    confirmed,
    pedido.uid || confirmed.uid,
    orderId,
    paidAt
  );
  await avisar(pedido, {
    reserva: confirmed,
    uid: pedido.uid || confirmed.uid,
    orderId,
  });
}

async function confirmOrder(orderId, pedido) {
  const paidAt = timestamp();
  let codigoTarjeta = "";

  if (pedido.tipo === "pago_grupo_individual") {
    await confirmIndividualGroupPayment(pedido, paidAt);
  } else if (pedido.tipo === "grupo" || pedido.claseId === "reserva-grupo") {
    await confirmGroupReservation(orderId, pedido, paidAt);
  } else if (pedido.tipo === "tarjeta_regalo") {
    codigoTarjeta = await confirmGiftCard(orderId, pedido, paidAt);
  } else if (pedido.esBono && pedido.datosBono) {
    const bonoRef = adminDb.ref(`usuarios/${pedido.uid}/bonos/${orderId}`);
    const bonoSnapshot = await bonoRef.get();
    if (!bonoSnapshot.exists()) {
      await bonoRef.set({
        bonoId: orderId,
        uid: pedido.uid,
        ...pedido.datosBono,
        orderId,
        estadoPago: "pagado",
        procesado: true,
        creadoEn: pedido.datosBono.creadoEn || pedido.creadoEn || paidAt,
        actualizadoEn: paidAt,
      });
    }

    // La primera sesión del bono se reservó con la compra
    await confirmarPrimeraSesionBono({ orderId, uid: pedido.uid, paidAt, rutas: rutasDelPedido(pedido) });
    await avisar(pedido, {
      tipo: "bono",
      reserva: { ...pedido.datosBono, precioTotal: pedido.precioTotal ?? pedido.datosBono.precioTotal },
      uid: pedido.uid,
      orderId,
    });
  } else {
    const reservationSnapshot = await adminDb.ref("reservas").get();
    // Con pedido preparado por el servidor, solo las reservas que apuntó
    const rutas = rutasDelPedido(pedido);
    const coincidencias = findReservationUpdates(reservationSnapshot.val(), orderId).filter(
      (c) => !rutas || rutas.has(c.path)
    );
    const match = coincidencias[0];
    if (!match) throw new Error("No se encontró la reserva que corresponde al pedido.");

    const confirmed = {
      ...match.reservation,
      estadoPago: "pagado",
      estado: "Confirmada",
      procesado: true,
      webhookRecibidoEn: paidAt,
      actualizadoEn: paidAt,
      pagadoEn: paidAt,
    };
    const datosPago = {
      estadoPago: confirmed.estadoPago,
      estado: confirmed.estado,
      procesado: confirmed.procesado,
      webhookRecibidoEn: confirmed.webhookRecibidoEn,
      actualizadoEn: confirmed.actualizadoEn,
      pagadoEn: confirmed.pagadoEn,
    };
    const confirmacion = {};
    coincidencias.forEach((c) => {
      Object.entries(datosPago).forEach(([campo, valor]) => {
        confirmacion[`${c.path}/${campo}`] = valor;
      });
    });
    await adminDb.ref().update(confirmacion);
    await marcarSobreaforo(
      adminDb,
      coincidencias.map((c) => ({
        ruta: c.path,
        fecha: c.reservation.fecha,
        turno: c.reservation.turno,
        reservadaHasta: c.reservation.reservadaHasta,
        torno: c.reservation.incluyeTorno === true,
      }))
    );
    // Código de reserva para volver a ella sin sesión (si falla, se crea al pedirlo)
    try {
      const codigo = await asegurarCodigo(adminDb, {
        clave: orderId,
        datos: { tipo: "individual", orderId, ruta: match.path, uid: confirmed.uid || pedido.uid || "" },
      });
      await adminDb.ref(`${match.path}/codigoReserva`).set(codigo);
      confirmed.codigoReserva = codigo;
    } catch (error) {
      console.error("No se pudo asignar el código de reserva:", error);
    }

    await saveReservationToProfile(confirmed, pedido.uid || confirmed.uid, orderId, paidAt);
    await avisar(pedido, {
      reserva: confirmed,
      uid: pedido.uid || confirmed.uid,
      orderId,
    });
  }

  await adminDb.ref(`pedidosPendientes/${orderId}`).update({
    estadoPago: "pagado",
    procesado: true,
    simuladoPorAdministrador: true,
    pagadoEn: paidAt,
    actualizadoEn: paidAt,
  });
  return { codigoTarjeta };
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).send("Método no permitido.");

  try {
    const authorization = req.headers.authorization || "";
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (!match) return res.status(401).send("Autenticación requerida.");

    const decodedToken = await adminAuth.verifyIdToken(match[1]);
    if (!esTokenAdministrador(decodedToken)) {
      return res.status(403).send("Solo los administradores pueden simular pagos.");
    }

    const orderId = String(req.body?.orderId || "");
    if (!orderId) return res.status(400).send("Falta el identificador del pedido.");

    const pedidoRef = adminDb.ref(`pedidosPendientes/${orderId}`);
    const pedidoSnapshot = await pedidoRef.get();
    if (!pedidoSnapshot.exists()) {
      return res.status(404).send("No se encontró el pedido pendiente.");
    }

    const pedido = pedidoSnapshot.val() || {};
    if (pedido.uid !== decodedToken.uid) {
      return res.status(403).send("El pedido no pertenece a este administrador.");
    }
    if (pedido.procesado === true && pedido.estadoPago === "pagado") {
      return res.status(200).json({ ok: true });
    }

    // Para quién es la compra y cómo se ha cobrado (sin esto, queda como antes)
    let aConfirmar = pedido;
    let motivoSinCuenta = "";
    if (req.body?.compra) {
      const venta = await aplicarVentaAdmin({
        db: adminDb,
        auth: adminAuth,
        orderId,
        pedido,
        compra: req.body.compra,
        adminNombre: String(decodedToken.name || decodedToken.email || "").split(/[\s@]+/)[0],
        ahora: timestamp(),
      });
      if (!venta.ok) return res.status(venta.status).send(venta.error);
      aConfirmar = { ...venta.pedido, sinCorreo: !venta.enviarCorreo };
      motivoSinCuenta = venta.motivoSinCuenta;
    }

    const { codigoTarjeta } = await confirmOrder(orderId, aConfirmar);
    return res.status(200).json({ ok: true, codigoTarjeta, motivoSinCuenta });
  } catch (error) {
    console.error("Error al simular el pago de administrador:", error);
    return res.status(500).send(error.message || "No se pudo confirmar el pago de prueba.");
  }
}
