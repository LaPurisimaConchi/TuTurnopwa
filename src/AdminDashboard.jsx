import React, { useCallback, useEffect, useState } from "react";
import Icono from "./components/Icono";
import { ref, get } from "firebase/database";
import { Link } from "react-router-dom";
import { dbRealtime } from "./firebase";
import BotonVolver from "./BotonVolver";
import "./AdminDashboard.css";
import FilaCompra from "./components/FilaCompra";
import { listaDeCompras } from "./utils/comprasAdmin";
import { cargarConfigEspacio } from "./configuracionEspacio";
import { calcularResumen, formatearEuros } from "./utils/estadisticasAdmin";
import { fechaDMA } from "./utils/formatoFecha";

const SECCIONES_ACCESOS = [
  {
    titulo: "Reservas",
    accesos: [
      { to: "/admin-calendario-reservas", icono: "calendario", texto: "Ver calendario" },
      { to: "/admin-reservas-nuevo", icono: "reservas", texto: "Ver reservas" },
      { to: "/admin-reservas-grupos", icono: "usuarios", texto: "Ver reservas de grupo" },
    ],
  },
  {
    titulo: "Talleres",
    accesos: [
      { to: "/admin-clases", icono: "taller", texto: "Ver clases" },
      { to: "/admin-ordenar-clases", icono: "ordenar", texto: "Ordenar clases" },
      { to: "/admin-taller", icono: "mas", texto: "Añadir taller nuevo" },
      { to: "/admin-categorias", icono: "etiqueta", texto: "Categorías de talleres" },
      { to: "/admin-paginas-especiales", icono: "estrella", texto: "Recomendados de regalo y grupos" },
    ],
  },
  {
    titulo: "Clientes",
    accesos: [
      { to: "/admin-compras", icono: "pago", texto: "Ver compras" },
      { to: "/admin-usuarios-nuevo", icono: "usuario", texto: "Ver usuarios" },
      { to: "/admin-bonos-nuevo", icono: "bono", texto: "Ver bonos" },
      { to: "/admin-tarjetas-regalo", icono: "regalo", texto: "Ver tarjetas regalo" },
    ],
  },
  {
    titulo: "Espacio",
    accesos: [
      { to: "/admin-espacio", icono: "casa", texto: "Aforo, grupos y horarios por defecto" },
    ],
  },
  {
    titulo: "Calendario y disponibilidad",
    accesos: [
      { to: "/admin-bloqueos-fechas", icono: "bloquear", texto: "Bloquear fechas" },
      { to: "/admin-habilitar-fechas", icono: "confirmado", texto: "Abrir días" },
    ],
  },
];

// Compras que enseña el panel; el resto, en /admin-compras
const ULTIMAS_COMPRAS = 5;

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

const fechaConDia = (fechaISO) =>
  new Date(`${fechaISO}T12:00:00Z`).toLocaleDateString("es-ES", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  });

const cuando = (fecha, turno) => [fechaDMA(fecha), turno].filter(Boolean).join(" · ");

const rutaDia = (fecha) => `/admin-calendario-reservas?fecha=${fecha}`;

// Clases de un día: personas en total y, por turno, talleres, plazas y tornos
const TarjetaDia = ({ titulo, dia }) => (
  <Link to={rutaDia(dia.fecha)} className="pa-dia">
    <div className="pa-dia-cabecera">
      <div>
        <h2 className="pa-dia-titulo">{titulo}</h2>
        <p className="pa-dia-fecha">{fechaConDia(dia.fecha)}</p>
      </div>
      {dia.personas > 0 && (
        <p className="pa-dia-total">
          <strong>{dia.personas}</strong> {dia.personas === 1 ? "persona" : "personas"}
          <span>{plural(dia.reservas, "reserva", "reservas")}</span>
        </p>
      )}
    </div>

    {dia.turnos.length === 0 ? (
      <p className="pa-vacio">Sin reservas.</p>
    ) : (
      <ul className="pa-turnos">
        {dia.turnos.map((t) => {
          const lleno = t.ocupadas >= t.aforo;
          return (
            <li key={t.turno} className="pa-turno">
              <div className="pa-turno-linea">
                <strong>{t.turno}</strong>
                <span className={lleno ? "pa-turno-lleno" : undefined}>
                  {t.ocupadas}/{t.aforo} plazas
                  {t.tornos > 0 && ` · ${t.tornos}/${t.maxTorno} tornos`}
                </span>
              </div>
              <div className="pa-barra" aria-hidden="true">
                <span
                  className={lleno ? "pa-barra--llena" : undefined}
                  style={{ width: `${t.aforo > 0 ? Math.min(100, (t.ocupadas / t.aforo) * 100) : 100}%` }}
                />
              </div>
              <p className="pa-turno-talleres">
                {t.talleres.map((x) => `${x.nombre}: ${x.personas}`).join(" · ")}
              </p>
              {t.ocupadas > t.personas && (
                <p className="pa-turno-talleres">
                  {plural(t.personas, "persona", "personas")} en este turno; el resto, en turnos que
                  coinciden con él.
                </p>
              )}
            </li>
          );
        })}
      </ul>
    )}
  </Link>
);

