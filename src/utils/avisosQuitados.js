// src/utils/avisosQuitados.js
// Avisos de «Pendientes de atender» (/admin-dashboard) que un administrador ha quitado, para
// todos los administradores: notificaciones/avisosQuitados/{clave} = { en, por, eliminado? }.
// Con `eliminado` tampoco sale en la lista de quitados y no se puede recuperar. Sin SDK.

export const RUTA_AVISOS_QUITADOS = "notificaciones/avisosQuitados";

// La clave lleva lo que dice el aviso (fecha, turno, plazas de más…): si la situación cambia,
// es otro aviso y vuelve a salir. Firebase no admite . # $ [ ] / en las claves.
export const claveDeAviso = (tipo, ...datos) =>
  encodeURIComponent([tipo, ...datos].map((dato) => String(dato ?? "")).join("|")).replaceAll(".", "%2E");

// Separa los avisos [{ titulo, filas: [{ clave }] }] en los que se enseñan y los quitados que
// se pueden recuperar; los eliminados no salen en ninguno
export function separarAvisos(avisos, quitados) {
  const con = (filtro) =>
    avisos.map((a) => ({ ...a, filas: a.filas.filter(filtro) })).filter((a) => a.filas.length > 0);
  return {
    visibles: con((fila) => !quitados[fila.clave]),
    ocultos: con((fila) => quitados[fila.clave] && !quitados[fila.clave].eliminado),
  };
}

// Cambios para guardar un aviso quitado. De paso olvida los que ya no existen, para que el
// mismo problema vuelva a avisar si se resuelve y se repite.
export function cambiosAlQuitar(clave, { avisos, quitados, en, por }) {
  const vigentes = new Set(avisos.flatMap((a) => a.filas.map((fila) => fila.clave)));
  const caducados = Object.keys(quitados).filter((c) => !vigentes.has(c));
  return { ...Object.fromEntries(caducados.map((c) => [c, null])), [clave]: { en, por } };
}
