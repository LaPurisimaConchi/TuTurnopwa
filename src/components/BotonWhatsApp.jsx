// src/components/BotonWhatsApp.jsx
// Botón flotante de WhatsApp (abajo a la derecha) para consultar dudas al taller.
// Se monta una sola vez en AppLayout. z-30: por debajo del header (z-40) y de los modales (z-50).
import React from "react";
import { useConfigEspacio } from "../configuracionEspacio";
import { enlaceWhatsapp } from "../utils/configEspacio";
import IconoWhatsApp from "./IconoWhatsApp";

const MENSAJE = "Hola, tengo una duda sobre La Purísima Conchi.";

export default function BotonWhatsApp() {
  // El número se cambia en el panel (Espacio → Contacto)
  const { config } = useConfigEspacio();
  return (
    <a
      href={enlaceWhatsapp(config.telefonoWhatsapp, MENSAJE)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Escríbenos por WhatsApp"
      className="group fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-30 flex items-center gap-2.5"
    >
      <span className="hidden sm:block pointer-events-none rounded-lg bg-tinta px-3 py-1.5 text-xs text-crema opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
        ¿Dudas? Escríbenos por WhatsApp
      </span>
      <span className="flex h-[52px] w-[52px] sm:h-14 sm:w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition-transform group-hover:scale-105 group-focus-visible:ring-4 group-focus-visible:ring-[#25D366]/40">
        <IconoWhatsApp tamano={30} />
      </span>
    </a>
  );
}
