// src/utils/fichaTaller.js
// Conversión entre la ficha de un taller en Firebase (clases/{id}) y el
// formulario del panel admin. Son funciones puras, sin acceso a la base de datos.
import { edicionesDeClase } from "./monografico";
import { diasEntreSesionesDe, duracionesSesionesDe, tornoPorSesionDe } from "./sesionesTaller";
import { categoriasDe } from "../categoriasDeSiempre";
import {
  DURACION_POR_DEFECTO_MIN,
  duracionDeFicha,
  horasDesdeMinutos,
  iniciosDeTexto,
  leerTurnos,
  minutosDesdeHoras,
  normalizarTurno,
  textoDuracion,
  turnosDesdeInicios,
} from "./duracionTurno";
import {
  GRUPOS_TALLER,
  METODOS_TALLER,
  exigeCuenta,
  metodosDelTaller,
  suplementosDelTaller,
  variantesDelTaller,
} from "../catalogoTalleres";

export const DIAS = [
  ["lunes", "Lunes"],
  ["martes", "Martes"],
  ["miercoles", "Miércoles"],
  ["jueves", "Jueves"],
  ["viernes", "Viernes"],
  ["sabado", "Sábado"],
  ["domingo", "Domingo"],
];

export const GRUPO_BONOS = "cursos_bonos";

export const FORMULARIO_VACIO = {
  nombre: "",
  id: "",
  tipoProducto: "taller",
  grupos: ["crear_piezas"],
  descripcionCorta: "",
  descripcionLarga: "",
  notaImportante: "",
  mostrarAvisos: true,
  secciones: [],
  sesiones: "1",
  diasEntreSesiones: [], // días mínimos entre sesiones: [entre la 1 y la 2, entre la 2 y la 3…]
  tornoPorSesion: [], // con el método torno, qué sesiones lo usan: [true, false…]
  duracionesSesiones: [], // horas de cada sesión ("3", "2.5"…); la 1 es `duracionHoras`
  modalidad: "metodos",
  metodos: { torno: true, "modelado a mano": true, "decoración con esmaltes": false },
  precios: { torno: "", modelado: "", decoracion: "" },
  varianteEtiqueta: "Tipo de pieza",
  variantes: [],
  // Más «Qué se elige» con un extra por opción (cualquier forma de precio, no en bonos):
  // [{ id, etiqueta, opciones: [{ id, nombre, extra }] }]; una sola opción = casilla
  suplementos: [],
  extrasMetodo: { torno: "", modelado: "" },
  precioUnico: "",
  maxTotales: "10",
  maxTorno: "6",
  minPersonasGrupo: "5",
  bono: {
    numeroClases: "4",
    diasCaducidad: "31",
    modalidad: "",
    distribucionClases: "",
    incluyeDecoracion: false,
    extraCambioTorno: "",
    // Con torno, sin torno o con y sin torno («mixto»: la tabla dice qué clases lo usan)
    tipoTorno: "sinTorno",
    tornoPorClase: [],
  },
  // Duración de cada sesión en horas (3 por defecto). El horario solo lleva la hora de
  // inicio: la de fin sale de esta duración al guardar (`utils/duracionTurno.js`)
  duracionHoras: horasDesdeMinutos(DURACION_POR_DEFECTO_MIN),
  horarios: Object.fromEntries(DIAS.map(([dia]) => [dia, ""])),
  // Turnos de cada día que piden el mínimo de personas para abrirse (subconjunto del horario)
  horariosMinimo: Object.fromEntries(DIAS.map(([dia]) => [dia, ""])),
  // Usa los horarios por defecto de «Espacio»: «Aplicar a todos los talleres» solo cambia
  // los talleres que lo tienen marcado
  horariosPorDefecto: true,
  estado: "activa",
  enPortada: true,
  regalable: true,
  requiereCuenta: false,
  orden: "",
  // Monográfico: solo en fechas concretas, agrupadas en ediciones
  monografico: false,
  sesionesCurso: "1",
  ediciones: [],
};

// "Taller de Esmaltes" → "tallerdeesmaltes" (mismo estilo que los ids actuales)
export const generarId = (texto = "") =>
  texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 40);

