import React, { useCallback, useEffect, useRef, useState } from "react";
import Icono from "./components/Icono";
import { ref, get, update } from "firebase/database";
import { Link } from "react-router-dom";
import { auth, dbRealtime } from "./firebase";
import BotonVolver from "./BotonVolver";
import "./AdminDashboard.css";
import FilaCompra from "./components/FilaCompra";
import { listaDeCompras } from "./utils/comprasAdmin";
import { cargarConfigEspacio } from "./configuracionEspacio";
import { calcularResumen, formatearEuros } from "./utils/estadisticasAdmin";
import { fechaDMA } from "./utils/formatoFecha";
import { avisar, preguntar } from "./utils/avisos";
import { cambiosAlQuitar, claveDeAviso, RUTA_AVISOS_QUITADOS, separarAvisos } from "./utils/avisosQuitados";
import { plegar, useDesplegarNuevos } from "./utils/plegar";

const SECCIONES_ACCESOS = [
  {
    titulo: "Reservas",
    accesos: [
      { to: "/admin-calendario-reservas", icono: "calendario", texto: "Ver calendario" },
      { to: "/admin-reservas", icono: "reservas", texto: "Ver reservas" },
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
      { to: "/admin-bonos", icono: "bono", texto: "Ver bonos" },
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

// Lo cobrado este mes, comparado con los mismos días del anterior, y de qué viene
const DineroDelMes = ({ ingresos, hoy }) => {
  const { actual, totalAnterior, hastaAnterior, sinFecha } = ingresos;
  const nombreMes = (fecha) =>
    new Date(`${fecha}T12:00:00Z`).toLocaleDateString("es-ES", { timeZone: "UTC", month: "long" });
  const cambio = totalAnterior > 0 ? Math.round((actual.total / totalAnterior - 1) * 100) : null;
  const filas = FILAS_INGRESOS.filter(({ tipo }) => actual[tipo] > 0);

  return (
    <section className="pa-panel" aria-labelledby="pa-dinero">
      <h2 id="pa-dinero" className="pa-panel-titulo">
        Cobrado en {nombreMes(hoy)}
      </h2>

      <p className="pa-dinero-total">
        <strong>{formatearEuros(actual.total)}</strong>
        {cambio !== null && (
          <span>
            {cambio === 0 ? "Igual" : `${Math.abs(cambio)} % ${cambio > 0 ? "más" : "menos"}`} que en{" "}
            {nombreMes(hastaAnterior)} a estas alturas
          </span>
        )}
      </p>

      {filas.length > 0 && (
        <dl className="pa-dinero-tipos">
          {filas.map(({ tipo, etiqueta }) => (
            <div key={tipo}>
              <dt>{etiqueta}</dt>
              <dd>{formatearEuros(actual[tipo])}</dd>
            </div>
          ))}
        </dl>
      )}

      {sinFecha > 0 && (
        <p className="pa-nota">
          No se {sinFecha === 1 ? "incluye 1 venta" : `incluyen ${sinFecha} ventas`} sin fecha de cobro.
        </p>
      )}
    </section>
  );
};

// Avisos de «Pendientes de atender»: solo salen los que tienen algo
const avisosDe = (r) =>
  [
    {
      titulo: "Turnos con más gente de la que cabe",
      filas: r.sobreaforos.map((s) => ({
        clave: claveDeAviso("aforo", s.id, s.plazas, s.tornos),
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
        clave: claveDeAviso("bono", s.id, s.fecha, s.turno, s.problema),
        to: `/admin-detalle-bono?id=${encodeURIComponent(s.bonoId)}&uid=${encodeURIComponent(s.uid)}`,
        texto: `${s.nombre} · ${cuando(s.fecha, s.turno)}`,
        nota: s.problema,
        urgente: true,
      })),
    },
    {
      titulo: "Grupos que han cambiado de fecha",
      filas: r.gruposCambiados.map((g) => ({
        clave: claveDeAviso("grupo", g.id, g.fecha, g.turno),
        to: `/admin-detalle-grupo?id=${encodeURIComponent(g.id)}`,
        texto: `${g.nombre} · ${cuando(g.fecha, g.turno)}`,
        nota: g.fechaAnterior ? `Antes: ${fechaDMA(g.fechaAnterior)}` : "Por revisar",
      })),
    },
    {
      titulo: "Clases canceladas por el estudio sin nueva fecha",
      filas: r.recuperaciones.map((c) => ({
        clave: claveDeAviso("cancelada", c.id, c.hasta),
        to: `/admin-detalle-reserva?id=${encodeURIComponent(c.orderId)}`,
        texto: `${c.nombre} · ${c.taller}`,
        nota: `Puede elegir hasta el ${fechaDMA(c.hasta)}`,
      })),
    },
  ].filter((a) => a.filas.length > 0);

// Lo que desaparece con un aviso: su fila, su apartado si era la única o, si era el último de
// los quitados, también el enlace para verlos
const bloqueDeAviso = (boton) => {
  const fila = boton.closest("li");
  if (fila.parentElement.children.length > 1) return fila;
  const apartado = fila.closest(".pa-aviso");
  const quitados = apartado.closest(".pa-quitados");
  return quitados && quitados.querySelectorAll(".pa-aviso").length === 1 ? quitados : apartado;
};

// acciones: [{ texto, icono?, alPulsar(clave, boton) }]
const ListaAvisos = ({ avisos, acciones, ocupado }) =>
  avisos.map((aviso) => (
    <section key={aviso.titulo} className="pa-aviso" data-plegable>
      <h3 className="pa-aviso-titulo">
        {aviso.titulo} <span className="pa-aviso-total">{aviso.filas.length}</span>
      </h3>
      <ul className="pa-lista">
        {aviso.filas.map((fila) => (
          <li key={fila.clave} className="pa-aviso-fila" data-plegable>
            <Link to={fila.to} className={`pa-pendiente${fila.urgente ? " pa-pendiente--vencido" : ""}`}>
              <span>{fila.texto}</span>
              <span>{fila.nota}</span>
            </Link>
            {acciones.map(({ texto, icono, alPulsar }) => (
              <button
                key={texto}
                type="button"
                className="pa-aviso-boton"
                onClick={(e) => alPulsar(fila.clave, e.currentTarget)}
                disabled={ocupado}
                aria-label={`${texto}: ${fila.texto}`}
                title={texto}
              >
                {icono ? <Icono nombre={icono} tamano={18} /> : texto}
              </button>
            ))}
          </li>
        ))}
      </ul>
    </section>
  ));

const AdminDashboard = () => {
  const [resumen, setResumen] = useState(null);
  const [compras, setCompras] = useState([]);
  const [quitados, setQuitados] = useState({});
  const [avisosOcupados, setAvisosOcupados] = useState(false);
  const [verQuitados, setVerQuitados] = useState(false);
  const pendientesRef = useRef(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);

  const cargarDashboard = useCallback(async () => {
    setCargando(true);
    setError(false);

    try {
      const [reservasSnap, reservasGruposSnap, clasesSnap, usuariosSnap, tarjetasSnap, bloqueosSnap, cuposSnap, quitadosSnap, config] =
        await Promise.all([
          get(ref(dbRealtime, "reservas")),
          get(ref(dbRealtime, "reservasGrupos")),
          get(ref(dbRealtime, "clases")),
          get(ref(dbRealtime, "usuarios")),
          get(ref(dbRealtime, "tarjetasRegalo")),
          get(ref(dbRealtime, "bloqueosFechas")),
          // Si las reglas aún no incluyen cuposFranja, el resumen sigue sin cupos
          get(ref(dbRealtime, "cuposFranja")).catch(() => null),
          // Si no se pueden leer, salen todos los avisos
          get(ref(dbRealtime, RUTA_AVISOS_QUITADOS)).catch(() => null),
          cargarConfigEspacio(),
        ]);

      setQuitados(quitadosSnap?.val() || {});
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
  const { visibles, ocultos } = separarAvisos(avisos, quitados);
  const totalOcultos = ocultos.reduce((suma, a) => suma + a.filas.length, 0);

  useDesplegarNuevos(pendientesRef);

  const guardarAvisos = async (cambios, boton) => {
    setAvisosOcupados(true);
    // Al recuperar un aviso se va también el «No hay nada pendiente»
    const vuelve = Object.values(cambios).every((valor) => !valor);
    const plegado = plegar(bloqueDeAviso(boton), vuelve && pendientesRef.current.querySelector(".pa-vacio"));
    try {
      await Promise.all([
        update(ref(dbRealtime, RUTA_AVISOS_QUITADOS), cambios),
        plegado.fin,
      ]);
      setQuitados((prev) =>
        Object.fromEntries(Object.entries({ ...prev, ...cambios }).filter(([, valor]) => valor))
      );
    } catch (err) {
      console.error("Error al guardar los avisos quitados:", err);
      plegado.deshacer();
      avisar("No se pudo guardar el cambio en los avisos.");
    } finally {
      setAvisosOcupados(false);
    }
  };

  const quitarAviso = (clave, boton) =>
    guardarAvisos(
      cambiosAlQuitar(clave, {
        avisos,
        quitados,
        en: new Date().toISOString(),
        por: auth.currentUser?.email || "",
      }),
      boton
    );

  const recuperarAviso = (clave, boton) => guardarAvisos({ [clave]: null }, boton);

  const eliminarAviso = async (clave, boton) => {
    const seguir = await preguntar(
      "¿Eliminar este aviso del todo? No se podrá recuperar. La reserva no cambia."
    );
    if (seguir) guardarAvisos({ [clave]: { ...quitados[clave], eliminado: true } }, boton);
  };

  const alternarQuitados = async () => {
    if (avisosOcupados) return;
    if (verQuitados) {
      setAvisosOcupados(true);
      await plegar(pendientesRef.current.querySelector(".pa-quitados-lista")).fin;
      setAvisosOcupados(false);
    }
    setVerQuitados(!verQuitados);
  };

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

            <section ref={pendientesRef} className="pa-panel" aria-labelledby="pa-pendientes">
              <h2 id="pa-pendientes" className="pa-panel-titulo">
                Pendientes de atender
              </h2>

              {visibles.length === 0 ? (
                <p className="pa-vacio" data-plegable>
                  No hay nada pendiente.
                </p>
              ) : (
                <ListaAvisos
                  avisos={visibles}
                  acciones={[{ texto: "Quitar aviso", icono: "cerrar", alPulsar: quitarAviso }]}
                  ocupado={avisosOcupados}
                />
              )}

              {totalOcultos > 0 && (
                <div className="pa-quitados" data-plegable>
                  <button
                    type="button"
                    className="pa-enlace"
                    aria-expanded={verQuitados}
                    onClick={alternarQuitados}
                  >
                    {verQuitados ? "Ocultar" : "Ver"} {plural(totalOcultos, "aviso quitado", "avisos quitados")}
                  </button>
                  {verQuitados && (
                    <div className="pa-quitados-lista" data-plegable>
                      <ListaAvisos
                        avisos={ocultos}
                        acciones={[
                          { texto: "Recuperar", alPulsar: recuperarAviso },
                          { texto: "Eliminar", alPulsar: eliminarAviso },
                        ]}
                        ocupado={avisosOcupados}
                      />
                    </div>
                  )}
                </div>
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
