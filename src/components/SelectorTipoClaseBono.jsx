// src/components/SelectorTipoClaseBono.jsx
// En un bono con clases con y sin torno (`clasesPorTipo`, utils/estadoBono.js), la persona
// elige de cuál es la clase que reserva. Solo se ofrece lo que le queda de cada tipo.
import React from "react";

const plural = (n) => (n === 1 ? "1 clase" : `${n} clases`);

export default function SelectorTipoClaseBono({ quedan, value, onChange, etiqueta = "¿Qué clase quieres reservar?" }) {
  if (!quedan) return null;
  const opciones = [
    { valor: true, texto: "Con torno", n: quedan.torno },
    { valor: false, texto: "Sin torno", n: quedan.sinTorno },
  ];
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-semibold text-tinta">{etiqueta}</legend>
      <div className="grid grid-cols-2 gap-2">
        {opciones.map(({ valor, texto, n }) => {
          const elegida = value === valor;
          return (
            <button
              key={texto}
              type="button"
              disabled={n <= 0}
              aria-pressed={elegida}
              onClick={() => onChange(valor)}
              className={`rounded-xl border px-3 py-2 text-left text-sm transition-colors ${
                elegida
                  ? "border-terracota bg-terracota text-white"
                  : "border-linea bg-white text-tinta hover:border-terracota"
              } disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-linea`}
            >
              <span className="block font-semibold">{texto}</span>
              <span className={`block text-xs ${elegida ? "text-white/90" : "text-tinta-suave"}`}>
                {n > 0 ? `Te quedan ${plural(n)}` : "No te quedan"}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
