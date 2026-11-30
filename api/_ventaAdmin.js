// api/_ventaAdmin.js
// Antes de confirmar el pago simulado de un administrador (api/pago-admin.js), apunta a
// quién va la compra y cómo se ha cobrado. La reserva, el grupo, el bono o la tarjeta
// pasan a nombre del cliente: con su uid si el correo tiene cuenta y, si no, sin uid y
// con sus datos de contacto (entra en «Gestionar reserva» con código y correo).
// No cuenta como función de Vercel (empieza por _).
import { cobroPorId, leerImporte } from "../src/utils/ventaAdmin.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const fallo = (error, status = 400) => ({ ok: false, status, error });

const texto = (valor, max) =>
  [...String(valor ?? "")]
    .map((c) => (c.charCodeAt(0) < 32 ? " " : c))
    .join("")
    .trim()
    .slice(0, max);

// Valida lo que manda la pantalla. `total` es el importe del pedido (el del servidor).
export function leerCompra(compra, total) {
  const destino = compra?.destino === "cliente" ? "cliente" : "propia";
  const cobro = cobroPorId(String(compra?.cobro || ""));
  if (!cobro) return fallo("Elige cómo se ha cobrado.");

  let importe = 0;
  if (cobro.cuenta) {
    const escrito = String(compra?.importe ?? "").trim();
    importe = escrito ? leerImporte(escrito) : Number(total) || 0;
    if (importe === null) return fallo("El importe cobrado no es válido.");
  }

  const cliente = {
    nombre: texto(compra?.cliente?.nombre, 80),
    email: texto(compra?.cliente?.email, 120).toLowerCase(),
    telefono: texto(compra?.cliente?.telefono, 30),
  };
  const enviarCorreo = compra?.enviarCorreo !== false;

  if (destino === "cliente") {
    if (!cliente.nombre) return fallo("Escribe el nombre del cliente.");
    if (cliente.email && !EMAIL.test(cliente.email)) return fallo("El correo del cliente no es válido.");
    if (enviarCorreo && !cliente.email) {
      return fallo("Falta el correo del cliente (o desmarca el envío de la confirmación).");
    }
  }

  return { ok: true, destino, cobro, importe, cliente, enviarCorreo };
}

// Cuenta registrada de ese correo, solo si puede usarla: correo confirmado o cuenta
// anterior a la confirmación (si no, cualquiera podría haberla creado con ese correo)
async function cuentaDelCliente(db, auth, email) {
  if (!email) return { uid: "", motivo: "sin_cuenta" };
  let cuenta;
  try {
    cuenta = await auth.getUserByEmail(email);
  } catch (error) {
    if (error?.code === "auth/user-not-found") return { uid: "", motivo: "sin_cuenta" };
    throw error;
  }
  if (!cuenta.emailVerified) {
    const anterior = await db.ref(`usuarios/${cuenta.uid}/cuentaAnterior`).get();
    if (anterior.val() !== true) return { uid: "", motivo: "sin_confirmar" };
  }
  return { uid: cuenta.uid, motivo: "" };
}

const listaDe = (valor) => (Array.isArray(valor) ? valor : Object.values(valor || {})).map(String);

// Devuelve el pedido tal como hay que confirmarlo (uid del cliente) y deja escritas la
// venta y el contacto en lo que ya existe (reservas pendientes, grupo, pedido).
export async function aplicarVentaAdmin({ db, auth, orderId, pedido, compra, adminNombre, ahora }) {
  const leida = leerCompra(compra, pedido.precioTotal);
  if (!leida.ok) return leida;
  if (pedido.tipo === "pago_grupo_individual") {
    return fallo("El pago individual de un grupo no admite datos de venta.");
  }

  const { destino, cobro, importe, cliente, enviarCorreo } = leida;
  const venta = {
    destino,
    cobro: cobro.id,
    cuentaIngresos: cobro.cuenta,
    importe,
    registradaPor: texto(adminNombre, 40) || "Administración",
    registradaEn: ahora,
  };

  let uid = pedido.uid;
  let contacto = null;
  let motivoSinCuenta = "";
  if (destino === "cliente") {
    const cuenta = await cuentaDelCliente(db, auth, cliente.email);
    uid = cuenta.uid;
    motivoSinCuenta = cuenta.motivo;
    if (pedido.esBono && !uid) {
      return fallo(
        cuenta.motivo === "sin_confirmar"
          ? "Esa cuenta aún no ha confirmado su correo. El bono necesita una cuenta confirmada."
          : "El bono se gestiona desde el perfil: el cliente tiene que tener cuenta con ese correo.",
        409
      );
    }
    contacto = cliente;
  }

  const escritura = {};
  const rutas = listaDe(pedido.reservasPedido);

  for (const [indice, ruta] of rutas.entries()) {
    const snap = await db.ref(ruta).get();
    if (!snap.exists()) continue;
    const reserva = snap.val() || {};
    // El importe va en la primera sesión (como el precio) y, en un bono, solo si su
    // primera sesión lleva precio
    const llevaImporte = pedido.esBono
      ? Number(reserva.precioTotal || reserva.precio || 0) > 0
      : indice === 0;
    escritura[`${ruta}/ventaAdmin`] = { ...venta, importe: llevaImporte ? importe : 0 };
    if (contacto) {
      Object.assign(escritura, {
        [`${ruta}/uid`]: uid,
        [`${ruta}/nombre`]: contacto.nombre,
        [`${ruta}/email`]: contacto.email,
        [`${ruta}/telefono`]: contacto.telefono,
        [`${ruta}/nombreUsuario`]: null,
        [`${ruta}/telefonoUsuario`]: null,
      });
    }
  }

  if (pedido.tipo === "grupo" && pedido.grupoId) {
    const ruta = `reservasGrupos/${pedido.grupoId}`;
    escritura[`${ruta}/ventaAdmin`] = venta;
    if (contacto) {
      Object.assign(escritura, {
        [`${ruta}/uid`]: uid,
        [`${ruta}/nombreReserva`]: contacto.nombre,
        [`${ruta}/nombreOrganizador`]: contacto.nombre,
        [`${ruta}/email`]: contacto.email,
        [`${ruta}/telefono`]: contacto.telefono,
        [`${ruta}/telefonoOrganizador`]: contacto.telefono,
      });
    }
  }

  // El pedido sigue a nombre del administrador (es quien puede reintentarlo)
  escritura[`pedidosPendientes/${orderId}/ventaAdmin`] = venta;
  if (contacto) escritura[`pedidosPendientes/${orderId}/cliente`] = { ...contacto, uid };
  await db.ref().update(escritura);

  return {
    ok: true,
    enviarCorreo,
    motivoSinCuenta,
    pedido: {
      ...pedido,
      uid,
      ventaAdmin: venta,
      ...(contacto ? { comprador: contacto } : {}),
      ...(pedido.datosBono
        ? { datosBono: { ...pedido.datosBono, ventaAdmin: venta } }
        : {}),
    },
  };
}