const DiasSemana = ({ dias }) => (
  <ul className="pa-semana">
    {dias.map((d) => {
      const lleno = d.lleno && d.lleno.ocupadas >= d.lleno.aforo;
      const pct = !d.lleno ? 0 : d.lleno.aforo > 0 ? Math.min(100, (d.lleno.ocupadas / d.lleno.aforo) * 100) : 100;
      return (
        <li key={d.fecha}>
          <Link to={rutaDia(d.fecha)} className="pa-semana-dia">
            <span className="pa-semana-fecha">
              {new Date(`${d.fecha}T12:00:00Z`).toLocaleDateString("es-ES", {
                timeZone: "UTC",
                weekday: "short",
                day: "numeric",
              })}
            </span>
            <span className="pa-barra" aria-hidden="true">
              <span className={lleno ? "pa-barra--llena" : undefined} style={{ width: `${pct}%` }} />
            </span>
            <span className={`pa-semana-dato${lleno ? " pa-turno-lleno" : ""}`}>
              {d.cerrado && "Cerrado"}
              {d.cerrado && d.personas > 0 && " · "}
              {d.personas > 0 && plural(d.personas, "persona", "personas")}
              {!d.cerrado && d.personas === 0 && "Sin reservas"}
              {d.lleno && (
                <span className="pa-semana-turno">
                  {d.lleno.turno}: {d.lleno.ocupadas}/{d.lleno.aforo}
                </span>
              )}
            </span>
          </Link>
        </li>
      );
    })}
  </ul>
);

const FILAS_INGRESOS = [
  { tipo: "talleres", etiqueta: "Talleres" },
  { tipo: "grupos", etiqueta: "Grupos" },
  { tipo: "bonos", etiqueta: "Bonos" },
  { tipo: "tarjetas", etiqueta: "Tarjetas regalo" },
];

