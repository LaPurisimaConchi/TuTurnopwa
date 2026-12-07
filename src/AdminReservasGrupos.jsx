import React, { useEffect, useMemo, useState } from "react";
import { ref, get, push, remove, set, update } from "firebase/database";
import { dbRealtime } from "./firebase";
import { nombreAdminActual } from "./utils/nombreAdmin";
import BotonVolver from "./BotonVolver";
import CambioFechaGrupoAdmin from "./components/CambioFechaGrupoAdmin";
import { useConfigEspacio } from "./configuracionEspacio";
import { useLocation } from "react-router-dom";

import { fechaDMA, hoyMadrid } from "./utils/formatoFecha";
import { calcularDiasAbiertos } from "./utils/diasAbiertos";
import { turnosExtraDesde } from "./utils/turnosExtra";
import Icono from "./components/Icono";
import "./AdminDashboard.css";
import { importeIngresado } from "./utils/ventaAdmin";
import { euros } from "./utils/formatoPrecio";
import { preguntar } from "./utils/avisos";
import ListaReservasAdmin from "./components/ListaReservasAdmin";


const grupoCancelado = (r) => r.cancelada === true || r.estado === "Cancelada";
const grupoPagado = (r) => String(r.estadoPago || "").toLowerCase() === "pagado";
// Estado que enseña la fila del grupo (el chip de color)
const estadoGrupo = (r) => {
  if (grupoCancelado(r)) return "Cancelada";
  if (r.estado === "cancelada_por_caducidad") return "Caducada";
  const estado = String(r.estado || "Pendiente");
  return estado.charAt(0).toUpperCase() + estado.slice(1);
};

const AdminReservasGrupos = () => {
  const location = useLocation();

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

const [filtroFecha, setFiltroFecha] = useState("");
const [verPasadas, setVerPasadas] = useState(false);
// Grupos desplegados en la lista (id → true): se abren al pulsar su fila
const [abiertos, setAbiertos] = useState({});
const [filtroEstadoPago, setFiltroEstadoPago] = useState("");
const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);

