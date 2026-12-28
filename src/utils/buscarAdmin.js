// src/utils/buscarAdmin.js
// Buscador común de las listas del panel (reservas, compras, tarjetas regalo y bonos): no
// distingue mayúsculas, tildes, guiones ni espacios de los códigos y teléfonos. Sin SDK.

export const normalizar = (texto) =>
  String(texto ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

// «k7m3 9qxp» → «K7M39QXP»
export const limpiarCodigo = (valor) => String(valor ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// Código de reserva como lo ve el cliente: K7M3-9QXP (api/_codigosReserva.js)
export function formatearCodigoReserva(valor) {
  const codigo = limpiarCodigo(valor);
  return codigo.length === 8 ? `${codigo.slice(0, 4)}-${codigo.slice(4)}` : codigo;
}

// `textos`: nombre, correo, taller, pedido… · `codigos`: de reserva y de tarjeta regalo
export function coincideBusqueda(busqueda, { textos = [], codigos = [], telefonos = [] }) {
  const buscado = normalizar(busqueda);
  if (!buscado) return true;
  if (textos.some((texto) => normalizar(texto).includes(buscado))) return true;

  // Desde 4 caracteres, para que una palabra corta no coincida por casualidad
  const codigo = limpiarCodigo(busqueda);
  if (codigo.length >= 4 && codigos.some((c) => limpiarCodigo(c).includes(codigo))) return true;

  if (!/^\+?[\d\s().-]+$/.test(buscado)) return false;
  const telefono = buscado.replace(/\D/g, "").replace(/^34(?=\d{9}$)/, "");
  return telefono.length >= 3 && telefonos.some((t) => String(t ?? "").replace(/\D/g, "").includes(telefono));
}
