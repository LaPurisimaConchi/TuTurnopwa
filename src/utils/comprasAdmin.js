// src/utils/comprasAdmin.js
// Compras para el panel («Últimas compras» y /admin-compras), de la más reciente a la más
// antigua. Las mismas ventas que los ingresos (ventasPagadas, src/utils/ingresosMes.js): lo que
// se canjea con una tarjeta o se reserva con un bono no es otra compra. Sin SDK.
import { nombresDeTalleres, recorrerReservas } from "./estadisticasAdmin.js";
import { todasLasTarjetas, ventasPagadas } from "./ingresosMes.js";

export const TIPOS_COMPRA = {
  talleres: "Taller",
  grupos: "Grupo",
  bonos: "Bono",
  tarjetas: "Tarjeta regalo",
};

const primero = (...valores) => String(valores.find((v) => String(v || "").trim()) || "").trim();

const estaCancelada = (r) =>
  r?.cancelada === true || String(r?.estado || r?.estadoBono || "").toLowerCase().startsWith("cancelad");

// Detalle de cada compra en el panel
function rutaDeCompra({ tipo, id, venta, uid, grupoId, fecha }) {
  const de = encodeURIComponent;
  if (tipo === "grupos") return `/admin-detalle-grupo?id=${de(grupoId)}`;
  if (tipo === "bonos") return `/admin-detalle-bono?id=${de(id)}&uid=${de(uid)}`;
  if (tipo === "tarjetas") return `/admin-detalle-tarjeta-regalo?id=${de(venta.orderId || id)}`;
  return venta.orderId ? `/admin-detalle-reserva?id=${de(venta.orderId)}` : `/admin-reservas?fecha=${de(fecha)}`;
}

const mayuscula = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : "");

// Título y detalle por separado, para la lista de /admin-compras. Los grupos guardan en
// `clase` «Taller — Método — suplementos».
function textosDeCompra(tipo, r, producto) {
  if (tipo === "grupos") {
    const [titulo, ...resto] = producto.split(" — ");
    const partes = resto.filter((p) => p && p !== r.nombreSuplementos);
    return { titulo, detalle: [...partes, r.nombreGrupo ? `«${r.nombreGrupo}»` : ""].filter(Boolean).join(" · ") };
  }
  const detalle =
    tipo === "bonos"
      ? [Number(r.numeroClases) > 0 ? `${r.numeroClases} clases` : "", mayuscula(primero(r.modalidad))]
      : tipo === "tarjetas"
      ? [r.subtipo, r.nombreDestinatario ? `Para ${r.nombreDestinatario}` : ""]
      : [mayuscula(primero(r.metodo)), r.nombreTipoPieza];
  return { titulo: producto, detalle: detalle.filter((d) => d && d !== "—" && d !== "General").join(" · ") };
}

export function listaDeCompras({ reservasSnap, reservasGruposSnap, clasesSnap, usuariosSnap, tarjetasSnap }) {
  const usuarios = usuariosSnap?.val() || {};
  const nombreTaller = nombresDeTalleres(clasesSnap?.val() || {});
  const reservas = [];
  recorrerReservas(reservasSnap, (r) => {
    reservas.push(r);
  });

  return ventasPagadas({
    reservas,
    grupos: reservasGruposSnap?.val() || {},
    usuarios,
    tarjetas: todasLasTarjetas(tarjetasSnap?.val() || {}, usuarios),
  })
    .map((v) => {
      const { tipo, venta, grupo } = v;
      const usuario = usuarios[v.uid] || {};
      const contacto = grupo || venta;
      const producto =
        tipo === "talleres"
          ? primero(venta.clase, nombreTaller(venta.claseId, v.carpeta))
          : primero(contacto.clase, venta.nombreBono, TIPOS_COMPRA[tipo]);
      return {
        clave: `${tipo}|${v.uid}|${v.id}`,
        tipo,
        momento: v.momento,
        dia: v.dia,
        importe: v.cobrado,
        // Fecha y turno de la clase (los bonos y las tarjetas no tienen)
        fecha: v.fecha,
        turno: String(contacto.turno || v.turno || ""),
        plazas: Number(contacto.plazas) || 1,
        producto,
        ...textosDeCompra(tipo, contacto, producto),
        suplementos: primero(contacto.nombreSuplementos),
        invitado: usuario.invitado === true,
        nombre: primero(
          venta.nombreAsistente,
          contacto.nombre,
          contacto.nombreUsuario,
          contacto.nombreReserva,
          contacto.nombreOrganizador,
          venta.comprador?.nombre,
          usuario.nombre,
          contacto.nombreGrupo,
          contacto.email,
          usuario.email
        ),
        email: primero(contacto.email, venta.comprador?.email, usuario.email),
        telefono: primero(
          venta.telefonoAsistente,
          contacto.telefono,
          contacto.telefonoUsuario,
          contacto.telefonoOrganizador,
          venta.comprador?.telefono,
          usuario.telefono
        ),
        pedido: String(contacto.orderId || (tipo === "tarjetas" ? v.id : "") || ""),
        // El de reserva (K7M3-9QXP; bonos y tarjetas: useCodigosDePedidos) y el de canje (REGALO-…)
        codigos: [contacto.codigoReserva, tipo === "tarjetas" ? venta.codigo : ""].filter(Boolean),
        ventaAdmin: venta.ventaAdmin || null,
        cancelada: estaCancelada(contacto),
        ruta: rutaDeCompra(v),
      };
    })
    .sort((a, b) => (b.momento?.getTime() || 0) - (a.momento?.getTime() || 0));
}
