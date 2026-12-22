// src/AdminDetalleGrupo.jsx
// Detalle de una reserva de grupo (/admin-detalle-grupo?id=<id en reservasGrupos>): datos del
// grupo y del organizador, cambio de fecha, pago (completo o individual), cancelar y notas
// internas. Se abre desde /admin-reservas-grupos, /admin-reservas-nuevo y el calendario.
// Las acciones son las de siempre del panel de grupos; trabajan sobre `reservas`, que aquí
// solo tiene el grupo abierto.
import React, { useEffect, useState } from "react";
import { ref, get, push, remove, set, update } from "firebase/database";
import { useSearchParams } from "react-router-dom";
import { dbRealtime } from "./firebase";
import { nombreAdminActual } from "./utils/nombreAdmin";
import BotonVolver from "./BotonVolver";
import CambioFechaGrupoAdmin from "./components/CambioFechaGrupoAdmin";
import EtiquetaInvitado from "./components/EtiquetaInvitado";
import EtiquetaVentaAdmin from "./components/EtiquetaVentaAdmin";
import { useConfigEspacio } from "./configuracionEspacio";
import { fechaDMA, hoyMadrid } from "./utils/formatoFecha";
import { calcularDiasAbiertos } from "./utils/diasAbiertos";
import { turnosExtraDesde } from "./utils/turnosExtra";
import { euros } from "./utils/formatoPrecio";
import { preguntar } from "./utils/avisos";
import { partesSuplementos } from "./catalogoBase";

const grupoCancelado = (r) => r.cancelada === true || r.estado === "Cancelada";
const grupoPagado = (r) => String(r.estadoPago || "").toLowerCase() === "pagado";

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const fechaLarga = (fecha) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || "")) return fechaDMA(fecha) || "—";
  const d = new Date(`${fecha}T12:00:00Z`);
  const texto = `${DIAS[d.getUTCDay()]}, ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
  return texto.charAt(0).toUpperCase() + texto.slice(1);
};
const urlWhatsApp = (telefono) => `https://wa.me/34${String(telefono || "").replace(/\D/g, "")}`;

