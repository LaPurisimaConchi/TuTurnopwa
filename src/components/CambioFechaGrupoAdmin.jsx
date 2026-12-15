// src/components/CambioFechaGrupoAdmin.jsx
// Cambio de fecha de una reserva de grupo desde el panel (AdminDetalleGrupo). Usa el
// mismo calendario que el resto de pantallas (CalendarioReserva) con los colores que
// vería el cliente (cerrado, mínimo de personas, completo o sin tornos, no se imparte) y
// cada turno enseña las plazas libres del espacio (aforo común, cupos y tope de torno).
// El admin puede elegir cualquier día y turno: lo que el cliente no podría elegir lleva
// un aviso, que se confirma al guardar (src/utils/reprogramarAdmin.js). Los turnos son
// los de su taller (los mismos que ofrece ReservaGrupos.jsx).
import { useMemo, useState } from "react";
import CalendarioReserva from "./CalendarioReserva";
import TurnosReprogramarAdmin from "./TurnosReprogramarAdmin";
import { conTurnosExtra } from "../utils/turnosFecha";
import { usaTorno } from "../utils/aforo";
import { fechaDMA, hoyMadrid } from "../utils/formatoFecha";
import { crearSitioAdmin, estadoDiaAdmin, turnosDelDiaAdmin } from "../utils/reprogramarAdmin";

const fechaLarga = (iso) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

// `contexto`: { cargando, error, bloqueos, reservas, grupos, cupos, … }; `reservas` y
// `grupos` son los snapshots de /reservas y /reservasGrupos, para contar las plazas.
// `onGuardar(fecha, turno, aviso)`: quien guarda pide la confirmación, con el aviso si lo hay.
export default function CambioFechaGrupoAdmin({ grupo, contexto, config, guardando, onGuardar, onCancelar }) {
  const [fecha, setFecha] = useState("");
  const [turno, setTurno] = useState("");

  const {
    cargando = true,
    error = "",
    bloqueos = {},
    reservas = null,
    grupos = null,
    cupos = {},
    clases = {},
    turnosExtra = {},
    fechasHabilitadas = {},
    diasAbiertos = {},
  } = contexto || {};
  const plazas = Math.max(1, Number(grupo.plazas || 1));
  const conTorno = usaTorno(grupo);
  // El taller con los turnos creados desde el panel para fechas concretas
  const clase = conTurnosExtra(clases?.[grupo.tallerId] || null, turnosExtra?.[grupo.tallerId]);

  // Plazas libres de cada franja sin contar el propio grupo
  const sitio = useMemo(
    () =>
      crearSitioAdmin({
        reservas,
        grupos,
        config,
        cupos,
        conTorno,
        excluir: grupo.id || "",
        fechaPropia: grupo.fecha || "",
        desde: hoyMadrid(),
      }),
    [reservas, grupos, config, cupos, conTorno, grupo.id, grupo.fecha]
  );

  const estadoDia = (iso) =>
    estadoDiaAdmin({ clase, fecha: iso, plazas, fechasBloqueadas: bloqueos, fechasHabilitadas, diasAbiertos, sitio });

  const turnosDelDia = turnosDelDiaAdmin({
    clase,
    fecha,
    plazas,
    conTorno,
    fechasBloqueadas: bloqueos,
    fechasHabilitadas,
    diasAbiertos,
    sitio,
    turnoActual: grupo.turno || "",
  });
  const elegido = turnosDelDia.find((t) => t.turno === turno);
  const aviso = elegido ? elegido.aviso || (sitio ? "" : "No se han podido comprobar las plazas libres.") : "";
  const hayCambio = !!fecha && !!turno && (fecha !== grupo.fecha || turno !== grupo.turno);

  const guardar = () => {
    if (!hayCambio) return;
    onGuardar(fecha, turno, aviso);
  };

  if (cargando) return <p className="text-sm text-tinta-suave mt-3">Cargando calendario...</p>;
  if (error) {
    return (
      <div className="mt-3 space-y-2">
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
        <button type="button" onClick={onCancelar} className="text-sm underline text-tinta">
          Cerrar
        </button>
      </div>
    );
  }

  return (
    <div className="mt-3 grid gap-4 md:grid-cols-2 bg-white border border-linea rounded-xl p-3">
      <div>
        <p className="text-xs text-tinta-suave mb-2">
          Elige un día y después el turno. Los colores son los que ve el cliente, pero puedes elegir cualquiera: si
          el cliente no podría, se avisa y se pide confirmar.
        </p>
        <CalendarioReserva
          value={fecha}
          onChange={(iso) => {
            setFecha(iso);
            setTurno("");
          }}
          estadoDia={estadoDia}
          elegirTodo
        />
      </div>

      <div className="space-y-3 text-sm text-tinta">
        <p className="font-semibold first-letter:uppercase">{fecha ? fechaLarga(fecha) : "Elige un día"}</p>

        {fecha && (
          <div>
            <p className="font-semibold mb-1">Turno</p>
            <TurnosReprogramarAdmin turnos={turnosDelDia} valor={turno} onChange={setTurno} conTorno={conTorno} />
          </div>
        )}

        {hayCambio && (
          <p>
            {fechaDMA(grupo.fecha) || "—"} · {grupo.turno || "—"} → <strong>{fechaDMA(fecha)} · {turno}</strong>
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={guardar}
            disabled={!hayCambio || guardando}
            className="px-4 py-2 rounded-lg bg-terracota text-white font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {guardando ? "Guardando..." : "Guardar nueva fecha"}
          </button>
          <button
            type="button"
            onClick={onCancelar}
            disabled={guardando}
            className="px-4 py-2 rounded-lg border border-linea text-tinta"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}