const DineroDelMes = ({ ingresos, hoy }) => {
  const { actual, anterior, hastaAnterior, porDar, sinFecha } = ingresos;
  const nombreMes = (fecha) =>
    new Date(`${fecha}T12:00:00Z`).toLocaleDateString("es-ES", { timeZone: "UTC", month: "long" });
  const mes = nombreMes(hoy);
  const mesAnterior = nombreMes(hastaAnterior);
  const cambio = anterior.total > 0 ? Math.round((actual.total / anterior.total - 1) * 100) : null;

  return (
    <section className="pa-panel" aria-labelledby="pa-dinero">
      <h2 id="pa-dinero" className="pa-panel-titulo">
        Dinero de {mes}
      </h2>

      <p className="pa-dinero-total">
        <strong>{formatearEuros(actual.total)}</strong>
        {cambio !== null && (
          <span>
            {cambio === 0 ? "Igual" : `${Math.abs(cambio)} % ${cambio > 0 ? "más" : "menos"}`} que en{" "}
            {mesAnterior} a estas alturas
          </span>
        )}
      </p>

      <table className="pa-tabla">
        <thead>
          <tr>
            <th scope="col">Cobrado</th>
            <th scope="col">Del 1 al {Number(hoy.slice(8))} de {mes}</th>
            <th scope="col">Del 1 al {Number(hastaAnterior.slice(8))} de {mesAnterior}</th>
          </tr>
        </thead>
        <tbody>
          {FILAS_INGRESOS.map(({ tipo, etiqueta }) => (
            <tr key={tipo}>
              <th scope="row">{etiqueta}</th>
              <td>{formatearEuros(actual[tipo])}</td>
              <td>{formatearEuros(anterior[tipo])}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="pa-nota">
        Cada venta cuenta el día que se cobró, aunque luego se haya cancelado sin devolución. Una tarjeta regalo
        cuenta al venderse, no al canjearse.
        {sinFecha > 0 &&
          ` No se ${sinFecha === 1 ? "incluye 1 venta" : `incluyen ${sinFecha} ventas`} sin fecha de cobro.`}
      </p>

      <h3 className="pa-aviso-titulo pa-por-dar">Cobrado y por dar</h3>
      <ul className="pa-lista">
        <li>
          <Link to="/admin-tarjetas-regalo" className="pa-pendiente">
            <span>{plural(porDar.tarjetas, "tarjeta regalo", "tarjetas regalo")} sin canjear</span>
            <span>{formatearEuros(porDar.importeTarjetas)}</span>
          </Link>
        </li>
        <li>
          <Link to="/admin-bonos-nuevo" className="pa-pendiente">
            <span>{plural(porDar.clasesBono, "clase de bono", "clases de bono")} sin usar</span>
            <span>en {plural(porDar.bonosActivos, "bono activo", "bonos activos")}</span>
          </Link>
        </li>
      </ul>
    </section>
  );
};

// Avisos de «Pendientes de atender»: solo salen los que tienen algo
const avisosDe = (r) =>
  [
    {
      titulo: "Turnos con más gente de la que cabe",
      filas: r.sobreaforos.map((s) => ({
        id: s.id,
        to: rutaDia(s.fecha),
        texto: cuando(s.fecha, s.turno),
        nota: [
          s.plazas && `${plural(s.plazas, "plaza", "plazas")} de más`,
          s.tornos && `${plural(s.tornos, "torno", "tornos")} de más`,
        ]
          .filter(Boolean)
          .join(" · "),
        urgente: true,
      })),
    },
    {
      titulo: "Clases de bono sin plaza confirmada",
      filas: r.sesionesBono.map((s) => ({
        id: s.id,
        to: `/admin-detalle-bono?id=${encodeURIComponent(s.bonoId)}&uid=${encodeURIComponent(s.uid)}`,
        texto: `${s.nombre} · ${cuando(s.fecha, s.turno)}`,
        nota: s.problema,
        urgente: true,
      })),
    },
    {
      titulo: "Grupos que han cambiado de fecha",
      filas: r.gruposCambiados.map((g) => ({
        id: g.id,
        to: `/admin-detalle-grupo?id=${encodeURIComponent(g.id)}`,
        texto: `${g.nombre} · ${cuando(g.fecha, g.turno)}`,
        nota: g.fechaAnterior ? `Antes: ${fechaDMA(g.fechaAnterior)}` : "Por revisar",
      })),
    },
    {
      titulo: "Clases canceladas por el estudio sin nueva fecha",
      filas: r.recuperaciones.map((c) => ({
        id: c.id,
        to: `/admin-detalle-reserva?id=${encodeURIComponent(c.orderId)}`,
        texto: `${c.nombre} · ${c.taller}`,
        nota: `Puede elegir hasta el ${fechaDMA(c.hasta)}`,
      })),
    },
  ].filter((a) => a.filas.length > 0);

const AdminDashboard = () => {
  const [resumen, setResumen] = useState(null);
  const [compras, setCompras] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);

  const cargarDashboard = useCallback(async () => {
    setCargando(true);
    setError(false);

    try {
      const [reservasSnap, reservasGruposSnap, clasesSnap, usuariosSnap, tarjetasSnap, bloqueosSnap, cuposSnap, config] =
        await Promise.all([
          get(ref(dbRealtime, "reservas")),
          get(ref(dbRealtime, "reservasGrupos")),
          get(ref(dbRealtime, "clases")),
          get(ref(dbRealtime, "usuarios")),
          get(ref(dbRealtime, "tarjetasRegalo")),
          get(ref(dbRealtime, "bloqueosFechas")),
          // Si las reglas aún no incluyen cuposFranja, el resumen sigue sin cupos
          get(ref(dbRealtime, "cuposFranja")).catch(() => null),
          cargarConfigEspacio(),
        ]);

      setResumen(
        calcularResumen({
          reservasSnap,
          reservasGruposSnap,
          clasesSnap,
          usuariosSnap,
          tarjetasSnap,
          bloqueos: bloqueosSnap.val() || {},
          cupos: cuposSnap?.val() || {},
          config,
        })
      );
      setCompras(
        listaDeCompras({ reservasSnap, reservasGruposSnap, clasesSnap, usuariosSnap, tarjetasSnap }).slice(
          0,
          ULTIMAS_COMPRAS
        )
      );
    } catch (err) {
      console.error("Error al cargar dashboard:", err);
      setResumen(null);
      setError(true);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargarDashboard();
  }, [cargarDashboard]);

  const avisos = resumen ? avisosDe(resumen) : [];

  return (
    <main className="pa-body">
      <div className="pa-container">
        <BotonVolver />

        <header className="pa-header">
          <h1 className="pa-titulo">Panel admin</h1>
          <p className="pa-subtitulo">Las próximas clases y lo que hay que atender.</p>
        </header>

        {error && (
          <div role="alert" className="pa-error">
            <span>No se pudieron cargar los datos del resumen.</span>
            <button
              type="button"
              className="pa-boton-reintentar"
              onClick={cargarDashboard}
              disabled={cargando}
            >
              {cargando ? "Cargando..." : "Reintentar"}
            </button>
          </div>
        )}

        {cargando && (
          <div className="pa-dias" role="status" aria-label="Cargando el resumen">
            <div className="pa-dia pa-dia--cargando" />
            <div className="pa-dia pa-dia--cargando" />
          </div>
        )}

        {resumen && !cargando && (
          <>
            <div className="pa-dias">
              <TarjetaDia titulo="Hoy" dia={resumen.hoy} />
              <TarjetaDia titulo="Mañana" dia={resumen.manana} />
            </div>

            <section className="pa-panel" aria-labelledby="pa-pendientes">
              <h2 id="pa-pendientes" className="pa-panel-titulo">
                Pendientes de atender
              </h2>

              {avisos.length === 0 ? (
                <p className="pa-vacio">No hay nada pendiente.</p>
              ) : (
                avisos.map((aviso) => (
                  <section key={aviso.titulo} className="pa-aviso">
                    <h3 className="pa-aviso-titulo">
                      {aviso.titulo} <span className="pa-aviso-total">{aviso.filas.length}</span>
                    </h3>
                    <ul className="pa-lista">
                      {aviso.filas.map((fila) => (
                        <li key={fila.id}>
                          <Link
                            to={fila.to}
                            className={`pa-pendiente${fila.urgente ? " pa-pendiente--vencido" : ""}`}
                          >
                            <span>{fila.texto}</span>
                            <span>{fila.nota}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))
              )}
            </section>

            <section className="pa-panel" aria-labelledby="pa-compras">
              <div className="pa-panel-cabecera">
                <h2 id="pa-compras" className="pa-panel-titulo">
                  Últimas compras
                </h2>
                {compras.length > 0 && (
                  <Link to="/admin-compras" className="pa-enlace">
                    Ver todas las compras
                  </Link>
                )}
              </div>
              {compras.length === 0 ? (
                <p className="pa-vacio">Todavía no hay compras.</p>
              ) : (
                <ul className="pa-compras">
                  {compras.map((c) => (
                    <li key={c.clave}>
                      <FilaCompra compra={c} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="pa-panel" aria-labelledby="pa-semana">
              <h2 id="pa-semana" className="pa-panel-titulo">
                Próximos 7 días
              </h2>
              <DiasSemana dias={resumen.semana} />

              {resumen.monograficos.length > 0 && (
                <section className="pa-aviso">
                  <h3 className="pa-aviso-titulo">Monográficos con plazas libres</h3>
                  <ul className="pa-lista">
                    {resumen.monograficos.map((m) => (
                      <li key={m.id}>
                        <Link to={rutaDia(m.fecha)} className="pa-pendiente">
                          <span>
                            {m.nombre} · empieza el {fechaDMA(m.fecha)}
                          </span>
                          <span>
                            {plural(m.inscritos, "inscrito", "inscritos")} ·{" "}
                            {plural(m.libres, "plaza libre", "plazas libres")}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </section>

            <DineroDelMes ingresos={resumen.ingresos} hoy={resumen.hoy.fecha} />
          </>
        )}

        <nav
          className="pa-panel pa-panel-sep"
          aria-labelledby="pa-accesos"
        >
          <h2 id="pa-accesos" className="pa-panel-titulo">
            Accesos rápidos
          </h2>

          {SECCIONES_ACCESOS.map((seccion) => (
            <section key={seccion.titulo} className="pa-seccion">
              <h3 className="pa-seccion-titulo">{seccion.titulo}</h3>

              <div className="pa-botones">
                {seccion.accesos.map((acceso) => (
                  <Link key={acceso.to} to={acceso.to} className="pa-boton">
                    <span aria-hidden="true" className="pa-icono">
                      <Icono nombre={acceso.icono} tamano={22} />
                    </span>
                    {acceso.texto}
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </nav>
      </div>
    </main>
  );
};

export default AdminDashboard;
