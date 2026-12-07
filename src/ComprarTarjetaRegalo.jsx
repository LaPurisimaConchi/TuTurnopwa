import React, { useEffect, useMemo, useRef, useState } from "react";
import { getAuth } from "firebase/auth";
import DatosContactoInvitado from "./components/DatosContactoInvitado";
import { useNavigate, useSearchParams } from "react-router-dom";
import BotonVolver from "./BotonVolver";
import FaltaElegir from "./components/FaltaElegir";
import { OPCIONES_TARJETA_REGALO } from "./opcionesTarjetaRegalo";
import {
  cargarTalleres,
  filtrarOpcionesRegaloEstaticas,
  metodosDelTaller,
  opcionesRegaloDinamicas,
  resolverSuplementos,
  suplementosDeParametro,
  suplementosIniciales,
} from "./catalogoTalleres";
import { useConfigEspacio } from "./configuracionEspacio";
import { textoMeses } from "./utils/configEspacio";
import { MAX_PLAZAS_TARJETA_REGALO } from "./utils/tarjetasRegalo";
import { euros } from "./utils/formatoPrecio";

// Los bonos mensuales se regalan de uno en uno (cada bono es de una persona)
const admiteVariasPlazas = (opcion) => opcion?.tipoTaller !== "bono_mensual";

