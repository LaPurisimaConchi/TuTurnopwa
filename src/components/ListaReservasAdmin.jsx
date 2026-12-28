// src/components/ListaReservasAdmin.jsx
// Lista de reservas de /admin-reservas: agrupadas por día (de hoy en adelante y,
// si se piden, las pasadas debajo), una fila compacta por reserva con su estado, el precio
// y las plazas a la derecha, y los suplementos como etiquetas. En móvil la fila se apila.
import React from "react";
import { fechaDMA } from "../utils/formatoFecha";
import { formatearCodigoReserva } from "../utils/buscarAdmin";
import { euros } from "../utils/formatoPrecio";
import { cobroPorId } from "../utils/ventaAdmin";
import EtiquetaInvitado from "./EtiquetaInvitado";
import EtiquetaVentaAdmin from "./EtiquetaVentaAdmin";
import EtiquetasSuplementos from "./EtiquetasSuplementos";
import IconoWhatsApp from "./IconoWhatsApp";
import { estilos, tituloDia, TONOS_ESTADO } from "./listaAdmin";

const mayuscula = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

// Agrupa por fecha conservando el orden en que llegan las reservas
function agruparPorDia(lista) {
  const grupos = [];
  const indice = new Map();
  lista.forEach((r) => {
    if (!indice.has(r.fecha)) {
      indice.set(r.fecha, grupos.length);
      grupos.push({ fecha: r.fecha, reservas: [] });
    }
    grupos[indice.get(r.fecha)].reservas.push(r);
  });
  return grupos;
}

// Título y detalle de la reserva. Los grupos guardan en `clase` «Taller — Método — suplementos».
function datosTaller(r, sinEtiquetaGrupo) {
  if (r.tipoRegistro === "reserva_grupo") {
    const partes = String(r.clase || "").split(" — ");
    const resto = partes.slice(1).filter((p) => p && p !== r.nombreSuplementos);
    return {
      titulo: partes[0] || "Reserva de grupo",
      detalle: [...resto, r.nombreGrupo ? `«${r.nombreGrupo}»` : ""].filter(Boolean).join(" · "),
      grupo: !sinEtiquetaGrupo,
    };
  }
  const metodo = r.metodo && r.metodo !== "—" ? mayuscula(r.metodo) : "";
  return {
    titulo: r.clase,
    detalle: [metodo, r.nombreTipoPieza].filter(Boolean).join(" · "),
    grupo: false,
  };
}

function Chip({ children, tono, style }) {
  return <span style={{ ...estilos.chip, ...(tono || estilos.chipNeutro), ...style }}>{children}</span>;
}

