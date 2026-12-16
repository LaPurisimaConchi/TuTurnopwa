// src/components/SelectorTurnoReserva.jsx
// Desplegable (o, con `botones`, botones) del turno de una reserva (talleres y bonos). El texto de la opción
// vacía lo decide quien lo usa, según lo que falte por elegir.
import { useRef } from "react";

export default function SelectorTurnoReserva({
  etiqueta = "Selecciona el turno:",
  value,
  onChange,
  turnos,
  deshabilitado = false,
  placeholder = "-- Elige turno --",
  id = "turno",
  botones = false, // los turnos se ven como botones en lugar de un desplegable
  turnosMinimo = [], // turnos que solo se abren con un mínimo de personas (en azul)
  minimo = 0, // ese mínimo, para el texto del desplegable
  turnosCompletos = [], // turnos sin plazas (aforo o cupo): se ven en violeta y no se pueden elegir
  // De los completos, los que sí tienen plazas pero no tornos libres (para quien reserva con
  // torno): se ven igual, pero dicen «Sin tornos» en vez de «Completo»
  turnosSinTorno = [],
  detalle = null, // (turno) → texto corto bajo el turno, como «4 tornos libres» (solo con `botones`)
  // De los completos, los que se pueden seleccionar igualmente (siguen en violeta): la pantalla
  // explica al elegirlos qué hacer y no deja confirmar
  turnosSeleccionables = [],
}) {
  const textoLleno = (turno) => (turnosSinTorno.includes(turno) ? "Sin tornos" : "Completo");
  const bloqueado = (turno) => turnosCompletos.includes(turno) && !turnosSeleccionables.includes(turno);

  const raiz = useRef(null);

  // En móvil, tras elegir turno se sube la sección a la parte alta de la pantalla para
  // que queden a la vista las plazas, el precio y el botón de confirmar
  // (no con un turno completo que se puede seleccionar: su aviso sale justo debajo)
  const elegirBoton = (turno) => {
    onChange(turno);
    if (window.innerWidth >= 768 || turnosCompletos.includes(turno)) return;

    setTimeout(() => {
      if (!raiz.current) return;
      const arriba = raiz.current.getBoundingClientRect().top + window.scrollY - 76; // cabecera fija
      window.scrollTo({ top: arriba, behavior: "smooth" });
    }, 60);
  };

  if (botones) {
    return (
      <div ref={raiz}>
        {etiqueta && (
          <p id={`${id}-etiqueta`} className="block font-bold text-sm mb-2">
            {etiqueta}
          </p>
        )}
        {deshabilitado || !turnos.length ? (
          <p className="text-sm text-tinta-suave">{placeholder.replace(/^-+\s*|\s*-+$/g, "")}</p>
        ) : (
          <div role="radiogroup" aria-labelledby={`${id}-etiqueta`} className="flex flex-wrap gap-2">
            {turnos.map((turno) => {
              const elegido = value === turno;
              return (
                <button
                  key={turno}
                  type="button"
                  role="radio"
                  aria-checked={elegido}
                  onClick={() => elegirBoton(turno)}
                  disabled={bloqueado(turno) && !elegido}
                  title={
                    turnosCompletos.includes(turno)
                      ? turnosSinTorno.includes(turno)
                        ? "No quedan tornos libres en este turno"
                        : "Completo: no quedan plazas"
                      : undefined
                  }
                  className={`px-4 py-2 rounded-xl border text-sm font-semibold transition ${
                    elegido
                      ? "bg-terracota border-terracota text-white ring-2 ring-terracota-suave"
                      : turnosCompletos.includes(turno)
                      ? `bg-violet-100 border-violet-300 text-violet-700 ${
                          bloqueado(turno) ? "cursor-not-allowed" : "hover:bg-violet-200"
                        }`
                      : turnosMinimo.includes(turno)
                      ? "bg-sky-50 border-sky-300 text-sky-800 hover:bg-sky-100"
                      : "bg-mostaza-suave border-mostaza text-tinta hover:bg-mostaza/40"
                  }`}
                >
                  {turno}
                  {turnosCompletos.includes(turno) ? (
                    <span className="block text-xs font-medium">{textoLleno(turno)}</span>
                  ) : detalle && detalle(turno) ? (
                    <span className="block text-xs font-medium opacity-80">{detalle(turno)}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div>
      <label htmlFor={id} className="block font-bold text-sm mb-1">
        {etiqueta}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-base disabled:bg-arena disabled:text-tinta-suave"
        required
        disabled={deshabilitado}
      >
        <option value="">{placeholder}</option>
        {turnos.map((turno) => (
          <option
            key={turno}
            value={turno}
            className={turnosMinimo.includes(turno) ? "bg-sky-50 text-sky-800" : undefined}
            disabled={bloqueado(turno)}
          >
            {turno}
            {turnosCompletos.includes(turno) ? ` (${textoLleno(turno).toLowerCase()})` : ""}
            {turnosMinimo.includes(turno) ? (minimo ? ` (desde ${minimo} personas)` : " (cerrado)") : ""}
          </option>
        ))}
      </select>
    </div>
  );
}
