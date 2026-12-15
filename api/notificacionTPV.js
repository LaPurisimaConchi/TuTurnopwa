// api/notificacionTPV.js
// Aviso de Redsys cuando se paga un pedido. Esta URL es pública: solo se confirma
// un pedido si la firma del aviso es válida (api/_firmaRedsys.js).
import { adminDb } from "./_firebaseAdmin.js";
import { asegurarCodigo } from "./_codigosReserva.js";
import { confirmarPrimeraSesionBono } from "./_primeraSesionBono.js";
import { enviarCorreoReserva } from "./_correoReserva.js";
import { marcarSobreaforo } from "./_reservarServidor.js";
import { usaTorno } from "../src/utils/aforo.js";
import { firmaRedsysValida } from "./_firmaRedsys.js";
import { caducidadTarjetaNueva, generarCodigoTarjetaRegaloUnico } from "./_codigosTarjeta.js";
import { grupoDelPedido, rutasDelPedido } from "./_pedidoServidor.js";

export const config = { runtime: "nodejs" };

// Número de pedido de Redsys: de 4 a 12 caracteres alfanuméricos (los nuestros, 12 dígitos)
const PEDIDO_REDSYS = /^[0-9A-Za-z]{4,12}$/;

function isPaidResponse(data) {
  const raw = data.Ds_Response ?? data.DS_RESPONSE;
  const code = Number(raw);
  return Number.isFinite(code) && code >= 0 && code <= 99;
}

function getAmountCents(data) {
  const raw = data.Ds_Amount ?? data.DS_AMOUNT ?? data.ds_amount;
  const cents = Number(raw);
  return Number.isFinite(cents) ? cents : null;
}

// `rutas` (Set): solo esas reservas, las que apuntó el servidor al preparar el pago;
// null en pedidos de antes (todas las del número de pedido)
async function marcarReservaComoPagadaPorOrderId(orderId, timestamp, rutas = null) {
  const reservasRef = adminDb.ref("reservas");
  const snapshot = await reservasRef.get();

  if (!snapshot.exists()) return null;

  let reservaEncontrada = null;
  const updates = {};
  // Para detectar pagos que llegan con la plaza ya caducada (sobreaforo)
  const confirmadas = [];

  const pareceReservaDirecta = (obj) => {
    if (!obj || typeof obj !== "object") return false;

    return (
      "fecha" in obj ||
      "estado" in obj ||
      "estadoPago" in obj ||
      "uid" in obj ||
      "orderId" in obj
    );
  };
 
 

  const prepararActualizacion = (
    reserva,
    rutaBase,
    claseKey,
    fechaKey,
    turnoKey,
    metodoKey = ""
  ) => {
    updates[`${rutaBase}/estadoPago`] = "pagado";
    updates[`${rutaBase}/estado`] = "Confirmada";
    updates[`${rutaBase}/procesado`] = true;
    updates[`${rutaBase}/webhookRecibidoEn`] = timestamp;
    updates[`${rutaBase}/actualizadoEn`] = timestamp;
    updates[`${rutaBase}/pagadoEn`] = timestamp;

    confirmadas.push({
      ruta: rutaBase,
      fecha: reserva.fecha || fechaKey,
      turno: reserva.turno || turnoKey,
      reservadaHasta: reserva.reservadaHasta || "",
      torno: reserva.incluyeTorno === true,
    });

    // Con varios días (monográfico) se queda la reserva del primer día
    if (reservaEncontrada && (reserva.fecha || fechaKey) >= reservaEncontrada.fecha) return;

   reservaEncontrada = {
  ...reserva,
  rutaReserva: rutaBase,
  orderId: reserva.orderId || "",
  uid: reserva.uid || "",
  clase: reserva.clase || "",
  claseId: reserva.claseId || claseKey,
  fecha: reserva.fecha || fechaKey,
  turno: reserva.turno || turnoKey,
  metodo: reserva.metodo || metodoKey,
  plazas: Number(reserva.plazas || 1),
  precio: Number(
    reserva.precioTotal ?? reserva.precioUnitario ?? reserva.precio ?? 0
  ),
  precioUnitario: Number(reserva.precioUnitario ?? reserva.precio ?? 0),
  precioTotal: Number(
    reserva.precioTotal ?? reserva.precioUnitario ?? reserva.precio ?? 0
  ),
  estado: "Confirmada",
  estadoPago: "pagado",
  procesado: true,
  webhookRecibidoEn: timestamp,
  actualizadoEn: timestamp,
};
  };

  snapshot.forEach((claseSnap) => {
    claseSnap.forEach((fechaSnap) => {
      fechaSnap.forEach((turnoSnap) => {
        turnoSnap.forEach((childSnap) => {
          const childVal = childSnap.val();

          if (!childVal || typeof childVal !== "object") return;

          // Caso 1: reserva directa dentro del turno
          if (pareceReservaDirecta(childVal)) {
            const rutaBase = `reservas/${claseSnap.key}/${fechaSnap.key}/${turnoSnap.key}/${childSnap.key}`;
            if (childVal.orderId === orderId && (!rutas || rutas.has(rutaBase))) {
              prepararActualizacion(
                childVal,
                rutaBase,
                claseSnap.key,
                fechaSnap.key,
                turnoSnap.key,
                childVal.metodo || ""
              );
            }
            return;
          }

          // Caso 2: estructura con método -> reservaId
          childSnap.forEach((reservaSnap) => {
            const reserva = reservaSnap.val();
            const rutaBase = `reservas/${claseSnap.key}/${fechaSnap.key}/${turnoSnap.key}/${childSnap.key}/${reservaSnap.key}`;

            if (reserva?.orderId === orderId && (!rutas || rutas.has(rutaBase))) {
              prepararActualizacion(
                reserva,
                rutaBase,
                claseSnap.key,
                fechaSnap.key,
                turnoSnap.key,
                childSnap.key
              );
            }
          });
        });
      });
    });
  });

  if (reservaEncontrada) {
    await adminDb.ref().update(updates);
    await marcarSobreaforo(adminDb, confirmadas);
  }

  return reservaEncontrada;
}

