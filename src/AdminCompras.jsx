// src/AdminCompras.jsx
// Todas las compras pagadas (/admin-compras): talleres, grupos, bonos y tarjetas regalo, por
// día de compra. Se abre desde «Últimas compras» del panel. El tipo y el mes van en la URL,
// así que se conservan al volver del detalle de una compra.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { get, ref } from "firebase/database";
import { useNavigate, useSearchParams } from "react-router-dom";
import { dbRealtime } from "./firebase";
import BotonVolver from "./BotonVolver";
import ListaComprasAdmin from "./components/ListaComprasAdmin";
import { codigoCorto, coincideCodigo, esCompraDe, listaDeCompras, TIPOS_COMPRA } from "./utils/comprasAdmin";
import { buscarCompraPorCodigo } from "./utils/canjeServidor";
import { euros } from "./utils/formatoPrecio";
import "./AdminDashboard.css";

const POR_PAGINA = 50;

const normalizar = (texto) =>
  String(texto || "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

const enTexto = (fechaISO, opciones) =>
  new Date(`${fechaISO}T12:00:00Z`).toLocaleDateString("es-ES", { timeZone: "UTC", ...opciones });

export default function AdminCompras() {
  const navigate = useNavigate();
  const [parametros, setParametros] = useSearchParams();
  const tipo = TIPOS_COMPRA[parametros.get("tipo")] ? parametros.get("tipo") : "";
  const mes = /^\d{4}-\d{2}$/.test(parametros.get("mes") || "") ? parametros.get("mes") : "";

  const [compras, setCompras] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  // Respuesta del servidor para un código que no está en ninguna compra cargada
  const [consulta, setConsulta] = useState({ codigo: "", destino: null, fallo: false });
  const [visibles, setVisibles] = useState(POR_PAGINA);
  const [esMovil, setEsMovil] = useState(() => window.innerWidth <= 768);

  useEffect(() => {
    const alCambiar = () => setEsMovil(window.innerWidth <= 768);
    window.addEventListener("resize", alCambiar);
    return () => window.removeEventListener("resize", alCambiar);
  }, []);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(false);
    try {
      const [reservasSnap, reservasGruposSnap, clasesSnap, usuariosSnap, tarjetasSnap] = await Promise.all(
        ["reservas", "reservasGrupos", "clases", "usuarios", "tarjetasRegalo"].map((nodo) => get(ref(dbRealtime, nodo)))
      );
      setCompras(listaDeCompras({ reservasSnap, reservasGruposSnap, clasesSnap, usuariosSnap, tarjetasSnap }));
    } catch (err) {
      console.error("Error al cargar las compras:", err);
      setError(true);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const codigo = codigoCorto(busqueda);
  const preguntar = Boolean(codigo) && compras.length > 0 && !compras.some((c) => coincideCodigo(c, codigo));
  const consultado = preguntar && consulta.codigo === codigo;

  useEffect(() => {
    if (!preguntar) return undefined;
    let vigente = true;
    const espera = setTimeout(async () => {
      try {
        const destino = await buscarCompraPorCodigo(codigo);
        if (vigente) setConsulta({ codigo, destino, fallo: false });
      } catch (err) {
        console.error("Error al buscar el código de compra:", err);
        if (vigente) setConsulta({ codigo, destino: null, fallo: true });
      }
    }, 300);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [preguntar, codigo]);

  const destino = consultado ? consulta.destino : null;

  const filtrar = (campo, valor) => {
    const nuevos = new URLSearchParams(parametros);
    if (valor) nuevos.set(campo, valor);
    else nuevos.delete(campo);
    setParametros(nuevos, { replace: true });
    setVisibles(POR_PAGINA);
  };

  const meses = useMemo(
    () => [...new Set([...compras.map((c) => c.dia.slice(0, 7)), mes])].filter(Boolean).sort().reverse(),
    [compras, mes]
  );

  const filtradas = useMemo(() => {
    const buscado = normalizar(busqueda);
    const telefono = buscado.replace(/[\s-]/g, "");
    return compras.filter(
      (c) =>
        (!tipo || c.tipo === tipo) &&
        (!mes || c.dia.startsWith(mes)) &&
        (!buscado ||
          [c.nombre, c.email, c.producto, c.pedido].some((campo) => normalizar(campo).includes(buscado)) ||
          coincideCodigo(c, busqueda) ||
          esCompraDe(c, destino) ||
          (/^\+?\d{3,}$/.test(telefono) && c.telefono.replace(/\D/g, "").includes(telefono.replace("+", ""))))
    );
  }, [compras, tipo, mes, busqueda, destino]);

  const total = filtradas.reduce((suma, c) => suma + c.importe, 0);

  // El recuento de cada día es el del día entero, aunque aún no se enseñen todas sus compras
  const dias = [];
  filtradas.forEach((c, i) => {
    if (dias[dias.length - 1]?.dia !== c.dia) {
      if (i >= visibles) return;
      dias.push({ dia: c.dia, compras: [], numero: 0, total: 0 });
    }
    const d = dias[dias.length - 1];
    d.numero += 1;
    d.total += c.importe;
    if (i < visibles) d.compras.push(c);
  });

  return (
    <main className="pa-body">
      <div className="pa-container">
        <BotonVolver />

        <header className="pa-header">
          <h1 className="pa-titulo">Compras</h1>
          <p className="pa-subtitulo">Talleres, grupos, bonos y tarjetas regalo, por día de compra.</p>
        </header>

        <div className="pa-filtros">
          <input
            type="search"
            value={busqueda}
            onChange={(e) => {
              setBusqueda(e.target.value);
              setVisibles(POR_PAGINA);
            }}
            placeholder="Nombre, teléfono, taller, referencia o pedido"
            aria-label="Buscar compras"
          />
          <select value={tipo} onChange={(e) => filtrar("tipo", e.target.value)} aria-label="Tipo de compra">
            <option value="">Todos los tipos</option>
            {Object.entries(TIPOS_COMPRA).map(([id, etiqueta]) => (
              <option key={id} value={id}>
                {etiqueta}
              </option>
            ))}
          </select>
          <select value={mes} onChange={(e) => filtrar("mes", e.target.value)} aria-label="Mes de compra">
            <option value="">Todos los meses</option>
            {meses.map((m) => (
              <option key={m} value={m}>
                {enTexto(`${m}-01`, { month: "long", year: "numeric" })}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <div role="alert" className="pa-error">
            <span>No se pudieron cargar las compras.</span>
            <button type="button" className="pa-boton-reintentar" onClick={cargar} disabled={cargando}>
              Reintentar
            </button>
          </div>
        )}

        {cargando && <div className="pa-dia pa-dia--cargando" role="status" aria-label="Cargando las compras" />}

        {!cargando && !error && (
          <>
            <p className="pa-compras-total" aria-live="polite">
              {filtradas.length === 1 ? "1 compra" : `${filtradas.length} compras`} · {euros(total)}
            </p>

            {filtradas.length === 0 && (
              <p className="pa-vacio">
                {!compras.length
                  ? "Todavía no hay compras."
                  : preguntar && !consultado
                  ? "Buscando la referencia…"
                  : consultado && consulta.fallo
                  ? "No se pudo comprobar la referencia. Vuelve a intentarlo o busca por nombre o correo."
                  : "Ninguna compra coincide con la búsqueda."}
              </p>
            )}

            {dias.length > 0 && (
              <ListaComprasAdmin dias={dias} esMovil={esMovil} onAbrir={(c) => navigate(c.ruta)} />
            )}

            {filtradas.length > visibles && (
              <button type="button" className="pa-ver-mas" onClick={() => setVisibles((n) => n + POR_PAGINA)}>
                Ver más compras
              </button>
            )}
          </>
        )}
      </div>
    </main>
  );
}
