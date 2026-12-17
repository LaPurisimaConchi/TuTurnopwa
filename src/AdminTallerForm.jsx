// src/AdminTallerForm.jsx
// Alta y edición de talleres desde el panel admin.
// - Talleres gestionados desde el panel (nuevos, o los de siempre ya migrados
//   desde /admin-migrar-talleres): ficha completa en clases/{id} con
//   dinamica: true; se muestra en /taller/:id y se reserva en /reservar/:id.
//   Se pueden ocultar, editar y borrar.
// - Talleres de siempre sin migrar: solo fotos y visibilidad en portada.
// Las fotos se guardan comprimidas en imagenesClases/{id}.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Icono from "./components/Icono";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { cargarConfigEspacio } from "./configuracionEspacio";
import { ref, get, set, update } from "firebase/database";
import { dbRealtime } from "./firebase";
import BotonVolver from "./BotonVolver";
import EditorTurnos from "./components/EditorTurnos";
import EditorEdiciones, { ajustarSesiones, edicionVacia } from "./components/EditorEdiciones";
import { turnosSeSolapan } from "./utils/rangosHora";
import {
  cargarCategorias,
  categoriasDeSiempre,
  crearCategoria,
  mensajeErrorCategoria,
} from "./categoriasTalleres";
import {
  ELECCIONES_SUPLEMENTO,
  METODOS_TALLER,
  TALLERES_FIJOS,
  cargarGaleria,
  imagenPorDefecto,
} from "./catalogoTalleres";
import {
  DIAS,
  FORMULARIO_VACIO,
  GRUPO_BONOS,
  construirFicha,
  formularioConTorno,
  tornoDeClaseFormulario,
  formularioDesdeClase,
  generarId,
  leerTurnos,
  numeroPositivo,
  TURNO_VALIDO,
} from "./utils/fichaTaller";
import {
  DURACION_MAX,
  DURACION_MIN,
  DURACION_POR_DEFECTO_MIN,
  duracionDeFicha,
  duracionesDeHorarios,
  esSeccionDuracion,
  horasInvalidas,
  minutosDesdeHoras,
  textoDuracion,
} from "./utils/duracionTurno";
import {
  LADO_MINIATURA,
  comprimirArchivoImagen,
  pesoDataUrlKb,
  reducirImagen,
} from "./utils/imagenes";
import { obtenerEstadoVisibleBono } from "./utils/bonos";
import { avisar, preguntar } from "./utils/avisos";

const MAX_IMAGENES = 8;