// Código de reserva (api/_codigosReserva.js) de una reserva que acaba de pagarse.
// Si falla no debe afectar al pago: se vuelve a crear al pedirlo (api/codigo-reserva.js).
async function asignarCodigoReserva(reserva) {
  try {
    const esGrupo = !!reserva.id && !reserva.rutaReserva;
    const uid = reserva.uid || "";

    const codigo = await asegurarCodigo(
      adminDb,
      esGrupo
        ? { clave: `grupo_${reserva.id}`, datos: { tipo: "grupo", grupoId: reserva.id, uid } }
        : {
            clave: reserva.orderId,
            datos: { tipo: "individual", orderId: reserva.orderId, ruta: reserva.rutaReserva, uid },
          }
    );

    await adminDb
      .ref(`${esGrupo ? `reservasGrupos/${reserva.id}` : reserva.rutaReserva}/codigoReserva`)
      .set(codigo);

    return codigo;
  } catch (error) {
    console.error("No se pudo asignar el código de reserva:", error);
    return "";
  }
}

async function marcarReservaGrupoComoPagada(orderId, timestamp, soloGrupoId = null) {
  const reservasGruposRef = adminDb.ref("reservasGrupos");
  const snapshot = await reservasGruposRef.get();

  if (!snapshot.exists()) return null;

  let reservaEncontrada = null;
  const updates = {};
  // Para detectar pagos que llegan con la plaza ya caducada (sobreaforo)
  const confirmadas = [];

  snapshot.forEach((grupoSnap) => {
    const grupo = grupoSnap.val();

    if (!grupo || typeof grupo !== "object") return;

    if (grupo.orderId === orderId && (soloGrupoId === null || grupoSnap.key === soloGrupoId)) {
      const rutaBase = `reservasGrupos/${grupoSnap.key}`;

      updates[`${rutaBase}/estadoPago`] = "pagado";
      updates[`${rutaBase}/estado`] = "Confirmada";
      updates[`${rutaBase}/procesado`] = true;
      updates[`${rutaBase}/webhookRecibidoEn`] = timestamp;
      updates[`${rutaBase}/actualizadoEn`] = timestamp;
      updates[`${rutaBase}/pagadoEn`] = timestamp;

      confirmadas.push({
        ruta: rutaBase,
        fecha: grupo.fecha || "",
        turno: grupo.turno || "",
        reservadaHasta: grupo.reservadaHasta || "",
        torno: usaTorno(grupo),
      });

      reservaEncontrada = {
        ...grupo,
        id: grupoSnap.key,
        orderId: grupo.orderId || "",
        uid: grupo.uid || "",
        clase: grupo.clase || "Reserva de grupo",
        claseId: grupo.claseId || "reserva-grupo",
        fecha: grupo.fecha || "",
        turno: grupo.turno || "",
        metodo: grupo.metodo || "grupo",
        plazas: Number(grupo.plazas || 1),
        precio: Number(
          grupo.precioTotal ?? grupo.precioUnitario ?? grupo.precio ?? 0
        ),
        precioUnitario: Number(grupo.precioUnitario ?? grupo.precio ?? 0),
        precioTotal: Number(
          grupo.precioTotal ?? grupo.precioUnitario ?? grupo.precio ?? 0
        ),
        estado: "Confirmada",
        estadoPago: "pagado",
        procesado: true,
        webhookRecibidoEn: timestamp,
        actualizadoEn: timestamp,
      };
    }
  });

  if (reservaEncontrada) {
    await adminDb.ref().update(updates);
    await marcarSobreaforo(adminDb, confirmadas);
  }

  return reservaEncontrada;
}
async function guardarTarjetaRegaloPagada(orderId, pedido, timestamp) {
  const codigo = await generarCodigoTarjetaRegaloUnico(adminDb);

  const tarjetaData = {
    id: orderId,
    orderId,
    codigo,
    uidComprador: pedido.uid || "",
    tipo: "tarjeta_regalo",
    clase: pedido.clase || "Tarjeta regalo",
    claseId: pedido.claseId || "",
    subtipo: pedido.subtipo || "",
    tipoPieza: pedido.tipoPieza || "",
    metodo: pedido.metodo || "",
    // Suplementos que paga la tarjeta: al canjearla pasan a la reserva
    ...(pedido.suplementos ? { suplementos: pedido.suplementos, nombreSuplementos: pedido.nombreSuplementos || "" } : {}),
    precioTotal: Number(pedido.precioTotal ?? 0),
    precioOriginal: Number(pedido.precioOriginal ?? 0),
    plazas: Number(pedido.plazas ?? 1),
    numeroClases: Number(pedido.numeroClases ?? 0),
    estadoPago: "pagado",
    estadoCanje: "pendiente",
    procesado: true,
    fechaCompra: timestamp,
    fechaCaducidad: await caducidadTarjetaNueva(adminDb, timestamp),
    creadoEn: pedido.creadoEn || timestamp,
    actualizadoEn: timestamp,
    desdeTarjeta: false,
    emailDestinatario: pedido.emailDestinatario || "",
    nombreDestinatario: pedido.nombreDestinatario || "",
    mensajePersonalizado: pedido.mensajePersonalizado || "",
  };

  await adminDb.ref(`tarjetasRegalo/${orderId}`).set(tarjetaData);
  await adminDb.ref(`codigosTarjetaRegalo/${codigo}`).set(orderId);

  if (pedido.uid) {
    await adminDb.ref(`usuarios/${pedido.uid}/tarjetasRegalo/${orderId}`).set(tarjetaData);
  }

  return tarjetaData;
}
async function guardarBonoPagado(orderId, pedido, timestamp) {
  if (!pedido?.uid || !pedido?.datosBono) return null;

  const bonoRef = adminDb.ref(`usuarios/${pedido.uid}/bonos/${orderId}`);
  const bonoSnap = await bonoRef.get();

  if (bonoSnap.exists()) {
    const bonoExistente = bonoSnap.val() || {};
    return {
      ...bonoExistente,
      bonoId: bonoExistente.bonoId || orderId,
      orderId: bonoExistente.orderId || orderId,
      uid: bonoExistente.uid || pedido.uid,
    };
  }

  const bonoData = {
    bonoId: orderId,
    uid: pedido.uid,
    ...pedido.datosBono,
    orderId,
    estadoPago: "pagado",
    procesado: true,
    creadoEn:
      pedido?.datosBono?.creadoEn || pedido?.creadoEn || timestamp,
    actualizadoEn: timestamp,
  };

  await bonoRef.set(bonoData);

  return bonoData;
}

