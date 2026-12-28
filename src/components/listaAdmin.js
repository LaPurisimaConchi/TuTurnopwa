// src/components/listaAdmin.js
// Diseño común de las listas del panel agrupadas por día: /admin-reservas y
// /admin-reservas-grupos (ListaReservasAdmin) y /admin-compras (ListaComprasAdmin).
import { fechaDMA, hoyMadrid } from "../utils/formatoFecha";

export const TONOS_ESTADO = {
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
export function tituloDia(fecha, hoy = hoyMadrid()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || "")) return { relativo: "", fecha: fechaDMA(fecha) || "Sin fecha" };
  const d = new Date(`${fecha}T12:00:00Z`);
  const anio = d.getUTCFullYear() !== Number(hoy.slice(0, 4)) ? ` de ${d.getUTCFullYear()}` : "";
  const texto = `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}${anio}`;
  const relativo =
    fecha === hoy ? "Hoy" : fecha === sumarDias(hoy, 1) ? "Mañana" : fecha === sumarDias(hoy, -1) ? "Ayer" : "";
  return { relativo, fecha: relativo ? texto : texto.charAt(0).toUpperCase() + texto.slice(1) };
}

export const estilos = {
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
  codigo: {
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    color: "#3f3128",
    whiteSpace: "nowrap",
  },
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
