import React, { useEffect, useMemo, useState } from "react";
import { ref, get } from "firebase/database";
import { dbRealtime } from "./firebase";
import BotonVolver from "./BotonVolver";
import { useLocation, useNavigate } from "react-router-dom";

import { hoyMadrid } from "./utils/formatoFecha";
import Icono from "./components/Icono";
import "./AdminDashboard.css";
import { importeIngresado } from "./utils/ventaAdmin";
import { euros } from "./utils/formatoPrecio";
import ListaReservasAdmin from "./components/ListaReservasAdmin";

// Lista de reservas de grupo del panel. Cada grupo se gestiona en su página de detalle
// (/admin-detalle-grupo?id=…, AdminDetalleGrupo.jsx).

const grupoCancelado = (r) => r.cancelada === true || r.estado === "Cancelada";
// Estado que enseña la fila del grupo (el chip de color)
const estadoGrupo = (r) => {
  if (grupoCancelado(r)) return "Cancelada";
  if (r.estado === "cancelada_por_caducidad") return "Caducada";
  const estado = String(r.estado || "Pendiente");
  return estado.charAt(0).toUpperCase() + estado.slice(1);
};

const AdminReservasGrupos = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const [reservas, setReservas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [filtroFecha, setFiltroFecha] = useState("");
  const [verPasadas, setVerPasadas] = useState(false);
  const [filtroEstadoPago, setFiltroEstadoPago] = useState("");
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const fechaDesdeURL = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get("fecha") || "";
  }, [location.search]);

  useEffect(() => {
    if (fechaDesdeURL) setFiltroFecha(fechaDesdeURL);
  }, [fechaDesdeURL]);

  useEffect(() => {
    const cargarReservas = async () => {
      try {
        const [reservasSnap, notasSnap, usuariosSnap] = await Promise.all([
          get(ref(dbRealtime, "reservasGrupos")),
          get(ref(dbRealtime, "reservasNotas")),
          get(ref(dbRealtime, "usuarios")),
        ]);

        // Cuántas notas internas tiene cada pedido (la fila enseña el número)
        const notasPorPedido = {};
        notasSnap.forEach((notaReservaSnap) => {
          let total = 0;
          notaReservaSnap.child("notasInternas").forEach(() => {
            total += 1;
          });
          if (total) notasPorPedido[notaReservaSnap.key] = total;
        });

        const datos = [];
        reservasSnap.forEach((reservaSnap) => {
          const r = reservaSnap.val();
          if (reservaSnap.key === "placeholder") return;
          if (!r || typeof r !== "object") return;
          datos.push({
            id: reservaSnap.key,
            ...r,
            invitado: r.uid ? usuariosSnap.child(r.uid).child("invitado").val() === true : false,
            notasInternas: notasPorPedido[r.orderId] || 0,
          });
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

    return { totalReservas: reservasFiltradas.length, pendientes, pagadas, ingresosEstimados };
  }, [reservasFiltradas]);

  return (
    <div style={{ ...styles.body, ...(isMobile ? styles.bodyMobile : {}) }}>
      <div style={{ ...styles.container, ...(isMobile ? styles.containerMobile : {}) }}>
        <BotonVolver />

        <div style={styles.header}>
          <h1 style={styles.titulo}>Reservas de grupo</h1>
          <p style={styles.subtitulo}>
            Todas las reservas de grupo. Pulsa una para ver su detalle y gestionarla.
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
                    onAbrir={(fila) => navigate(`/admin-detalle-grupo?id=${encodeURIComponent(fila.id)}`)}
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