async function guardarReservaEnPerfilUsuario(reserva) {
  if (!reserva?.uid || !reserva?.orderId) return;

  const listaRef = adminDb.ref(`usuarios/${reserva.uid}/listaReservas`);
  const listaSnap = await listaRef.get();

  let yaExiste = false;

  if (listaSnap.exists()) {
    listaSnap.forEach((itemSnap) => {
      const item = itemSnap.val();
      if (item?.orderId === reserva.orderId) {
        yaExiste = true;
      }
    });
  }

  if (!yaExiste) {
    await listaRef.push({
      clase: reserva.clase || "",
      claseId: reserva.claseId || "",
      fecha: reserva.fecha || "",
      turno: reserva.turno || "",
      metodo: reserva.metodo || "",
      plazas: Number(reserva.plazas || 1),
      precio: Number(reserva.precio ?? 0),
      precioUnitario: Number(reserva.precioUnitario ?? 0),
      precioTotal: Number(reserva.precioTotal ?? 0),
      estado: "Confirmada",
      estadoPago: "pagado",
      orderId: reserva.orderId,
      timestamp: reserva.timestamp || new Date().toISOString(),
      actualizadoEn: reserva.actualizadoEn || new Date().toISOString(),
      desdeTarjeta: !!reserva.desdeTarjeta,
      nombreTipoClase: reserva.nombreTipoClase || "",
      tipoClase: reserva.tipoClase || "",
      // La opción elegida (variante de la ficha: «tumba», «mediana»…) y su nombre
      tipoPieza: reserva.tipoPieza || "",
      nombreTipoPieza: reserva.nombreTipoPieza || "",
      nombreSuplementos: reserva.nombreSuplementos || "",
      codigoReserva: reserva.codigoReserva || "",
    });
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();

  try {
    const { Ds_MerchantParameters, Ds_Signature } = req.body || {};

    if (!Ds_MerchantParameters || !Ds_Signature) {
      console.warn("TPV notify: faltan parámetros");
      return res.status(200).send("BAD");
    }

    const timestamp = new Date().toISOString();

    const decoded = JSON.parse(
      Buffer.from(Ds_MerchantParameters, "base64").toString("utf8")
    );

    const order =
      decoded.Ds_Order ||
      decoded.DS_ORDER ||
      decoded.DS_MERCHANT_ORDER;

    if (!order || !PEDIDO_REDSYS.test(String(order))) {
      console.warn("TPV notify: falta order o no es válido");
      return res.status(200).send("BAD");
    }

    const signOk = firmaRedsysValida(Ds_MerchantParameters, String(order), Ds_Signature);

    const paidOk = isPaidResponse(decoded);
    const amountCentsRedsys = getAmountCents(decoded);

    console.log("TPV notify:", {
      signOk,
      paidOk,
      order,
      responseCode: decoded.Ds_Response ?? decoded.DS_RESPONSE,
      amountCentsRedsys,
    });

    const ref = adminDb.ref(`pedidosPendientes/${order}`);
    const snap = await ref.get();

    if (!snap.exists()) {
      console.warn("Pedido no encontrado:", order);
      return res.status(200).send("OK");
    }

    const pedido = snap.val();

    if (pedido?.procesado === true) {
      console.log("Pedido ya procesado:", order);
      return res.status(200).send("OK");
    }

    // Sin firma válida el aviso no viene de Redsys (o la clave no es la del TPV):
    // no se confirma nada. Solo se deja la marca para que el estudio lo vea.
    if (!signOk) {
      console.warn("TPV notify: firma no válida, aviso ignorado:", order);
      await ref.update({
        firmaValida: false,
        firmaError: "Firma Redsys no válida: aviso ignorado",
        avisoRechazadoEn: timestamp,
      });
      return res.status(403).send("BAD");
    }

    const precioTotal = Number(pedido?.precioTotal ?? 0);
    const amountCentsPedido = Math.round(precioTotal * 100);
    const amountMatches =
      amountCentsRedsys !== null && amountCentsPedido === amountCentsRedsys;

    const aceptarPago = paidOk && amountMatches;

if (aceptarPago) {
   await ref.update({
  estadoPago: "pagado",
  procesado: false,
  firmaValida: true,
  firmaError: "",
  responseCode: String(decoded.Ds_Response ?? decoded.DS_RESPONSE ?? ""),
  amountCentsRedsys,
  amountCentsPedido,
  webhookRecibidoEn: timestamp,
  actualizadoEn: timestamp,
});
async function confirmarPagoIndividualGrupo(pedido, timestamp) {
  if (
    !pedido?.grupoId ||
    !pedido?.pagoIndividualId ||
    !pedido?.orderId
  ) {
    return false;
  }

  const grupoRef = adminDb.ref(`reservasGrupos/${pedido.grupoId}`);
  const grupoSnap = await grupoRef.get();

  if (!grupoSnap.exists()) {
    return false;
  }

  const grupo = grupoSnap.val() || {};

  const pagoRef = adminDb.ref(
    `reservasGrupos/${pedido.grupoId}/pagosIndividuales/${pedido.pagoIndividualId}`
  );

  const pagoSnap = await pagoRef.get();

  if (!pagoSnap.exists()) {
    return false;
  }

  const pago = pagoSnap.val() || {};

  if (pago.estadoPago === "pagado") {
    return true;
  }

  const importePagado = Number(pago.importe || 0);

  const plazasPagadasActuales = Number(grupo.plazasPagadas || 0);
  const plazasTotales = Number(grupo.plazas || 0);

  const nuevoTotalPagado =
    Number(grupo.totalPagado || 0) + importePagado;

  const nuevoTotalPendiente = Math.max(
    0,
    Number(grupo.precioTotal || 0) - nuevoTotalPagado
  );

  const nuevasPlazasPagadas = plazasPagadasActuales + 1;
  const nuevasPlazasPendientes = Math.max(
    0,
    plazasTotales - nuevasPlazasPagadas
  );

  const grupoCompleto =
    nuevasPlazasPagadas >= plazasTotales;

  await adminDb.ref().update({
    [`reservasGrupos/${pedido.grupoId}/pagosIndividuales/${pedido.pagoIndividualId}/estadoPago`]:
      "pagado",

    [`reservasGrupos/${pedido.grupoId}/pagosIndividuales/${pedido.pagoIndividualId}/pagadoEn`]:
      timestamp,

    [`reservasGrupos/${pedido.grupoId}/plazasPagadas`]:
      nuevasPlazasPagadas,

    [`reservasGrupos/${pedido.grupoId}/plazasPendientes`]:
      nuevasPlazasPendientes,

    [`reservasGrupos/${pedido.grupoId}/totalPagado`]:
      nuevoTotalPagado,

    [`reservasGrupos/${pedido.grupoId}/totalPendiente`]:
      nuevoTotalPendiente,

    [`reservasGrupos/${pedido.grupoId}/actualizadoEn`]:
      timestamp,

    ...(grupoCompleto
      ? {
          [`reservasGrupos/${pedido.grupoId}/estado`]:
            "Confirmada",

          [`reservasGrupos/${pedido.grupoId}/estadoPago`]:
            "pagado",

          [`reservasGrupos/${pedido.grupoId}/pagadoEn`]:
            timestamp,
        }
      : {}),
  });

  return true;
}

if (pedido?.tipo === "pago_grupo_individual") {
  const pagoGrupoActualizado = await confirmarPagoIndividualGrupo(
    pedido,
    timestamp
  );

  console.log("Pago individual de grupo actualizado:", {
    order,
    grupoId: pedido.grupoId,
    pagoIndividualId: pedido.pagoIndividualId,
    actualizado: pagoGrupoActualizado,
  });

  await ref.update({
    procesado: true,
    actualizadoEn: timestamp,
  });

  return res.status(200).send("OK");
}
      if (pedido?.tipo === "tarjeta_regalo") {
        const tarjetaGuardada = await guardarTarjetaRegaloPagada(order, pedido, timestamp);

        console.log("Tarjeta regalo guardada en /tarjetasRegalo:", {
          order,
          codigo: tarjetaGuardada.codigo,
          plazas: tarjetaGuardada.plazas,
        });

        await enviarCorreoReserva({
          tipo: "tarjeta_regalo",
          reserva: tarjetaGuardada,
          uid: pedido.uid || "",
          orderId: order,
        });

        // Evita generar otro código si Redsys repite la notificación
        await ref.update({
          procesado: true,
          actualizadoEn: timestamp,
        });

        return res.status(200).send("OK");
      }

            if (pedido?.esBono && pedido?.datosBono) {
        const bonoGuardado = await guardarBonoPagado(order, pedido, timestamp);

        console.log("Bono guardado en /usuarios/{uid}/bonos:", {
          order,
          bonoId: bonoGuardado?.bonoId || order,
          uid: pedido.uid,
        });

        if (bonoGuardado) {
          // La primera sesión del bono se reservó con la compra: se confirma
          // ahora que está pagado (si algo falla, Redsys reintenta el aviso)
          const primeraSesion = await confirmarPrimeraSesionBono({
            orderId: order,
            uid: pedido.uid,
            paidAt: timestamp,
            rutas: rutasDelPedido(pedido),
          });

          console.log("Primera sesión del bono:", {
            order,
            confirmada: !!primeraSesion,
          });

          await enviarCorreoReserva({
            tipo: "bono",
            reserva: bonoGuardado,
            uid: pedido.uid || "",
            orderId: order,
          });

          await ref.update({
            procesado: true,
            actualizadoEn: timestamp,
          });
        }

        return res.status(200).send("OK");
      }
      let reservaActualizada = await marcarReservaComoPagadaPorOrderId(
        order,
        timestamp,
        rutasDelPedido(pedido)
      );

if (!reservaActualizada && grupoDelPedido(pedido) !== "") {
  reservaActualizada = await marcarReservaGrupoComoPagada(order, timestamp, grupoDelPedido(pedido));
}

     if (reservaActualizada) {
  reservaActualizada.codigoReserva = await asignarCodigoReserva(reservaActualizada);

  await guardarReservaEnPerfilUsuario({
    ...reservaActualizada,
    uid: reservaActualizada.uid || pedido.uid || "",
    clase: reservaActualizada.clase || pedido.clase || "",
    claseId: reservaActualizada.claseId || pedido.claseId || "",
    fecha: reservaActualizada.fecha || pedido.fecha || "",
    turno: reservaActualizada.turno || pedido.turno || "",
    metodo: reservaActualizada.metodo || pedido.metodo || "",
    plazas: Number(reservaActualizada.plazas || pedido.plazas || 1),
    precio: Number(
      reservaActualizada.precio ??
        reservaActualizada.precioTotal ??
        pedido.precioTotal ??
        0
    ),
    precioUnitario: Number(
      reservaActualizada.precioUnitario ??
        pedido.precioUnitario ??
        pedido.precio ??
        0
    ),
    precioTotal: Number(
      reservaActualizada.precioTotal ??
        pedido.precioTotal ??
        pedido.precio ??
        0
    ),
    nombreTipoClase:
      reservaActualizada.nombreTipoClase || pedido.subtipo || "",
    tipoClase:
      reservaActualizada.tipoClase || pedido.tipoPieza || "",
    actualizadoEn: timestamp,
  });
}

     if (reservaActualizada) {
  // Correo de confirmación (una sola vez por pedido; si falla no afecta al pago)
  await enviarCorreoReserva({
    reserva: { ...reservaActualizada, clase: reservaActualizada.clase || pedido.clase || "" },
    uid: reservaActualizada.uid || pedido.uid || "",
    orderId: order,
  });
}

     console.log("Reserva actualizada tras webhook:", {
  order,
  reservaActualizada: !!reservaActualizada,
});

await ref.update({
  procesado: true,
  actualizadoEn: timestamp,
});

return res.status(200).send("OK");

      
    }

    await ref.update({
      estadoPago: "rechazado",
      procesado: false,
      firmaValida: true,
      firmaError: "",
      responseCode: String(decoded.Ds_Response ?? decoded.DS_RESPONSE ?? ""),
      amountCentsRedsys,
      amountCentsPedido,
      webhookRecibidoEn: timestamp,
      actualizadoEn: timestamp,
    });

    return res.status(200).send("OK");
  } catch (err) {
    console.error("Error en notificacionTPV:", err);
    return res.status(200).send("BAD");
  }
}