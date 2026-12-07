// src/components/ListaReservasAdmin.jsx
// Lista de reservas de /admin-reservas-nuevo: agrupadas por día (de hoy en adelante y,
// si se piden, las pasadas debajo), una fila compacta por reserva con su estado, el precio
// y las plazas a la derecha, y los suplementos como etiquetas. En móvil la fila se apila.
import React from "react";
import { fechaDMA, hoyMadrid } from "../utils/formatoFecha";
import { euros } from "../utils/formatoPrecio";
import { cobroPorId } from "../utils/ventaAdmin";
import EtiquetaInvitado from "./EtiquetaInvitado";
import EtiquetaVentaAdmin from "./EtiquetaVentaAdmin";
import EtiquetasSuplementos from "./EtiquetasSuplementos";
import IconoWhatsApp from "./IconoWhatsApp";

const TONOS_ESTADO = {
  Confirmada: { color: "#2f6b2f", backgroundColor: "#e0f0dc" },
  Reprogramada: { color: "#27557f", backgroundColor: "#dcebf8" },
  Cancelada: { color: "#a02828", backgroundColor: "#fbdcdc" },
  Pendiente: { color: "#8a5a00", backgroundColor: "#fdebc8" },
};

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

const sumarDias = (iso, dias) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};

// «Hoy · lunes 7 de diciembre», «Martes 8 de diciembre», «Jueves 5 de noviembre de 2025»
function tituloDia(fecha, hoy = hoyMadrid()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || "")) return { relativo: "", fecha: fechaDMA(fecha) || "Sin fecha" };
  const d = new Date(`${fecha}T12:00:00Z`);
  const anio = d.getUTCFullYear() !== Number(hoy.slice(0, 4)) ? ` de ${d.getUTCFullYear()}` : "";
  const texto = `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}${anio}`;
  const relativo =
    fecha === hoy ? "Hoy" : fecha === sumarDias(hoy, 1) ? "Mañana" : fecha === sumarDias(hoy, -1) ? "Ayer" : "";
  return { relativo, fecha: relativo ? texto : texto.charAt(0).toUpperCase() + texto.slice(1) };
}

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
function datosTaller(r) {
  if (r.tipoRegistro === "reserva_grupo") {
    const partes = String(r.clase || "").split(" — ");
    const resto = partes.slice(1).filter((p) => p && p !== r.nombreSuplementos);
    return {
      titulo: partes[0] || "Reserva de grupo",
      detalle: [...resto, r.nombreGrupo ? `«${r.nombreGrupo}»` : ""].filter(Boolean).join(" · "),
      grupo: true,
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

function FilaReserva({ r, estado, esMovil, onAbrir }) {
  const [inicio, fin] = String(r.turno || "").split("-");
  const { titulo, detalle, grupo } = datosTaller(r);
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

function BloqueDias({ grupos, estadoDe, esMovil, onAbrir }) {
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
        />
      ))}
    </React.Fragment>
  ));
}

// Leyenda de colores de los estados, para encima de la lista
export function LeyendaEstados() {
  return ["Confirmada", "Reprogramada", "Cancelada"].map((estado) => (
    <Chip key={estado} tono={TONOS_ESTADO[estado]}>
      {estado}
    </Chip>
  ));
}

// `proximas` en orden ascendente; `pasadas` (solo si se enseñan) de la más reciente a la más antigua
export default function ListaReservasAdmin({ proximas, pasadas = [], estadoDe, esMovil, onAbrir }) {
  return (
    <div style={estilos.lista}>
      <BloqueDias grupos={agruparPorDia(proximas)} estadoDe={estadoDe} esMovil={esMovil} onAbrir={onAbrir} />
      {pasadas.length > 0 && (
        <>
          <div style={estilos.separadorPasadas}>Pasadas</div>
          <BloqueDias grupos={agruparPorDia(pasadas)} estadoDe={estadoDe} esMovil={esMovil} onAbrir={onAbrir} />
        </>
      )}
    </div>
  );
}

const estilos = {
  lista: {
    border: "1px solid #eadfd2",
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#fff",
  },
  dia: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "baseline",
    flexWrap: "wrap",
    gap: 6,
    padding: "10px 16px",
    backgroundColor: "#fdfaf5",
    borderTop: "1px solid #eadfd2",
    marginTop: -1,
    fontSize: "0.88rem",
  },
  diaRelativo: { color: "#3f3128", fontWeight: 700 },
  diaFechaSuave: { color: "#7a6858", fontWeight: 500 },
  diaResumen: { color: "#7a6858", fontSize: "0.82rem" },
  separadorPasadas: {
    padding: "8px 16px",
    backgroundColor: "#f6efe6",
    borderTop: "1px solid #eadfd2",
    color: "#7a6858",
    fontSize: "0.75rem",
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  fila: {
    display: "grid",
    gridTemplateColumns: "64px minmax(0, 1.6fr) minmax(0, 1fr) 128px",
    gap: 16,
    alignItems: "start",
    padding: "12px 16px",
    borderTop: "1px solid #f3ebe1",
    cursor: "pointer",
    color: "#3f3128",
  },
  filaMovil: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    padding: "12px 14px",
    borderTop: "1px solid #f3ebe1",
    cursor: "pointer",
    color: "#3f3128",
  },
  filaMovilArriba: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  filaMovilAbajo: { display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12 },
  filaCancelada: { backgroundColor: "#faf7f3" },
  hora: { display: "flex", flexDirection: "column", lineHeight: 1.3 },
  horaInicio: { fontSize: "1rem", fontWeight: 700 },
  titulo: { fontSize: "0.95rem", fontWeight: 700, lineHeight: 1.35 },
  nombre: { fontSize: "0.92rem", fontWeight: 700, lineHeight: 1.35 },
  suave: { fontSize: "0.8rem", color: "#7a6858", lineHeight: 1.45 },
  whatsapp: {
    display: "inline-flex",
    verticalAlign: "middle",
    marginLeft: 6,
    color: "#1f9d55",
  },
  derecha: { display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6, textAlign: "right" },
  importe: { display: "flex", flexDirection: "column", alignItems: "flex-end" },
  importeMovil: { display: "flex", flexDirection: "column", alignItems: "flex-end", textAlign: "right", flexShrink: 0 },
  precio: { fontSize: "1rem", fontWeight: 700, color: "#3f3128" },
  precioCancelado: { color: "#8a7f74", textDecoration: "line-through" },
  chip: {
    display: "inline-block",
    padding: "2px 10px",
    borderRadius: 999,
    fontSize: "0.72rem",
    fontWeight: 700,
    lineHeight: 1.6,
    whiteSpace: "nowrap",
    verticalAlign: "middle",
  },
  chipNeutro: { color: "#7a6858", backgroundColor: "#f6efe6" },
};