const AdminDetalleGrupo = () => {
  const [searchParams] = useSearchParams();
  const grupoId = searchParams.get("id") || "";

  const [reservas, setReservas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [guardandoNota, setGuardandoNota] = useState({});
  const [eliminandoNota, setEliminandoNota] = useState({});
  const [nuevasNotas, setNuevasNotas] = useState({});
  const [nombreManual, setNombreManual] = useState({});
  const [telefonoManual, setTelefonoManual] = useState({});
  const [metodoManual, setMetodoManual] = useState({});
  const [guardandoManual, setGuardandoManual] = useState({});
  const [editandoFechaGrupo, setEditandoFechaGrupo] = useState({});
  const [guardandoFechaGrupo, setGuardandoFechaGrupo] = useState({});
  // Bloqueos y ocupación para el calendario del cambio de fecha (se leen al abrirlo)
  const [contextoCambio, setContextoCambio] = useState(null);
  const { config: configEspacio } = useConfigEspacio();
  const [metodoPagoGrupo, setMetodoPagoGrupo] = useState({});
  const [guardandoEstadoGrupo, setGuardandoEstadoGrupo] = useState({});
  const [editandoPlazoPago, setEditandoPlazoPago] = useState({});
  const [plazoPagoEditado, setPlazoPagoEditado] = useState({});
  const [guardandoPlazoPago, setGuardandoPlazoPago] = useState({});
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const calcularTiempoRestante = (fechaLimitePago) => {
  if (!fechaLimitePago) return "—";

  const ahora = new Date();
  const limite = new Date(fechaLimitePago);

  if (Number.isNaN(limite.getTime())) {
    return "—";
  }

  const diferencia = limite - ahora;

  if (diferencia <= 0) {
    return "Plazo finalizado";
  }

  const horas = Math.floor(diferencia / (1000 * 60 * 60));

  const minutos = Math.floor(
    (diferencia % (1000 * 60 * 60)) / (1000 * 60)
  );

  return `${horas}h ${minutos}m`;
};

  const convertirAFechaHoraLocal = (fecha) => {
    if (!fecha) return "";

    const fechaValida = new Date(fecha);
    if (Number.isNaN(fechaValida.getTime())) return "";

    const diferenciaZona = fechaValida.getTimezoneOffset() * 60_000;
    return new Date(fechaValida.getTime() - diferenciaZona)
      .toISOString()
      .slice(0, 16);
  };

  useEffect(() => {
    const cargar = async () => {
      setCargando(true);
      try {
        if (!grupoId) {
          setReservas([]);
          return;
        }
        const grupoSnap = await get(ref(dbRealtime, `reservasGrupos/${grupoId}`));
        const grupo = grupoSnap.val();
        if (!grupo || typeof grupo !== "object") {
          setReservas([]);
          return;
        }
        const [notasSnap, invitadoSnap] = await Promise.all([
          grupo.orderId
            ? get(ref(dbRealtime, `reservasNotas/${grupo.orderId}/notasInternas`))
            : Promise.resolve(null),
          grupo.uid ? get(ref(dbRealtime, `usuarios/${grupo.uid}/invitado`)) : Promise.resolve(null),
        ]);
        const notasInternas = [];
        notasSnap?.forEach((notaSnap) => {
          const nota = notaSnap.val();
          if (nota) notasInternas.push({ id: notaSnap.key, texto: nota.texto || "", fecha: nota.fecha || "Sin fecha" });
        });
        setReservas([
          {
            id: grupoId,
            ...grupo,
            invitado: invitadoSnap?.val() === true,
            notasInternas,
          },
        ]);
      } catch (error) {
        console.error("Error al cargar la reserva de grupo:", error);
        setReservas([]);
      } finally {
        setCargando(false);
      }
    };
    cargar();
  }, [grupoId]);

  const handleChangeNota = (orderId, valor) => {
    setNuevasNotas((prev) => ({
      ...prev,
      [orderId]: valor,
    }));
  };

  const guardarNotaInterna = async (orderId) => {
    const texto = (nuevasNotas[orderId] || "").trim();

    if (!texto) {
      alert("Escribe una nota antes de guardar.");
      return;
    }

    try {
      setGuardandoNota((prev) => ({
        ...prev,
        [orderId]: true,
      }));

      const nuevaNota = {
        texto,
        fecha: new Date().toLocaleString("es-ES"),
      };

      const nuevaNotaRef = await push(
        ref(dbRealtime, `reservasNotas/${orderId}/notasInternas`),
        nuevaNota
      );

      setReservas((prev) =>
        prev.map((r) =>
          r.orderId === orderId
            ? {
                ...r,
                notasInternas: [
                  ...(r.notasInternas || []),
                  {
                    id: nuevaNotaRef.key,
                    ...nuevaNota,
                  },
                ],
              }
            : r
        )
      );

      setNuevasNotas((prev) => ({
        ...prev,
        [orderId]: "",
      }));
    } catch (error) {
      console.error("Error al guardar nota interna:", error);
      alert("No se pudo guardar la nota interna.");
    } finally {
      setGuardandoNota((prev) => ({
        ...prev,
        [orderId]: false,
      }));
    }
  };

  const eliminarNotaInterna = async (orderId, notaId) => {
    const confirmar = await preguntar(
      "¿Seguro que quieres borrar esta nota interna?"
    );

    if (!confirmar) return;

    try {
      setEliminandoNota((prev) => ({
        ...prev,
        [notaId]: true,
      }));

      await remove(
        ref(dbRealtime, `reservasNotas/${orderId}/notasInternas/${notaId}`)
      );

      setReservas((prev) =>
        prev.map((r) =>
          r.orderId === orderId
            ? {
                ...r,
                notasInternas: (r.notasInternas || []).filter(
                  (nota) => nota.id !== notaId
                ),
              }
            : r
        )
      );
    } catch (error) {
      console.error("Error al borrar nota interna:", error);
      alert("No se pudo borrar la nota interna.");
    } finally {
      setEliminandoNota((prev) => ({
        ...prev,
        [notaId]: false,
      }));
    }
  };
const registrarPagoManual = async (r) => {
  const nombre = (nombreManual[r.id] || "").trim();
  const telefono = (telefonoManual[r.id] || "").trim();
  const metodo = (metodoManual[r.id] || "").trim();

  if (!nombre || !telefono || !metodo) {
    alert("Completa nombre, teléfono y método de pago.");
    return;
  }

  try {
    setGuardandoManual((prev) => ({
      ...prev,
      [r.id]: true,
    }));

    const pagoId = push(
      ref(dbRealtime, `reservasGrupos/${r.id}/pagosIndividuales`)
    ).key;

    const importe = Number(r.precioUnitario || 0);

    const nuevoPago = {
      nombreAsistente: nombre,
      telefonoAsistente: telefono,
      importe,
      estadoPago: "pagado_manual",
      metodoPagoManual: metodo,
      creadoManualPorAdmin: true,
      pagadoEn: new Date().toISOString(),
    };

    await set(
      ref(
        dbRealtime,
        `reservasGrupos/${r.id}/pagosIndividuales/${pagoId}`
      ),
      nuevoPago
    );

    const nuevasPagadas = Number(r.plazasPagadas || 0) + 1;
    const nuevasPendientes = Math.max(
      0,
      Number(r.plazas || 0) - nuevasPagadas
    );

    const nuevoTotalPagado =
      Number(r.totalPagado || 0) + importe;

    const nuevoTotalPendiente = Math.max(
      0,
      Number(r.precioTotal || 0) - nuevoTotalPagado
    );

    const grupoActualizado = {
      plazasPagadas: nuevasPagadas,
      plazasPendientes: nuevasPendientes,
      totalPagado: nuevoTotalPagado,
      totalPendiente: nuevoTotalPendiente,
      estado:
        nuevasPendientes <= 0
          ? "Confirmada"
          : "pendiente_pago_individual",
      estadoPago:
        nuevasPendientes <= 0 ? "pagado" : "parcial",
    };

    await set(
      ref(dbRealtime, `reservasGrupos/${r.id}/plazasPagadas`),
      grupoActualizado.plazasPagadas
    );

    await set(
      ref(dbRealtime, `reservasGrupos/${r.id}/plazasPendientes`),
      grupoActualizado.plazasPendientes
    );

    await set(
      ref(dbRealtime, `reservasGrupos/${r.id}/totalPagado`),
      grupoActualizado.totalPagado
    );

    await set(
      ref(dbRealtime, `reservasGrupos/${r.id}/totalPendiente`),
      grupoActualizado.totalPendiente
    );

    await set(
      ref(dbRealtime, `reservasGrupos/${r.id}/estado`),
      grupoActualizado.estado
    );

    await set(
      ref(dbRealtime, `reservasGrupos/${r.id}/estadoPago`),
      grupoActualizado.estadoPago
    );

    setReservas((prev) =>
      prev.map((grupo) => {
        if (grupo.id !== r.id) return grupo;

        return {
          ...grupo,
          ...grupoActualizado,
          pagosIndividuales: {
            ...(grupo.pagosIndividuales || {}),
            [pagoId]: nuevoPago,
          },
        };
      })
    );

    setNombreManual((prev) => ({
      ...prev,
      [r.id]: "",
    }));

    setTelefonoManual((prev) => ({
      ...prev,
      [r.id]: "",
    }));

    setMetodoManual((prev) => ({
      ...prev,
      [r.id]: "",
    }));

    alert("Pago manual añadido correctamente.");
  } catch (error) {
    console.error("Error al registrar pago manual:", error);
    alert("No se pudo registrar el pago manual.");
  } finally {
    setGuardandoManual((prev) => ({
      ...prev,
      [r.id]: false,
    }));
  }
};
// Cambios en el grupo y una nota interna que los explica, en una sola escritura
const actualizarGrupo = async (r, campos, textoNota) => {
  const actualizacion = {};
  Object.entries(campos).forEach(([campo, valor]) => {
    actualizacion[`reservasGrupos/${r.id}/${campo}`] = valor;
  });

  let nota = null;
  if (r.orderId && textoNota) {
    const notaRef = push(ref(dbRealtime, `reservasNotas/${r.orderId}/notasInternas`));
    nota = { id: notaRef.key, texto: textoNota, fecha: new Date().toLocaleString("es-ES") };
    actualizacion[`reservasNotas/${r.orderId}/notasInternas/${nota.id}`] = {
      texto: nota.texto,
      fecha: nota.fecha,
    };
  }

  // La copia del grupo en el perfil de la persona (si la tiene) debe cambiar igual:
  // si no, un grupo cancelado o movido seguiría activo en «Mis reservas».
  if (r.uid && r.orderId) {
    const lista = await get(ref(dbRealtime, `usuarios/${r.uid}/listaReservas`));
    lista.forEach((item) => {
      if (item.val()?.orderId !== r.orderId) return;
      Object.entries(campos).forEach(([campo, valor]) => {
        actualizacion[`usuarios/${r.uid}/listaReservas/${item.key}/${campo}`] = valor;
      });
    });
  }

  await update(ref(dbRealtime), actualizacion);

  setReservas((prev) =>
    prev.map((grupo) =>
      grupo.id === r.id
        ? {
            ...grupo,
            ...campos,
            ...(nota ? { notasInternas: [...(grupo.notasInternas || []), nota] } : {}),
          }
        : grupo
    )
  );
};

// El cliente cambió la fecha por su cuenta (api/cambiar-fecha.js): al darla por revisada
// deja de salir en «Pendientes de atender» del panel
const marcarCambioRevisado = async (r) => {
  try {
    setGuardandoEstadoGrupo((prev) => ({ ...prev, [r.id]: true }));
    await actualizarGrupo(
      r,
      { cambioClientePendienteRevision: null },
      `Cambio de fecha del cliente revisado por ${nombreAdminActual()}.`
    );
  } catch (error) {
    console.error("Error al marcar el cambio de fecha como revisado:", error);
    alert("No se pudo marcar el cambio como revisado.");
  } finally {
    setGuardandoEstadoGrupo((prev) => ({ ...prev, [r.id]: false }));
  }
};

const cancelarGrupoManual = async (r) => {
  const pagado = grupoPagado(r);
  const confirmar = await preguntar(
    pagado
      ? "¿Seguro que quieres cancelar esta reserva de grupo? Está pagada: la cancelación no devuelve el dinero y sus plazas quedan libres."
      : "¿Seguro que quieres cancelar esta reserva de grupo? Sus plazas quedan libres y, si tenía enlace de pago, dejará de funcionar."
  );

  if (!confirmar) return;

  try {
    setGuardandoEstadoGrupo((prev) => ({ ...prev, [r.id]: true }));
    const admin = nombreAdminActual();

    await actualizarGrupo(
      r,
      {
        estado: "Cancelada",
        // Una reserva pagada sigue constando como pagada (no hay devolución)
        estadoPago: pagado ? r.estadoPago : "cancelado",
        cancelada: true,
        cambioClientePendienteRevision: null,
        canceladaEn: new Date().toISOString(),
        canceladaPor: admin,
        motivoCancelacion: `Cancelada desde el panel por ${admin}`,
      },
      `Reserva de grupo cancelada por ${admin}.`
    );
    setContextoCambio(null);

    alert("Reserva de grupo cancelada correctamente.");
  } catch (error) {
    console.error("Error al cancelar grupo:", error);
    alert("No se pudo cancelar la reserva de grupo.");
  } finally {
    setGuardandoEstadoGrupo((prev) => ({ ...prev, [r.id]: false }));
  }
};

// Grupo de pago completo cobrado fuera de la web (efectivo, Bizum, transferencia)
const marcarGrupoPagado = async (r) => {
  const metodo = metodoPagoGrupo[r.id] || "";
  if (!metodo) {
    alert("Elige cómo se ha pagado.");
    return;
  }

  const confirmar = await preguntar(
    `¿Marcar este grupo como pagado (${metodo}, ${Number(r.precioTotal || 0)}€)? La reserva queda confirmada y ocupa sus plazas.`
  );
  if (!confirmar) return;

  try {
    setGuardandoEstadoGrupo((prev) => ({ ...prev, [r.id]: true }));
    const admin = nombreAdminActual();

    await actualizarGrupo(
      r,
      {
        estado: "Confirmada",
        estadoPago: "pagado",
        pagoManual: true,
        metodoPagoManual: metodo,
        pagadoManualEn: new Date().toISOString(),
        pagadoManualPor: admin,
      },
      `Grupo marcado como pagado (${metodo}) por ${admin}.`
    );
    setContextoCambio(null);

    alert("Grupo marcado como pagado.");
  } catch (error) {
    console.error("Error al marcar el grupo como pagado:", error);
    alert("No se pudo marcar el grupo como pagado.");
  } finally {
    setGuardandoEstadoGrupo((prev) => ({ ...prev, [r.id]: false }));
  }
};

// Bloqueos y ocupación que necesita el calendario del cambio de fecha
const cargarContextoCambio = async () => {
  setContextoCambio({ cargando: true });
  try {
    const [bloqueosSnap, reservasSnap, gruposSnap, clasesSnap, habilitadasSnap, extrasSnap, cuposSnap] = await Promise.all([
      get(ref(dbRealtime, "bloqueosFechas")),
      get(ref(dbRealtime, "reservas")),
      get(ref(dbRealtime, "reservasGrupos")),
      get(ref(dbRealtime, "clases")),
      get(ref(dbRealtime, "fechasHabilitadas")),
      get(ref(dbRealtime, "turnosExtra")),
      // Si las reglas aún no incluyen cuposFranja, sin cupos
      get(ref(dbRealtime, "cuposFranja")).catch(() => null),
    ]);
    const fechasHabilitadas = habilitadasSnap.val() || {};
    const clases = clasesSnap.val() || {};
    // Turnos creados desde el panel para fechas concretas
    const turnosExtra = turnosExtraDesde(extrasSnap.val() || {}, hoyMadrid());
    setContextoCambio({
      cargando: false,
      bloqueos: bloqueosSnap.val() || {},
      reservas: reservasSnap,
      grupos: gruposSnap,
      cupos: cuposSnap?.val() || {},
      clases,
      turnosExtra,
      fechasHabilitadas,
      diasAbiertos: calcularDiasAbiertos({
        reservas: reservasSnap,
        grupos: gruposSnap,
        clases,
        turnosExtra,
        fechasHabilitadas,
        desde: hoyMadrid(),
      }),
    });
  } catch (error) {
    console.error("Error al cargar el calendario de grupos:", error);
    setContextoCambio({ cargando: false, error: "No se ha podido cargar el calendario. Inténtalo de nuevo." });
  }
};

const abrirCambioFecha = (r) => {
  setEditandoFechaGrupo((prev) => ({ ...prev, [r.id]: true }));
  if (!contextoCambio || contextoCambio.error) cargarContextoCambio();
};

const guardarFechaGrupo = async (r, nuevaFecha, nuevoTurno, aviso = "") => {
  const turnoFinal = nuevoTurno || r.turno || "";

  if (
    !nuevaFecha ||
    (nuevaFecha === r.fecha && turnoFinal === r.turno) ||
    grupoCancelado(r)
  ) {
    return;
  }

  const antes = `${fechaDMA(r.fecha) || "—"} · ${r.turno || "—"}`;
  const ahoraTexto = `${fechaDMA(nuevaFecha)} · ${turnoFinal || "—"}`;
  // Si el cliente no podría elegir ese día o turno, el aviso va en la misma pregunta
  const confirmar = await preguntar(
    aviso
      ? `${aviso} ¿Quieres cambiar igualmente este grupo del ${antes} al ${ahoraTexto}?`
      : `¿Seguro que quieres cambiar este grupo del ${antes} al ${ahoraTexto}?`
  );

  if (!confirmar) return;

  try {
    setGuardandoFechaGrupo((prev) => ({ ...prev, [r.id]: true }));

    const ahora = new Date();
    const admin = nombreAdminActual();

    await actualizarGrupo(
      r,
      {
        fecha: nuevaFecha,
        turno: turnoFinal,
        fechaAnterior: r.fecha || "",
        turnoAnterior: r.turno || "",
        fechaOriginal: r.fechaOriginal || r.fecha || "",
        turnoOriginal: r.turnoOriginal || r.turno || "",
        ultimaFechaAnterior: r.fecha || "",
        fechaReprogramada: nuevaFecha,
        reprogramada: true,
        // La fecha la pone ahora el taller: ya no hay cambio del cliente que revisar
        cambioClientePendienteRevision: null,
        reprogramadaEn: ahora.toLocaleString("es-ES"),
        reprogramadaPor: admin,
        actualizadoEn: ahora.toISOString(),
      },
      `Fecha de reserva de grupo cambiada por ${admin}. Antes: ${antes}. Ahora: ${ahoraTexto}.`
    );
    // La ocupación ha cambiado: el calendario se vuelve a leer la próxima vez
    setContextoCambio(null);
    setEditandoFechaGrupo((prev) => ({ ...prev, [r.id]: false }));
    alert("Fecha de la reserva de grupo actualizada correctamente.");
  } catch (error) {
    console.error("Error al cambiar la fecha de la reserva de grupo:", error);
    alert("No se pudo cambiar la fecha de la reserva de grupo.");
  } finally {
    setGuardandoFechaGrupo((prev) => ({ ...prev, [r.id]: false }));
  }
};

const guardarPlazoPago = async (r) => {
  const nuevaFechaLimite = new Date(plazoPagoEditado[r.id] || "");
  const limiteActual = r.fechaLimitePago
    ? new Date(r.fechaLimitePago)
    : null;
  const reactivarPorCaducidad =
    r.estado === "cancelada_por_caducidad";

  if (
    Number.isNaN(nuevaFechaLimite.getTime()) ||
    nuevaFechaLimite <= new Date() ||
    (limiteActual &&
      !Number.isNaN(limiteActual.getTime()) &&
      nuevaFechaLimite <= limiteActual)
  ) {
    alert("El nuevo límite debe ser posterior al plazo actual y estar en el futuro.");
    return;
  }

  const confirmar = await preguntar(
    `¿Quieres ampliar el plazo de pago hasta ${nuevaFechaLimite.toLocaleString("es-ES")}?`
  );
  if (!confirmar) return;

  try {
    setGuardandoPlazoPago((prev) => ({ ...prev, [r.id]: true }));

    const ahora = new Date();
    const nuevaFechaISO = nuevaFechaLimite.toISOString();
    const fechaCambio = ahora.toLocaleString("es-ES");
    const actualizacion = {
      [`reservasGrupos/${r.id}/fechaLimitePago`]: nuevaFechaISO,
      [`reservasGrupos/${r.id}/fechaLimitePagoAnterior`]:
        r.fechaLimitePago || "",
      [`reservasGrupos/${r.id}/fechaLimitePagoActualizadaEn`]:
        ahora.toISOString(),
      [`reservasGrupos/${r.id}/fechaLimitePagoActualizadaPor`]: nombreAdminActual(),
    };
    if (reactivarPorCaducidad) {
      actualizacion[`reservasGrupos/${r.id}/estado`] =
        "pendiente_pago_individual";
      actualizacion[`reservasGrupos/${r.id}/estadoPago`] =
        Number(r.plazasPagadas || 0) > 0 ? "parcial" : "pendiente";
      actualizacion[`reservasGrupos/${r.id}/cancelada`] = false;
      actualizacion[`reservasGrupos/${r.id}/canceladaEn`] = null;
      actualizacion[`reservasGrupos/${r.id}/motivoCancelacion`] = null;
    }
    let notaInterna;
    let notaInternaId;

    if (r.orderId) {
      notaInterna = {
        texto: `${reactivarPorCaducidad ? "Reserva reactivada y plazo de pago ampliado" : "Plazo de pago ampliado"} por ${nombreAdminActual()}. Antes: ${
          r.fechaLimitePago
            ? new Date(r.fechaLimitePago).toLocaleString("es-ES")
            : "sin fecha"
        }. Nuevo límite: ${nuevaFechaLimite.toLocaleString("es-ES")}.`,
        fecha: fechaCambio,
      };
      const nuevaNotaRef = push(
        ref(dbRealtime, `reservasNotas/${r.orderId}/notasInternas`)
      );
      notaInternaId = nuevaNotaRef.key;
      actualizacion[
        `reservasNotas/${r.orderId}/notasInternas/${notaInternaId}`
      ] = notaInterna;
    }

    await update(ref(dbRealtime), actualizacion);

    setReservas((prev) =>
      prev.map((grupo) =>
        grupo.id === r.id
          ? {
              ...grupo,
              fechaLimitePago: nuevaFechaISO,
              fechaLimitePagoAnterior: r.fechaLimitePago || "",
              fechaLimitePagoActualizadaEn: ahora.toISOString(),
              fechaLimitePagoActualizadaPor: nombreAdminActual(),
              ...(reactivarPorCaducidad
                ? {
                    estado: "pendiente_pago_individual",
                    estadoPago:
                      Number(r.plazasPagadas || 0) > 0
                        ? "parcial"
                        : "pendiente",
                    cancelada: false,
                    canceladaEn: null,
                    motivoCancelacion: null,
                  }
                : {}),
              ...(notaInterna
                ? {
                    notasInternas: [
                      ...(grupo.notasInternas || []),
                      { id: notaInternaId, ...notaInterna },
                    ],
                  }
                : {}),
            }
          : grupo
      )
    );
    setEditandoPlazoPago((prev) => ({ ...prev, [r.id]: false }));
    setPlazoPagoEditado((prev) => ({ ...prev, [r.id]: "" }));
    alert(
      reactivarPorCaducidad
        ? "Reserva reactivada y fecha límite de pago ampliada correctamente."
        : "Fecha límite de pago ampliada correctamente."
    );
  } catch (error) {
    console.error("Error al ampliar la fecha límite de pago:", error);
    alert("No se pudo ampliar la fecha límite de pago.");
  } finally {
    setGuardandoPlazoPago((prev) => ({ ...prev, [r.id]: false }));
  }
};

  const r = reservas[0];

  if (cargando) {
    return (
      <div style={{ ...styles.body, ...(isMobile ? styles.bodyMobile : {}) }}>
        <div style={{ ...styles.container, ...(isMobile ? styles.containerMobile : {}) }}>
          <BotonVolver />
          <p style={styles.mensaje}>Cargando reserva de grupo...</p>
        </div>
      </div>
    );
  }

  if (!r) {
    return (
      <div style={{ ...styles.body, ...(isMobile ? styles.bodyMobile : {}) }}>
        <div style={{ ...styles.container, ...(isMobile ? styles.containerMobile : {}) }}>
          <BotonVolver />
          <p style={styles.mensaje}>No se ha encontrado esta reserva de grupo.</p>
        </div>
      </div>
    );
  }

  // «Taller — Método — suplementos» guardado en `clase`: título, método y suplementos aparte
  const partesClase = String(r.clase || "").split(" — ");
  const tituloTaller = partesClase[0] || "Reserva de grupo";
  const metodoTexto = partesClase.slice(1).filter((p) => p && p !== r.nombreSuplementos).join(" · ");
  const suplementos = partesSuplementos(r.nombreSuplementos);
  const cancelado = grupoCancelado(r);
  const tonoEstado = cancelado
    ? "rojo"
    : String(r.estado || "").toLowerCase() === "confirmada"
    ? "verde"
    : "ambar";
  const chip = (texto, tono) => (
    <span style={{ ...styles.chip, ...styles[`chip_${tono}`] }}>{texto}</span>
  );
  const dato = (etiqueta, valor, extra = null) => (
    <div style={styles.dato}>
      <span style={styles.datoEtiqueta}>{etiqueta}</span>
      <span style={styles.datoValor}>{valor || "—"}</span>
      {extra}
    </div>
  );

  return (
    <div style={{ ...styles.body, ...(isMobile ? styles.bodyMobile : {}) }}>
      <div style={{ ...styles.container, ...(isMobile ? styles.containerMobile : {}) }}>
        <BotonVolver />

        <div style={styles.cabecera}>
          <p style={styles.cabeceraEtiqueta}>Detalle de reserva de grupo</p>
          <h1 style={{ ...styles.titulo, ...(isMobile ? styles.tituloMobile : {}) }}>{tituloTaller}</h1>
          <div style={styles.chips}>
            {chip(cancelado ? "Cancelada" : r.estado === "cancelada_por_caducidad" ? "Caducada" : r.estado || "Pendiente", tonoEstado)}
            {chip(`Pago: ${r.estadoPago || "—"}`, grupoPagado(r) ? "verde" : "ambar")}
            {chip(r.modoPago === "individual" ? "Pago individual" : "Pago completo", "azul")}
            {r.reprogramada && chip("Reprogramada", "azul")}
            {r.sobreaforo && chip("Sobreaforo", "rojo")}
          </div>
        </div>

        <div style={{ ...styles.resumen, ...(isMobile ? styles.resumenMobile : {}) }}>
          <div style={styles.resumenBloque}>
            <span style={styles.resumenEtiqueta}>Fecha</span>
            <span style={styles.resumenValor}>{fechaLarga(r.fecha)}</span>
          </div>
          <div style={styles.resumenBloque}>
            <span style={styles.resumenEtiqueta}>Turno</span>
            <span style={styles.resumenValor}>{r.turno || "—"}</span>
          </div>
          <div style={styles.resumenBloque}>
            <span style={styles.resumenEtiqueta}>Personas</span>
            <span style={styles.resumenValor}>
              {r.plazas || "—"}
              {metodoTexto ? ` · ${metodoTexto}` : ""}
            </span>
          </div>
          <div style={styles.resumenBloque}>
            <span style={styles.resumenEtiqueta}>Total</span>
            <span style={styles.resumenValor}>{euros(r.precioTotal || r.precio || 0)}</span>
          </div>
          {suplementos.length > 0 && (
            <div style={{ ...styles.resumenBloque, gridColumn: "1 / -1" }}>
              <span style={styles.resumenEtiqueta}>Suplementos</span>
              <div style={styles.suplementosLista}>
                {suplementos.map((s, i) => (
                  <span key={i} style={styles.suplemento}>
                    {s.titulo && <span style={styles.suplementoTitulo}>{s.titulo}</span>}
                    <span>{s.valor}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {cancelado && (
          <div style={{ ...styles.aviso, ...styles.avisoRojo }}>
            <strong>Reserva cancelada</strong>
            {r.canceladaEn ? ` el ${new Date(r.canceladaEn).toLocaleString("es-ES")}` : ""}.{" "}
            {r.motivoCancelacion || ""}
          </div>
        )}

        {r.cambioClientePendienteRevision === true && !cancelado && (
          <div style={{ ...styles.aviso, ...styles.avisoAzul }}>
            <strong>El cliente ha cambiado la fecha por su cuenta.</strong>
            {r.fechaAnterior ? ` Antes: ${fechaDMA(r.fechaAnterior)}${r.turnoAnterior ? ` · ${r.turnoAnterior}` : ""}.` : ""}
            <br />
            <button
              type="button"
              onClick={() => marcarCambioRevisado(r)}
              disabled={!!guardandoEstadoGrupo[r.id]}
              style={styles.botonSecundario}
            >
              {guardandoEstadoGrupo[r.id] ? "Guardando..." : "Marcar como revisado"}
            </button>
          </div>
        )}

        {r.reprogramada && (r.fechaOriginal || r.fechaAnterior) && (
          <div style={{ ...styles.aviso, ...styles.avisoAzul }}>
            <strong>Reprogramada</strong>
            {r.reprogramadaEn ? ` el ${r.reprogramadaEn}` : ""}
            {r.reprogramadaPor ? ` por ${r.reprogramadaPor}` : ""}. Fecha original:{" "}
            {fechaDMA(r.fechaOriginal || r.fechaAnterior)}
            {r.turnoOriginal ? ` · ${r.turnoOriginal}` : ""}.
          </div>
        )}

        <div style={{ ...styles.rejilla, ...(isMobile ? styles.rejillaMobile : {}) }}>
          <section style={styles.tarjeta}>
            <h2 style={styles.tarjetaTitulo}>Organizador</h2>
            {dato("Nombre del grupo", r.nombreGrupo)}
            {dato(
              "Nombre",
              r.nombreReserva || r.nombreOrganizador,
              <span>
                <EtiquetaInvitado invitado={r.invitado} />
                <EtiquetaVentaAdmin venta={r.ventaAdmin} />
              </span>
            )}
            {dato(
              "Teléfono",
              r.telefono ? (
                <a href={`tel:${r.telefono}`} style={styles.enlace}>
                  {r.telefono}
                </a>
              ) : (
                ""
              ),
              r.telefono ? (
                <a href={urlWhatsApp(r.telefono)} target="_blank" rel="noreferrer" style={styles.botonWhatsApp}>
                  WhatsApp
                </a>
              ) : null
            )}
            {dato(
              "Email",
              r.email ? (
                <a href={`mailto:${r.email}`} style={styles.enlace}>
                  {r.email}
                </a>
              ) : (
                ""
              )
            )}
          </section>

          <section style={styles.tarjeta}>
            <h2 style={styles.tarjetaTitulo}>Pago</h2>
            <div style={styles.pagoTexto}>
<p>
  <strong>Modo de pago:</strong>{" "}
  {r.modoPago === "individual" ? "Individual" : "Completo"}
</p>

{r.modoPago === "individual" && (
  <>
    <p>
      <strong>Pagadas:</strong> {r.plazasPagadas ?? 0}/{r.plazas || 0}
    </p>
    <div style={styles.progresoWrapper}>
  <div
    style={{
      ...styles.progresoBarra,
      width: `${Math.min(
        100,
        Math.round(((r.plazasPagadas || 0) / (r.plazas || 1)) * 100)
      )}%`,
    }}
  />
</div>

<p style={styles.textoProgreso}>
  {Math.round(((r.plazasPagadas || 0) / (r.plazas || 1)) * 100)}% completado
</p>

    <p>
      <strong>Pendientes:</strong> {r.plazasPendientes ?? 0}
    </p>

    <p>
      <strong>Total pagado:</strong> {r.totalPagado ?? 0}€
    </p>

    <p>
      <strong>Total pendiente:</strong> {r.totalPendiente ?? 0}€
    </p>

    <p>
      <strong>Fecha límite pago:</strong>{" "}
      {r.fechaLimitePago
        ? new Date(r.fechaLimitePago).toLocaleString("es-ES")
        : "—"}
    </p>
    <p>
  <strong>Tiempo restante:</strong>{" "}
  {calcularTiempoRestante(r.fechaLimitePago)}
</p>
        {!editandoPlazoPago[r.id] &&
          Number(r.plazasPendientes ?? 0) > 0 &&
          (!r.cancelada || r.estado === "cancelada_por_caducidad") &&
          (r.estado !== "Cancelada" ||
            r.estado === "cancelada_por_caducidad") && (
            <button
              type="button"
              onClick={() => {
                setPlazoPagoEditado((prev) => ({
                  ...prev,
                  [r.id]: convertirAFechaHoraLocal(r.fechaLimitePago),
                }));
                setEditandoPlazoPago((prev) => ({ ...prev, [r.id]: true }));
              }}
              style={styles.botonCambiarFecha}
            >
              Ampliar plazo de pago
            </button>
          )}
        {editandoPlazoPago[r.id] && (
          <div style={styles.editarFechaGrupo}>
            <label style={styles.label} htmlFor={`plazo-pago-${r.id}`}>
              Nuevo límite de pago
            </label>
            <input
              id={`plazo-pago-${r.id}`}
              type="datetime-local"
              value={plazoPagoEditado[r.id] || ""}
              onChange={(event) =>
                setPlazoPagoEditado((prev) => ({
                  ...prev,
                  [r.id]: event.target.value,
                }))
              }
              style={styles.input}
              disabled={guardandoPlazoPago[r.id]}
            />
            <div style={styles.accionesFechaGrupo}>
              <button
                type="button"
                onClick={() => guardarPlazoPago(r)}
                style={styles.botonGuardar}
                disabled={
                  guardandoPlazoPago[r.id] || !plazoPagoEditado[r.id]
                }
              >
                {guardandoPlazoPago[r.id]
                  ? "Guardando..."
                  : "Guardar nuevo plazo"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditandoPlazoPago((prev) => ({ ...prev, [r.id]: false }));
                  setPlazoPagoEditado((prev) => ({ ...prev, [r.id]: "" }));
                }}
                style={styles.botonSecundario}
                disabled={guardandoPlazoPago[r.id]}
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </>
    )}

<p><strong>OrderId:</strong> {r.orderId || "—"}</p>
{r.modoPago === "individual" && r.enlacePagoGrupo && (
  <div style={{ marginTop: 12 }}>
    <p
      style={{
        fontSize: "0.9rem",
        wordBreak: "break-word",
        marginBottom: 10,
      }}
    >
      <strong>Enlace de pago:</strong>
      <br />
      {r.enlacePagoGrupo}
    </p>

    <button
      type="button"
      onClick={() => {
        navigator.clipboard.writeText(r.enlacePagoGrupo);
        alert("Enlace copiado");
      }}
      style={styles.btnCopiar}
    >
      Copiar enlace
    </button>

  </div>
)}
            </div>
          </section>
        </div>

        {!cancelado && (
          <section style={styles.bloque}>
            <h2 style={styles.bloqueTitulo}>Fecha y turno</h2>
            <p style={styles.bloqueAyuda}>
              {fechaDMA(r.fecha) || "—"} · {r.turno || "—"}. Puedes moverlo a cualquier día o turno (si no tiene sitio o está cerrado, se avisa antes).
            </p>
            {!editandoFechaGrupo[r.id] && (
              <button type="button" onClick={() => abrirCambioFecha(r)} style={styles.botonCambiarFecha}>
                Cambiar fecha
              </button>
            )}
                    {editandoFechaGrupo[r.id] && !grupoCancelado(r) && (
                      <CambioFechaGrupoAdmin
                        grupo={r}
                        contexto={contextoCambio}
                        config={configEspacio}
                        guardando={!!guardandoFechaGrupo[r.id]}
                        onGuardar={(fecha, turno, aviso) => guardarFechaGrupo(r, fecha, turno, aviso)}
                        onCancelar={() =>
                          setEditandoFechaGrupo((prev) => ({ ...prev, [r.id]: false }))
                        }
                      />
                    )}

          </section>
        )}

                    {grupoCancelado(r) ? null : (
                      <div style={styles.notasBox}>
                        <strong>Gestión del grupo</strong>
                        {r.modoPago !== "individual" && !grupoPagado(r) && (
                          <>
                            <p style={styles.textoBloque}>
                              Si el grupo ha pagado fuera de la web, márcalo como pagado para confirmarlo.
                            </p>
                            <div style={styles.accionesFechaGrupo}>
                              <select
                                value={metodoPagoGrupo[r.id] || ""}
                                onChange={(e) =>
                                  setMetodoPagoGrupo((prev) => ({ ...prev, [r.id]: e.target.value }))
                                }
                                style={{ ...styles.input, width: "auto" }}
                                aria-label="Cómo se ha pagado"
                              >
                                <option value="">Cómo se ha pagado</option>
                                <option value="efectivo">Efectivo</option>
                                <option value="bizum">Bizum</option>
                                <option value="transferencia">Transferencia</option>
                                <option value="tarjeta en el estudio">Tarjeta en el estudio</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => marcarGrupoPagado(r)}
                                style={styles.botonGuardar}
                                disabled={guardandoEstadoGrupo[r.id] || !metodoPagoGrupo[r.id]}
                              >
                                Marcar como pagado
                              </button>
                            </div>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => cancelarGrupoManual(r)}
                          style={{
                            ...styles.btnCancelarGrupo,
                            ...(isMobile ? styles.btnCancelarGrupoMobile : {}),
                          }}
                          disabled={guardandoEstadoGrupo[r.id]}
                        >
                          Cancelar grupo
                        </button>
                      </div>
                    )}

                    {r.modoPago === "individual" && r.estadoPago !== "pagado" && !grupoCancelado(r) && (
  <div style={styles.notasBox}>
    <strong>Registrar pago manual</strong>

    <input
      type="text"
      placeholder="Nombre del asistente"
      value={nombreManual[r.id] || ""}
      onChange={(e) =>
        setNombreManual((prev) => ({
          ...prev,
          [r.id]: e.target.value,
        }))
      }
      style={styles.inputManual}
    />

    <input
      type="tel"
      placeholder="Teléfono del asistente"
      value={telefonoManual[r.id] || ""}
      onChange={(e) =>
        setTelefonoManual((prev) => ({
          ...prev,
          [r.id]: e.target.value,
        }))
      }
      style={styles.inputManual}
    />

    <select
      value={metodoManual[r.id] || ""}
      onChange={(e) =>
        setMetodoManual((prev) => ({
          ...prev,
          [r.id]: e.target.value,
        }))
      }
      style={styles.inputManual}
    >
      <option value="">Método de pago</option>
      <option value="efectivo">Efectivo</option>
      <option value="bizum">Bizum</option>
      <option value="transferencia">Transferencia</option>
    </select>

    <button
      type="button"
      onClick={() => registrarPagoManual(r)}
      style={styles.botonGuardar}
      disabled={guardandoManual[r.id]}
    >
      {guardandoManual[r.id]
        ? "Guardando..."
        : "Registrar plaza pagada"}
    </button>
  </div>
)}
                    {r.modoPago === "individual" && (
                      
  <div style={styles.notasBox}>
    <strong>Pagos individuales del grupo</strong>

    {r.pagosIndividuales && Object.keys(r.pagosIndividuales).length > 0 ? (
      <div style={{ marginTop: 10 }}>
        {Object.entries(r.pagosIndividuales).map(([pagoId, pago]) => (
          <div
  key={pagoId}
  style={{
    ...styles.asistenteItem,
    ...(pago.estadoPago === "pagado" ||
    pago.estadoPago === "pagado_manual"
      ? styles.pagoCompletado
      : pago.estadoPago === "pendiente_redsys"
      ? styles.pagoPendiente
      : styles.pagoFallido),
  }}
>
            <p style={styles.notaTexto}>
              <strong>{pago.nombreAsistente || "Sin nombre"}</strong>
              {" — "}
              {pago.telefonoAsistente || "Sin teléfono"}
            </p>

            <p style={styles.notaFecha}>
              Estado: {pago.estadoPago || "—"} · Importe: {pago.importe || 0}€
              {pago.pagadoEn
                ? ` · Pagado: ${new Date(pago.pagadoEn).toLocaleString("es-ES")}`
                : ""}
            </p>
          </div>
        ))}
      </div>
    ) : (
      <p style={styles.vacio}>Aún no hay asistentes pagados.</p>
    )}
  </div>
)}

                    {r.notas && (
                      <div style={styles.notasBox}>
                        <strong>Notas del cliente</strong>
                        <p style={styles.textoBloque}>{r.notas}</p>
                      </div>
                    )}

                    <div style={styles.notasBox}>
                      <strong>Notas del Administrador</strong>

                      {r.notasInternas && r.notasInternas.length > 0 ? (
                        r.notasInternas.map((nota) => (
                          <div
  key={nota.id}
  style={{
    ...styles.notaInternaItem,
    ...(isMobile ? styles.notaInternaItemMobile : {}),
  }}
>
                            <div
  style={{
    ...styles.notaHeader,
    ...(isMobile ? styles.notaHeaderMobile : {}),
  }}
>
                              <div>
                                <p style={styles.notaTexto}>{nota.texto}</p>
                                <p style={styles.notaFecha}>{nota.fecha}</p>
                              </div>

                              <button
                                onClick={() =>
                                  eliminarNotaInterna(r.orderId, nota.id)
                                }
                                style={styles.botonEliminar}
                                disabled={!!eliminandoNota[nota.id]}
                              >
                                {eliminandoNota[nota.id]
                                  ? "Borrando..."
                                  : "Eliminar"}
                              </button>
                            </div>
                          </div>
                        ))
                      ) : (
                        <p style={styles.vacio}>Aún no hay notas.</p>
                      )}
                    </div>

                    <div style={styles.notasBox}>
                      <strong>Añadir nota interna</strong>
                      <textarea
                        value={nuevasNotas[r.orderId] || ""}
                        onChange={(e) =>
                          handleChangeNota(r.orderId, e.target.value)
                        }
                        placeholder="Escribe aquí una nota..."
                        style={styles.textarea}
                        rows={3}
                      />
                      <button
                        onClick={() => guardarNotaInterna(r.orderId)}
                        style={styles.botonGuardar}
                        disabled={guardandoNota[r.orderId]}
                      >
                        {guardandoNota[r.orderId]
                          ? "Guardando..."
                          : "Guardar nota"}
                      </button>
                    </div>
      </div>
    </div>
  );
};

const estilosGestion = {
  body: {
    padding: 30,
    fontFamily: "'Segoe UI', sans-serif",
  },
  bodyMobile: {
  padding: 4,
},
  container: {
    maxWidth: 1100,
    margin: "0 auto",
    backgroundColor: "#ffffff",
    borderRadius: 28,
    padding: 28,
    boxShadow: "0 10px 28px rgba(0,0,0,0.10)",
  },
  containerMobile: {
  width: "100%",
  maxWidth: "100%",
  borderRadius: 16,
  padding: 10,
  boxSizing: "border-box",
},
cardMobile: {
  padding: 12,
},
btnCancelarGrupoMobile: {
  marginLeft: 0,
  display: "block",
  width: "100%",
},
  header: {
    textAlign: "center",
    marginBottom: 24,
  },
  titulo: {
    textAlign: "center",
    fontSize: "2rem",
    margin: 0,
    color: "#3f3128",
  },
  subtitulo: {
    textAlign: "center",
    color: "#7a6858",
    marginTop: 8,
    marginBottom: 0,
  },
  notaHeaderMobile: {
  flexDirection: "column",
  alignItems: "stretch",
},
  mensaje: {
    textAlign: "center",
    color: "#777",
    padding: 20,
  },
  filtrosBox: {
    backgroundColor: "#fdfaf5",
    border: "1px solid #eadfd2",
    borderRadius: 20,
    padding: 18,
    marginBottom: 18,
  },
  notaInternaItemMobile: {
  paddingTop: 8,
},
  filtrosGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: 14,
    marginBottom: 14,
  },
  campo: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  label: {
    fontSize: "0.92rem",
    fontWeight: 600,
    color: "#3f3128",
  },
  input: {
    padding: "10px 12px",
    borderRadius: 12,
    border: "1px solid #eadfd2",
    fontSize: "0.95rem",
    backgroundColor: "#fdfaf5",
  },
  botonSecundario: {
    padding: "10px 14px",
    border: "1px solid #eadfd2",
    backgroundColor: "#fff6d6",
    borderRadius: 12,
    cursor: "pointer",
    fontWeight: 600,
    color: "#3f3128",
  },
  pagoCompletado: {
  backgroundColor: "#eefaf0",
  border: "1px solid #b7e4c0",
},

pagoPendiente: {
  backgroundColor: "#fff8e8",
  border: "1px solid #f1d48a",
},

pagoFallido: {
  backgroundColor: "#fff1f1",
  border: "1px solid #efcaca",
},
 btnCancelarGrupo: {
  display: "inline-block",
  marginTop: 12,
  marginLeft: 18,
  backgroundColor: "#fff1f1",
  color: "#8a3b3b",
  border: "1px solid #e7c9c9",
  borderRadius: 20,
  padding: "8px 14px",
  fontWeight: "bold",
  cursor: "pointer",
  fontSize: "0.85rem",
},
  btnWhatsApp: {
  display: "inline-block",
  marginTop: 10,
  backgroundColor: "#25D366",
  color: "white",
  padding: "8px 14px",
  borderRadius: 20,
  textDecoration: "none",
  fontWeight: "bold",
  fontSize: "0.85rem",
},
  btnCopiar: {
  backgroundColor: "#b36a4a",
  color: "#ffffff",
  border: "none",
  borderRadius: 20,
  padding: "8px 14px",
  fontWeight: "bold",
  cursor: "pointer",
  fontSize: "0.85rem",
},
progresoWrapper: {
  width: "100%",
  height: 10,
  backgroundColor: "#eadfd2",
  borderRadius: 999,
  overflow: "hidden",
  marginTop: 8,
  marginBottom: 6,
},

progresoBarra: {
  height: "100%",
  backgroundColor: "#b36a4a",
  borderRadius: 999,
},

textoProgreso: {
  margin: "0 0 8px 0",
  fontSize: "0.85rem",
  color: "#3f3128",
  fontWeight: 600,
},
  gridResumen: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: 16,
    marginBottom: 28,
  },
  cardResumen: {
    backgroundColor: "#fff6d6",
    border: "1px solid #eadfd2",
    borderRadius: 20,
    padding: 20,
    boxShadow: "0 2px 6px rgba(0,0,0,0.04)",
  },
  asistenteItem: {
  marginTop: 10,
  padding: 10,
  borderTop: "1px solid #eee",
  backgroundColor: "#fdfaf5",
  borderRadius: 10,
},
  cardLabel: {
    margin: 0,
    color: "#3f3128",
    fontWeight: 600,
    fontSize: "0.95rem",
  },
  cardValue: {
    margin: "12px 0 0 0",
    color: "#333",
    fontSize: "2rem",
    fontWeight: "bold",
  },
  lista: {
    display: "flex",
    flexDirection: "column",
    gap: 20,
  },
  barraPasadas: { display: "flex", justifyContent: "flex-end", margin: "4px 0 12px" },
  botonPasadas: {
    padding: "5px 12px",
    borderRadius: 999,
    border: "1px solid #e7dccb",
    backgroundColor: "#f6efe6",
    color: "#7a6858",
    fontSize: "0.8rem",
    fontWeight: 700,
    cursor: "pointer",
  },
  cabeceraDetalle: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    margin: "10px 0 12px",
  },
  card: {
    backgroundColor: "#fdfaf5",
    border: "1px solid #eadfd2",
    borderRadius: 18,
    padding: 18,
    boxShadow: "0 2px 6px rgba(0,0,0,0.04)",
  },
  cardCancelada: {
  backgroundColor: "#fff3f3",
  border: "1px solid #efcaca",
  opacity: 0.92,
},
  cardTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 16,
    marginBottom: 14,
    flexWrap: "wrap",
  },
  cardTitulo: {
    margin: 0,
    color: "#3f3128",
    fontSize: "1.2rem",
  },
  cardSubtitulo: {
    margin: "6px 0 0 0",
    color: "#7a6858",
    fontSize: "0.95rem",
  },
  fechaGrupo: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
  },
  botonCambiarFecha: {
    marginTop: 6,
    padding: "6px 10px",
    border: "1px solid #eadfd2",
    backgroundColor: "#fff6d6",
    borderRadius: 10,
    cursor: "pointer",
    fontWeight: 600,
    color: "#3f3128",
    fontSize: "0.85rem",
  },
  editarFechaGrupo: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    marginTop: 10,
    maxWidth: 320,
  },
  accionesFechaGrupo: {
    display: "flex",
    gap: 8,
    flexWrap: "wrap",
  },
  badges: {
    display: "flex",
    gap: 8,
    flexWrap: "wrap",
  },
  badgeEstado: {
    backgroundColor: "#fff6d6",
    border: "1px solid #eadfd2",
    borderRadius: 999,
    padding: "6px 10px",
    fontSize: "0.85rem",
    color: "#3f3128",
    fontWeight: 600,
  },
  badgePago: {
    backgroundColor: "#f4f7ff",
    border: "1px solid #d8e1ff",
    borderRadius: 999,
    padding: "6px 10px",
    fontSize: "0.85rem",
    color: "#415a9c",
    fontWeight: 600,
  },
  infoGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
    gap: 14,
    marginBottom: 14,
  },
  infoBox: {
    backgroundColor: "#fdfaf5",
    border: "1px solid #eadfd2",
    borderRadius: 14,
    padding: 14,
    color: "#333",
    lineHeight: 1.8,
  },
  notasBox: {
    marginTop: 12,
    padding: 12,
    backgroundColor: "#fff",
    borderRadius: 12,
    border: "1px solid #eee",
  },
  textoBloque: {
    marginTop: 8,
    marginBottom: 0,
    color: "#333",
    lineHeight: 1.6,
  },
  notaInternaItem: {
    marginTop: 10,
    paddingTop: 10,
    borderTop: "1px solid #eee",
  },
  notaHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  notaTexto: {
    margin: 0,
    color: "#333",
    whiteSpace: "pre-wrap",
  },
  notaFecha: {
    margin: "4px 0 0 0",
    fontSize: "0.82rem",
    color: "#777",
  },
  vacio: {
    marginTop: 8,
    marginBottom: 0,
    color: "#777",
    fontStyle: "italic",
  },
  textarea: {
    width: "100%",
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    border: "1px solid #ddd",
    fontSize: "0.95rem",
    fontFamily: "'Segoe UI', sans-serif",
    resize: "vertical",
    boxSizing: "border-box",
  },
  botonGuardar: {
    marginTop: 10,
    padding: "10px 14px",
    border: "1px solid #eadfd2",
    backgroundColor: "#fff6d6",
    borderRadius: 12,
    cursor: "pointer",
    fontWeight: 600,
    color: "#3f3128",
  },
  botonEliminar: {
    padding: "8px 12px",
    border: "1px solid #e7c9c9",
    backgroundColor: "#fff1f1",
    borderRadius: 10,
    cursor: "pointer",
    fontWeight: 600,
    color: "#8a3b3b",
    flexShrink: 0,
  },
};