function FilaReserva({ r, estado, esMovil, onAbrir, sinEtiquetaGrupo }) {
  const [inicio, fin] = String(r.turno || "").split("-");
  const { titulo, detalle, grupo } = datosTaller(r, sinEtiquetaGrupo);
  const cancelada = estado === "Cancelada";
  const cobro = r.ventaAdmin && r.ventaAdmin.cuentaIngresos !== true ? cobroPorId(r.ventaAdmin.cobro) : null;
  const telefono = String(r.telefono || "").replace(/\D/g, "");
  const gris = cancelada ? { color: "#8a7f74" } : null;

  const hora = (
    <div style={{ ...estilos.hora, ...gris }}>
      <span style={estilos.horaInicio}>{inicio || r.turno || "—"}</span>
      {fin && <span style={estilos.suave}>a {fin}</span>}
    </div>
  );

  const taller = (
    <div style={{ minWidth: 0 }}>
      <div style={{ ...estilos.titulo, ...gris }}>
        {titulo}
        {grupo && <Chip style={{ marginLeft: 6 }}>Grupo</Chip>}
      </div>
      {(detalle || r.fechaOriginal) && (
        <div style={estilos.suave}>
          {[detalle, estado === "Reprogramada" && r.fechaOriginal ? `Antes el ${fechaDMA(r.fechaOriginal)}` : ""]
            .filter(Boolean)
            .join(" · ")}
        </div>
      )}
      {(r.codigoReserva || r.orderId) && (
        <div style={estilos.suave}>
          {r.codigoReserva ? "Código " : "Pedido "}
          <span style={estilos.codigo}>{r.codigoReserva ? formatearCodigoReserva(r.codigoReserva) : r.orderId}</span>
        </div>
      )}
      <EtiquetasSuplementos texto={r.nombreSuplementos} />
      {r.notasInternas > 0 && (
        <Chip tono={TONOS_ESTADO.Pendiente} style={{ marginTop: 6 }}>
          {r.notasInternas} {r.notasInternas === 1 ? "nota" : "notas"}
        </Chip>
      )}
    </div>
  );

  const cliente = (
    <div style={{ minWidth: 0 }}>
      <div style={{ ...estilos.nombre, ...gris }}>
        {r.nombre || "Sin nombre"}
        <EtiquetaInvitado invitado={r.invitado} />
        <EtiquetaVentaAdmin venta={r.ventaAdmin} />
      </div>
      <div style={estilos.suave}>
        {r.telefono || "Sin teléfono"}
        {telefono && (
          <a
            href={`https://wa.me/34${telefono}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            style={estilos.whatsapp}
            aria-label={`Escribir por WhatsApp a ${r.nombre || "el cliente"}`}
            title="WhatsApp"
          >
            <IconoWhatsApp tamano={16} />
          </a>
        )}
      </div>
    </div>
  );

  const importe = (
    <div style={esMovil ? estilos.importeMovil : estilos.importe}>
      <span style={{ ...estilos.precio, ...(cancelada ? estilos.precioCancelado : null) }}>
        {euros(r.precioTotal)}
      </span>
      <span style={estilos.suave}>
        {r.plazas} {Number(r.plazas) === 1 ? "plaza" : "plazas"}
        {cobro ? " · no cuenta en ingresos" : ""}
      </span>
    </div>
  );

  const abrir = () => onAbrir(r);
  const alTeclado = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      abrir();
    }
  };
  const comun = {
    role: "button",
    tabIndex: 0,
    onClick: abrir,
    onKeyDown: alTeclado,
  };

  if (esMovil) {
    return (
      <div {...comun} style={{ ...estilos.filaMovil, ...(cancelada ? estilos.filaCancelada : null) }}>
        <div style={estilos.filaMovilArriba}>
          {hora}
          <Chip tono={TONOS_ESTADO[estado]}>{estado}</Chip>
        </div>
        {taller}
        <div style={estilos.filaMovilAbajo}>
          {cliente}
          {importe}
        </div>
      </div>
    );
  }

  return (
    <div {...comun} style={{ ...estilos.fila, ...(cancelada ? estilos.filaCancelada : null) }}>
      {hora}
      {taller}
      {cliente}
      <div style={estilos.derecha}>
        <Chip tono={TONOS_ESTADO[estado]}>{estado}</Chip>
        {importe}
      </div>
    </div>
  );
}

function CabeceraDia({ fecha, reservas, estadoDe }) {
  const { relativo, fecha: texto } = tituloDia(fecha);
  const vigentes = reservas.filter((r) => estadoDe(r) !== "Cancelada");
  const plazas = vigentes.reduce((suma, r) => suma + (Number(r.plazas) || 0), 0);
  const canceladas = reservas.length - vigentes.length;
  return (
    <div style={estilos.dia}>
      <span>
        {relativo && <strong style={estilos.diaRelativo}>{relativo} · </strong>}
        <strong style={relativo ? estilos.diaFechaSuave : estilos.diaRelativo}>{texto}</strong>
      </span>
      <span style={estilos.diaResumen}>
        {[
          vigentes.length
            ? `${vigentes.length} ${vigentes.length === 1 ? "reserva" : "reservas"} · ${plazas} ${plazas === 1 ? "plaza" : "plazas"}`
            : "",
          canceladas ? `${canceladas} ${canceladas === 1 ? "cancelada" : "canceladas"}` : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </span>
    </div>
  );
}

function BloqueDias({ grupos, estadoDe, esMovil, onAbrir, sinEtiquetaGrupo }) {
  return grupos.map((g) => (
    <React.Fragment key={g.fecha}>
      <CabeceraDia fecha={g.fecha} reservas={g.reservas} estadoDe={estadoDe} />
      {g.reservas.map((r) => (
        <FilaReserva
          key={`${r.claseId}-${r.fecha}-${r.orderId}-${r.id}`}
          r={r}
          estado={estadoDe(r)}
          esMovil={esMovil}
          onAbrir={onAbrir}
          sinEtiquetaGrupo={sinEtiquetaGrupo}
        />
      ))}
    </React.Fragment>
  ));
}

// `proximas` en orden ascendente; `pasadas` (solo si se enseñan) de la más reciente a la más antigua.
// La usan /admin-reservas y /admin-reservas-grupos (`sinEtiquetaGrupo`).
export default function ListaReservasAdmin({ proximas, pasadas = [], ...resto }) {
  return (
    <div style={estilos.lista}>
      <BloqueDias grupos={agruparPorDia(proximas)} {...resto} />
      {pasadas.length > 0 && (
        <>
          <div style={estilos.separadorPasadas}>Pasadas</div>
          <BloqueDias grupos={agruparPorDia(pasadas)} {...resto} />
        </>
      )}
    </div>
  );
}
