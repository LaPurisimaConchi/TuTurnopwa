// src/utils/ventaAdmin.js
// Compras que hace un administrador sin pasar por el TPV: para quién son, cómo se han
// cobrado y cuánto cuentan en los ingresos del panel. Sin SDK: lo usan web y servidor.
// El servidor (api/_ventaAdmin.js) guarda en la reserva, grupo, bono o tarjeta:
//   ventaAdmin: { destino, cobro, cuentaIngresos, importe, registradaPor, registradaEn }

export const COBROS = [
  { id: "efectivo", etiqueta: "Efectivo", cuenta: true },
  { id: "bizum", etiqueta: "Bizum", cuenta: true },
  { id: "datafono", etiqueta: "Datáfono", cuenta: true },
  { id: "transferencia", etiqueta: "Transferencia", cuenta: true },
  { id: "cortesia", etiqueta: "Invitación o cortesía", corta: "Cortesía", cuenta: false },
  { id: "prueba", etiqueta: "Prueba", cuenta: false },
];

export const cobroPorId = (id) => COBROS.find((c) => c.id === id) || null;

export const IMPORTE_MAXIMO = 100000;

// Lo que suma una reserva, grupo o tarjeta en los ingresos: lo que diga su venta de
// administración y, si no es una, el importe de siempre
export function importeIngresado(registro, importeNormal) {
  const venta = registro?.ventaAdmin;
  if (!venta) return Number(importeNormal) || 0;
  return venta.cuentaIngresos === true ? Number(venta.importe) || 0 : 0;
}

// Lo que suma una tarjeta regalo: lo cobrado menos lo que se haya descontado al cancelarla
// (`descuentoIngresos: { importe, por, en }`, solo lo escribe el servidor)
export function ingresoDeTarjeta(tarjeta) {
  const cobrado = importeIngresado(tarjeta, tarjeta?.precioTotal);
  const descontado = tarjeta?.cancelada === true ? Number(tarjeta.descuentoIngresos?.importe) || 0 : 0;
  return Math.max(0, cobrado - descontado);
}

// Importe escrito a mano ("40", "40,50"); null si no es válido
export function leerImporte(valor) {
  const texto = String(valor ?? "").trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(texto)) return null;
  const numero = Number(texto);
  return numero <= IMPORTE_MAXIMO ? numero : null;
}

// Estado inicial del bloque del resumen de pago (components/VentaAdmin.jsx)
export const VENTA_INICIAL = {
  destino: "propia",
  cobro: "prueba",
  importe: "",
  cliente: { nombre: "", email: "", telefono: "" },
  enviarCorreo: true,
};

// Qué falta para poder confirmar ("" si está completa)
export function errorVentaAdmin(venta, { esBono = false } = {}) {
  const cobro = cobroPorId(venta.cobro);
  if (!cobro) return "Elige cómo se ha cobrado.";
  if (cobro.cuenta && venta.importe.trim() && leerImporte(venta.importe) === null) {
    return "El importe cobrado no es válido.";
  }
  if (venta.destino !== "cliente") return "";
  const email = venta.cliente.email.trim();
  if (!venta.cliente.nombre.trim()) return "Escribe el nombre del cliente.";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "El correo del cliente no es válido.";
  if (esBono && !email) return "Un bono necesita el correo de la cuenta del cliente.";
  if (venta.enviarCorreo && !email) return "Falta el correo del cliente (o desmarca el envío).";
  return "";
}
