// src/components/FilaCompra.jsx
// Una compra en «Últimas compras» del panel (estilos en AdminDashboard.css)
import React from "react";
import { Link } from "react-router-dom";
import EtiquetaVentaAdmin from "./EtiquetaVentaAdmin";
import { TIPOS_COMPRA } from "../utils/comprasAdmin";
import { fechaDMA, fechaHoraLegible } from "../utils/formatoFecha";
import { euros } from "../utils/formatoPrecio";

export default function FilaCompra({ compra: c }) {
  const cuando = c.momento ? fechaHoraLegible(c.momento.toISOString()) : "Sin fecha de compra";
  const clase = c.fecha ? `Clase: ${[fechaDMA(c.fecha), c.turno].filter(Boolean).join(" · ")}` : "";

  return (
    <Link to={c.ruta} className="pa-compra">
      <span className="pa-compra-datos">
        <span className="pa-compra-producto">{c.producto}</span>
        <span className="pa-compra-detalle">
          {[c.nombre || "Sin nombre", clase, c.plazas > 1 ? `${c.plazas} personas` : ""].filter(Boolean).join(" · ")}
        </span>
      </span>
      <span className="pa-compra-lado">
        <span className="pa-compra-importe">
          {c.cancelada && <span className="pa-compra-cancelada">Cancelada</span>}
          <EtiquetaVentaAdmin venta={c.ventaAdmin} /> {euros(c.importe)}
        </span>
        <span className="pa-compra-detalle">
          {TIPOS_COMPRA[c.tipo]} · {cuando}
        </span>
      </span>
    </Link>
  );
}