// Acepta "17:30 - 20:30" y "17:30 a 20:30" (vive en `duracionTurno.js`, sin SDK)
export { leerTurnos, normalizarTurno };
export const TURNO_VALIDO = /^\d{1,2}:\d{2}-\d{1,2}:\d{2}$/;

// Los turnos «a consultar» (sin hora) se admiten tal cual
export const turnoInvalido = (turno) =>
  !TURNO_VALIDO.test(turno) && !/consultar/i.test(turno);

export const numeroPositivo = (valor) => {
  const n = Number(String(valor ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export const lineas = (texto = "") =>
  String(texto)
    .split("\n")
    .map((linea) => linea.replace(/^[•\-*]\s*/, "").trim())
    .filter(Boolean);


// Secciones guardadas → formulario. Las fichas anteriores a las secciones
// llevaban «incluye» y «duracion» sueltos: se convierten en secciones.
export function seccionesDesdeClase(clase = {}) {
  if (Array.isArray(clase.secciones)) {
    return clase.secciones.map((s) => ({
      titulo: s.titulo || "",
      texto: s.texto || "",
      items: Array.isArray(s.items) ? s.items.join("\n") : "",
      destacada: !!s.destacada,
    }));
  }

  const secciones = [];
  if (Array.isArray(clase.incluye) && clase.incluye.length) {
    secciones.push({
      titulo: "Qué incluye",
      texto: "",
      items: clase.incluye.join("\n"),
      destacada: false,
    });
  }
  // Con `duracionMinutos`, `duracion` es el texto que genera el formulario, no una sección
  if (!clase.duracionMinutos && typeof clase.duracion === "string" && clase.duracion.trim()) {
    secciones.push({ titulo: "Duración", texto: clase.duracion, items: "", destacada: false });
  }
  return secciones;
}

export function formularioDesdeClase(id, clase = {}) {
  const precios = clase.precios || {};
  const esBono = clase.tipoProducto === "bono";
  const variantes = variantesDelTaller(clase);
  const metodosActivos = metodosDelTaller(clase).map((m) => m.id);
  const horarios = clase.horarios || {};
  const duracionMin = duracionDeFicha(clase);

  const modalidad = esBono
    ? "unico"
    : variantes.length
    ? "variante"
    : metodosActivos.length
    ? "metodos"
    : "unico";

  const metodosMarcados = Object.fromEntries(
    METODOS_TALLER.map((m) => [m.id, metodosActivos.includes(m.id)])
  );

  return {
    ...FORMULARIO_VACIO,
    nombre: clase.nombre || clase["nombre "] || "",
    id,
    tipoProducto: esBono ? "bono" : "taller",
    grupos: categoriasDe({ grupo: clase.grupo || "otros", grupos: clase.grupos }),
    descripcionCorta: clase.descripcionCorta || "",
    descripcionLarga: clase.descripcionLarga || "",
    notaImportante: clase.notaImportante || "",
    mostrarAvisos: clase.mostrarAvisos !== false,
    secciones: seccionesDesdeClase(clase),
    duracionHoras: horasDesdeMinutos(duracionMin),
    sesiones: String(clase.sesiones || 1),
    diasEntreSesiones: diasEntreSesionesDe(clase).map(String),
    tornoPorSesion: tornoPorSesionDe(clase, Math.max(Math.round(Number(clase.sesiones)) || 1, 1)),
    // Una por sesión (la primera es `duracionHoras`)
    duracionesSesiones: duracionesSesionesDe(clase, Math.max(Math.round(Number(clase.sesiones)) || 1, 1)).map(
      (minutos, i) => (i > 0 ? horasDesdeMinutos(minutos) : "")
    ),
    modalidad,
    metodos: metodosMarcados,
    precios: {
      torno: precios.torno ? String(precios.torno) : "",
      modelado: precios.modelado ? String(precios.modelado) : "",
      decoracion: precios.decoracion ? String(precios.decoracion) : "",
    },
    varianteEtiqueta: clase.variante?.etiqueta || "Tipo de pieza",
    variantes: variantes.map((v) => ({ id: v.id, nombre: v.nombre, precio: String(v.precio || "") })),
    suplementos: suplementosDelTaller(clase).map((s) => ({
      id: s.id,
      etiqueta: s.etiqueta,
      // Uno de una sola opción se carga como «obligatoria» para que, si se le añaden más,
      // empiece como hasta ahora (al guardarlo con una sola sigue siendo una casilla)
      eleccion: s.opciones.length > 1 ? s.eleccion : "obligatoria",
      opciones: s.opciones.map((o) => ({ id: o.id, nombre: o.nombre, extra: o.extra ? String(o.extra) : "" })),
    })),
    extrasMetodo: {
      torno: clase.extrasMetodo?.torno ? String(clase.extrasMetodo.torno) : "",
      modelado: clase.extrasMetodo?.modelado ? String(clase.extrasMetodo.modelado) : "",
    },
    precioUnico: clase.precio ? String(clase.precio) : "",
    maxTotales: String(clase.plazas?.maxTotales || ""),
    maxTorno: String(clase.plazas?.maxTorno || ""),
    minPersonasGrupo: String(clase.minPersonasGrupo || 5),
    bono: {
      numeroClases: String(clase.numeroClases ?? clase.NumeroClases ?? "4"),
      diasCaducidad: String(clase.diasCaducidad ?? 31),
      modalidad: clase.modalidad || "",
      distribucionClases: clase.distribucionClases || "",
      incluyeDecoracion: !!clase.incluyeDecoracion,
      extraCambioTorno: clase.permiteCambioTorno
        ? String(clase.extraCambioTorno ?? clase.ExtraCambioTorno ?? "")
        : "",
      tipoTorno: tipoTornoDeFicha(clase),
      tornoPorClase: Array.isArray(clase.tornoPorClase) ? clase.tornoPorClase.map((v) => v === true) : [],
    },
    // En el formulario el horario solo lleva las horas de inicio («11:30, 17:30»)
    horarios: Object.fromEntries(
      DIAS.map(([dia]) => [
        dia,
        iniciosDeTexto(Array.isArray(horarios[dia]) ? horarios[dia].join(", ") : String(horarios[dia] || "")),
      ])
    ),
    // Los talleres anteriores a esta casilla cuentan como marcados
    horariosPorDefecto: clase.horariosPorDefecto !== false,
    horariosMinimo: Object.fromEntries(
      DIAS.map(([dia]) => {
        const valor = clase.horariosMinimo?.[dia];
        return [dia, iniciosDeTexto(Array.isArray(valor) ? valor.join(", ") : String(valor || ""))];
      })
    ),
    estado: clase.estado || (clase.activa === false ? "oculta" : "activa"),
    enPortada: clase.enPortada !== false,
    regalable: clase.regalable !== false,
    requiereCuenta: exigeCuenta(clase),
    orden: clase.orden != null ? String(clase.orden) : "",
    monografico: clase.monografico === true,
    sesionesCurso: String(clase.sesionesCurso || 1),
    ediciones: edicionesDeClase(clase).map((edicion) => ({
      id: edicion.id,
      fechas: edicion.fechas.map((f) => ({ fecha: f.fecha, turno: f.turno, torno: !!f.torno })),
    })),
  };
}


// Horario semanal escrito en el formulario (horas de inicio por día) → lo que se guarda en
// la ficha: `horarios` y `horariosMinimo` por día con su hora de fin (inicio + `duracionMin`),
// y `turnos` (todos los del horario, que leen las pantallas de siempre). Solo valen como
// «mínimo» los turnos del día que tienen horas.
export function horariosDesdeTexto(horariosTexto = {}, minimoTexto = {}, duracionMin = DURACION_POR_DEFECTO_MIN) {
  const horarios = {};
  const horariosMinimo = {};
  DIAS.forEach(([dia]) => {
    const turnos = turnosDesdeInicios(horariosTexto[dia], duracionMin);
    if (turnos.length) horarios[dia] = turnos;
    const marcados = turnosDesdeInicios(minimoTexto?.[dia], duracionMin).filter(
      (t) => TURNO_VALIDO.test(t) && turnos.includes(t)
    );
    if (marcados.length) horariosMinimo[dia] = marcados;
  });
  const turnos = [...new Set(Object.values(horarios).flat())].sort();
  return { horarios, horariosMinimo, turnos };
}

// Id que no se repite dentro de una lista (los nombres pueden dar el mismo)
function idSinRepetir(base, usados) {
  let id = base || "opcion";
  for (let n = 2; usados.has(id); n += 1) id = `${base || "opcion"}${n}`;
  usados.add(id);
  return id;
}

// Los suplementos del formulario tal como se guardan en la ficha. Se quitan las
// opciones sin nombre y los suplementos que se quedan sin ninguna
export function suplementosDesdeFormulario(lista = []) {
  const idsSuplementos = new Set();
  const resultado = (Array.isArray(lista) ? lista : [])
    .map((s) => {
      const idsOpciones = new Set();
      const opciones = (s.opciones || [])
        .filter((o) => String(o.nombre || "").trim())
        .map((o) => ({
          id: idSinRepetir(o.id || generarId(o.nombre), idsOpciones),
          nombre: o.nombre.trim(),
          extra: numeroPositivo(o.extra),
        }));
      return { s, opciones };
    })
    .filter(({ opciones }) => opciones.length)
    .map(({ s, opciones }) => ({
      id: idSinRepetir(s.id || generarId(s.etiqueta) || "suplemento", idsSuplementos),
      // Sin título: una casilla se queda sin él; un selector lleva «Suplemento»
      etiqueta: String(s.etiqueta || "").trim() || (opciones.length === 1 ? "" : "Suplemento"),
      // Cómo se elige (solo con varias opciones; una sola es siempre una casilla)
      eleccion:
        opciones.length > 1 && ["obligatoria", "opcional", "varias"].includes(s.eleccion)
          ? s.eleccion
          : opciones.length > 1
          ? "obligatoria"
          : "varias",
      opciones,
    }));
  return resultado.length ? resultado : null;
}

// ¿Se puede elegir el torno en este taller? (método torno marcado, con o sin variantes)
export const formularioConTorno = (form) =>
  form.tipoProducto !== "bono" &&
  (form.modalidad === "metodos" || form.modalidad === "variante") &&
  !!form.metodos?.torno;

// `tornoPorSesion` que se guarda en la ficha: null si no aplica o si todas usan el torno
export function tornoPorSesionDeFormulario(form) {
  const sesiones = Math.round(numeroPositivo(form.sesiones));
  if (form.monografico || !formularioConTorno(form) || !(sesiones > 1 && sesiones <= 30)) return null;
  const plan = Array.from({ length: sesiones }, (_, i) => form.tornoPorSesion?.[i] !== false);
  return plan.every(Boolean) ? null : plan;
}

// `duracionesSesiones` que se guarda en la ficha (minutos; la primera, la del taller): null si
// no aplica o si todas duran lo mismo. Una casilla vacía o no válida dura como la primera.
export function duracionesSesionesDeFormulario(form, duracionMinutos) {
  const sesiones = Math.round(numeroPositivo(form.sesiones));
  if (form.monografico || form.tipoProducto === "bono" || !(sesiones > 1 && sesiones <= 30)) return null;
  const lista = Array.from({ length: sesiones }, (_, i) =>
    i === 0 ? duracionMinutos : minutosDesdeHoras(form.duracionesSesiones?.[i]) || duracionMinutos
  );
  return lista.every((m) => m === duracionMinutos) ? null : lista;
}

// Clases del bono con torno, sin torno o de los dos tipos («mixto», con la tabla «Clases con
// torno»). Las fichas anteriores sin tabla salen de su modalidad (contiene «torno» o no).
export const modalidadEsTorno = (modalidad) => /torno/i.test(String(modalidad || ""));

export function tipoTornoDeFicha(clase) {
  const plan = Array.isArray(clase?.tornoPorClase) ? clase.tornoPorClase : [];
  if (plan.length) {
    if (plan.every((v) => v === true)) return "torno";
    if (plan.every((v) => v !== true)) return "sinTorno";
    return "mixto";
  }
  return modalidadEsTorno(clase?.modalidad) ? "torno" : "sinTorno";
}

export function tornoDeClaseFormulario(form, indice) {
  const tipo = form.bono?.tipoTorno;
  if (tipo === "torno") return true;
  if (tipo === "sinTorno") return false;
  const valor = form.bono?.tornoPorClase?.[indice];
  return typeof valor === "boolean" ? valor : true;
}

// Lo que se guarda en `tornoPorClase`: una casilla por clase (todas iguales si no es mixto)
export function tornoPorClaseDeFormulario(form) {
  const n = Math.round(numeroPositivo(form.bono?.numeroClases));
  if (!(n >= 1 && n <= 60)) return null;
  return Array.from({ length: n }, (_, i) => tornoDeClaseFormulario(form, i));
}

// Texto de la modalidad que ve el cliente: sale del tipo
export function modalidadDeFormulario(form) {
  const tipo = form.bono?.tipoTorno;
  if (tipo === "torno") return "torno";
  if (tipo === "sinTorno") return "sin torno";
  return "con y sin torno";
}

export function construirFicha(form, original = {}, categorias = GRUPOS_TALLER) {
  const esBono = form.tipoProducto === "bono";
  const duracionMinutos = minutosDesdeHoras(form.duracionHoras) || DURACION_POR_DEFECTO_MIN;
  const { horarios, horariosMinimo, turnos } = horariosDesdeTexto(
    form.horarios,
    form.horariosMinimo,
    duracionMinutos
  );

  const conMetodos = !esBono && form.modalidad === "metodos";
  const conVariantes = !esBono && form.modalidad === "variante";
  // Con precio por tipo o tamaño solo se ofrecen torno y a mano (pueden ir los dos, uno o
  // ninguno: sin ninguno, `metodos: []` y el cliente solo elige el tipo)
  const metodosElegidos = (conVariantes ? METODOS_TALLER.slice(0, 2) : METODOS_TALLER).filter(
    (m) => form.metodos[m.id]
  );

  let precios = null;
  if (conMetodos) {
    precios = Object.fromEntries(
      metodosElegidos.map((m) => [m.clavePrecio, numeroPositivo(form.precios[m.clavePrecio])])
    );
  } else if (conVariantes) {
    precios = Object.fromEntries(
      form.variantes.map((v) => [v.id || generarId(v.nombre), numeroPositivo(v.precio)])
    );
  }

  const precio = numeroPositivo(form.precioUnico);
  const precioDesde = precios ? Math.min(...Object.values(precios)) : precio;
  // Los bonos están siempre en la suya (su principal) y pueden estar además en otras. En un
  // taller la principal se conserva mientras siga marcada; si no, la primera marcada según
  // el orden de las categorías. La de bonos es solo para bonos
  const posicion = (id) => {
    const i = categorias.findIndex((g) => g.id === id);
    return i === -1 ? categorias.length : i;
  };
  const marcadas = form.grupos
    .filter((id) => id !== GRUPO_BONOS)
    .sort((a, b) => posicion(a) - posicion(b));
  if (esBono) marcadas.unshift(GRUPO_BONOS);
  const principal = esBono
    ? GRUPO_BONOS
    : marcadas.includes(original.grupo) ? original.grupo : marcadas[0];
  const grupos = [principal, ...marcadas.filter((id) => id !== principal)];
  const grupo = categorias.find((g) => g.id === principal);
  // El cambio de una clase a torno ya no se vende (el reparto lo dice «Clases con torno»):
  // al guardar un bono que lo tenía, se desactiva
  const extraTorno = 0;

  return {
    nombre: form.nombre.trim(),
    dinamica: true,
    tipoProducto: esBono ? "bono" : "taller",
    grupo: principal,
    grupos,
    categoria: grupo?.titulo || "",
    slug: original.slug || form.id,
    descripcionCorta: form.descripcionCorta.trim(),
    descripcionLarga: form.descripcionLarga.trim(),
    notaImportante: form.notaImportante.trim(),
    mostrarAvisos: !!form.mostrarAvisos,
    secciones: form.secciones
      .map((s) => ({
        titulo: s.titulo.trim(),
        texto: s.texto.trim(),
        items: lineas(s.items),
        destacada: !!s.destacada,
      }))
      .filter((s) => s.titulo || s.texto || s.items.length),
    precios,
    // Con precios por método u opción, el «precio» suelto no se toca
    ...(precios ? {} : { precio }),
    precioDesde,
    metodos: conMetodos || conVariantes ? metodosElegidos.map((m) => m.id) : null,
    variante: conVariantes
      ? {
          etiqueta: form.varianteEtiqueta.trim() || "Opción",
          campo: original.variante?.campo || "tipoPieza",
          campoNombre: original.variante?.campoNombre || "nombreTipoPieza",
          opciones: form.variantes.map((v) => ({
            id: v.id || generarId(v.nombre),
            nombre: v.nombre.trim(),
          })),
        }
      : null,
    // Suplementos (con cualquier forma de precio; no en bonos ni monográficos): su extra
    // se suma al precio por persona
    suplementos: !esBono && !form.monografico ? suplementosDesdeFormulario(form.suplementos) : null,
    // Extra por método (solo con precio por tipo o tamaño): se suma al precio de la opción
    extrasMetodo: conVariantes
      ? Object.fromEntries(
          METODOS_TALLER.filter((m) => form.metodos[m.id] && numeroPositivo(form.extrasMetodo?.[m.clavePrecio]) > 0).map(
            (m) => [m.clavePrecio, numeroPositivo(form.extrasMetodo[m.clavePrecio])]
          )
        )
      : null,
    duracionMinutos,
    // Texto de la duración para las pantallas («3 horas»); los bonos usan `duracionClase`
    ...(esBono ? {} : { duracion: textoDuracion(duracionMinutos) }),
    horarios,
    horariosMinimo,
    horariosPorDefecto: !!form.horariosPorDefecto,
    turnos,
    estado: form.estado,
    activa: form.estado === "activa",
    enPortada: !!form.enPortada,
    regalable: !!form.regalable,
    requiereCuenta: esBono || !!form.requiereCuenta,
    orden: form.orden === "" ? 999 : Number(form.orden),
    ...(!esBono && form.monografico
      ? {
          monografico: true,
          sesionesCurso: Math.max(1, Math.round(numeroPositivo(form.sesionesCurso) || 1)),
          ediciones: form.ediciones
            .map((edicion, indice) => ({
              id: edicion.id || `ed${indice + 1}`,
              fechas: edicion.fechas
                .filter((f) => f.fecha)
                .map((f) => ({ fecha: f.fecha, turno: normalizarTurno(f.turno || ""), torno: !!f.torno }))
                .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.turno.localeCompare(b.turno)),
            }))
            .filter((edicion) => edicion.fechas.length),
        }
      : { monografico: null, sesionesCurso: null, ediciones: null }),
    ...(esBono
      ? {
          numeroClases: Math.round(numeroPositivo(form.bono.numeroClases)),
          diasCaducidad: Math.round(numeroPositivo(form.bono.diasCaducidad)) || 31,
          duracionClase: textoDuracion(duracionMinutos),
          modalidad: modalidadDeFormulario(form),
          distribucionClases: form.bono.distribucionClases.trim() || null,
          ...(form.bono.incluyeDecoracion || original.incluyeDecoracion !== undefined
            ? { incluyeDecoracion: !!form.bono.incluyeDecoracion }
            : {}),
          ...(extraTorno > 0
            ? { permiteCambioTorno: true, extraCambioTorno: extraTorno }
            : original.permiteCambioTorno
            ? { permiteCambioTorno: false, extraCambioTorno: null }
            : {}),
          tornoPorClase: tornoPorClaseDeFormulario(form),
          subtipo: original.subtipo || `${Math.round(numeroPositivo(form.bono.numeroClases))}_clases`,
        }
      : {
          sesiones: Math.max(1, Math.round(numeroPositivo(form.sesiones) || 1)),
          // Días mínimos entre sesiones (solo con varias sesiones)
          diasEntreSesiones:
            Math.round(numeroPositivo(form.sesiones)) > 1
              ? Array.from({ length: Math.round(numeroPositivo(form.sesiones)) - 1 }, (_, i) =>
                  Math.min(365, Math.max(1, Math.round(numeroPositivo(form.diasEntreSesiones?.[i])) || 28))
                )
              : null,
          // Qué sesiones usan el torno (solo con varias sesiones y el método torno; si
          // todas lo usan no se guarda: es lo de siempre)
          tornoPorSesion: tornoPorSesionDeFormulario(form),
          // Duración de cada sesión (solo si alguna dura distinto que la primera)
          duracionesSesiones: duracionesSesionesDeFormulario(form, duracionMinutos),
          minPersonasGrupo: numeroPositivo(form.minPersonasGrupo)
            ? Math.round(numeroPositivo(form.minPersonasGrupo))
            : null,
        }),
  };
  }
