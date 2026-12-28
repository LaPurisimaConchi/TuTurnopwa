// src/components/ListaComprasAdmin.jsx
// Lista de /admin-compras con el diseño de la de reservas (ListaReservasAdmin): agrupada por
// día de compra, con la hora a la izquierda, el producto, el cliente y el importe.
import React from "react";
import { fechaDMA, fechaHoraLegible } from "../utils/formatoFecha";
import { euros } from "../utils/formatoPrecio";
import { TIPOS_COMPRA } from "../utils/comprasAdmin";
import EtiquetaInvitado from "./EtiquetaInvitado";
import EtiquetaVentaAdmin from "./EtiquetaVentaAdmin";
import EtiquetasSuplementos from "./EtiquetasSuplementos";
import IconoWhatsApp from "./IconoWhatsApp";
import { estilos, tituloDia, TONOS_ESTADO } from "./listaAdmin";

const Chip = ({ children, tono = estilos.chipNeutro, style }) => (
  <span style={{ ...estilos.chip, ...tono, ...style }}>{children}</span>
);

function FilaCompraAdmin({ c, esMovil, onAbrir }) {
  const hora = c.momento ? fechaHoraLegible(c.momento.toISOString()).split(", ")[1] : "—";
  const telefono = c.telefono.replace(/\D/g, "").replace(/^34(?=\d{9}$)/, "");
  const gris = c.cancelada ? { color: "#8a7f74" } : null;
  const clase = c.fecha ? `Clase: ${[fechaDMA(c.fecha), c.turno].filter(Boolean).join(" · ")}` : "";

  const compra = (
    <div style={{ minWidth: 0 }}>
      <div style={{ ...estilos.titulo, ...gris }}>
        {c.titulo}
        {c.titulo !== TIPOS_COMPRA[c.tipo] && <Chip style={{ marginLeft: 6 }}>{TIPOS_COMPRA[c.tipo]}</Chip>}
      </div>
      {c.detalle && <div style={estilos.suave}>{c.detalle}</div>}
      {clase && <div style={estilos.suave}>{clase}</div>}
      <EtiquetasSuplementos texto={c.suplementos} />
    </div>
  );

  const cliente = (
    <div style={{ minWidth: 0 }}>
      <div style={{ ...estilos.nombre, ...gris }}>
        {c.nombre || "Sin nombre"}
        <EtiquetaInvitado invitado={c.invitado} />
        <EtiquetaVentaAdmin venta={c.ventaAdmin} />
      </div>
      <div style={estilos.suave}>
        {c.telefono || "Sin teléfono"}
        {telefono && (
          <a
            href={`https://wa.me/34${telefono}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            style={estilos.whatsapp}
            aria-label={`Escribir por WhatsApp a ${c.nombre || "el cliente"}`}
            title="WhatsApp"
          >
            <IconoWhatsApp tamano={16} />
          </a>
        )}
      </div>
    </div>
  );

  const estado = c.cancelada ? <Chip tono={TONOS_ESTADO.Cancelada}>Cancelada</Chip> : null;

  // Sin tachar aunque esté cancelada: el importe sigue sumando en el total
  const importe = (
    <div style={esMovil ? estilos.importeMovil : estilos.importe}>
      <span style={{ ...estilos.precio, ...gris }}>{euros(c.importe)}</span>
      {c.fecha && (
        <span style={estilos.suave}>
          {c.plazas} {c.plazas === 1 ? "plaza" : "plazas"}
        </span>
      )}
    </div>
  );

  const comun = {
    role: "button",
    tabIndex: 0,
    onClick: () => onAbrir(c),
    onKeyDown: (e) => {
      // El enlace de WhatsApp va dentro de la fila: su Enter no la abre
      if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      onAbrir(c);
    },
  };

  const horaFila = (
    <div style={{ ...estilos.hora, ...gris }}>
      <span style={estilos.horaInicio}>{hora}</span>
    </div>
  );

  if (esMovil) {
    return (
      <div {...comun} style={{ ...estilos.filaMovil, ...(c.cancelada ? estilos.filaCancelada : null) }}>
        <div style={estilos.filaMovilArriba}>
          {horaFila}
          {estado}
        </div>
        {compra}
        <div style={estilos.filaMovilAbajo}>
          {cliente}
          {importe}
        </div>
      </div>
    );
  }

  return (
    <div {...comun} style={{ ...estilos.fila, ...(c.cancelada ? estilos.filaCancelada : null) }}>
      {horaFila}
      {compra}
      {cliente}
      <div style={estilos.derecha}>
        {estado}
        {importe}
      </div>
    </div>
  );
}

// `dias`: [{ dia, compras, numero, total }], con el recuento del día entero aunque no se
// enseñen todas sus compras todavía
export default function ListaComprasAdmin({ dias, esMovil, onAbrir }) {
  return (
    <div style={estilos.lista}>
      {dias.map((d) => {
        const { relativo, fecha } = tituloDia(d.dia);
        return (
          <React.Fragment key={d.dia || "sin-fecha"}>
            <div style={estilos.dia}>
              <span>
                {relativo && <strong style={estilos.diaRelativo}>{relativo} · </strong>}
                <strong style={relativo ? estilos.diaFechaSuave : estilos.diaRelativo}>{fecha}</strong>
              </span>
              <span style={estilos.diaResumen}>
                {d.numero} {d.numero === 1 ? "compra" : "compras"} · {euros(d.total)}
              </span>
            </div>
            {d.compras.map((c) => (
              <FilaCompraAdmin key={c.clave} c={c} esMovil={esMovil} onAbrir={onAbrir} />
            ))}
          </React.Fragment>
        );
      })}
    </div>
  );
}
