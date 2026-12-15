// src/components/TurnosReprogramarAdmin.jsx
// Turnos de un día al reprogramar desde el panel (detalle de reserva y de grupo). Cada
// turno lleva el color que vería el cliente, pero todos se pueden elegir: el aviso del
// elegido sale debajo y se confirma al guardar. Los turnos y avisos los da
// turnosDelDiaAdmin (src/utils/reprogramarAdmin.js).

const ESTILOS = {
  disponible: "bg-mostaza-suave border-mostaza text-tinta hover:bg-mostaza/40",
  minimo: "bg-sky-50 border-sky-300 text-sky-800 hover:bg-sky-100",
  completo: "bg-violet-100 border-violet-300 text-violet-700 hover:bg-violet-200",
  "sin-torno": "bg-violet-100 border-violet-300 text-violet-700 hover:bg-violet-200",
  bloqueado: "bg-red-50 border-red-200 text-red-500 hover:bg-red-100",
  empezado: "bg-crema border-linea text-gray-400 hover:bg-arena",
  "sin-taller": "bg-crema border-linea text-gray-400 hover:bg-arena",
};

const ETIQUETA = {
  minimo: "Mín. personas",
  completo: "Completo",
  "sin-torno": "Sin tornos",
  bloqueado: "Cerrado",
  empezado: "Ya empezado",
  "sin-taller": "No se imparte",
};

const textoLibres = (n) => `${n} ${n === 1 ? "plaza libre" : "plazas libres"}`;

export default function TurnosReprogramarAdmin({ turnos, valor, onChange, conTorno = false }) {
  if (!turnos.length) {
    return <p className="text-sm text-tinta-suave">Este taller no tiene turnos en su horario.</p>;
  }

  const elegido = turnos.find((t) => t.turno === valor);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {turnos.map((t) => {
          const activo = t.turno === valor;
          const etiqueta = ETIQUETA[t.estado];
          return (
            <button
              key={t.turno}
              type="button"
              onClick={() => onChange(t.turno)}
              aria-pressed={activo}
              title={t.aviso || "Disponible"}
              className={`px-3 py-2 rounded-lg border text-left text-sm cursor-pointer ${
                activo ? "bg-terracota border-terracota text-white" : ESTILOS[t.estado] || ESTILOS.disponible
              }`}
            >
              <span className="block font-semibold">{t.turno}</span>
              {etiqueta && <span className="block text-xs font-semibold">{etiqueta}</span>}
              {t.libres !== null && t.estado !== "sin-taller" && (
                <span className="block text-xs opacity-80">{textoLibres(t.libres)}</span>
              )}
            </button>
          );
        })}
      </div>

      {elegido?.aviso ? (
        <p className="text-sm text-red-600" role="alert">
          {elegido.aviso} Como administrador puedes reprogramar igualmente: se te pedirá confirmarlo.
        </p>
      ) : elegido ? (
        <p className="text-sm text-tinta-suave">
          {elegido.libres !== null ? `${textoLibres(elegido.libres)}${conTorno ? " (contando los tornos)" : ""}.` : ""}
        </p>
      ) : (
        <p className="text-sm text-tinta-suave">Elige un turno.</p>
      )}
    </div>
  );
}