const hoyISO = () => {
  const d = new Date();
  const dosCifras = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${dosCifras(d.getMonth() + 1)}-${dosCifras(d.getDate())}`;
};

const pareceReserva = (obj) =>
  !!obj && typeof obj === "object" && ("orderId" in obj || "estado" in obj || "fecha" in obj);

// Lo que impide borrar un taller: reservas confirmadas de hoy en adelante
// (reservas/{ruta}/{fecha}/{turno}[/{metodo}]/{reservaId}), tarjetas regalo
// pagadas sin canjear y, en los bonos, bonos de clientes aún activos
async function comprobarDependencias(claseId, clase = {}) {
  const rutaReservas = clase.reservasPath || claseId;
  const idsTarjeta = [claseId, TALLERES_FIJOS[claseId]?.aliasRegalo].filter(Boolean);

  const [reservasSnap, tarjetasSnap, usuariosSnap] = await Promise.all([
    get(ref(dbRealtime, `reservas/${rutaReservas}`)),
    get(ref(dbRealtime, "tarjetasRegalo")),
    clase.tipoProducto === "bono" ? get(ref(dbRealtime, "usuarios")) : null,
  ]);

  const hoy = hoyISO();
  let reservasFuturas = 0;
  const contar = (reserva) => {
    if (String(reserva.estado || "").toLowerCase() === "confirmada") reservasFuturas += 1;
  };

  reservasSnap.forEach((fechaSnap) => {
    if (fechaSnap.key < hoy) return;

    fechaSnap.forEach((turnoSnap) => {
      turnoSnap.forEach((nivelSnap) => {
        const valor = nivelSnap.val();
        if (pareceReserva(valor)) {
          contar(valor);
          return;
        }
        nivelSnap.forEach((reservaSnap) => {
          const reserva = reservaSnap.val();
          if (pareceReserva(reserva)) contar(reserva);
        });
      });
    });
  });

  let tarjetasPendientes = 0;
  tarjetasSnap.forEach((tarjetaSnap) => {
    const tarjeta = tarjetaSnap.val() || {};
    if (
      idsTarjeta.includes(tarjeta.claseId) &&
      String(tarjeta.estadoPago || "").toLowerCase() === "pagado" &&
      !tarjeta.usado &&
      !tarjeta.canjeado &&
      !tarjeta.cancelada
    ) {
      tarjetasPendientes += 1;
    }
  });

  let bonosActivos = 0;
  usuariosSnap?.forEach((usuarioSnap) => {
    Object.values(usuarioSnap.child("bonos").val() || {}).forEach((bono) => {
      if (bono?.claseId === claseId && obtenerEstadoVisibleBono(bono) === "Activo") {
        bonosActivos += 1;
      }
    });
  });

  return { reservasFuturas, tarjetasPendientes, bonosActivos };
}

const ICONOS_PESTANAS = {
  datos: "notas",
  pagina: "pagina",
  precios: "euro",
  sesiones: "repetir",
  horario: "calendario",
  fotos: "camara",
  visibilidad: "ojo",
};

const SIN_CATEGORIA = "Elige al menos una categoría.";

export default function AdminTallerForm() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const idEditar = searchParams.get("id") || "";

  const [cargando, setCargando] = useState(!!idEditar);
  const [form, setForm] = useState(FORMULARIO_VACIO);
  const [claseOriginal, setClaseOriginal] = useState(null);
  const [imagenes, setImagenes] = useState([]);
  const [imagenesCambiadas, setImagenesCambiadas] = useState(false);
  const [procesandoImagenes, setProcesandoImagenes] = useState(false);
  const [guardando, setGuardando] = useState(false);
  // Pestaña donde está el último fallo de validación (se marca con un punto rojo)
  const [pestanaError, setPestanaError] = useState("");
  // Arrastre de fotos: clave de la foto que se arrastra y orden provisional
  // (claves) que se va mostrando mientras se arrastra
  const [fotoArrastrada, setFotoArrastrada] = useState(null);
  const [ordenProvisional, setOrdenProvisional] = useState(null);
  const elementosFotos = useRef({});
  const rectsFotos = useRef({});
  const ultimoCambioOrden = useRef(0);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [borrando, setBorrando] = useState(false);
  const [errorBorrado, setErrorBorrado] = useState("");
  // Las de siempre y las del panel (ocultas incluidas); al principio, solo las de siempre
  const [categorias, setCategorias] = useState(categoriasDeSiempre);
  const [categoriasCargadas, setCategoriasCargadas] = useState(false);
  const [nuevaCategoria, setNuevaCategoria] = useState(null); // null = cerrado; texto = creando
  const [creandoCategoria, setCreandoCategoria] = useState(false);
  const [errorCategoria, setErrorCategoria] = useState("");

  // Talleres de siempre sin migrar: tienen página propia, solo fotos y portada
  const esFijo = !!idEditar && !!claseOriginal && !claseOriginal.dinamica;
  const esNuevo = !idEditar;
  const esBono = form.tipoProducto === "bono";

  // Pestañas de la página; la elegida se guarda en la dirección (?tab=horario). Un bono y
  // un monográfico no tienen «Sesiones» (el monográfico las lleva en cada edición), y en el
  // monográfico «Horario» son sus «Ediciones». La de «Sesiones» se dibuja siempre, plegada
  // cuando no toca, para que al cambiar de tipo aparezca o desaparezca con animación
  const esMonograficoForm = !esBono && !!form.monografico;
  const pestanasDibujadas = [
    ...(!esFijo
      ? [
          ["datos", "Datos"],
          ["pagina", "Página"],
          ["precios", esBono ? "Bono" : "Precio y plazas"],
          ["sesiones", "Sesiones", esBono || esMonograficoForm],
          ["horario", esMonograficoForm ? "Ediciones" : "Horario"],
        ]
      : []),
    ["fotos", "Fotos"],
    ["visibilidad", "Visibilidad"],
  ];
  const pestanas = pestanasDibujadas.filter(([, , plegada]) => !plegada);
  // Ancho de la pestaña que se pliega (contenido + relleno), para animarlo en píxeles
  const [anchoPlegable, setAnchoPlegable] = useState(110);
  const medirPlegable = useCallback((nodo) => {
    if (nodo?.scrollWidth) setAnchoPlegable(nodo.scrollWidth + 28);
  }, []);
  // Barra de pestañas: fundido en el lado por el que queda contenido (se desplaza en horizontal)
  const barraPestanas = useRef(null);
  const [bordesPestanas, setBordesPestanas] = useState({ izquierda: false, derecha: false });
  const actualizarBordesPestanas = useCallback(() => {
    const barra = barraPestanas.current;
    if (!barra) return;
    const izquierda = barra.scrollLeft > 2;
    const derecha = barra.scrollLeft + barra.clientWidth < barra.scrollWidth - 2;
    setBordesPestanas((previos) =>
      previos.izquierda === izquierda && previos.derecha === derecha ? previos : { izquierda, derecha }
    );
  }, []);
  useEffect(() => {
    const barra = barraPestanas.current;
    if (!barra) return undefined;
    actualizarBordesPestanas();
    // Cambia al cambiar el ancho de la ventana o el de alguna pestaña
    const observador = new ResizeObserver(actualizarBordesPestanas);
    observador.observe(barra);
    [...barra.children].forEach((hijo) => observador.observe(hijo));
    return () => observador.disconnect();
  }, [actualizarBordesPestanas, esFijo, esBono, cargando]);
  const FUNDIDO = "28px";
  const mascaraPestanas =
    bordesPestanas.izquierda || bordesPestanas.derecha
      ? (() => {
          const mascara = `linear-gradient(to right, ${
            bordesPestanas.izquierda ? `transparent, #000 ${FUNDIDO}` : "#000, #000"
          }, ${bordesPestanas.derecha ? `#000 calc(100% - ${FUNDIDO}), transparent` : "#000"})`;
          return { maskImage: mascara, WebkitMaskImage: mascara };
        })()
      : undefined;
  const pestanaPedida = searchParams.get("tab");
  const pestana = pestanas.some(([clave]) => clave === pestanaPedida)
    ? pestanaPedida
    : pestanas[0][0];
  const setPestana = (clave) => {
    const nuevos = new URLSearchParams(searchParams);
    nuevos.set("tab", clave);
    setSearchParams(nuevos, { replace: true });
  };
  const ocultaSi = (clave) => (pestana === clave ? "" : " hidden");

  // La pestaña elegida se centra en la barra si no caben todas (en móvil): se desplaza solo
  // la barra, no la página
  useEffect(() => {
    const barra = barraPestanas.current;
    const boton = barra?.querySelector('[role="tab"][aria-selected="true"]');
    if (!barra || !boton || barra.scrollWidth <= barra.clientWidth) return;
    const reducido = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    barra.scrollTo({
      left:
        barra.scrollLeft +
        (boton.getBoundingClientRect().left - barra.getBoundingClientRect().left) -
        (barra.clientWidth - boton.offsetWidth) / 2,
      behavior: reducido ? "auto" : "smooth",
    });
  }, [pestana, cargando]);

  // Pestaña «Sesiones»: número de sesiones, días entre ellas y qué sesiones usan el torno
  const numSesiones = Math.round(Number(form.sesiones));
  const conTornoSesiones = formularioConTorno(form);
  // Filas de la tabla (al menos una: la duración del taller va en ella) y sus columnas
  const filasSesiones = numSesiones >= 1 && numSesiones <= 30 ? numSesiones : 1;
  const tornoEnTabla = conTornoSesiones && filasSesiones > 1;
  const columnasSesiones = tornoEnTabla
    ? "sm:grid-cols-[6rem_10rem_9rem_1fr]"
    : filasSesiones > 1
    ? "sm:grid-cols-[6rem_10rem_1fr]"
    : "sm:grid-cols-[6rem_1fr]";
  // Duración de una sesión (horas); sin tocar = la de la sesión 1
  const cambiarDuracionSesion = (indice, valor) =>
    setForm((prev) => {
      const total = Math.round(Number(prev.sesiones));
      // Las que no se han tocado siguen sin valor (duran como la primera)
      const lista = Array.from({ length: total }, (_, j) => prev.duracionesSesiones?.[j]);
      lista[indice] = valor;
      return { ...prev, duracionesSesiones: lista };
    });
  const cambiarTornoSesion = (indice, valor) =>
    setForm((prev) => {
      const total = Math.round(Number(prev.sesiones));
      const lista = Array.from({ length: total }, (_, j) => prev.tornoPorSesion?.[j] !== false);
      lista[indice] = valor;
      return { ...prev, tornoPorSesion: lista };
    });

  const todasLasCategorias = categorias;
  // Los bonos van siempre en su categoría y pueden marcar otras; los talleres, solo las demás
  const gruposDisponibles = esBono
    ? categorias
    : categorias.filter((g) => g.id !== GRUPO_BONOS);
  // Un taller puede estar en categorías que ya no existen: se conservan visibles
  const categoriasDesconocidas =
    categoriasCargadas
      ? form.grupos.filter((id) => !categorias.some((g) => g.id === id))
      : [];

  // Taller nuevo con la categoría por defecto borrada: se propone la primera que quede
  useEffect(() => {
    if (!esNuevo || esBono || !categoriasCargadas || !gruposDisponibles.length) return;
    if (form.grupos.length && !form.grupos.some((id) => gruposDisponibles.some((g) => g.id === id))) {
      setForm((prev) => ({ ...prev, grupos: [gruposDisponibles[0].id] }));
    }
  }, [esNuevo, esBono, categoriasCargadas, gruposDisponibles, form.grupos]);

  useEffect(() => {
    cargarCategorias({ incluirOcultas: true })
      .then(setCategorias)
      .finally(() => setCategoriasCargadas(true));
  }, []);

  // Horarios por defecto de «Espacio»; un taller nuevo parte de ellos
  const [configEspacio, setConfigEspacio] = useState(null);
  useEffect(() => {
    let activo = true;
    cargarConfigEspacio().then((config) => {
      if (!activo) return;
      setConfigEspacio(config);
      if (idEditar) return;
      setForm((prev) =>
        DIAS.some(([dia]) => prev.horarios[dia])
          ? prev
          : {
              ...prev,
              horarios: { ...prev.horarios, ...config.horariosDefecto },
              horariosMinimo: { ...prev.horariosMinimo, ...config.horariosMinimoDefecto },
            }
      );
    });
    return () => {
      activo = false;
    };
  }, [idEditar]);

  useEffect(() => {
    if (!idEditar) return;

    const cargar = async () => {
      try {
        const [snap, galeria] = await Promise.all([
          get(ref(dbRealtime, `clases/${idEditar}`)),
          cargarGaleria(idEditar),
        ]);

        if (!snap.exists()) {
          setError("No se ha encontrado este taller.");
          return;
        }

        const clase = snap.val() || {};
        setClaseOriginal(clase);
        setForm(formularioDesdeClase(idEditar, clase));
        setImagenes(galeria);
      } catch (err) {
        console.error("Error al cargar el taller:", err);
        setError("No se ha podido cargar el taller.");
      } finally {
        setCargando(false);
      }
    };

    cargar();
  }, [idEditar]);

  const cambiar = (campo, valor) => setForm((prev) => ({ ...prev, [campo]: valor }));
  const cambiarAnidado = (campo, clave, valor) =>
    setForm((prev) => ({ ...prev, [campo]: { ...prev[campo], [clave]: valor } }));

  const cambiarNombre = (valor) =>
    setForm((prev) => ({
      ...prev,
      nombre: valor,
      // En un taller nuevo el id sigue al nombre hasta que se edite a mano
      id: esNuevo && (!prev.id || prev.id === generarId(prev.nombre)) ? generarId(valor) : prev.id,
    }));

  // Al pasar a bono se suma su categoría; al volver a taller se quita
  const gruposAlCambiarTipo = (prev, tipo) => {
    if (tipo === prev.tipoProducto) return prev.grupos;
    // La de por defecto de un taller nuevo no se arrastra al bono
    if (tipo === "bono") return esNuevo ? [GRUPO_BONOS] : [GRUPO_BONOS, ...prev.grupos];
    const otras = prev.grupos.filter((id) => id !== GRUPO_BONOS);
    return otras.length ? otras : ["crear_piezas"];
  };

  // «Qué vas a crear» (solo al crear): taller, taller monográfico (un taller con
  // `monografico`) o bono
  const cambiarTipoProducto = (eleccion) => {
    const tipo = eleccion === "bono" ? "bono" : "taller";
    setForm((prev) => ({
      ...prev,
      tipoProducto: tipo,
      monografico: eleccion === "monografico",
      // Un monográfico necesita al menos una edición: sale una ya para rellenar
      ediciones:
        eleccion === "monografico" && !prev.ediciones.length ? [edicionVacia(prev.sesionesCurso)] : prev.ediciones,
      requiereCuenta: tipo === "bono" ? true : prev.tipoProducto === "bono" ? false : prev.requiereCuenta,
      modalidad: tipo === "bono" ? "unico" : prev.modalidad,
      grupos: gruposAlCambiarTipo(prev, tipo),
    }));
  };

  const alternarCategoria = (id) => {
    // Al marcar una se quita el aviso de que faltaba
    if (error === SIN_CATEGORIA) {
      setError("");
      setPestanaError("");
    }
    setForm((prev) => ({
      ...prev,
      grupos: prev.grupos.includes(id) ? prev.grupos.filter((g) => g !== id) : [...prev.grupos, id],
    }));
  };

  const cambiarHorario = (dia, valor) =>
    setForm((prev) => ({ ...prev, horarios: { ...prev.horarios, [dia]: valor } }));
  // Marcar la casilla pone los horarios por defecto de «Espacio» (bloqueados); al
  // desmarcarla se conserva lo que había y se puede personalizar
  const cambiarHorariosPorDefecto = (usar) =>
    setForm((prev) => ({
      ...prev,
      horariosPorDefecto: usar,
      ...(usar && configEspacio
        ? { horarios: { ...configEspacio.horariosDefecto }, horariosMinimo: { ...configEspacio.horariosMinimoDefecto } }
        : {}),
    }));
  const cambiarHorarioMinimo = (dia, valor) =>
    setForm((prev) => ({ ...prev, horariosMinimo: { ...prev.horariosMinimo, [dia]: valor } }));

  // --- Secciones de texto ---
  const cambiarSeccion = (indice, campo, valor) =>
    setForm((prev) => ({
      ...prev,
      secciones: prev.secciones.map((s, i) => (i === indice ? { ...s, [campo]: valor } : s)),
    }));

  const añadirSeccion = (titulo = "") =>
    setForm((prev) => ({
      ...prev,
      secciones: [...prev.secciones, { titulo, texto: "", items: "", destacada: false }],
    }));

  const moverSeccion = (indice, destino) =>
    setForm((prev) => {
      if (destino < 0 || destino >= prev.secciones.length) return prev;
      const copia = [...prev.secciones];
      const [seccion] = copia.splice(indice, 1);
      copia.splice(destino, 0, seccion);
      return { ...prev, secciones: copia };
    });

  const quitarSeccion = (indice) =>
    setForm((prev) => ({ ...prev, secciones: prev.secciones.filter((_, i) => i !== indice) }));

  // --- Opciones con precio (tipo de pieza, tamaño…) ---
  const cambiarVariante = (indice, campo, valor) =>
    setForm((prev) => ({
      ...prev,
      variantes: prev.variantes.map((v, i) => (i === indice ? { ...v, [campo]: valor } : v)),
    }));

  const añadirVariante = () =>
    setForm((prev) => ({
      ...prev,
      variantes: [...prev.variantes, { id: "", nombre: "", precio: "" }],
    }));

  const quitarVariante = (indice) =>
    setForm((prev) => ({ ...prev, variantes: prev.variantes.filter((_, i) => i !== indice) }));

  // --- Suplementos: más «Qué se elige» con un extra por opción ---
  const cambiarSuplementos = (cambio) =>
    setForm((prev) => ({ ...prev, suplementos: cambio(prev.suplementos || []) }));

  const añadirSuplemento = () =>
    cambiarSuplementos((lista) => [
      ...lista,
      { id: "", etiqueta: "", eleccion: "obligatoria", opciones: [{ id: "", nombre: "", extra: "" }] },
    ]);

  const quitarSuplemento = (indice) => cambiarSuplementos((lista) => lista.filter((_, i) => i !== indice));

  const cambiarEtiquetaSuplemento = (indice, valor) =>
    cambiarSuplementos((lista) => lista.map((s, i) => (i === indice ? { ...s, etiqueta: valor } : s)));

  const cambiarEleccionSuplemento = (indice, valor) =>
    cambiarSuplementos((lista) => lista.map((s, i) => (i === indice ? { ...s, eleccion: valor } : s)));

  const cambiarOpcionSuplemento = (indice, indiceOpcion, campo, valor) =>
    cambiarSuplementos((lista) =>
      lista.map((s, i) =>
        i === indice
          ? { ...s, opciones: s.opciones.map((o, j) => (j === indiceOpcion ? { ...o, [campo]: valor } : o)) }
          : s
      )
    );

  const añadirOpcionSuplemento = (indice) =>
    cambiarSuplementos((lista) =>
      lista.map((s, i) =>
        i === indice ? { ...s, opciones: [...s.opciones, { id: "", nombre: "", extra: "" }] } : s
      )
    );

  const quitarOpcionSuplemento = (indice, indiceOpcion) =>
    cambiarSuplementos((lista) =>
      lista.map((s, i) => (i === indice ? { ...s, opciones: s.opciones.filter((_, j) => j !== indiceOpcion) } : s))
    );

  // Al cambiar las sesiones del curso, cada edición se ajusta a ese número
  const cambiarDiasCurso = (valor) =>
    setForm((prev) => {
      const sesiones = Math.round(Number(valor));
      return {
        ...prev,
        sesionesCurso: valor,
        ediciones:
          sesiones >= 1 && sesiones <= 30
            ? prev.ediciones.map((edicion) => ajustarSesiones(edicion, sesiones))
            : prev.ediciones,
      };
    });

  // Duración de cada sesión en minutos (0 si lo escrito no vale); el horario solo lleva inicios
  const duracionMin = minutosDesdeHoras(form.duracionHoras);
  const turnosInvalidos = useMemo(
    () => horasInvalidas(form.horarios, duracionMin || DURACION_POR_DEFECTO_MIN),
    [form.horarios, duracionMin]
  );
  // Al editar: si cambia la duración, las reservas ya hechas conservan su horario antiguo
  const duracionAntes = claseOriginal && claseOriginal.dinamica ? duracionDeFicha(claseOriginal) : 0;
  const duracionCambia = !!duracionAntes && !!duracionMin && duracionMin !== duracionAntes;
  const hayDuracionesDistintas =
    !!claseOriginal && claseOriginal.dinamica && duracionesDeHorarios(claseOriginal.horarios).length > 1;

  // --- Fotos ---
  const handleSubirImagenes = async (e) => {
    const archivos = Array.from(e.target.files || []);
    e.target.value = "";
    if (!archivos.length) return;

    const hueco = MAX_IMAGENES - imagenes.length;
    if (hueco <= 0) {
      setError(`Máximo ${MAX_IMAGENES} fotos por taller.`);
      return;
    }

    setError("");
    setProcesandoImagenes(true);

    try {
      const nuevas = [];
      for (const archivo of archivos.slice(0, hueco)) {
        const { grande } = await comprimirArchivoImagen(archivo);
        nuevas.push({ key: `nueva-${Date.now()}-${nuevas.length}`, src: grande });
      }
      setImagenes((prev) => [...prev, ...nuevas]);
      setImagenesCambiadas(true);

      if (archivos.length > hueco) {
        setError(`Solo se han añadido ${hueco} fotos (máximo ${MAX_IMAGENES}).`);
      }
    } catch (err) {
      console.error("Error al procesar imágenes:", err);
      setError(err?.message || "No se han podido procesar las imágenes.");
    } finally {
      setProcesandoImagenes(false);
    }
  };

  const moverImagen = (indice, destino) => {
    setImagenes((prev) => {
      if (destino < 0 || destino >= prev.length) return prev;
      const copia = [...prev];
      const [img] = copia.splice(indice, 1);
      copia.splice(destino, 0, img);
      return copia;
    });
    setImagenesCambiadas(true);
  };

  const quitarImagen = (indice) => {
    setImagenes((prev) => prev.filter((_, i) => i !== indice));
    setImagenesCambiadas(true);
  };

  const validar = () => {
    const fallo = (pestana, texto) => {
      setPestanaError(pestana);
      setPestana(pestana);
      return texto;
    };
    setPestanaError("");
    if (esFijo) return "";
    if (!form.nombre.trim()) return fallo("datos", "El nombre es obligatorio.");
    if (!form.id) return fallo("datos", "El identificador es obligatorio.");
    if (!esBono && !form.grupos.length) return fallo("datos", SIN_CATEGORIA);

    if (esBono) {
      if (!numeroPositivo(form.precioUnico)) return fallo("precios", "Indica el precio del bono.");
      if (!numeroPositivo(form.bono.numeroClases)) return fallo("precios", "Indica cuántas clases tiene el bono.");
      const dias = Number(form.bono.diasCaducidad);
      if (!(Number.isInteger(dias) && dias >= 1 && dias <= 365)) {
        return fallo("precios", "Los días de validez del bono deben ser un número entre 1 y 365.");
      }
    } else if (form.modalidad === "metodos") {
      const marcados = METODOS_TALLER.filter((m) => form.metodos[m.id]);
      if (!marcados.length) return fallo("precios", "Elige al menos un método (torno, modelado…).");
      const sinPrecio = marcados.find((m) => !numeroPositivo(form.precios[m.clavePrecio]));
      if (sinPrecio) return fallo("precios", `Indica el precio de «${sinPrecio.nombre}».`);
    } else if (form.modalidad === "variante") {
      if (!form.variantes.length) return fallo("precios", "Añade al menos una opción con precio.");
      const incompleta = form.variantes.find(
        (v) => !v.nombre.trim() || !numeroPositivo(v.precio)
      );
      if (incompleta) return fallo("precios", "Cada opción necesita nombre y precio.");
      // Torno y a mano son opcionales: sin ninguno, el cliente solo elige el tipo o tamaño
    } else if (!numeroPositivo(form.precioUnico)) {
      return fallo("precios", "Indica el precio del taller.");
    }

    // Suplementos (cualquier forma de precio; no en bonos ni monográficos)
    if (!esBono && !form.monografico) {
      for (const s of form.suplementos || []) {
        const opciones = s.opciones.filter((o) => o.nombre.trim() || String(o.extra).trim());
        if (opciones.some((o) => !o.nombre.trim())) {
          return fallo("precios", "Cada opción de un suplemento necesita nombre.");
        }
        if (opciones.length > 1 && !s.etiqueta.trim()) {
          return fallo("precios", "Pon nombre a los suplementos con varias opciones («Tamaño», «Esmalte»…).");
        }
      }
    }

    if (
      !esBono &&
      !form.monografico &&
      form.minPersonasGrupo !== "" &&
      (numeroPositivo(form.minPersonasGrupo) < 2 || numeroPositivo(form.minPersonasGrupo) > 45)
    ) {
      return fallo("horario", "El mínimo de personas para habilitar un día debe estar entre 2 y 45.");
    }

    // Duración de cada sesión (sin tocar = la de la primera): tiene que valer y no hacer que un
    // turno del horario acabe pasada la medianoche
    if (!esBono && !form.monografico && Math.round(Number(form.sesiones)) > 1) {
      for (let i = 1; i < Math.round(Number(form.sesiones)); i += 1) {
        // Sin tocar dura como la primera; borrada hay que rellenarla
        if (form.duracionesSesiones?.[i] === undefined) continue;
        const minutos = minutosDesdeHoras(form.duracionesSesiones[i]);
        if (!minutos) {
          return fallo(
            "sesiones",
            `La duración de la sesión ${i + 1} debe estar entre ${textoDuracion(DURACION_MIN)} y ${textoDuracion(DURACION_MAX)}.`
          );
        }
        const pasadas = horasInvalidas(form.horarios, minutos);
        if (pasadas.length) {
          return fallo(
            "sesiones",
            `Con ${textoDuracion(minutos)}, la sesión ${i + 1} acabaría pasada la medianoche en el turno de las ${pasadas[0]}.`
          );
        }
      }
    }

    if (!duracionMin) {
      return fallo(
        !esBono && !form.monografico ? "sesiones" : "horario",
        `La duración de cada sesión debe estar entre ${textoDuracion(DURACION_MIN)} y ${textoDuracion(DURACION_MAX)}.`
      );
    }

    if (form.monografico && !esBono) {
      const sesiones = Math.round(numeroPositivo(form.sesionesCurso));
      if (!(sesiones >= 1 && sesiones <= 30)) {
        return fallo("horario", "Indica cuántas sesiones tiene el curso (de 1 a 30).");
      }
      if (!form.ediciones.length) {
        return fallo("horario", "Añade al menos una edición con sus fechas.");
      }
      for (const [i, edicion] of form.ediciones.entries()) {
        if (edicion.fechas.length !== sesiones || edicion.fechas.some((f) => !f.fecha)) {
          return fallo(
            "horario",
            `La edición ${i + 1} debe tener ${sesiones} sesion${sesiones !== 1 ? "es" : ""} con fecha.`
          );
        }
        for (const f of edicion.fechas) {
          if (!TURNO_VALIDO.test(f.turno || "")) {
            return fallo("horario", `Indica la hora de inicio y una duración válida de cada sesión (edición ${i + 1}).`);
          }
        }
        // Un día puede tener dos sesiones, pero no a la misma hora ni solapadas
        for (const [a, sesionA] of edicion.fechas.entries()) {
          for (const sesionB of edicion.fechas.slice(a + 1)) {
            if (
              sesionA.fecha === sesionB.fecha &&
              (sesionA.turno === sesionB.turno || turnosSeSolapan(sesionA.turno, sesionB.turno))
            ) {
              return fallo(
                "horario",
                `En la edición ${i + 1} hay dos sesiones el ${sesionA.fecha} a la misma hora o solapadas.`
              );
            }
          }
        }
      }
      return "";
    }
    if (turnosInvalidos.length) {
      return fallo(
        "horario",
        `Revisa las horas de inicio (formato 17:30; con ${textoDuracion(duracionMin)} la clase debe acabar antes de medianoche): ${turnosInvalidos.join(", ")}`
      );
    }
    if (!DIAS.some(([dia]) => leerTurnos(form.horarios[dia]).length)) {
      return fallo("horario", "Añade al menos un día con turnos para que se pueda reservar.");
    }
    return "";
  };

  const guardarImagenes = async (id) => {
    const imagenesRef = ref(dbRealtime, `imagenesClases/${id}`);

    if (!imagenes.length) {
      await set(imagenesRef, null);
      return;
    }

    const galeria = {};
    imagenes.forEach((img, indice) => {
      const key = img.key.startsWith("nueva-") ? `img${Date.now()}${indice}` : img.key;
      galeria[key] = { src: img.src, orden: indice };
    });

    await set(imagenesRef, {
      miniatura: await reducirImagen(imagenes[0].src, {
        maxLado: LADO_MINIATURA,
        calidad: 0.75,
      }),
      galeria,
      actualizadoEn: new Date().toISOString(),
    });
  };

  const handleGuardar = async (e) => {
    e.preventDefault();
    setError("");
    setMensaje("");

    const errorValidacion = validar();
    if (errorValidacion) {
      setError(errorValidacion);
      return;
    }

    setGuardando(true);

    try {
      const id = esNuevo ? form.id : idEditar;
      const ahora = new Date().toISOString();

      if (esNuevo) {
        const existente = await get(ref(dbRealtime, `clases/${id}`));
        if (existente.exists()) {
          setError("Ya existe un taller con ese identificador. Cambia el nombre o el identificador.");
          setGuardando(false);
          return;
        }
      }

      if (esFijo) {
        await update(ref(dbRealtime, `clases/${id}`), {
          enPortada: !!form.enPortada,
          ...(form.orden === "" ? {} : { orden: Number(form.orden) }),
          actualizadoEn: ahora,
        });
      } else {
        await update(ref(dbRealtime, `clases/${id}`), {
          ...construirFicha(form, claseOriginal || {}, todasLasCategorias),
          ...(esNuevo ? { creadoEn: ahora } : {}),
          actualizadoEn: ahora,
        });
      }

      if (esNuevo || imagenesCambiadas) {
        await guardarImagenes(id);
        setImagenesCambiadas(false);
      }

      // Guardado con éxito: se queda en el formulario, en la misma pestaña
      if (esNuevo) {
        // Pasa a editar el taller recién creado (si no, el siguiente guardado intentaría
        // crearlo otra vez); el formulario se carga de la base de datos
        navigate(`/admin-taller?id=${encodeURIComponent(id)}&tab=${pestana}`, { replace: true });
        avisar("Taller creado.");
      } else {
        // Lo guardado pasa a ser el estado «anterior» (avisos de cambio de duración, etc.)
        const guardado = await get(ref(dbRealtime, `clases/${id}`));
        if (guardado.exists()) {
          setClaseOriginal(guardado.val() || {});
          setForm(formularioDesdeClase(id, guardado.val() || {}));
        }
        avisar("Cambios guardados.");
      }
      return;
    } catch (err) {
      console.error("Error al guardar el taller:", err);
      setError(
        err?.code === "PERMISSION_DENIED" || /permission/i.test(err?.message || "")
          ? "No tienes permiso para guardar talleres con esta cuenta."
          : "No se ha podido guardar el taller."
      );
    } finally {
      setGuardando(false);
    }
  };

  const handleBorrar = async () => {
    setErrorBorrado("");
    setMensaje("");
    setBorrando(true);

    try {
      const { reservasFuturas, tarjetasPendientes, bonosActivos } = await comprobarDependencias(
        idEditar,
        claseOriginal || {}
      );

      if (reservasFuturas || tarjetasPendientes || bonosActivos) {
        const motivos = [
          reservasFuturas &&
            `${reservasFuturas} ${reservasFuturas === 1 ? "reserva confirmada" : "reservas confirmadas"} de hoy en adelante`,
          tarjetasPendientes &&
            `${tarjetasPendientes} ${tarjetasPendientes === 1 ? "tarjeta regalo" : "tarjetas regalo"} sin canjear`,
          bonosActivos &&
            `${bonosActivos} ${bonosActivos === 1 ? "bono activo" : "bonos activos"} de clientes`,
        ]
          .filter(Boolean)
          .join(", ");

        setErrorBorrado(
          `No se puede borrar: tiene ${motivos}. Ponlo en «Oculto» para que deje de verse sin perder nada.`
        );
        return;
      }

      const confirmado = await preguntar(
        `¿Borrar «${form.nombre || idEditar}» definitivamente?\n\nSe eliminan su ficha, sus fotos y sus notas internas. Las reservas pasadas se conservan. No se puede deshacer.`
      );
      if (!confirmado) return;

      await update(ref(dbRealtime), {
        [`clases/${idEditar}`]: null,
        [`imagenesClases/${idEditar}`]: null,
        [`clasesNotas/${idEditar}`]: null,
      });

      navigate("/admin-clases", { replace: true });
    } catch (err) {
      console.error("Error al borrar el taller:", err);
      setErrorBorrado(
        /permission/i.test(err?.message || "")
          ? "No tienes permiso para borrar talleres con esta cuenta."
          : "No se ha podido borrar el taller."
      );
    } finally {
      setBorrando(false);
    }
  };

  const rutaPublica = esFijo ? TALLERES_FIJOS[idEditar]?.ruta : `/taller/${idEditar}`;

  const imagenesMostradas = ordenProvisional
    ? ordenProvisional.map((clave) => imagenes.find((img) => img.key === clave)).filter(Boolean)
    : imagenes;
  const firmaOrdenFotos = imagenesMostradas.map((img) => img.key).join("|");

  // Las fotos se deslizan a su nuevo sitio (técnica FLIP: se mide dónde estaban y
  // dónde quedan, y se anima la diferencia)
  useLayoutEffect(() => {
    const nuevos = {};
    Object.entries(elementosFotos.current).forEach(([clave, el]) => {
      if (!el) return;
      const rect = el.getBoundingClientRect();
      nuevos[clave] = rect;
      const antes = rectsFotos.current[clave];
      if (!antes) return;
      const dx = antes.left - rect.left;
      const dy = antes.top - rect.top;
      if (!dx && !dy) return;
      el.style.transition = "none";
      el.style.transform = `translate(${dx}px, ${dy}px)`;
      el.getBoundingClientRect(); // fuerza el cálculo antes de animar
      el.style.transition = "transform 220ms ease";
      el.style.transform = "";
    });
    rectsFotos.current = nuevos;
  }, [firmaOrdenFotos]);

  const terminarArrastreFotos = () => {
    setFotoArrastrada(null);
    setOrdenProvisional(null);
  };

  // Al soltar, el orden provisional pasa a ser el orden real de las fotos
  const soltarFoto = () => {
    if (ordenProvisional) {
      const actual = imagenes.map((img) => img.key).join("|");
      if (ordenProvisional.join("|") !== actual) {
        setImagenes(
          ordenProvisional.map((clave) => imagenes.find((img) => img.key === clave)).filter(Boolean)
        );
        setImagenesCambiadas(true);
      }
    }
    terminarArrastreFotos();
  };

  // Mientras se arrastra, la foto se coloca donde está el cursor y las demás se apartan
  const colocarFotoSobre = (claveDestino) => {
    if (!fotoArrastrada || claveDestino === fotoArrastrada) return;
    if (Date.now() - ultimoCambioOrden.current < 120) return;

    const base = ordenProvisional || imagenes.map((img) => img.key);
    const desde = base.indexOf(fotoArrastrada);
    const hasta = base.indexOf(claveDestino);
    if (desde < 0 || hasta < 0 || desde === hasta) return;

    const copia = [...base];
    copia.splice(desde, 1);
    copia.splice(hasta, 0, fotoArrastrada);
    ultimoCambioOrden.current = Date.now();
    setOrdenProvisional(copia);
  };

  if (cargando) {
    return <p className="text-center text-tinta-suave py-16">Cargando taller...</p>;
  }

  const input = "w-full border border-gray-300 rounded-xl px-3 py-2 text-base bg-white";
  const label = "block font-bold text-sm mb-1 text-tinta";
  const seccion = "bg-white rounded-2xl border border-linea p-5 shadow-sm space-y-4";

  // Duración de cada sesión: en «Sesiones» para un taller normal; en «Horario» (o
  // «Ediciones») para un bono o un monográfico, que no tienen esa pestaña
  const duracionEnSesiones = !esBono && !form.monografico;
  // Avisos al cambiar la duración (turnos que se recalculan, sección escrita a mano…)
  const avisosDuracion = (
    <>
                {duracionCambia && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                    Pasa de {textoDuracion(duracionAntes)} a {textoDuracion(duracionMin)}. Al guardar, los turnos del horario
                    se recalculan para las reservas nuevas; las ya hechas conservan su horario de antes.
                  </p>
                )}
                {hayDuracionesDistintas && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                    Este taller tiene turnos de distinta duración. Al guardar, todos pasarán a durar {textoDuracion(duracionMin)}.
                  </p>
                )}
                {form.secciones.map((seccion, indice) =>
                  esSeccionDuracion(seccion) ? (
                    <div
                      key={indice}
                      className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2 space-y-1"
                    >
                      <p>
                        La página tiene una sección escrita a mano, «{seccion.titulo}», que habla de la duración. No se
                        actualiza sola con este campo: revísala cuando lo cambies. Si la quitas, la ficha enseña la
                        duración de aquí ({textoDuracion(duracionMin) || "—"}).
                      </p>
                      <button
                        type="button"
                        onClick={() => quitarSeccion(indice)}
                        className="underline font-semibold"
                      >
                        Quitar esta sección y usar la duración automática
                      </button>
                    </div>
                  ) : null
                )}
    </>
  );
  const bloqueDuracion = (
              <div className="rounded-xl border border-linea bg-crema p-4 space-y-2">
                <label htmlFor="taller-duracion" className={label}>
                  {esBono ? "Duración de cada clase (horas)" : "Duración de cada sesión (horas)"}
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    id="taller-duracion"
                    type="number"
                    min={DURACION_MIN / 60}
                    max={DURACION_MAX / 60}
                    step="0.25"
                    inputMode="decimal"
                    className={input + " max-w-[8rem]"}
                    value={form.duracionHoras}
                    onChange={(e) => cambiar("duracionHoras", e.target.value)}
                  />
                  <span className="text-sm text-tinta-suave">
                    {duracionMin ? `= ${textoDuracion(duracionMin)}` : "Entre 15 minutos y 12 horas"}
                  </span>
                </div>
                <p className="text-xs text-tinta-suave">
                  {form.monografico && !esBono
                    ? "En cada sesión de las ediciones solo se pone la hora de inicio: la de fin sale de esta duración (se puede cambiar en una sesión concreta)."
                    : "En el horario solo se pone la hora de inicio: la de fin sale de esta duración. Con 3 horas, un turno que empieza a las 11:30 acaba a las 14:30."}
                  {" "}Las 3 horas son lo habitual; usa 2,5 para dos horas y media.
                </p>
                {avisosDuracion}
              </div>
  );
  const botonMini =
    "px-2.5 py-1 rounded-lg border border-linea bg-crema text-sm disabled:opacity-30";

  const botonCategoria =
    "inline-flex items-center gap-1.5 rounded-full border bg-white px-4 py-2 text-sm font-semibold transition";

  const handleCrearCategoria = async () => {
    setErrorCategoria("");
    setCreandoCategoria(true);

    try {
      const creada = await crearCategoria({ titulo: nuevaCategoria || "" });
      setCategorias((prev) => [...prev, creada]);
      setForm((prev) => ({ ...prev, grupos: [...prev.grupos, creada.id] }));
      setNuevaCategoria(null);
    } catch (err) {
      console.error("Error al crear la categoría:", err);
      setErrorCategoria(mensajeErrorCategoria(err));
    } finally {
      setCreandoCategoria(false);
    }
  };
  const conMetodoOVariante = !esBono && (form.modalidad === "metodos" || form.modalidad === "variante");

  return (
    <div className="bg-crema min-h-screen px-4 py-6 font-sans">
      <div className="max-w-3xl mx-auto">
        <BotonVolver volverA="/admin-clases" />

        <div className="mb-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <h1 className="text-2xl md:text-3xl font-bold text-tinta font-serif">
            {esNuevo
              ? "Añadir taller nuevo"
              : esFijo
              ? `Fotos y portada · ${claseOriginal?.nombre || TALLERES_FIJOS[idEditar]?.nombre || idEditar}`
              : `Editar ${esBono ? "bono" : "taller"} · ${form.nombre || idEditar}`}
          </h1>
          {!esNuevo && rutaPublica && (
            <a
              href={rutaPublica}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 inline-flex items-center justify-center gap-2 self-start rounded-full border-2 border-mostaza-borde bg-transparent px-5 py-2.5 text-sm font-bold text-tinta transition hover:bg-mostaza-suave"
            >
              <Icono nombre="enlace" />
              Ver página del taller
              <Icono nombre="externo" />
            </a>
          )}
          </div>
          <p className="text-sm text-tinta-suave mt-1">
            {esFijo
              ? "Este taller todavía tiene su página hecha a mano. Aquí puedes cambiar la foto de la portada y si aparece en ella."
              : "El taller tiene su propia página, se puede reservar y pagar online y sale en la portada y en su categoría."}
          </p>
          {esFijo && (
            <p className="text-sm text-tinta mt-3 bg-mostaza-suave border border-linea rounded-xl p-3">
              Para editar todo, ocultarlo o borrarlo como el resto, primero hay que{" "}
              <Link to="/admin-migrar-talleres" className="text-blue-700 underline">
                migrarlo al panel
              </Link>
              .
            </p>
          )}
        </div>

        <form onSubmit={handleGuardar} className="space-y-5">
          <div className="sticky top-2 z-20 rounded-2xl border border-linea bg-white/95 p-1.5 shadow-md backdrop-blur">
          {/* Si no caben, los laterales se funden para que se note que se puede desplazar */}
          <div
            ref={barraPestanas}
            onScroll={actualizarBordesPestanas}
            onTransitionEnd={actualizarBordesPestanas}
            role="tablist"
            aria-label="Secciones del taller"
            className="flex gap-1.5 overflow-x-auto rounded-xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            style={mascaraPestanas}
          >
            {pestanasDibujadas.map(([clave, texto, plegada]) => {
              const activa = pestana === clave && !plegada;
              const conError =
                pestanaError === clave || (clave === "horario" && turnosInvalidos.length > 0);
              return (
                <button
                  key={clave}
                  type="button"
                  role="tab"
                  aria-selected={activa}
                  aria-hidden={plegada || undefined}
                  tabIndex={plegada ? -1 : undefined}
                  onClick={() => setPestana(clave)}
                  // La que se pliega anima su ancho (medido) y su crecimiento; las demás no
                  // se encogen, como siempre: la barra se desplaza si no caben
                  style={
                    plegada === undefined
                      ? undefined
                      : {
                          flexGrow: plegada ? 0 : 1,
                          minWidth: plegada ? 0 : anchoPlegable,
                          maxWidth: plegada ? 0 : anchoPlegable + 400,
                        }
                  }
                  className={`relative flex flex-1 items-center justify-center whitespace-nowrap rounded-xl py-2.5 text-sm font-semibold transition-all duration-300 ease-in-out motion-reduce:transition-none ${
                    plegada === undefined
                      ? "px-3.5"
                      : plegada
                      ? "pointer-events-none -ml-1.5 overflow-hidden px-0 opacity-0"
                      : "overflow-hidden px-3.5 opacity-100"
                  } ${
                    activa
                      ? "bg-terracota text-white shadow-sm"
                      : "text-tinta-suave hover:bg-mostaza-suave hover:text-tinta"
                  }`}
                >
                  <span ref={plegada === undefined ? undefined : medirPlegable} className="inline-flex items-center gap-1.5">
                    <span aria-hidden="true" className={activa ? "" : "grayscale opacity-70"}>
                      <Icono nombre={ICONOS_PESTANAS[clave]} color={activa ? "currentColor" : undefined} />
                    </span>
                    {/* Al cambiar el nombre («Precio y plazas» ↔ «Bono») entra con un fundido */}
                    <span key={texto} className="pestana-aparece">{texto}</span>
                  </span>
                  {conError && (
                    <span
                      role="img"
                      aria-label="Hay un error en esta pestaña"
                      className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-red-600 ring-2 ring-white"
                    />
                  )}
                </button>
              );
            })}
          </div>
          </div>

          {!esFijo && (
            <section className={seccion + ocultaSi("datos")}>
              <h2 className="text-lg font-semibold text-tinta">Datos del taller</h2>

              {esNuevo && (
                <div>
                  <label htmlFor="taller-tipo" className={label}>Qué vas a crear</label>
                  <select
                    id="taller-tipo"
                    className={input}
                    value={esBono ? "bono" : form.monografico ? "monografico" : "taller"}
                    onChange={(e) => cambiarTipoProducto(e.target.value)}
                  >
                    <option value="taller">Taller</option>
                    <option value="monografico">Taller monográfico</option>
                    <option value="bono">Bono</option>
                  </select>
                  {form.monografico && !esBono && (
                    <p className="text-xs text-tinta-suave mt-1">
                      Solo en fechas concretas: no tiene horario semanal, se da en ediciones de varias sesiones
                      (un día puede tener dos), que se reservan enteras. Cuando pasa la primera fecha de la
                      última edición, el taller se oculta solo.
                    </p>
                  )}
                </div>
              )}

              <div>
                <label htmlFor="taller-nombre" className={label}>Nombre</label>
                <input
                  id="taller-nombre"
                  className={input}
                  value={form.nombre}
                  onChange={(e) => cambiarNombre(e.target.value)}
                  placeholder="Ej.: Crea tu set de café"
                />
              </div>

              <div>
                <label htmlFor="taller-id" className={label}>Identificador</label>
                <input
                  id="taller-id"
                  className={`${input} ${esNuevo ? "" : "bg-arena text-tinta-suave"}`}
                  value={form.id}
                  onChange={(e) => cambiar("id", generarId(e.target.value))}
                  disabled={!esNuevo}
                />
                <p className="text-xs text-tinta-suave mt-1">
                  Se usa en la dirección (/taller/{form.id || "…"}) y en las reservas. No se puede cambiar después.
                </p>
              </div>

              <div>
                <fieldset>
                  <legend className={label}>Categorías</legend>
                  <div className="space-y-1.5">
                    {[
                      ...gruposDisponibles.map((g) => ({
                        id: g.id,
                        titulo: `${g.titulo}${g.estado === "oculta" ? " (oculta)" : ""}`,
                      })),
                      ...categoriasDesconocidas.map((id) => ({ id, titulo: `${id} (categoría eliminada)` })),
                    ].map((g) => (
                      <label key={g.id} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={(esBono && g.id === GRUPO_BONOS) || form.grupos.includes(g.id)}
                          onChange={() => alternarCategoria(g.id)}
                          disabled={esBono && g.id === GRUPO_BONOS}
                        />
                        {g.titulo}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <p className="text-xs text-tinta-suave mt-1">
                  {esBono
                    ? "El bono sale siempre en la de bonos y además en las que marques."
                    : "Puedes marcar varias: el taller sale en todas las marcadas."}
                </p>

                <div className="mt-3">
                  {nuevaCategoria === null ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className={`${botonCategoria} border-terracota text-terracota hover:bg-terracota-suave`}
                        onClick={() => {
                          setErrorCategoria("");
                          setNuevaCategoria("");
                        }}
                      >
                        <Icono nombre="mas" color="currentColor" />
                        Crear categoría nueva
                      </button>
                      <Link
                        to="/admin-categorias"
                        className={`${botonCategoria} border-linea text-tinta-suave hover:bg-crema hover:text-tinta`}
                      >
                        <Icono nombre="etiqueta" color="currentColor" />
                        Gestionar categorías
                      </Link>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-linea bg-crema p-3 space-y-2">
                      <label htmlFor="taller-nueva-categoria" className={label}>
                        Nombre de la categoría nueva
                      </label>
                      <input
                        id="taller-nueva-categoria"
                        className={input}
                        value={nuevaCategoria}
                        onChange={(e) => setNuevaCategoria(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleCrearCategoria();
                          }
                        }}
                        placeholder="Ej.: Talleres de temporada"
                        autoFocus
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={handleCrearCategoria}
                          disabled={creandoCategoria || !nuevaCategoria.trim()}
                          className="px-4 py-2 rounded-full bg-terracota text-white font-semibold text-sm hover:bg-terracota-oscuro disabled:opacity-50"
                        >
                          {creandoCategoria ? "Creando..." : "Crear y elegir"}
                        </button>
                        <button
                          type="button"
                          className={botonMini}
                          onClick={() => setNuevaCategoria(null)}
                        >
                          Cancelar
                        </button>
                      </div>
                      {errorCategoria && (
                        <p className="text-sm text-red-700" role="alert">{errorCategoria}</p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="taller-corta" className={label}>Descripción corta</label>
                <textarea
                  id="taller-corta"
                  className={input}
                  rows={2}
                  value={form.descripcionCorta}
                  onChange={(e) => cambiar("descripcionCorta", e.target.value)}
                  placeholder="Se ve en la portada y en los listados"
                />
              </div>

              <div>
                <label htmlFor="taller-larga" className={label}>Descripción completa</label>
                <textarea
                  id="taller-larga"
                  className={input}
                  rows={5}
                  value={form.descripcionLarga}
                  onChange={(e) => cambiar("descripcionLarga", e.target.value)}
                />
              </div>

            </section>
          )}

          {!esFijo && (
            <section className={seccion + ocultaSi("pagina")}>
              <h2 className="text-lg font-semibold text-tinta">Secciones de la página</h2>
              <p className="text-sm text-tinta-suave">
                Bloques de texto que salen bajo la descripción, en este orden:
                «Qué aprenderás», «Qué incluye», «Entrega de tu pieza»… (la duración sale sola del campo de la pestaña Horario)
                Cada uno puede llevar un título, texto (separa los párrafos con
                una línea en blanco) y una lista, y puede destacarse en una caja.
              </p>

              <div className="space-y-3">
                {form.secciones.map((s, indice) => (
                  <div key={indice} className="rounded-xl border border-linea bg-crema p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-tinta-suave">
                        Sección {indice + 1}
                      </span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          className={botonMini}
                          onClick={() => moverSeccion(indice, indice - 1)}
                          disabled={indice === 0}
                          aria-label="Subir sección"
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          className={botonMini}
                          onClick={() => moverSeccion(indice, indice + 1)}
                          disabled={indice === form.secciones.length - 1}
                          aria-label="Bajar sección"
                        >
                          ▼
                        </button>
                        <button
                          type="button"
                          className={`${botonMini} text-red-600`}
                          onClick={() => quitarSeccion(indice)}
                          aria-label="Quitar sección"
                        ><Icono nombre="cerrar" /></button>
                      </div>
                    </div>

                    <input
                      className={input}
                      value={s.titulo}
                      onChange={(e) => cambiarSeccion(indice, "titulo", e.target.value)}
                      placeholder="Título (opcional), p. ej. Qué incluye"
                      aria-label={`Título de la sección ${indice + 1}`}
                    />
                    <textarea
                      className={input}
                      rows={3}
                      value={s.texto}
                      onChange={(e) => cambiarSeccion(indice, "texto", e.target.value)}
                      placeholder="Texto"
                      aria-label={`Texto de la sección ${indice + 1}`}
                    />
                    <textarea
                      className={input}
                      rows={3}
                      value={s.items}
                      onChange={(e) => cambiarSeccion(indice, "items", e.target.value)}
                      placeholder={"Lista (una cosa por línea)"}
                      aria-label={`Lista de la sección ${indice + 1}`}
                    />
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={s.destacada}
                        onChange={(e) => cambiarSeccion(indice, "destacada", e.target.checked)}
                      />
                      Destacar en una caja
                    </label>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <button type="button" className={botonMini} onClick={() => añadirSeccion()}>
                  <Icono nombre="mas" className="mr-1" />Añadir sección
                </button>
                <button type="button" className={botonMini} onClick={() => añadirSeccion("Qué incluye")}>
                  <Icono nombre="mas" className="mr-1" />Qué incluye
                </button>
              </div>

              <div>
                <label htmlFor="taller-nota" className={label}>Nota importante (opcional)</label>
                <textarea
                  id="taller-nota"
                  className={input}
                  rows={2}
                  value={form.notaImportante}
                  onChange={(e) => cambiar("notaImportante", e.target.value)}
                  placeholder="Si se deja vacío se muestra el aviso habitual sobre tarifas"
                />
              </div>

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.mostrarAvisos}
                  onChange={(e) => cambiar("mostrarAvisos", e.target.checked)}
                />
                Mostrar al final la nota importante y el aviso «Antes de reservar»
              </label>
            </section>
          )}

          {!esFijo && (
            <section className={seccion + ocultaSi("precios")}>
              <h2 className="text-lg font-semibold text-tinta">
                {esBono ? "Precio y características del bono" : "Precio y plazas"}
              </h2>

              {!esBono && (
                <div className="flex flex-col gap-2">
                  {[
                    ["metodos", "Torno, modelado a mano o decoración, cada uno con su precio"],
                    ["variante", "Un precio por tipo o tamaño (con torno, a mano o sin método)"],
                    ["unico", "Precio único (sin elegir método)"],
                  ].map(([valor, texto]) => (
                    <label key={valor} className="flex items-center gap-3 text-sm">
                      <input
                        type="radio"
                        name="modalidad"
                        checked={form.modalidad === valor}
                        onChange={() => cambiar("modalidad", valor)}
                      />
                      {texto}
                    </label>
                  ))}
                </div>
              )}

              {!esBono && form.modalidad === "metodos" && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {METODOS_TALLER.map((m) => (
                    <div key={m.id}>
                      <label className="flex items-center gap-2 font-bold text-sm mb-1">
                        <input
                          type="checkbox"
                          checked={!!form.metodos[m.id]}
                          onChange={(e) => cambiarAnidado("metodos", m.id, e.target.checked)}
                        />
                        {m.nombre} (€)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        className={input}
                        value={form.precios[m.clavePrecio]}
                        onChange={(e) => cambiarAnidado("precios", m.clavePrecio, e.target.value)}
                        disabled={!form.metodos[m.id]}
                        aria-label={`Precio ${m.nombre}`}
                      />
                    </div>
                  ))}
                </div>
              )}

              {!esBono && form.modalidad === "variante" && (
                <div className="space-y-3">
                  <div className="sm:w-1/2">
                    <label htmlFor="taller-etiqueta" className={label}>Qué se elige</label>
                    <input
                      id="taller-etiqueta"
                      className={input}
                      value={form.varianteEtiqueta}
                      onChange={(e) => cambiar("varianteEtiqueta", e.target.value)}
                      placeholder="Tipo de pieza, Tamaño…"
                    />
                  </div>

                  {form.variantes.map((v, indice) => (
                    <div key={indice} className="grid grid-cols-[1fr_110px_auto] gap-2 items-center">
                      <input
                        className={input}
                        value={v.nombre}
                        onChange={(e) => cambiarVariante(indice, "nombre", e.target.value)}
                        placeholder="Nombre de la opción"
                        aria-label={`Nombre de la opción ${indice + 1}`}
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        className={input}
                        value={v.precio}
                        onChange={(e) => cambiarVariante(indice, "precio", e.target.value)}
                        placeholder="€"
                        aria-label={`Precio de la opción ${indice + 1}`}
                      />
                      <button
                        type="button"
                        className={`${botonMini} text-red-600`}
                        onClick={() => quitarVariante(indice)}
                        aria-label="Quitar opción"
                      ><Icono nombre="cerrar" /></button>
                    </div>
                  ))}

                  <button type="button" className={botonMini} onClick={añadirVariante}>
                    <Icono nombre="mas" className="mr-1" />Añadir opción
                  </button>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {METODOS_TALLER.slice(0, 2).map((m) => (
                      <div key={m.id} className="rounded-xl border border-linea p-3">
                        <label className="flex items-center gap-2 text-sm font-semibold">
                          <input
                            type="checkbox"
                            checked={!!form.metodos[m.id]}
                            onChange={(e) => cambiarAnidado("metodos", m.id, e.target.checked)}
                          />
                          Se puede hacer con {m.nombre.toLowerCase()}
                        </label>
                        <label htmlFor={`extra-${m.clavePrecio}`} className="block text-xs text-tinta-suave mt-2 mb-1">
                          Extra de precio por persona (€, opcional)
                        </label>
                        <input
                          id={`extra-${m.clavePrecio}`}
                          type="number"
                          min="0"
                          step="0.5"
                          className={input}
                          placeholder="0"
                          value={form.extrasMetodo?.[m.clavePrecio] ?? ""}
                          onChange={(e) => cambiarAnidado("extrasMetodo", m.clavePrecio, e.target.value)}
                          disabled={!form.metodos[m.id]}
                          aria-label={`Extra de precio con ${m.nombre.toLowerCase()}`}
                        />
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-tinta-suave">
                    El extra se suma al precio de la opción elegida cuando el cliente escoge ese método.
                    Si no marcas ninguno, el cliente solo elige el tipo o tamaño y la reserva no usa
                    plazas de torno.
                  </p>
                </div>
              )}

              {(esBono || form.modalidad === "unico") && (
                <div className="sm:w-1/2">
                  <label htmlFor="taller-precio" className={label}>
                    {esBono ? "Precio del bono (€)" : "Precio (€ por persona)"}
                  </label>
                  <input
                    id="taller-precio"
                    type="number"
                    min="0"
                    step="0.5"
                    className={input}
                    value={form.precioUnico}
                    onChange={(e) => cambiar("precioUnico", e.target.value)}
                  />
                </div>
              )}

              {!esBono && !form.monografico && (
                <>
                  {/* Suplementos: más «Qué se elige», cada opción suma un extra */}
                  <div className="space-y-3 border-t border-linea pt-4">
                    {(form.suplementos || []).map((s, indice) => (
                      <div key={indice} className="rounded-xl border border-linea p-3 space-y-2">
                        {/* Quitar el suplemento: arriba a la derecha de su cuadro */}
                        <div className="flex items-center justify-between gap-2">
                          <label htmlFor={`suplemento-${indice}`} className={`${label} !mb-0`}>
                            Suplemento: qué se elige
                          </label>
                          <button
                            type="button"
                            className={`${botonMini} text-red-600`}
                            onClick={() => quitarSuplemento(indice)}
                            aria-label="Quitar suplemento"
                            title="Quitar suplemento"
                          ><Icono nombre="papelera" /></button>
                        </div>
                        <input
                          id={`suplemento-${indice}`}
                          className={input}
                          value={s.etiqueta}
                          onChange={(e) => cambiarEtiquetaSuplemento(indice, e.target.value)}
                          placeholder={s.opciones.length > 1 ? "Tamaño, Esmalte…" : "Opcional: se ve encima de la casilla"}
                        />

                        {s.opciones.map((o, j) => (
                          <div key={j} className="grid grid-cols-[1fr_110px_auto] gap-2 items-center">
                            <input
                              className={input}
                              value={o.nombre}
                              onChange={(e) => cambiarOpcionSuplemento(indice, j, "nombre", e.target.value)}
                              placeholder="Nombre de la opción"
                              aria-label={`Nombre de la opción ${j + 1} del suplemento ${indice + 1}`}
                            />
                            <input
                              type="number"
                              min="0"
                              step="0.5"
                              className={input}
                              value={o.extra}
                              onChange={(e) => cambiarOpcionSuplemento(indice, j, "extra", e.target.value)}
                              placeholder="+0 €"
                              aria-label={`Extra de la opción ${j + 1} del suplemento ${indice + 1}`}
                            />
                            <button
                              type="button"
                              className={`${botonMini} text-red-600`}
                              onClick={() => quitarOpcionSuplemento(indice, j)}
                              aria-label="Quitar opción del suplemento"
                            ><Icono nombre="cerrar" /></button>
                          </div>
                        ))}

                        <button type="button" className={botonMini} onClick={() => añadirOpcionSuplemento(indice)}>
                          <Icono nombre="mas" className="mr-1" />Añadir opción
                        </button>

                        {s.opciones.length > 1 ? (
                          <fieldset className="pt-1">
                            <legend className="text-sm font-semibold text-tinta mb-1">Cómo se elige</legend>
                            <div className="flex flex-col sm:flex-row sm:flex-wrap gap-x-5 gap-y-1">
                              {ELECCIONES_SUPLEMENTO.map((e) => (
                                <label key={e.id} className="flex items-center gap-2 text-sm">
                                  <input
                                    type="radio"
                                    name={`eleccion-suplemento-${indice}`}
                                    checked={(s.eleccion || "obligatoria") === e.id}
                                    onChange={() => cambiarEleccionSuplemento(indice, e.id)}
                                  />
                                  {e.nombre}
                                </label>
                              ))}
                            </div>
                            <p className="text-xs text-tinta-suave mt-1">
                              {s.eleccion === "varias"
                                ? "El cliente marca las que quiera (también ninguna) y se suman sus extras."
                                : s.eleccion === "opcional"
                                ? "El cliente elige una o deja «Ninguno», que viene marcado de entrada."
                                : "El cliente tiene que elegir una; viene marcada la primera."}
                            </p>
                          </fieldset>
                        ) : (
                          <p className="text-xs text-tinta-suave">
                            Con una sola opción, el cliente la ve como una casilla que puede marcar o no (con el
                            título encima, si lo tiene).
                          </p>
                        )}
                      </div>
                    ))}

                    <button type="button" className={botonMini} onClick={añadirSuplemento}>
                      <Icono nombre="mas" className="mr-1" />Añadir suplemento
                    </button>
                    <p className="text-xs text-tinta-suave">
                      Los suplementos suman un extra al precio por persona (con 0 € no se enseña
                      precio). No entran en la tarjeta regalo: quien reserva con una no los ve.
                    </p>
                  </div>
                </>
              )}


              {!esBono && (
                <p className="text-xs text-tinta-suave">
                  El aforo por turno y las plazas de torno son iguales para todos los
                  talleres y se cambian en{" "}
                  <Link to="/admin-espacio" className="underline">Espacio</Link>.
                </p>
              )}
              {conMetodoOVariante && (
                <p className="text-xs text-tinta-suave">
                  Como en el resto de talleres de torno/modelado, las plazas se
                  comparten con las demás clases del mismo turno.
                </p>
              )}

              {esBono && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="bono-clases" className={label}>Clases del bono</label>
                    <input
                      id="bono-clases"
                      type="number"
                      min="1"
                      className={input}
                      value={form.bono.numeroClases}
                      onChange={(e) => cambiarAnidado("bono", "numeroClases", e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="bono-caducidad" className={label}>Días de validez</label>
                    <input
                      id="bono-caducidad"
                      type="number"
                      min="1"
                      max="365"
                      className={input}
                      value={form.bono.diasCaducidad}
                      onChange={(e) => cambiarAnidado("bono", "diasCaducidad", e.target.value)}
                    />
                    <p className="text-xs text-tinta-suave mt-1">
                      Desde la primera clase. Con 31, un bono que empieza el 25-11 caduca el 26-12.
                      Solo afecta a los bonos que se compren a partir de ahora.
                    </p>
                  </div>
                  <div>
                    <p className={label}>Duración de cada clase</p>
                    <p className="text-sm text-tinta">{textoDuracion(duracionMin) || "—"}</p>
                    <p className="text-xs text-tinta-suave mt-1">
                      Se cambia en la pestaña Horario, junto a las horas de inicio.
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className={label}>Clases con torno</p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Clases con torno">
                      {[
                        ["torno", "Con torno", "Todas las clases usan el torno."],
                        ["sinTorno", "Sin torno", "Ninguna clase usa el torno."],
                        ["mixto", "Con y sin torno", "Eliges qué clases lo usan."],
                      ].map(([valor, titulo, ayuda]) => (
                        <label
                          key={valor}
                          className={`flex cursor-pointer items-start gap-2 rounded-xl border px-3 py-2 text-sm ${
                            form.bono.tipoTorno === valor ? "border-terracota bg-terracota-suave" : "border-linea"
                          }`}
                        >
                          <input
                            type="radio"
                            name="bono-tipo-torno"
                            className="mt-1"
                            checked={form.bono.tipoTorno === valor}
                            onChange={() => cambiarAnidado("bono", "tipoTorno", valor)}
                          />
                          <span>
                            <span className="block font-semibold text-tinta">{titulo}</span>
                            <span className="block text-xs text-tinta-suave">{ayuda}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                    <p className="text-xs text-tinta-suave mt-1">
                      Las clases con torno cuentan en el límite de tornos. Los bonos ya comprados no cambian.
                    </p>
                  </div>
                </div>
              )}

              {esBono && form.bono.tipoTorno === "mixto" && (() => {
                // Una fila por clase con «Usa el torno»: al reservar, el cliente elige con o sin
                // torno entre las que le quedan de cada tipo (utils/estadoBono.js)
                const n = Math.round(Number(form.bono.numeroClases));
                const filas = n >= 1 && n <= 60 ? n : 0;
                if (!filas) return null;
                const plan = Array.from({ length: filas }, (_, i) => tornoDeClaseFormulario(form, i));
                const conTorno = plan.filter(Boolean).length;
                const cambiarTornoClase = (indice, valor) =>
                  setForm((prev) => {
                    const lista = Array.from({ length: filas }, (_, i) => tornoDeClaseFormulario(prev, i));
                    lista[indice] = valor;
                    return { ...prev, bono: { ...prev.bono, tornoPorClase: lista } };
                  });
                return (
                  <div className="mt-6 space-y-2">
                    <p className={label}>Qué clases usan el torno</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {plan.map((usa, i) => (
                        <label
                          key={i}
                          className="flex items-center justify-between gap-2 rounded-xl border border-linea px-3 py-2 text-sm"
                        >
                          <span className="font-semibold text-tinta">Clase {i + 1}</span>
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={usa}
                              onChange={(e) => cambiarTornoClase(i, e.target.checked)}
                              aria-label={`La clase ${i + 1} usa el torno`}
                            />
                            Torno
                          </span>
                        </label>
                      ))}
                    </div>
                    <p className="text-xs text-tinta-suave">
                      {conTorno === 0
                        ? "Ninguna clase usa el torno."
                        : conTorno === filas
                        ? "Todas las clases usan el torno."
                        : `${conTorno} con torno y ${filas - conTorno} sin torno: al reservar cada clase, el cliente elige con o sin torno entre las que le queden.`}{" "}
                      Solo las clases con torno cuentan en el límite de tornos.
                    </p>
                  </div>
                );
              })()}
            </section>
          )}

          {!esFijo && !esBono && (
            <section className={seccion + ocultaSi("sesiones")}>
              <h2 className="text-lg font-semibold text-tinta">Sesiones</h2>

              {!form.monografico && (
                <>
                  <div className="sm:w-1/2">
                    <label htmlFor="taller-sesiones" className={label}>Número de sesiones</label>
                    <input
                      id="taller-sesiones"
                      type="number"
                      min="1"
                      max="30"
                      className={input}
                      value={form.sesiones}
                      onChange={(e) => cambiar("sesiones", e.target.value)}
                    />
                    <p className="text-xs text-tinta-suave mt-1">
                      Con 2 o más, el cliente reserva ahora la primera sesión y las siguientes más adelante,
                      desde su perfil, cuando pasen los días mínimos.
                    </p>
                  </div>

                  <div className="space-y-2">
                      <div className={`hidden sm:grid gap-3 px-3 text-xs font-semibold text-tinta-suave ${columnasSesiones}`}>
                        <span>Sesión</span>
                        <span>Duración</span>
                        {tornoEnTabla && <span>Torno</span>}
                        {filasSesiones > 1 && <span>Días mínimos hasta la siguiente</span>}
                      </div>
                      {Array.from({ length: filasSesiones }, (_, i) => i).map((i) => (
                        <div
                          key={i}
                          // En móvil, una tarjeta: «Sesión N» y el torno arriba; duración y días debajo,
                          // con su etiqueta (la cabecera de la tabla solo se ve en pantallas anchas)
                          className={`grid grid-cols-2 gap-x-3 gap-y-2 items-center rounded-xl border border-linea p-3 sm:gap-3 sm:px-3 sm:py-2 ${columnasSesiones}`}
                        >
                          <span className={`order-1 font-semibold text-sm text-tinta sm:order-none ${tornoEnTabla ? "" : "col-span-2 sm:col-span-1"}`}>
                            {filasSesiones > 1 ? `Sesión ${i + 1}` : "El taller"}
                          </span>
                          {/* La de la sesión 1 es la del taller (`duracionHoras`); las demás, la suya */}
                          <div className="order-3 sm:order-none">
                            <span className="mb-1 block text-xs text-tinta-suave sm:hidden">Duración</span>
                            <div className="flex items-center gap-2">
                            <input
                              id={i === 0 ? "taller-duracion" : undefined}
                              type="number"
                              min={DURACION_MIN / 60}
                              max={DURACION_MAX / 60}
                              step="0.25"
                              inputMode="decimal"
                              className={input + " w-full min-w-0 sm:max-w-[5.5rem]"}
                              value={
                                i === 0
                                  ? form.duracionHoras
                                  : form.duracionesSesiones?.[i] === undefined
                                  ? form.duracionHoras
                                  : form.duracionesSesiones[i]
                              }
                              onChange={(e) =>
                                i === 0 ? cambiar("duracionHoras", e.target.value) : cambiarDuracionSesion(i, e.target.value)
                              }
                              aria-label={filasSesiones > 1 ? `Duración de la sesión ${i + 1} en horas` : "Duración del taller en horas"}
                            />
                            <span className="text-xs text-tinta-suave">h</span>
                            </div>
                          </div>
                          {tornoEnTabla && (
                            <label className="order-2 flex items-center justify-self-end gap-2 text-sm sm:order-none sm:justify-self-start">
                              <input
                                type="checkbox"
                                checked={form.tornoPorSesion?.[i] !== false}
                                onChange={(e) => cambiarTornoSesion(i, e.target.checked)}
                              />
                              Usa el torno
                            </label>
                          )}
                          {filasSesiones < 2 ? null : i < filasSesiones - 1 ? (
                            <div className="order-4 sm:order-none">
                            <span className="mb-1 block text-xs text-tinta-suave sm:hidden">Hasta la siguiente</span>
                            <div className="flex items-center gap-2">
                              <input
                                id={`taller-dias-sesiones-${i}`}
                                type="number"
                                min="1"
                                max="365"
                                className={input + " w-full min-w-0 sm:max-w-[5.5rem]"}
                                value={form.diasEntreSesiones?.[i] ?? "28"}
                                onChange={(e) =>
                                  setForm((prev) => {
                                    const dias = Array.from(
                                      { length: Math.round(Number(prev.sesiones)) - 1 },
                                      (_, j) => prev.diasEntreSesiones?.[j] ?? "28"
                                    );
                                    dias[i] = e.target.value;
                                    return { ...prev, diasEntreSesiones: dias };
                                  })
                                }
                                aria-label={`Días mínimos entre la sesión ${i + 1} y la ${i + 2}`}
                              />
                              <span className="text-xs text-tinta-suave">días</span>
                            </div>
                            </div>
                          ) : (
                            <span className="order-4 self-end pb-2.5 text-xs text-tinta-suave sm:order-none sm:self-center sm:pb-0">
                              Última sesión
                            </span>
                          )}
                        </div>
                      ))}
                      <p className="text-xs text-tinta-suave">
                        En el horario solo se pone la hora de inicio: la de fin sale de la duración de cada sesión
                        (con 3 horas, el turno de las 11:30 acaba a las 14:30). Usa 2,5 para dos horas y media.
                      </p>
                      {avisosDuracion}
                      {filasSesiones > 1 && (
                      <p className="text-xs text-tinta-suave">
                        Cada sesión tiene que caer al menos esos días después de la anterior. Por defecto 28
                        (4 semanas). Antes de reservar la siguiente sesión, la persona tendrá que hablar con el
                        taller para confirmar que todo está listo.
                      </p>
                      )}
                      {filasSesiones < 2 ? null : conTornoSesiones ? (
                        <p className="text-xs text-tinta-suave">
                          Si el cliente elige torno, las sesiones sin marcar no ocupan torno: no cuentan en el
                          límite de plazas de torno del turno. El precio no cambia. Las reservas ya hechas
                          conservan el reparto con el que se reservaron.
                          {Array.from({ length: numSesiones }, (_, j) => form.tornoPorSesion?.[j] !== false).some(Boolean)
                            ? ""
                            : " Ahora ninguna sesión usa el torno."}
                        </p>
                      ) : (
                        <p className="text-xs text-tinta-suave">
                          Para elegir en qué sesiones se usa el torno, activa el método torno en la pestaña{" "}
                          <button type="button" className="font-semibold text-terracota underline" onClick={() => setPestana("precios")}>
                            {"«Precio y plazas»"}
                          </button>
                          .
                        </p>
                      )}
                  </div>
                </>
              )}
            </section>
          )}

          {!esFijo && (
            <section className={seccion + ocultaSi("horario")}>

              {/* Un taller normal tiene la duración en «Sesiones»; aquí solo se recuerda */}
              {duracionEnSesiones ? (
                <p className="rounded-xl border border-linea bg-crema p-3 text-sm text-tinta-suave">
                  {filasSesiones > 1 ? "En la sesión 1, cada turno dura " : "Cada turno dura "}
                  <strong className="text-tinta">{textoDuracion(duracionMin) || "—"}</strong>: la hora de fin sale de la
                  duración{filasSesiones > 1 ? " de cada sesión" : ""}, que se cambia en la pestaña{" "}
                  <button type="button" className="font-semibold text-terracota underline" onClick={() => setPestana("sesiones")}>
                    Sesiones
                  </button>
                  .
                </p>
              ) : (
                bloqueDuracion
              )}

              {form.monografico && !esBono && (
                <>
                  <h2 className="text-lg font-semibold text-tinta">Ediciones</h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="taller-sesiones-curso" className={label}>Sesiones del curso</label>
                      <input
                        id="taller-sesiones-curso"
                        type="number"
                        min="1"
                        max="30"
                        className={input}
                        value={form.sesionesCurso}
                        onChange={(e) => cambiarDiasCurso(e.target.value)}
                      />
                    </div>
                    <p className="text-xs text-tinta-suave sm:pt-7">
                      Marca «Torno» en las sesiones que lo usen: esas cuentan en el límite de
                      plazas de torno.
                    </p>
                  </div>

                  <EditorEdiciones
                    ediciones={form.ediciones}
                    sesionesCurso={form.sesionesCurso}
                    duracionDefecto={duracionMin || DURACION_POR_DEFECTO_MIN}
                    onChange={(ediciones) => cambiar("ediciones", ediciones)}
                  />
                </>
              )}

              {!(form.monografico && !esBono) && (
                <>
              <h2 className="text-lg font-semibold text-tinta">Horario semanal</h2>
              {/* Lo básico a la vista; cómo funcionan «Mín.» y las fechas del panel, al desplegar */}
              <p className="text-sm text-tinta-suave">
                Pon la hora de inicio de cada turno (la de fin sale de la duración). Un día sin turnos es un día sin
                taller.
              </p>
              <details className="group rounded-xl border border-linea bg-crema px-3 py-2 text-sm text-tinta-suave">
                <summary className="cursor-pointer select-none font-semibold text-tinta marker:text-terracota">
                  ¿Qué es «Mín.»?
                </summary>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  <li>
                    Un turno marcado «Mín.» solo se abre cuando una reserva llega al mínimo de personas del taller (
                    {form.minPersonasGrupo || 5}). Hasta entonces sale en azul.
                  </li>
                  <li>Los turnos sin marcar se reservan con cualquier número de personas.</li>
                  <li>Las fechas bloqueadas y habilitadas desde el panel también se aplican.</li>
                </ul>
              </details>

              {/* Un bono no abre turnos; un monográfico no tiene horario semanal */}
              {!esBono && (
                <div className="sm:w-1/2">
                  <label htmlFor="taller-min-grupo" className={label}>
                    Mínimo de personas para habilitar un día
                  </label>
                  <input
                    id="taller-min-grupo"
                    type="number"
                    min="2"
                    max="45"
                    placeholder="5"
                    className={input}
                    value={form.minPersonasGrupo}
                    onChange={(e) => cambiar("minPersonasGrupo", e.target.value)}
                  />
                </div>
              )}

              <label className="flex items-start gap-3 rounded-xl border border-linea bg-crema p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="-mt-0.5 sm:mt-0"
                    checked={form.horariosPorDefecto}
                    onChange={(e) => cambiarHorariosPorDefecto(e.target.checked)}
                  />
                  <span className="text-sm">
                    <strong>Usar los horarios por defecto</strong>
                    <span className="block text-xs text-tinta-suave mt-0.5">
                      Los de «Espacio». Al marcarla se ponen esos horarios, y «Aplicar a todos los talleres» los
                      actualiza en este taller. Desmárcala para personalizarlos: este taller ya no cambia con ese botón.
                    </span>
                  </span>
                </label>

              <fieldset
                disabled={form.horariosPorDefecto}
                className="space-y-3 border-0 p-0 m-0 min-w-0 disabled:opacity-60"
              >
                {DIAS.map(([dia, nombreDia]) => (
                  <div
                    key={dia}
                    className="grid grid-cols-1 sm:grid-cols-[88px_1fr] items-start gap-1.5 sm:gap-3 py-2 border-b border-arena last:border-0"
                  >
                    <label htmlFor={`horario-${dia}`} className="text-sm font-semibold pt-1">
                      {nombreDia}
                    </label>
                    <div className="space-y-1">
                      <EditorTurnos
                        id={`horario-${dia}`}
                        value={form.horarios[dia]}
                        onChange={(valor) => cambiarHorario(dia, valor)}
                        minimo={form.horariosMinimo?.[dia] || ""}
                        onMinimoChange={(valor) => cambiarHorarioMinimo(dia, valor)}
                        duracion={duracionMin || DURACION_POR_DEFECTO_MIN}
                      />
                      {leerTurnos(form.horarios[dia]).length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              horarios: Object.fromEntries(
                                DIAS.map(([d]) => [d, prev.horarios[dia]])
                              ),
                              horariosMinimo: Object.fromEntries(
                                DIAS.map(([d]) => [d, prev.horariosMinimo?.[dia] || ""])
                              ),
                            }))
                          }
                          className="text-xs text-terracota underline"
                        >
                          Copiar este horario a todos los días
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </fieldset>

                </>
              )}

              {turnosInvalidos.length > 0 && (
                <p className="text-sm text-red-600">
                  Hora no válida: {turnosInvalidos.join(", ")} (usa 17:30; con {textoDuracion(duracionMin || DURACION_POR_DEFECTO_MIN)} la clase debe acabar antes de medianoche)
                </p>
              )}
            </section>
          )}

          <section className={seccion + ocultaSi("fotos")}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-lg font-semibold text-tinta">Fotos</h2>
              <span className="text-xs text-tinta-suave">
                {imagenes.length}/{MAX_IMAGENES}
              </span>
            </div>
            <p className="text-sm text-tinta-suave">
              La primera foto es la principal: sale en la portada y en los
              listados. Arrastra las fotos para cambiar el orden (o usa las flechas).
              Se reducen automáticamente para que carguen rápido.
            </p>

            {imagenes.length === 0 && (
              <div className="flex items-center gap-3 text-sm text-tinta-suave">
                <img
                  src={imagenPorDefecto(idEditar || form.id)}
                  alt=""
                  className="w-20 h-16 object-cover rounded-lg border border-linea"
                />
                {esFijo
                  ? "Sin fotos subidas: se usa la foto actual de su página."
                  : "Sin fotos todavía: se mostrará el logo."}
              </div>
            )}

            {imagenes.length > 0 && (
              <ul
                className="grid grid-cols-2 sm:grid-cols-4 gap-3"
                onDragOver={(e) => {
                  if (fotoArrastrada) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  soltarFoto();
                }}
              >
                {imagenesMostradas.map((img, indice) => (
                  <li
                    key={img.key}
                    ref={(el) => {
                      elementosFotos.current[img.key] = el;
                    }}
                    draggable
                    onDragStart={(e) => {
                      setFotoArrastrada(img.key);
                      e.dataTransfer.effectAllowed = "move";
                      // Firefox no arranca el arrastre sin datos
                      e.dataTransfer.setData("text/plain", img.key);
                    }}
                    onDragOver={(e) => {
                      if (!fotoArrastrada) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      colocarFotoSobre(img.key);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      soltarFoto();
                    }}
                    onDragEnd={terminarArrastreFotos}
                    className={`rounded-xl border overflow-hidden cursor-grab active:cursor-grabbing ${
                      fotoArrastrada === img.key
                        ? "border-dashed border-terracota bg-[#f3e3d9] opacity-50"
                        : "border-linea bg-crema"
                    }`}
                  >
                    <div className="relative aspect-[4/3] bg-arena">
                      <img src={img.src} alt={`Foto ${indice + 1}`} draggable={false} className="w-full h-full object-cover select-none" />
                      {indice === 0 && (
                        <span className="absolute left-1 top-1 rounded-full bg-terracota px-2 py-0.5 text-[11px] font-bold text-white">
                          Principal
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between px-1.5 py-1 text-sm">
                      <div className="flex">
                        <button
                          type="button"
                          onClick={() => moverImagen(indice, indice - 1)}
                          disabled={indice === 0}
                          className="px-2 py-1 disabled:opacity-30"
                          aria-label="Mover a la izquierda"
                        >
                          ◀
                        </button>
                        <button
                          type="button"
                          onClick={() => moverImagen(indice, indice + 1)}
                          disabled={indice === imagenes.length - 1}
                          className="px-2 py-1 disabled:opacity-30"
                          aria-label="Mover a la derecha"
                        >
                          ▶
                        </button>
                      </div>
                      <span className="text-[11px] text-tinta-suave">{pesoDataUrlKb(img.src)} KB</span>
                      <button
                        type="button"
                        onClick={() => quitarImagen(indice)}
                        className="px-2 py-1 text-red-600"
                        aria-label="Quitar foto"
                      ><Icono nombre="cerrar" /></button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <label
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-linea bg-crema text-sm font-semibold cursor-pointer ${
                imagenes.length >= MAX_IMAGENES || procesandoImagenes ? "opacity-50 pointer-events-none" : ""
              }`}
            >
              {procesandoImagenes ? "Procesando fotos..." : <><Icono nombre="camara" className="mr-1" />Añadir fotos</>}
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={handleSubirImagenes}
                disabled={imagenes.length >= MAX_IMAGENES || procesandoImagenes}
              />
            </label>
          </section>

          <section className={seccion + ocultaSi("visibilidad")}>
            <h2 className="text-lg font-semibold text-tinta">Visibilidad</h2>

            {!esFijo && (
              <div>
                <label htmlFor="taller-estado" className={label}>Estado</label>
                <select
                  id="taller-estado"
                  className={input}
                  value={form.estado}
                  onChange={(e) => cambiar("estado", e.target.value)}
                >
                  <option value="activa">Activo: se puede ver y reservar</option>
                  <option value="oculta">Oculto: no aparece en la app</option>
                </select>
              </div>
            )}

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.enPortada}
                onChange={(e) => cambiar("enPortada", e.target.checked)}
              />
              Mostrar en la portada
            </label>

            {!esFijo && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.regalable}
                  onChange={(e) => cambiar("regalable", e.target.checked)}
                />
                Se puede regalar con tarjeta regalo
              </label>
            )}

            {!esFijo && (
              <div>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={esBono || form.requiereCuenta}
                    disabled={esBono}
                    onChange={(e) => cambiar("requiereCuenta", e.target.checked)}
                  />
                  Hace falta cuenta para comprarlo
                </label>
                <p className="text-xs text-tinta-suave ml-6 mt-1">
                  {esBono
                    ? "Los bonos siempre piden cuenta: las clases se reservan desde el perfil."
                    : "Sin marcar, se puede reservar sin registrarse. Márcalo si la reserva se gestiona desde el perfil."}
                </p>
              </div>
            )}

            <div className="sm:w-1/2">
              <label htmlFor="taller-orden" className={label}>Orden en la portada</label>
              <input
                id="taller-orden"
                type="number"
                className={input}
                value={form.orden}
                onChange={(e) => cambiar("orden", e.target.value)}
                placeholder="Menor = antes"
              />
            </div>

            {esFijo && (
              <p className="text-sm text-tinta-suave">
                Precios, plazas y horarios de este taller:{" "}
                <Link to={`/admin-detalle-clase?clase=${idEditar}`} className="text-blue-700 underline">
                  ficha de la clase
                </Link>
                .
              </p>
            )}
          </section>

          {error && (
            <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3">
              {error}
            </p>
          )}
          {mensaje && (
            <p className="bg-green-50 border border-green-200 text-green-700 text-sm rounded-xl px-4 py-3">
              {mensaje}
            </p>
          )}

          <button
            type="submit"
            disabled={guardando || procesandoImagenes}
            className="sticky bottom-3 z-10 w-full px-6 py-3 rounded-full text-white font-semibold bg-terracota hover:bg-terracota-oscuro shadow-lg disabled:opacity-50"
          >
            {guardando ? "Guardando..." : esNuevo ? "Crear taller" : "Guardar cambios"}
          </button>
        </form>

        {!esNuevo && !esFijo && (
          <section className={"mt-8 rounded-2xl border border-red-200 bg-white p-5 shadow-sm space-y-3" + ocultaSi("visibilidad")}>
            <h2 className="text-lg font-semibold text-red-800">Borrar taller</h2>
            <p className="text-sm text-tinta leading-relaxed">
              Elimina la ficha, las fotos y las notas internas del taller. Solo se
              puede si no tiene reservas confirmadas de hoy en adelante, tarjetas
              regalo sin canjear ni bonos activos de clientes. Las reservas
              pasadas se conservan y siguen apareciendo en «Ver reservas».
            </p>

            {errorBorrado && (
              <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3">
                {errorBorrado}
              </p>
            )}

            <button
              type="button"
              onClick={handleBorrar}
              disabled={borrando || guardando}
              className="px-5 py-2.5 rounded-full border border-red-300 bg-white text-red-700 font-semibold hover:bg-red-50 disabled:opacity-50"
            >
              {borrando ? "Comprobando..." : "Borrar taller"}
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