useEffect(() => {
  const onResize = () => {
    setIsMobile(window.innerWidth <= 768);
  };

  window.addEventListener("resize", onResize);

  return () => window.removeEventListener("resize", onResize);
}, []);
  const fechaDesdeURL = useMemo(() => {
    
    const params = new URLSearchParams(location.search);
    return params.get("fecha") || "";
  }, [location.search]);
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
    if (fechaDesdeURL) {
      setFiltroFecha(fechaDesdeURL);
    }
  }, [fechaDesdeURL]);

  // Al llegar desde la lista de reservas (?fecha=), los grupos de ese día salen desplegados
  useEffect(() => {
    if (!fechaDesdeURL || !reservas.length) return;
    const delDia = reservas.filter((r) => r.fecha === fechaDesdeURL);
    if (delDia.length) {
      setAbiertos((prev) => ({ ...prev, ...Object.fromEntries(delDia.map((r) => [r.id, true])) }));
    }
  }, [fechaDesdeURL, reservas]);

  useEffect(() => {
    const cargarReservas = async () => {
      try {
        const [reservasSnap, notasSnap, usuariosSnap] = await Promise.all([
          get(ref(dbRealtime, "reservasGrupos")),
          get(ref(dbRealtime, "reservasNotas")),
          get(ref(dbRealtime, "usuarios")),
        ]);

        const mapaNotas = {};

        if (notasSnap.exists()) {
          notasSnap.forEach((notaReservaSnap) => {
            const orderId = notaReservaSnap.key;
            const notasInternas = notaReservaSnap.child("notasInternas");

            if (notasInternas.exists()) {
              const listaNotas = [];

              notasInternas.forEach((notaSnap) => {
                const nota = notaSnap.val();
                if (nota) {
                  listaNotas.push({
                    id: notaSnap.key,
                    texto: nota.texto || "",
                    fecha: nota.fecha || "Sin fecha",
                  });
                }
              });

              listaNotas.sort((a, b) => {
                const fechaA = new Date(a.fecha || 0);
                const fechaB = new Date(b.fecha || 0);
                return fechaB - fechaA;
              });

              mapaNotas[orderId] = listaNotas;
            }
          });
        }

        const datos = [];

        if (reservasSnap.exists()) {
          reservasSnap.forEach((reservaSnap) => {
            const r = reservaSnap.val();

            if (reservaSnap.key === "placeholder") return;
            if (!r || typeof r !== "object") return;

            datos.push({
              id: reservaSnap.key,
              ...r,
              invitado: r.uid ? usuariosSnap.child(r.uid).child("invitado").val() === true : false,
              notasInternas: mapaNotas[r.orderId] || [],
            });
          });
        }

        datos.sort((a, b) => {
          const fechaA = new Date(a.fecha || 0);
          const fechaB = new Date(b.fecha || 0);
          return fechaB - fechaA;
        });

        setReservas(datos);
      } catch (error) {
        console.error("Error al cargar reservas de grupo:", error);
      } finally {
        setCargando(false);
      }
    };

    cargarReservas();
  }, []);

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
    const [bloqueosSnap, reservasSnap, gruposSnap, clasesSnap, habilitadasSnap, extrasSnap] = await Promise.all([
      get(ref(dbRealtime, "bloqueosFechas")),
      get(ref(dbRealtime, "reservas")),
      get(ref(dbRealtime, "reservasGrupos")),
      get(ref(dbRealtime, "clases")),
      get(ref(dbRealtime, "fechasHabilitadas")),
      get(ref(dbRealtime, "turnosExtra")),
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

const guardarFechaGrupo = async (r, nuevaFecha, nuevoTurno) => {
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
  const confirmar = await preguntar(
    `¿Seguro que quieres cambiar este grupo del ${antes} al ${ahoraTexto}?`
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

  const limpiarFiltros = () => {
    setFiltroFecha("");
    setFiltroEstadoPago("");
  };

  const reservasFiltradas = useMemo(() => {
    return reservas.filter((r) => {
      const cumpleFecha = !filtroFecha || r.fecha === filtroFecha;
      const cumpleEstadoPago =
        !filtroEstadoPago ||
        (r.estadoPago || "").toLowerCase() === filtroEstadoPago.toLowerCase();

      return cumpleFecha && cumpleEstadoPago;
    });
  }, [reservas, filtroFecha, filtroEstadoPago]);

  // Lista como la de /admin-reservas-nuevo: de hoy en adelante por día y, si se piden, las
  // pasadas debajo. Con una fecha en el filtro se enseña ese día tal cual.
  const hoy = hoyMadrid();
  const { proximas, pasadasTodas } = useMemo(() => {
    const filas = reservasFiltradas.map((r) => ({
      ...r,
      tipoRegistro: "reserva_grupo",
      nombre: r.nombreReserva || r.nombreOrganizador || "",
      notasInternas: (r.notasInternas || []).length,
      original: r,
    }));
    const porFechaYTurno = (a, b) =>
      String(a.fecha || "").localeCompare(String(b.fecha || "")) ||
      String(a.turno || "").localeCompare(String(b.turno || ""));
    if (filtroFecha) return { proximas: filas.sort(porFechaYTurno), pasadasTodas: [] };
    return {
      proximas: filas.filter((r) => !(r.fecha < hoy)).sort(porFechaYTurno),
      pasadasTodas: filas
        .filter((r) => r.fecha < hoy)
        .sort((a, b) => String(b.fecha || "").localeCompare(String(a.fecha || "")) || porFechaYTurno(a, b)),
    };
  }, [reservasFiltradas, filtroFecha, hoy]);
  const pasadas = verPasadas ? pasadasTodas : [];

  const resumen = useMemo(() => {
    const totalReservas = reservasFiltradas.length;

    const pendientes = reservasFiltradas.filter(
      (r) =>
        (r.estado || "").toLowerCase() === "pendiente" ||
        (r.estadoPago || "").toLowerCase() === "pendiente"
    ).length;

    // Una pagada que luego se cancela sigue en los ingresos (no hay devolución), pero
    // no cuenta como reserva pagada en curso
    const pagadas = reservasFiltradas.filter(
      (r) => (r.estadoPago || "").toLowerCase() === "pagado" && !grupoCancelado(r)
    ).length;

    const ingresosEstimados = reservasFiltradas.reduce((acc, r) => {
      if ((r.estadoPago || "").toLowerCase() === "pagado") {
        return acc + importeIngresado(r, r.precioTotal || r.precio);
      }
      return acc;
    }, 0);

    return {
      totalReservas,
      pendientes,
      pagadas,
      ingresosEstimados,
    };
  }, [reservasFiltradas]);

  return (
   <div
  style={{
    ...styles.body,
    ...(isMobile ? styles.bodyMobile : {}),
  }}
>
  <div
    style={{
      ...styles.container,
      ...(isMobile ? styles.containerMobile : {}),
    }}
  >
        <BotonVolver />

        <div style={styles.header}>
          <h1 style={styles.titulo}>Reservas de grupo</h1>
          <p style={styles.subtitulo}>
            Aquí puedes ver todas las reservas realizadas para grupos y anotar
            observaciones internas.
          </p>
        </div>

        {cargando ? (
          <p style={styles.mensaje}>Cargando...</p>
        ) : (
          <>
            <div style={styles.filtrosBox}>
              <div style={styles.filtrosGrid}>
                <div style={styles.campo}>
                  <label style={styles.label}>Fecha</label>
                  <input
                    type="date"
                    value={filtroFecha}
                    onChange={(e) => setFiltroFecha(e.target.value)}
                    style={styles.input}
                  />
                </div>

                <div style={styles.campo}>
                  <label style={styles.label}>Estado de pago</label>
                  <select
                    value={filtroEstadoPago}
                    onChange={(e) => setFiltroEstadoPago(e.target.value)}
                    style={styles.input}
                  >
                    <option value="">Todos</option>
                    <option value="pagado">Pagado</option>
                    <option value="pendiente">Pendiente</option>
                    <option value="fallido">Fallido</option>
                    <option value="rechazado">Rechazado</option>
                  </select>
                </div>
              </div>

              <button onClick={limpiarFiltros} style={styles.botonSecundario}>
                Limpiar filtros
              </button>
            </div>

            <div className="pa-grid">
              {[
                ["Total reservas grupo", resumen.totalReservas, "usuarios", "terracota"],
                ["Pendientes", resumen.pendientes, "historial", "mostaza"],
                ["Pagadas", resumen.pagadas, "confirmado", "verde"],
                ["Ingresos estimados grupo", euros(resumen.ingresosEstimados), "euro", "azul"],
              ].map(([etiqueta, valor, icono, tono]) => (
                <div key={etiqueta} className="pa-card">
                  <div className="pa-card-cabecera">
                    <span aria-hidden="true" className={`pa-card-icono pa-card-icono--${tono}`}>
                      <Icono nombre={icono} tamano={24} />
                    </span>
                    <p className="pa-card-label">{etiqueta}</p>
                  </div>
                  <p className="pa-card-valor">{valor}</p>
                </div>
              ))}
            </div>

            {reservasFiltradas.length === 0 ? (
              <p style={styles.mensaje}>No hay reservas de grupo.</p>
            ) : (
              <>
                {!filtroFecha && pasadasTodas.length > 0 && (
                  <div style={styles.barraPasadas}>
                    <button type="button" onClick={() => setVerPasadas((v) => !v)} style={styles.botonPasadas}>
                      {verPasadas ? "Ocultar pasadas" : `Ver pasadas (${pasadasTodas.length})`}
                    </button>
                  </div>
                )}
                {proximas.length + pasadas.length === 0 ? (
                  <p style={styles.mensaje}>No hay reservas de grupo de hoy en adelante.</p>
                ) : (
                  <ListaReservasAdmin
                    proximas={proximas}
                    pasadas={pasadas}
                    estadoDe={estadoGrupo}
                    esMovil={isMobile}
                    sinEtiquetaGrupo
                    abiertos={abiertos}
                    onAbrir={(fila) => setAbiertos((prev) => ({ ...prev, [fila.id]: !prev[fila.id] }))}
                    renderDetalle={(fila) => {
                      const r = fila.original;
                      return (
                        <>
                    <div style={styles.cabeceraDetalle}>
                      {!editandoFechaGrupo[r.id] && !grupoCancelado(r) && (
                        <button
                          type="button"
                          onClick={() => abrirCambioFecha(r)}
                          style={styles.botonCambiarFecha}
                        >
                          Cambiar fecha
                        </button>
                      )}
                      {/* "Pendiente" de reserva y de pago a la vez: se muestra una sola vez */}
                      {!grupoPagado(r) &&
                        String(r.estadoPago || "").toLowerCase() !== String(r.estado || "").toLowerCase() && (
                          <span style={styles.badgePago}>Pago: {r.estadoPago || "—"}</span>
                        )}
                    </div>

                    {editandoFechaGrupo[r.id] && !grupoCancelado(r) && (
                      <CambioFechaGrupoAdmin
                        grupo={r}
                        contexto={contextoCambio}
                        config={configEspacio}
                        guardando={!!guardandoFechaGrupo[r.id]}
                        onGuardar={(fecha, turno) => guardarFechaGrupo(r, fecha, turno)}
                        onCancelar={() =>
                          setEditandoFechaGrupo((prev) => ({ ...prev, [r.id]: false }))
                        }
                      />
                    )}

                    <div style={styles.infoGrid}>
                      <div style={styles.infoBox}>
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

                      <div style={styles.infoBox}>
  {r.nombreGrupo && (
    <p>
      <strong>Grupo:</strong> {r.nombreGrupo}
    </p>
  )}

  <p><strong>Email:</strong> {r.email || "—"}</p>
</div>
                    </div>

                    {grupoCancelado(r) ? (
                      <div style={styles.notasBox}>
                        <strong>Reserva cancelada</strong>
                        <p style={styles.textoBloque}>
                          {r.motivoCancelacion || "Cancelada."}
                          {r.canceladaEn
                            ? ` · ${new Date(r.canceladaEn).toLocaleString("es-ES")}`
                            : ""}
                        </p>
                      </div>
                    ) : (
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
                        </>
                      );
                    }}
                  />
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};

const styles = {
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

export default AdminReservasGrupos;