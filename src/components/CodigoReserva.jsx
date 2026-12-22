// src/components/CodigoReserva.jsx
// Enseña el código de la reserva y cómo usarlo para cambiar la fecha sin iniciar
// sesión. Si la reserva no es de esta sesión o aún no está pagada no enseña nada
// (el aviso del TPV puede tardar unos segundos: se reintenta un momento).
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { pedirCodigoReserva } from "../utils/codigoReserva";

const REINTENTOS = 5;
const ESPERA_MS = 3000;

// soloCodigo: sin la explicación de cambiar la fecha (tarjetas regalo, que no tienen fecha);
// se presenta como una línea más de los datos, sin botón de copiar, como la referencia de la compra, para no confundirlo con el código del regalo.
// esBono: las clases de un bono se cambian desde el perfil, no con el código.
// sinCorreo: no se ha enviado la confirmación (venta del panel).
// paraCliente: lo ha vendido un administrador a otra persona (el texto no habla de «tu»);
// sinEmail: de esa persona no hay correo con el que usar el código.
export default function CodigoReserva({
  tipo,
  grupoId,
  orderId,
  className = "",
  soloCodigo = false,
  esBono = false,
  sinCorreo = false,
  paraCliente = false,
  sinEmail = false,
}) {
  const [codigo, setCodigo] = useState("");
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (!(tipo === "grupo" ? grupoId : orderId)) return undefined;

    let cancelado = false;
    let temporizador = null;

    const cargar = async (intento) => {
      try {
        const valor = await pedirCodigoReserva(tipo === "grupo" ? { tipo, grupoId } : { tipo, orderId });
        if (!cancelado) setCodigo(valor);
      } catch (error) {
        // 404: aún sin pagar o no es suya; se reintenta por si el TPV está tardando
        if (!cancelado && error.status === 404 && intento < REINTENTOS) {
          temporizador = setTimeout(() => cargar(intento + 1), ESPERA_MS);
        }
      }
    };

    cargar(0);

    return () => {
      cancelado = true;
      clearTimeout(temporizador);
    };
  }, [tipo, grupoId, orderId]);

  if (!codigo) return null;

  if (soloCodigo) {
    return (
      <div className={className}>
        <p className="text-[0.95rem] leading-normal text-tinta">
          <strong>Referencia de tu compra:</strong> <span className="select-all">{codigo}</span>
        </p>
        <p className="mt-1 text-[0.85rem] leading-normal text-tinta-suave">
          No es el código del regalo: guárdala por si necesitas contactar con nosotros sobre esta
          compra{sinCorreo ? "" : " (también te la hemos enviado por correo)"}.
        </p>
      </div>
    );
  }

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(codigo);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      // Sin portapapeles el código sigue a la vista para copiarlo a mano
    }
  };

  return (
    <div className={`bg-mostaza-suave border border-mostaza rounded-xl p-4 text-sm text-tinta ${className}`}>
      <p className="font-semibold text-base text-tinta mb-1">
        {paraCliente ? "Código de la reserva" : "Tu código de reserva"}
      </p>
      <div className="flex items-center gap-3 flex-wrap">
        <span className="font-mono text-2xl tracking-widest font-bold text-tinta select-all">{codigo}</span>
        <button
          type="button"
          onClick={copiar}
          className="px-3 py-1 rounded-full border border-terracota text-terracota hover:bg-terracota hover:text-white"
        >
          {copiado ? "¡Copiado!" : "Copiar"}
        </button>
      </div>
      {paraCliente ? (
        <p className="mt-2">
          {esBono
            ? "Las clases del bono se reservan, se cambian y se cancelan desde su perfil, en «Bonos»."
            : sinEmail
            ? "No hay correo de esta persona: sin él no podrá cambiar la fecha por la web."
            : "Con este código y su correo puede cambiar la fecha en «Gestionar reserva», sin iniciar sesión."}
        </p>
      ) : esBono ? (
        <p className="mt-2">
          Guárdalo por si necesitas contactar con nosotros. Las clases del bono se reservan, se cambian y se
          cancelan desde{" "}
          <Link to="/perfil" className="underline text-terracota">
            tu perfil, en «Bonos»
          </Link>
          .
        </p>
      ) : (
      <p className="mt-2">
        Guárdalo: con este código y tu email podrás{" "}
        <Link to="/gestionar-reserva" className="underline text-terracota">
          cambiar la fecha de tu reserva
        </Link>{" "}
        sin iniciar sesión.
      </p>
      )}
    </div>
  );
}
