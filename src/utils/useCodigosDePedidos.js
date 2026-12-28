// src/utils/useCodigosDePedidos.js
// Código de reserva («Referencia de tu compra») de una lista de pedidos, para el panel. El de
// los bonos y las tarjetas regalo no está en la compra, sino en un índice que solo lee el
// servidor (codigosPorPedido). `fallo`: no se pudo preguntar; la lista funciona igual sin él.
import { useEffect, useMemo, useState } from "react";
import { codigosDePedidos } from "./canjeServidor";

export default function useCodigosDePedidos(pedidos) {
  const [estado, setEstado] = useState({ codigos: {}, fallo: false });
  const clave = useMemo(() => [...new Set(pedidos.filter(Boolean).map(String))].sort().join(","), [pedidos]);

  useEffect(() => {
    if (!clave) return undefined;
    let vigente = true;
    codigosDePedidos(clave.split(","))
      .then((codigos) => vigente && setEstado({ codigos, fallo: false }))
      .catch((error) => {
        console.error("No se pudieron cargar los códigos de reserva:", error);
        if (vigente) setEstado({ codigos: {}, fallo: true });
      });
    return () => {
      vigente = false;
    };
  }, [clave]);

  return estado;
}
