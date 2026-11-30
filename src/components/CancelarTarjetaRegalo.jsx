import React, { useState } from "react";
import { avisar } from "../utils/avisos";
import { cancelarTarjetaRegalo } from "../utils/canjeServidor";
import { importeIngresado, leerImporte } from "../utils/ventaAdmin";
import { euros } from "../utils/formatoPrecio";

const AVISO_CORREO = {
  sin_clave: "El correo no está configurado en este entorno: no se ha enviado.",
  sin_email: "El comprador no tiene email: no se ha enviado el correo.",
  rechazado: "No se ha podido enviar el correo.",
  error: "No se ha podido enviar el correo.",
};

const conComa = (n) => String(n).replace(".", ",");

// Ventana para cancelar una tarjeta regalo desde el panel. Si ya está cancelada, sirve
// para enviar (o reenviar) el correo de aviso o, con `soloDescuento`, para cambiar lo que
// se descuenta de los ingresos.
const CancelarTarjetaRegalo = ({ tarjeta, soloDescuento = false, onCerrar, onCancelada }) => {
  const [enviarCorreo, setEnviarCorreo] = useState(true);
  // Lo máximo que se puede descontar es lo que esta tarjeta suma en los ingresos
  const cobrado =
    tarjeta.estadoPago === "pagado" ? importeIngresado(tarjeta, tarjeta.precioTotal) : 0;
  const anterior = Number(tarjeta.descuentoIngresos?.importe) || 0;
  const [descontar, setDescontar] = useState(anterior > 0);
  const [importe, setImporte] = useState(conComa(anterior || cobrado));
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const yaCancelada = tarjeta.cancelada;

  const soloCorreo = yaCancelada && !soloDescuento;
  const pideDescuento = !soloCorreo && cobrado > 0;

  const confirmar = async () => {
    if (pideDescuento && descontar) {
      const valor = leerImporte(importe);
      if (!(valor > 0) || valor > cobrado) {
        setError(`Escribe un importe entre 0 y ${euros(cobrado)}.`);
        return;
      }
    }
    setEnviando(true);
    setError("");
    try {
      const { correo, email, descuentoIngresos } = await cancelarTarjetaRegalo({
        tarjetaId: tarjeta.id,
        enviarCorreo: soloCorreo || (!soloDescuento && enviarCorreo),
        // Sin enviarlo no se toca lo que hubiera; null lo quita
        descuento: !pideDescuento ? undefined : descontar ? importe : soloDescuento ? null : undefined,
      });
      const base = yaCancelada ? "" : "Tarjeta cancelada. ";
      if (soloDescuento) avisar("Descuento de ingresos guardado.", "ok");
      else if (correo === "enviado") avisar(`${base}Correo enviado a ${email}.`, "ok");
      else if (AVISO_CORREO[correo]) avisar(`${base}${AVISO_CORREO[correo]}`, "error");
      else avisar("Tarjeta cancelada.", "ok");
      onCancelada(tarjeta.id, descuentoIngresos || null);
      onCerrar();
    } catch (e) {
      console.error("Error al cancelar la tarjeta regalo:", e);
      setError(e.message || "No se pudo cancelar la tarjeta regalo.");
      setEnviando(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={() => !enviando && onCerrar()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-cancelar-tarjeta"
        className="w-full max-w-md rounded-2xl bg-white p-5 text-left text-tinta shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="titulo-cancelar-tarjeta" className="mb-2 text-lg font-bold">
          {soloDescuento
            ? "Descuento de ingresos"
            : yaCancelada
            ? "Enviar aviso de cancelación"
            : "Cancelar tarjeta regalo"}
        </h2>
        <p className="mb-1 text-sm">
          <strong>{tarjeta.codigo || "Sin código"}</strong> · {tarjeta.clase}
        </p>
        <p className="mb-4 text-sm text-tinta-suave">
          {soloDescuento
            ? "Solo cambia las cuentas del panel: la web no devuelve el dinero."
            : yaCancelada
            ? "Se enviará un correo a quien compró la tarjeta."
            : "El código dejará de poder canjearse. No se puede deshacer desde el panel y no devuelve el dinero."}
        </p>

        {pideDescuento && (
          <div className="mb-3">
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={descontar}
                disabled={enviando}
                onChange={(e) => {
                  setDescontar(e.target.checked);
                  setError("");
                }}
              />
              <span>
                Descontar de los ingresos (se ha devuelto el dinero)
                {!soloDescuento && (
                  <span className="block text-xs text-tinta-suave">
                    La devolución se hace aparte: la web no mueve dinero.
                  </span>
                )}
              </span>
            </label>
            {descontar && (
              <label className="mt-2 block pl-6 text-sm font-semibold">
                Importe a descontar (€)
                <input
                  className="mt-1 w-full rounded-xl border border-linea bg-white px-3 py-2 font-normal"
                  inputMode="decimal"
                  value={importe}
                  disabled={enviando}
                  onChange={(e) => {
                    setImporte(e.target.value);
                    setError("");
                  }}
                />
                <span className="mt-1 block text-xs font-normal text-tinta-suave">
                  Cobrado: {euros(cobrado)}
                </span>
              </label>
            )}
          </div>
        )}

        {!yaCancelada && (
          <label className="mb-4 flex cursor-pointer items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={enviarCorreo}
              disabled={enviando}
              onChange={(e) => setEnviarCorreo(e.target.checked)}
            />
            <span>Avisar por correo al comprador de que la tarjeta se ha cancelado</span>
          </label>
        )}

        {error && (
          <p role="alert" className="mb-3 text-sm text-red-700">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCerrar}
            disabled={enviando}
            className="rounded-full border border-linea px-4 py-2 text-sm font-semibold disabled:opacity-50"
          >
            Volver
          </button>
          <button
            type="button"
            onClick={confirmar}
            disabled={enviando}
            className="rounded-full bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
          >
            {enviando
              ? "Un momento…"
              : soloDescuento
              ? "Guardar"
              : yaCancelada
              ? "Enviar correo"
              : "Cancelar tarjeta"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default CancelarTarjetaRegalo;
