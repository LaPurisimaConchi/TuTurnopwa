import React from "react";
import { partesSuplementos } from "../catalogoBase";

// Suplementos de una reserva (texto `nombreSuplementos`), uno por etiqueta:
// título en suave y elección en negrita. Pequeño, para listas del panel.
export default function EtiquetasSuplementos({ texto, style }) {
  const partes = partesSuplementos(texto);
  if (!partes.length) return null;
  return (
    <div style={{ ...estilos.lista, ...style }} aria-label="Suplementos">
      {partes.map((s, i) => (
        <span key={i} style={estilos.etiqueta}>
          {s.titulo && <span style={estilos.titulo}>{s.titulo}</span>}
          <span>{s.valor}</span>
        </span>
      ))}
    </div>
  );
}

const estilos = {
  lista: { display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 },
  etiqueta: {
    display: "inline-flex",
    alignItems: "baseline",
    gap: 4,
    padding: "2px 8px",
    borderRadius: 999,
    backgroundColor: "#fff",
    border: "1px solid #eadfd2",
    fontSize: "0.75rem",
    fontWeight: 700,
    color: "#3f3128",
    lineHeight: 1.4,
  },
  titulo: { fontWeight: 500, color: "#9a8a6a" },
};