const estilosDetalle = {
  // Sin fondo propio ni alto mínimo: la página ya va dentro de PageContainer y se ve el fondo de la app
  body: { padding: 0 },
  bodyMobile: { padding: 0 },
  container: {
    maxWidth: 920,
    margin: "0 auto",
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 28,
    boxShadow: "0 10px 20px rgba(0,0,0,0.1)",
    boxSizing: "border-box",
  },
  containerMobile: { width: "100%", maxWidth: "100%", borderRadius: 16, padding: 14 },

  // Cabecera
  cabecera: { margin: "6px 0 16px" },
  cabeceraEtiqueta: {
    margin: 0,
    fontSize: "0.8rem",
    fontWeight: 700,
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    color: "#9a8a6a",
  },
  titulo: { margin: "4px 0 10px", fontSize: "1.7rem", color: "#3f3128", lineHeight: 1.2 },
  tituloMobile: { fontSize: "1.35rem" },
  chips: { display: "flex", gap: 8, flexWrap: "wrap" },
  chip: {
    display: "inline-block",
    padding: "4px 12px",
    borderRadius: 999,
    fontSize: "0.8rem",
    fontWeight: 700,
    textTransform: "capitalize",
  },
  chip_verde: { color: "#2f6b2f", backgroundColor: "#e0f0dc" },
  chip_ambar: { color: "#8a5a00", backgroundColor: "#fdebc8" },
  chip_rojo: { color: "#a02828", backgroundColor: "#fbdcdc" },
  chip_azul: { color: "#27557f", backgroundColor: "#dcebf8" },

  // Resumen
  resumen: {
    display: "grid",
    gridTemplateColumns: "2fr 1fr 1.2fr 0.8fr",
    gap: 12,
    padding: 16,
    backgroundColor: "#fdfaf5",
    border: "1px solid #eadfd2",
    borderRadius: 16,
  },
  resumenMobile: { gridTemplateColumns: "1fr 1fr", padding: 12 },
  resumenBloque: { display: "flex", flexDirection: "column", gap: 2, minWidth: 0 },
  resumenEtiqueta: { fontSize: "0.75rem", fontWeight: 700, color: "#9a8a6a", textTransform: "uppercase" },
  resumenValor: { fontSize: "1.02rem", fontWeight: 700, color: "#3f3128" },
  suplementosLista: { display: "flex", flexWrap: "wrap", gap: 8, marginTop: 4 },
  suplemento: {
    display: "inline-flex",
    alignItems: "baseline",
    gap: 6,
    padding: "6px 12px",
    borderRadius: 999,
    backgroundColor: "#fff",
    border: "1px solid #eadfd2",
    fontSize: "0.95rem",
    fontWeight: 700,
    color: "#3f3128",
  },
  suplementoTitulo: { fontWeight: 600, color: "#9a8a6a" },

  // Avisos
  aviso: { marginTop: 12, padding: "10px 14px", borderRadius: 12, fontSize: "0.92rem", lineHeight: 1.4 },
  avisoRojo: { backgroundColor: "#fff1f1", border: "1px solid #f0cccc", color: "#8a3b3b" },
  avisoAzul: { backgroundColor: "#eef6fd", border: "1px solid #cfe2f3", color: "#27557f" },

  // Tarjetas de datos
  rejilla: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginTop: 18 },
  rejillaMobile: { gridTemplateColumns: "1fr" },
  tarjeta: {
    padding: 16,
    border: "1px solid #eee",
    borderRadius: 16,
    backgroundColor: "#fff",
    minWidth: 0,
  },
  tarjetaAncha: { gridColumn: "1 / -1" },
  tarjetaTitulo: { margin: "0 0 10px", fontSize: "0.95rem", color: "#7c5c2e", textTransform: "uppercase", letterSpacing: "0.04em" },
  dato: { display: "flex", flexDirection: "column", gap: 2, padding: "7px 0", borderTop: "1px solid #f4f0e6", minWidth: 0 },
  datoEtiqueta: { fontSize: "0.78rem", color: "#9a8a6a", fontWeight: 600 },
  datoValor: { fontSize: "0.97rem", color: "#333", wordBreak: "break-word" },
  rejillaDatos: { display: "grid", gridTemplateColumns: "1fr 1fr 2fr", gap: 12 },
  rejillaDatosMobile: { gridTemplateColumns: "1fr" },
  enlace: { color: "#7c5c2e", textDecoration: "underline" },
  botonWhatsApp: {
    alignSelf: "flex-start",
    marginTop: 4,
    padding: "4px 12px",
    borderRadius: 999,
    backgroundColor: "#e4f7e9",
    border: "1px solid #b9e3c4",
    color: "#1f6b3a",
    fontSize: "0.82rem",
    fontWeight: 700,
    textDecoration: "none",
  },
  uidLink: { color: "#7c5c2e", cursor: "pointer", textDecoration: "underline", fontSize: "0.9rem" },
  linkClase: { color: "#3f3128", cursor: "pointer", textDecoration: "underline", textDecorationColor: "#d8c89f" },

  // Bloques de acción
  bloque: {
    marginTop: 22,
    padding: 18,
    backgroundColor: "#fdfaf5",
    border: "1px solid #eadfd2",
    borderRadius: 16,
  },
  bloqueTitulo: { margin: "0 0 4px", color: "#3f3128", fontSize: "1.15rem" },
  bloqueAyuda: { margin: "0 0 14px", color: "#7a6a4f", fontSize: "0.9rem", lineHeight: 1.4 },

  reprogramarCols: { display: "grid", gridTemplateColumns: "minmax(0, 360px) minmax(0, 1fr)", gap: 24, alignItems: "start" },
  reprogramarColsMobile: { gridTemplateColumns: "1fr", gap: 16 },
  calendarioCaja: { padding: 12, backgroundColor: "#fff", border: "1px solid #eee", borderRadius: 14 },
  reprogramarLado: { display: "flex", flexDirection: "column", gap: 10, minWidth: 0 },
  ladoTitulo: { margin: 0, fontSize: "1.05rem", fontWeight: 700, color: "#3f3128" },
  ladoEtiqueta: { margin: "4px 0 0", fontSize: "0.78rem", fontWeight: 700, color: "#9a8a6a", textTransform: "uppercase" },
  turnos: { display: "flex", flexWrap: "wrap", gap: 8 },
  turnoBoton: {
    padding: "9px 14px",
    borderRadius: 12,
    border: "1px solid #d8c89f",
    backgroundColor: "#fff",
    color: "#3f3128",
    fontWeight: 700,
    fontSize: "0.92rem",
    cursor: "pointer",
  },
  turnoBotonMinimo: { backgroundColor: "#f0f9ff", borderColor: "#7dd3fc", color: "#075985" },
  turnoBotonActivo: { backgroundColor: "#b36a4a", borderColor: "#b36a4a", boxShadow: "0 0 0 2px #b36a4a55",
    color: "#ffffff",
  },
  cambio: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    padding: "10px 12px",
    borderRadius: 12,
    backgroundColor: "#fff",
    border: "1px dashed #d8c89f",
    fontSize: "0.92rem",
  },
  cambioAntes: { color: "#8a8a8a", textDecoration: "line-through" },
  cambioFlecha: { color: "#9a8a6a" },
  cambioDespues: { color: "#3f3128", fontWeight: 700 },

  botonPrincipal: {
    marginTop: 4,
    padding: "12px 16px",
    border: "1px solid #b36a4a",
    backgroundColor: "#b36a4a",
    borderRadius: 12,
    fontWeight: 700,
    color: "#ffffff",
    fontSize: "0.95rem",
  },
  botonSecundario: {
    marginTop: 10,
    padding: "10px 14px",
    border: "1px solid #eadfd2",
    backgroundColor: "#fff6d6",
    borderRadius: 12,
    cursor: "pointer",
    fontWeight: 600,
    color: "#3f3128",
  },

  // Notas
  notaItem: { marginBottom: 10, paddingBottom: 10, borderBottom: "1px solid #eee" },
  notaHeader: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 },
  notaHeaderMobile: { flexDirection: "column", alignItems: "stretch" },
  notaTexto: { margin: 0, color: "#333", whiteSpace: "pre-wrap" },
  notaFecha: { margin: "4px 0 0 0", fontSize: "0.82rem", color: "#777" },
  textoVacio: { color: "#777", fontStyle: "italic", fontSize: "0.88rem", margin: 0 },
  textoError: { color: "#b33a3a", fontWeight: 500, margin: 0, fontSize: "0.92rem" },
  textarea: {
    width: "100%",
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    border: "1px solid #ddd",
    fontSize: "0.95rem",
    resize: "vertical",
    boxSizing: "border-box",
    fontFamily: "inherit",
  },
  label: { fontSize: "0.9rem", fontWeight: 600, color: "#3f3128" },
  botonEliminar: {
    padding: "8px 12px",
    border: "1px solid #e7c9c9",
    backgroundColor: "#fff1f1",
    borderRadius: 10,
    cursor: "pointer",
    fontWeight: 600,
    color: "#8a3b3b",
    flexShrink: 0,
  },

  // Cancelar
  zonaPeligro: {
    marginTop: 22,
    padding: 18,
    backgroundColor: "#fff5f5",
    border: "1px solid #f0cccc",
    borderRadius: 16,
  },
  botonCancelar: {
    marginTop: 10,
    padding: "10px 14px",
    border: "1px solid #e7c9c9",
    backgroundColor: "#fff1f1",
    borderRadius: 12,
    cursor: "pointer",
    fontWeight: 700,
    color: "#8a3b3b",
  },

  mensaje: { textAlign: "center", padding: 40 },
};

const styles = {
  ...estilosGestion,
  ...estilosDetalle,
  mensaje: { textAlign: "center", color: "#7a6858", padding: "24px 0" },
  pagoTexto: { lineHeight: 1.8, color: "#333", fontSize: "0.95rem" },
};

export default AdminDetalleGrupo;
