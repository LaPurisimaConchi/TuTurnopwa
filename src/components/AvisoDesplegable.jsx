// src/components/AvisoDesplegable.jsx
// Aviso que se abre y se cierra con una animación (alto y opacidad), como el de reservar
// para grupos. El texto se queda puesto mientras se cierra. Cerrado no deja hueco en un
// contenedor `space-y-*` (`margen`: sin margen propio, el siguiente conserva el suyo).

// Lo que se dice al seleccionar un turno «Sin tornos» donde no se puede cambiar de método
export const TEXTO_TURNO_SIN_TORNOS =
  "En el turno seleccionado no quedan tornos disponibles. Elige otro turno u otro día.";

export default function AvisoDesplegable({
  visible,
  children,
  className = "text-sm text-red-600 font-medium",
  margen = "!mt-0",
}) {
  return (
    <div
      className={`grid transition-all duration-300 ease-in-out ${
        visible ? "grid-rows-[1fr] opacity-100" : `grid-rows-[0fr] opacity-0 ${margen}`
      }`}
      aria-hidden={!visible}
      role="status"
    >
      <div className="overflow-hidden">
        <p className={className}>{children}</p>
      </div>
    </div>
  );
}