export default function ComprarTarjetaRegalo() {
  const { config } = useConfigEspacio();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const tallerPreseleccionado = searchParams.get("taller") || "";
  // Tipo/tamaño y método elegidos en la página del taller
  const varianteParam = searchParams.get("variante") || "";
  const metodoParam = searchParams.get("metodo") || "";

  const [opcionSeleccionadaId, setOpcionSeleccionadaId] = useState("");
  const [plazas, setPlazas] = useState(1);
  // Todos los talleres (ocultos incluidos); null mientras se cargan
  const [talleres, setTalleres] = useState(null);

  useEffect(() => {
    cargarTalleres({ incluirOcultos: true })
      .then(setTalleres)
      .catch((error) => console.error("Error al cargar los talleres:", error));
  }, []);

  // Las opciones de siempre salen mientras el taller no esté migrado, oculto ni
  // borrado; los talleres del panel (nuevos y migrados) aportan las suyas
  const opciones = useMemo(
    () => [
      ...filtrarOpcionesRegaloEstaticas(OPCIONES_TARJETA_REGALO, talleres),
      ...opcionesRegaloDinamicas((talleres || []).filter((t) => t.estado === "activa")),
    ],
    [talleres]
  );

  // Desde la página de un taller: "Regalar este taller", con lo elegido allí
  useEffect(() => {
    // Esperar a que carguen los talleres: antes solo están las opciones estáticas,
    // y el id que se fijara ahí desaparece al llegar las dinámicas
    if (!tallerPreseleccionado || opcionSeleccionadaId || !talleres) return;
    const delTaller = opciones.filter((op) => op.claseId === tallerPreseleccionado);
    if (!delTaller.length) return;

    const ficha = talleres.find((t) => t.id === tallerPreseleccionado);
    const clavePrecioMetodo = metodosDelTaller(ficha || {}).find(
      (m) => m.id === metodoParam
    )?.clavePrecio;

    const coincide = (op) => {
      if (varianteParam && op.tipoPieza && op.tipoPieza !== varianteParam) return false;
      if (metodoParam && op.metodo && op.metodo !== metodoParam) return false;
      // Opciones solo por método (sin tipo): el id acaba en la clave de precio del método
      if (metodoParam && !op.tipoPieza && !op.metodo && delTaller.length > 1) {
        return !!clavePrecioMetodo && op.id.endsWith(`-${clavePrecioMetodo}`);
      }
      return true;
    };
    const opcion = delTaller.find(coincide) || delTaller[0];
    setOpcionSeleccionadaId(opcion.id);
  }, [tallerPreseleccionado, opciones, opcionSeleccionadaId, talleres, varianteParam, metodoParam]);

  // Opciones del taller de origen (varias si tiene tamaños o métodos con precio propio)
  const opcionesDelTaller = useMemo(
    () =>
      tallerPreseleccionado
        ? opciones.filter((op) => op.claseId === tallerPreseleccionado)
        : [],
    [opciones, tallerPreseleccionado]
  );
  // Mientras cargan los talleres no se sabe aún si viene de uno válido
  const cargandoOrigen = !!tallerPreseleccionado && !talleres;
  const modoTaller = opcionesDelTaller.length > 0;

  const opcionSeleccionada = opciones.find(
    (op) => op.id === opcionSeleccionadaId
  );

  // Métodos entre los que elegirá quien la reciba (si la opción no fija uno)
  const metodosAlCanjear = useMemo(() => {
    if (!opcionSeleccionada || opcionSeleccionada.metodo || opcionSeleccionada.subtipo) return [];
    const ficha = (talleres || []).find((t) => t.id === opcionSeleccionada.claseId);
    return metodosDelTaller(ficha || {}).map((m) => m.nombre);
  }, [opcionSeleccionada, talleres]);

  // Suplementos elegidos en la página del taller (?suplementos=): la tarjeta los paga y
  // quien la canjee los tiene ya puestos. Los que falten, como al abrir la página
  const suplementos = useMemo(() => {
    const ficha = (talleres || []).find((t) => t.id === opcionSeleccionada?.claseId);
    if (!ficha) return resolverSuplementos({}, {});
    const deUrl = suplementosDeParametro(searchParams.get("suplementos"));
    const elegidos = resolverSuplementos(ficha, { ...suplementosIniciales(ficha), ...deUrl });
    return elegidos.valido ? elegidos : resolverSuplementos(ficha, suplementosIniciales(ficha));
  }, [talleres, opcionSeleccionada, searchParams]);

  const variasPlazas = admiteVariasPlazas(opcionSeleccionada);
  const plazasNum = variasPlazas ? plazas : 1;
  const precioOpcion = Number(opcionSeleccionada?.precio || 0);
  // Como el servidor (api/_pedidoServidor.js): precio de la opción + suplementos
  const precioPersona = precioOpcion > 0 ? precioOpcion + suplementos.extra : 0;
  const precioTotal = precioPersona * plazasNum;

  // Sin sesión se piden los datos de contacto en una ventana, igual que al
  // reservar; la cuenta de invitado se abre al enviarlos
  const [pidiendoDatos, setPidiendoDatos] = useState(false);
  const resolverDatos = useRef(null);

  const pedirDatosInvitado = () =>
    new Promise((resolve) => {
      resolverDatos.current = resolve;
      setPidiendoDatos(true);
    });

  const cerrarDatosInvitado = (usuario) => {
    setPidiendoDatos(false);
    resolverDatos.current?.(usuario || null);
    resolverDatos.current = null;
  };

  // Solo se llega desde «Regalar este taller» de la ficha, con su tipo y método ya elegidos:
  // sin ellos (o con un taller que no se puede regalar) se da un error, no una lista suelta
  const faltaDeLaUrl = (() => {
    if (!modoTaller) return "";
    const distintos = (campo) => new Set(opcionesDelTaller.map((op) => op[campo]).filter(Boolean)).size > 1;
    if (distintos("tipoPieza") && !varianteParam) return "el tipo o tamaño";
    if (distintos("metodo") && !metodoParam) return "el método";
    return "";
  })();
  const tallerSinOpciones = !!talleres && !modoTaller;

  const handleContinuar = async () => {
    if (!opcionSeleccionada) {
      alert("Selecciona una opción válida para regalar.");
      return;
    }

    if (!getAuth().currentUser) {
      const usuario = await pedirDatosInvitado();
      if (!usuario) return;
    }

    navigate("/resumen-pago", {
      state: {
        tipo: "tarjeta_regalo",
        desdeCompraTarjeta: true,
        // El servidor calcula el importe a partir de esta opción (api/_pedidoServidor.js)
        opcionId: opcionSeleccionada.id,

        clase: opcionSeleccionada.clase,
        claseId: opcionSeleccionada.claseId,
        // Para enseñar en el resumen; el servidor guarda los suplementos aparte
        subtipo: [opcionSeleccionada.subtipo, suplementos.texto].filter(Boolean).join(" · "),
        suplementos: suplementos.elegidos,
        tipoPieza: opcionSeleccionada.tipoPieza || "",
        metodo: opcionSeleccionada.metodo || "",
        tipoTaller: opcionSeleccionada.tipoTaller || "",
        rutaReserva: opcionSeleccionada.rutaReserva || "",
        requiereMetodo: opcionSeleccionada.requiereMetodo || false,
        requiereTipoPieza: opcionSeleccionada.requiereTipoPieza || false,

        precio: precioTotal,
        precioBase: precioPersona,
        precioUnitario: precioPersona,
        precioTotal,
        plazas: plazasNum,
      },
    });
  };

  // Hasta saber qué talleres hay, ni la lista antigua con sus precios ni un error
  if (!talleres) return <p className="py-16 text-center text-tinta-suave">Cargando…</p>;

  if (talleres && (!tallerPreseleccionado || tallerSinOpciones)) {
    return (
      <FaltaElegir
        titulo="Falta elegir el taller"
        mensaje="La tarjeta regalo se compra desde la página del taller que quieres regalar: pulsa «Regalar este taller» allí."
        enlace="/regalar-taller"
        textoEnlace="Ver talleres para regalar"
      />
    );
  }
  if (talleres && faltaDeLaUrl) {
    return (
      <FaltaElegir
        titulo={`Falta elegir ${faltaDeLaUrl}`}
        mensaje={`Antes de regalar este taller tienes que elegir ${faltaDeLaUrl} en su página.`}
        enlace={`/taller/${tallerPreseleccionado}`}
        textoEnlace="Volver al taller"
      />
    );
  }

  return (
    <div className="bg-crema min-h-screen px-4 py-8 font-sans">
      <div className="max-w-2xl mx-auto bg-white rounded-2xl shadow-md p-6">
        <BotonVolver />

        <div className="text-center mb-6">
          <h1 className="text-3xl font-bold text-tinta font-serif mb-2">
            Comprar tarjeta regalo
          </h1>
        </div>

        <div className="bg-crema border border-linea rounded-xl p-4 mb-5 text-sm text-tinta">
          <p className="mb-2">
            {!opcionSeleccionada ? (
              <strong>La tarjeta regalo será válida solo para la opción que elijas.</strong>
            ) : opcionSeleccionada.subtipo ? (
              <>
                La tarjeta regalo será válida solo para:{" "}
                <strong>
                  {opcionSeleccionada.clase} — {opcionSeleccionada.subtipo}
                  {suplementos.texto ? ` · ${suplementos.texto}` : ""}
                </strong>
                .
              </>
            ) : (
              <>
                La tarjeta regalo será válida para{" "}
                <strong>
                  {opcionSeleccionada.clase}
                  {suplementos.texto ? ` · ${suplementos.texto}` : ""}
                </strong>
                .
                {metodosAlCanjear.length > 1 &&
                  ` Quien la reciba elige el método (${metodosAlCanjear.join(" o ")}) al reservar.`}
              </>
            )}
          </p>
          <p>
            La persona que la reciba podrá canjear el código más adelante y reservar
            su fecha para ese taller concreto. Si la tarjeta es para varias personas,
            todas las plazas se reservan juntas, el mismo día y en el mismo turno.
          </p>
          <p className="mt-2">
            <strong>Validez:</strong> la tarjeta puede canjearse durante{" "}
            {textoMeses(config.mesesCaducidadTarjeta)} desde la compra.
          </p>
        </div>

        <div className="space-y-5">
          {modoTaller ? (
            <div className="rounded-2xl overflow-hidden border border-linea bg-crema">
              <div className="p-4 text-center">
                <p className="text-xs uppercase tracking-wide text-tinta-suave mb-1">
                  Regalas
                </p>
                <h2 className="text-2xl font-bold font-serif text-tinta">
                  {opcionesDelTaller[0].clase}
                </h2>

                {opcionSeleccionada?.subtipo && (
                  <p className="mt-2 text-sm font-semibold text-tinta">
                    {opcionSeleccionada.subtipo} — {euros(opcionSeleccionada.precio)}
                  </p>
                )}
                {suplementos.texto && (
                  <p className="mt-1 text-sm text-tinta">
                    {suplementos.texto}
                    {suplementos.extra > 0 ? ` (+${euros(suplementos.extra)})` : ""}
                  </p>
                )}
              </div>
            </div>
          ) : cargandoOrigen ? (
            <p className="text-center text-sm text-tinta-suave">Cargando…</p>
          ) : (
          <div>
            <label htmlFor="opcion-regalo" className="block font-bold text-sm mb-2">
              Selecciona el taller o regalo
            </label>
            <select
              id="opcion-regalo"
              value={opcionSeleccionadaId}
              onChange={(e) => {
                setOpcionSeleccionadaId(e.target.value);
                setPlazas(1);
              }}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-base"
            >
              <option value="">-- Elige una opción --</option>
              {opciones.map((opcion) => (
                <option key={opcion.id} value={opcion.id}>
                  {opcion.label}
                </option>
              ))}
            </select>
          </div>
          )}

          {opcionSeleccionada && (
            <div>
              <label className="block font-bold text-sm mb-2">
                ¿Para cuántas personas?
              </label>

              {variasPlazas ? (
                <>
                  <div className="flex items-center justify-between border border-gray-300 rounded-xl px-3 py-2">
                    <button
                      type="button"
                      onClick={() => setPlazas(Math.max(1, plazas - 1))}
                      disabled={plazas <= 1}
                      className="text-xl font-bold px-3 py-1 rounded-lg bg-arena disabled:opacity-50 disabled:cursor-not-allowed"
                      aria-label="Una plaza menos"
                    >
                      −
                    </button>

                    <span className="text-lg font-semibold">
                      {plazas} {plazas === 1 ? "plaza" : "plazas"}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        setPlazas(Math.min(MAX_PLAZAS_TARJETA_REGALO, plazas + 1))
                      }
                      disabled={plazas >= MAX_PLAZAS_TARJETA_REGALO}
                      className="text-xl font-bold px-3 py-1 rounded-lg bg-arena disabled:opacity-50 disabled:cursor-not-allowed"
                      aria-label="Una plaza más"
                    >
                      +
                    </button>
                  </div>
                  <p className="text-xs text-tinta-suave mt-1">
                    Máximo {MAX_PLAZAS_TARJETA_REGALO} plazas por tarjeta. Para grupos
                    más grandes, usa las reservas para grupos.
                  </p>
                </>
              ) : (
                <p className="text-sm text-tinta-suave">
                  Los bonos mensuales son personales: la tarjeta es para 1 persona.
                </p>
              )}
            </div>
          )}

          {opcionSeleccionada && (
            <div className="bg-crema border border-linea rounded-xl p-4 text-sm text-tinta">
              <p>
                <strong>Regalo seleccionado:</strong> {opcionSeleccionada.clase}
              </p>

              {opcionSeleccionada.subtipo && (
                <p className="mt-1">
                  <strong>Opción:</strong> {opcionSeleccionada.subtipo}
                </p>
              )}

              {suplementos.texto && (
                <p className="mt-1">
                  <strong>Suplementos:</strong> {suplementos.texto}
                  {suplementos.extra > 0 ? ` (+${euros(suplementos.extra)})` : ""}
                </p>
              )}

              <p className="mt-1">
                <strong>Precio por persona:</strong> {euros(precioPersona)}
              </p>

              <p className="mt-1">
                <strong>Plazas:</strong> {plazasNum}
              </p>

              <p className="mt-1 text-base">
                <strong>Total:</strong> {euros(precioTotal)}
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={handleContinuar}
            className="w-full mt-2 px-6 py-3 rounded-full text-white font-semibold
            bg-terracota
            shadow-md hover:shadow-lg
            hover:bg-terracota-oscuro
            transition-all duration-200"
          >
            Continuar al pago
          </button>
        </div>
      </div>

      {pidiendoDatos && (
        <DatosContactoInvitado
          compra
          onListo={cerrarDatosInvitado}
          onCancelar={() => cerrarDatosInvitado(null)}
        />
      )}
    </div>
  );
}
