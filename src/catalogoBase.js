// src/catalogoBase.js
// Parte del catálogo de talleres que no usa Firebase: datos de los talleres de
// siempre, opciones (variantes, métodos), precios y opciones de tarjeta regalo.
// La usan el navegador (a través de src/catalogoTalleres.js) y el servidor
// (api/_pedidoServidor.js), que calcula con ella el importe de cada pedido.

// Categorías que vienen con la web (definidas aparte para poder usarlas desde scripts)
import { GRUPOS_TALLER, categoriasDe } from "./categoriasDeSiempre.js";
import { monograficoVisible } from "./utils/monografico.js";
import { hoyMadrid } from "./utils/formatoFecha.js";

export { GRUPOS_TALLER };

// Grupos que el admin puede elegir para un taller nuevo (los bonos tienen su
// propia lógica de sesiones y siguen necesitando página hecha a medida)
export const GRUPOS_TALLER_NUEVO = GRUPOS_TALLER.filter(
  (grupo) => grupo.id !== "cursos_bonos"
);

// Talleres de siempre (claseId en Firebase). Cada uno guarda:
// - ruta / rutaReserva: sus páginas antiguas (si se migra, redirigen a las genéricas)
// - pathKey: carpeta donde se guardan sus reservas en reservas/{pathKey}
// - aliasRegalo: id con el que aparece en las tarjetas regalo ya vendidas
export const TALLERES_FIJOS = {
  creatupiezafavorita: {
    nombre: "Crea tu pieza favorita desde cero",
    grupo: "crear_piezas",
    ruta: "/crea-tu-pieza-favorita-desde-cero",
    pathKey: "CreaTuPiezaFavorita",
    rutaReserva: "/reserva-crea-tu-pieza-favorita",
    aliasRegalo: "creatupiezafavorita",
  },
  creatubrunchbowl: {
    nombre: "Crea tu brunch bowl",
    grupo: "crear_piezas",
    ruta: "/crea-tu-brunch-bowl",
    pathKey: "CreaTuBrunchBowl",
    rutaReserva: "/reserva-crea-tu-brunch-bowl",
    aliasRegalo: "creatubrunchbowl",
  },
  creatucuencoramen: {
    nombre: "Crea tu cuenco para ramen",
    grupo: "crear_piezas",
    ruta: "/crea-tu-cuenco-ramen",
    pathKey: "CreaTuCuencoRamen",
    rutaReserva: "/reserva-crea-tu-cuenco-ramen",
    aliasRegalo: "creatucuencoramen",
  },
  creatubandejahogar: {
    nombre: "Crea tu bandeja de hogar",
    grupo: "crear_piezas",
    ruta: "/crea-tu-bandeja-hogar",
    pathKey: "CreaTuBandejaHogar",
    rutaReserva: "/reserva-crea-tu-bandeja-hogar",
    aliasRegalo: "creatubandejahogar",
  },
  creatutazafavorita: {
    nombre: "Crea tu taza favorita",
    grupo: "crear_piezas",
    ruta: "/crea-tu-taza-favorita",
    pathKey: "CreaTuTazaFavorita",
    rutaReserva: "/reserva-crea-tu-taza-favorita",
    aliasRegalo: "creatutazafavorita",
  },
  creatumaceta: {
    nombre: "Crea tu maceta",
    grupo: "crear_piezas",
    ruta: "/crea-tu-maceta",
    pathKey: "CreaTuMaceta",
    rutaReserva: "/reserva-crea-tu-maceta",
    aliasRegalo: "creatumaceta",
  },
  creatugrancentrodemesa: {
    nombre: "Crea tu gran centro de mesa",
    grupo: "crear_piezas",
    ruta: "/crea-tu-gran-centro-mesa",
    pathKey: "CreaTuGranCentroMesa",
    rutaReserva: "/reserva-crea-tu-gran-centro-mesa",
    aliasRegalo: "creatugrancentromesa",
  },
  creatujarrajarrongrande: {
    nombre: "Crea tu jarra / jarrón grande",
    grupo: "crear_piezas",
    ruta: "/crea-tu-jarra-jarron-grande",
    pathKey: "CreaTuJarraJarronGrande",
    rutaReserva: "/reserva-crea-tu-jarra-jarron-grande",
    aliasRegalo: "creatujarrajarrongrande",
  },
  setmatcha: {
    nombre: "Crea tu set de matcha",
    grupo: "crear_piezas",
    ruta: "/crea-tu-set-matcha",
    pathKey: "CreaTuSetMatcha",
    rutaReserva: "/reserva-crea-tu-set-matcha",
    aliasRegalo: "creatusetmatcha",
    sesiones: 2,
  },
  setsake: {
    nombre: "Crea tu set de sake",
    grupo: "crear_piezas",
    ruta: "/crea-tu-set-sake",
    pathKey: "CreaTuSetSake",
    rutaReserva: "/reserva-crea-tu-set-sake",
    aliasRegalo: "creatusetsake",
    sesiones: 2,
  },
  tazaescultorica: {
    nombre: "Crea tu taza escultórica",
    grupo: "crear_piezas",
    ruta: "/crea-tu-taza-escultorica",
    pathKey: "CreaTuTazaEscultorica",
    rutaReserva: "/reserva-crea-tu-taza-escultorica",
    aliasRegalo: "creatutazaescultorica",
    sesiones: 2,
  },
  macetaorganica: {
    nombre: "Crea tu maceta orgánica",
    grupo: "crear_piezas",
    ruta: "/crea-tu-maceta-organica",
    pathKey: "CreaTuMacetaOrganica",
    rutaReserva: "/reserva-crea-tu-maceta-organica",
    aliasRegalo: "creatumacetaorganica",
    sesiones: 2,
  },
  pintatupieza: {
    nombre: "Pinta tu pieza de cerámica",
    grupo: "pinta_decora",
    ruta: "/pinta-tu-pieza",
    pathKey: "PintaTuPieza",
    rutaReserva: "/reserva-pinta-tu-pieza",
    aliasRegalo: "pintatupieza",
  },
  especialpintatupieza: {
    nombre: "Especial pinta tu pieza de cerámica",
    grupo: "pinta_decora",
    ruta: "/especial-pinta-tu-pieza",
    pathKey: "EspecialPintaTuPieza",
    rutaReserva: "/reserva-especial-pinta-tu-pieza",
    aliasRegalo: "especialpintatupieza",
  },
  modelamano4clases: {
    nombre: "Modela a mano y decora tus piezas favoritas",
    grupo: "cursos_bonos",
    ruta: "/modela-a-mano-y-decora-tus-piezas-favoritas",
    pathKey: "ModelaAManoYDecoraTusPiezasFavoritas",
    rutaReserva: "/reserva-modela-a-mano-y-decora-tus-piezas-favoritas",
    aliasRegalo: "modelaamanoydecoratuspiezasfavoritas",
  },
  tornodecoracion4clases: {
    nombre: "Torno alfarero y decoración",
    grupo: "cursos_bonos",
    ruta: "/torno-alfarero-y-decoracion",
    pathKey: "TornoAlfareroYDecoracion",
    rutaReserva: "/reserva-torno-alfarero-y-decoracion",
    aliasRegalo: "tornoalfareroydecoracion",
  },
  tornodesdecero4clases: {
    nombre: "Torno alfarero empezar desde cero",
    grupo: "cursos_bonos",
    ruta: "/torno-alfarero-empezar-desde-cero",
    pathKey: "TornoAlfareroEmpezarDesdeCero",
    rutaReserva: "/reserva-torno-alfarero-empezar-desde-cero",
    aliasRegalo: "tornoalfareroempezardesdecero",
  },
  tornoperfeccionamiento6clases: {
    nombre: "Torno alfarero perfecciona lo que ya sabes",
    grupo: "cursos_bonos",
    ruta: "/torno-alfarero-perfecciona-lo-que-ya-sabes",
    pathKey: "TornoAlfareroPerfeccionaLoQueYaSabes",
    rutaReserva: "/reserva-torno-alfarero-perfecciona-lo-que-ya-sabes",
    aliasRegalo: "tornoalfareroperfeccionaloqueyasabes",
  },
  clasesueltacontinuidad: {
    nombre: "Clase suelta con continuidad",
    grupo: "otros",
    ruta: "/talleres/clase-suelta-continuidad",
    pathKey: "ClaseSueltaContinuidad",
    rutaReserva: "/reserva-clase-suelta-continuidad",
  },
};

export const METODOS_TALLER = [
  { id: "torno", clavePrecio: "torno", nombre: "Torno" },
  { id: "modelado a mano", clavePrecio: "modelado", nombre: "Modelado a mano" },
  {
    id: "decoración con esmaltes",
    clavePrecio: "decoracion",
    nombre: "Decoración con esmaltes",
  },
];

export const imagenPorDefecto = (claseId) =>
  TALLERES_FIJOS[claseId] ? `/img/miniaturas/${claseId}.jpg` : "/img/logoPCsin.png";

// Los bonos siempre piden cuenta: se gestionan desde el perfil y, comprados como
// invitado, quedarían en una sesión anónima que no se puede volver a abrir. Un
// taller puede exigirla con la marca requiereCuenta (casilla del formulario).
export function exigeCuenta(clase = {}) {
  return clase.tipoProducto === "bono" || clase.requiereCuenta === true;
}

export function estadoTaller(clase = {}) {
  if (typeof clase.estado === "string" && clase.estado.trim()) {
    return clase.estado.trim().toLowerCase();
  }
  return clase.activa === false ? "oculta" : "activa";
}

// Lo que ve el público: un monográfico sin ediciones por empezar está oculto aunque
// su estado sea «activa», y reaparece si se le añade una edición futura
export function estadoPublico(clase = {}, hoy = hoyMadrid()) {
  const estado = estadoTaller(clase);
  return estado === "activa" && !monograficoVisible(clase, hoy) ? "oculta" : estado;
}

// Opciones con precio propio (tipo de pieza, tamaño…): clase.variante
// { etiqueta, campo, campoNombre, opciones: [{ id, nombre }] }; el precio de
// cada opción está en clase.precios[id]. Vacío si el taller no tiene.
export function variantesDelTaller(clase = {}) {
  const opciones = Array.isArray(clase.variante?.opciones)
    ? clase.variante.opciones
    : [];

  return opciones
    .filter((o) => o?.id)
    .map((o) => ({
      id: o.id,
      nombre: o.nombre || o.id,
      precio: Number(clase.precios?.[o.id]) || 0,
    }));
}

// Suplementos de un taller (con cualquier forma de precio: por método, por tipo o
// tamaño o único): más «Qué se elige» que suman un extra al precio por persona.
// clase.suplementos = [{ id, etiqueta, eleccion, opciones: [{ id, nombre, extra }] }].
// `eleccion` dice cómo se elige (ELECCIONES_SUPLEMENTO): una obligatoria (la de
// siempre, si falta), una o ninguna, o varias. Uno de una sola opción es siempre una
// casilla que se marca o no («varias»). `casilla`: sus opciones se marcan como
// casillas. Vacío si no tiene, y siempre en bonos y monográficos.
export const ELECCIONES_SUPLEMENTO = [
  { id: "obligatoria", nombre: "Hay que elegir una" },
  { id: "opcional", nombre: "Una o ninguna" },
  { id: "varias", nombre: "Varias (ninguna, una o más)" },
];

export function suplementosDelTaller(clase = {}) {
  if (clase.tipoProducto === "bono" || clase.monografico === true) return [];
  if (!Array.isArray(clase.suplementos)) return [];
  return clase.suplementos
    .filter((s) => s?.id && Array.isArray(s.opciones))
    .map((s) => {
      const opciones = s.opciones
        .filter((o) => o?.id)
        .map((o) => ({ id: o.id, nombre: o.nombre || o.id, extra: Math.max(0, Number(o.extra) || 0) }));
      const eleccion =
        opciones.length === 1
          ? "varias"
          : ELECCIONES_SUPLEMENTO.some((e) => e.id === s.eleccion)
          ? s.eleccion
          : "obligatoria";
      const casilla = eleccion === "varias";
      // Una casilla suelta puede no llevar título (solo se ve su opción); el resto siempre lo lleva
      const etiqueta = String(s.etiqueta || "").trim() || (opciones.length === 1 ? "" : "Suplemento");
      return { id: s.id, etiqueta, eleccion, opciones, casilla };
    })
    .filter((s) => s.opciones.length);
}

// Lo marcado de un suplemento como lista de ids: lo elegido se guarda como un id (una) o
// como una lista (varias; la base de datos puede devolverla como objeto {0: …})
export function opcionesMarcadas(valor) {
  const lista = Array.isArray(valor)
    ? valor
    : valor && typeof valor === "object"
    ? Object.values(valor)
    : String(valor ?? "").split(".");
  return [...new Set(lista.map((v) => String(v ?? "").trim()).filter(Boolean))];
}

// Lo elegido tras pulsar una opción: en «varias» se marca o desmarca; en «una o
// ninguna», `opcionId` vacío («Ninguno») la quita; en «obligatoria», se cambia
export function pulsarSuplemento(elegidos = {}, suplemento, opcionId) {
  const nuevos = { ...elegidos };
  if (suplemento.casilla) {
    const marcadas = opcionesMarcadas(elegidos[suplemento.id]);
    const lista = marcadas.includes(opcionId)
      ? marcadas.filter((id) => id !== opcionId)
      : [...marcadas, opcionId];
    // En el orden de la ficha
    const ordenadas = suplemento.opciones.map((o) => o.id).filter((id) => lista.includes(id));
    if (ordenadas.length) nuevos[suplemento.id] = ordenadas;
    else delete nuevos[suplemento.id];
  } else if (opcionId) {
    nuevos[suplemento.id] = opcionId;
  } else {
    delete nuevos[suplemento.id];
  }
  return nuevos;
}

// Lo elegido en los suplementos ({ suplementoId: opcionId | [opcionId…] }) con su
// extra y su texto. `valido` es false si falta uno obligatorio, si se marcan varias en
// uno de elegir una o si algo no existe en la ficha.
export function resolverSuplementos(clase = {}, elegidos = {}) {
  const lista = suplementosDelTaller(clase);
  const mapa = elegidos && typeof elegidos === "object" ? elegidos : {};
  let extra = 0;
  let valido = true;
  const partes = [];
  const limpios = {};

  lista.forEach((s) => {
    const ids = opcionesMarcadas(mapa[s.id]);
    const opciones = ids.map((id) => s.opciones.find((o) => o.id === id));
    if (opciones.some((o) => !o)) valido = false;
    const buenas = s.opciones.filter((o) => ids.includes(o.id));
    if (!buenas.length) {
      if (s.eleccion === "obligatoria") valido = false;
      return;
    }
    if (!s.casilla && buenas.length > 1) {
      valido = false;
      return;
    }
    limpios[s.id] = s.casilla ? buenas.map((o) => o.id) : buenas[0].id;
    buenas.forEach((o) => {
      extra += o.extra;
    });
    const nombres = buenas.map((o) => o.nombre).join(", ");
    partes.push(s.etiqueta ? `${s.etiqueta}: ${nombres}` : nombres);
  });
  // Nada que no sea un suplemento de la ficha
  if (Object.keys(mapa).some((k) => opcionesMarcadas(mapa[k]).length && !lista.some((s) => s.id === k))) {
    valido = false;
  }

  return { valido, extra, elegidos: limpios, texto: partes.join(" · ") };
}

// Lo elegido en los suplementos al empezar: en los de elegir una obligatoria, la
// primera; el resto, sin nada marcado
export function suplementosIniciales(clase = {}) {
  return Object.fromEntries(
    suplementosDelTaller(clase)
      .filter((s) => s.eleccion === "obligatoria")
      .map((s) => [s.id, s.opciones[0].id])
  );
}

// Los suplementos elegidos en la URL (?suplementos=tamano:grande,esmalte:cobre.plata).
// Los ids solo llevan letras y números, así que «.» separa las opciones de «varias»
export function suplementosAParametro(elegidos = {}) {
  return Object.entries(elegidos || {})
    .map(([k, v]) => [k, opcionesMarcadas(v)])
    .filter(([, ids]) => ids.length)
    .map(([k, ids]) => `${k}:${ids.join(".")}`)
    .join(",");
}

// «Tamaño: Grande · Picoteo» (nombreSuplementos de una reserva) →
// [{ titulo: "Tamaño", valor: "Grande" }, { titulo: "", valor: "Picoteo" }]:
// para enseñar cada suplemento por separado tal como se compró.
export function partesSuplementos(texto = "") {
  return String(texto || "")
    .split(" · ")
    .map((parte) => parte.trim())
    .filter(Boolean)
    .map((parte) => {
      const i = parte.indexOf(": ");
      return i > 0
        ? { titulo: parte.slice(0, i), valor: parte.slice(i + 2) }
        : { titulo: "", valor: parte };
    });
}

export function suplementosDeParametro(texto = "") {
  return Object.fromEntries(
    String(texto || "")
      .split(",")
      .map((par) => par.split(":"))
      .filter(([k, v]) => k && v)
      .map(([k, v]) => [k, v.includes(".") ? v.split(".") : v])
  );
}

// Métodos en los que se imparte (torno, modelado, decoración). Si el taller
// tiene variantes, el precio sale de la variante (más el `extra` del método, si
// lo tiene) y el método reparte las plazas; si no, cada método trae su precio. Vacío = sin método.
export function metodosDelTaller(clase = {}) {
  const precios = clase.precios || {};
  const conVariantes = variantesDelTaller(clase).length > 0;
  const elegidos = Array.isArray(clase.metodos) ? clase.metodos : null;

  return METODOS_TALLER.filter((m) =>
    elegidos
      ? elegidos.includes(m.id)
      : !conVariantes && Number(precios[m.clavePrecio]) > 0
  ).map((m) => ({
    ...m,
    precio: conVariantes ? 0 : Number(precios[m.clavePrecio]) || 0,
    // Con variantes, el método puede sumar un extra al precio de la opción elegida
    extra: conVariantes ? Number(clase.extrasMetodo?.[m.clavePrecio]) || 0 : 0,
  }));
}

// Mínimo de personas para HABILITAR un día de solo grupo en un taller: el que fija
// el admin en la ficha (minPersonasGrupo) o 5 si no lo ha cambiado. No confundir
// con el mínimo para una reserva de grupo, que es global (configuracionEspacio).
export const MIN_PERSONAS_HABILITAR = 5;
export const MIN_PERSONAS_GRUPO = 3; // valor por defecto del mínimo global de grupo
export const MAX_PERSONAS_GRUPO = 45;

export function minPersonasHabilitar(clase = {}) {
  const n = Math.round(Number(clase.minPersonasGrupo));
  return Number.isFinite(n) && n >= 2 ? Math.min(n, MAX_PERSONAS_GRUPO) : MIN_PERSONAS_HABILITAR;
}

export function precioDesde(clase = {}) {
  const positivos = (valores) =>
    valores.map(Number).filter((n) => Number.isFinite(n) && n > 0);

  // Con precios por método o por opción, «desde» es el más bajo de ellos
  // (precio y precioDesde sueltos pueden ser restos de una configuración anterior)
  const deMetodos = positivos(Object.values(clase.precios || {}));
  if (deMetodos.length) return Math.min(...deMetodos);

  const sueltos = positivos([clase.precio, clase.precioDesde]);
  return sueltos.length ? Math.min(...sueltos) : null;
}

export const formatearEuros = (valor) => {
  const n = Number(valor || 0);
  return `${Number.isInteger(n) ? n : n.toFixed(2).replace(".", ",")} €`;
};

// Algunas claves antiguas de Firebase llevan un espacio al final ("orden ")
const leerCampo = (clase, campo) => clase?.[campo] ?? clase?.[`${campo} `];

// Texto de sesiones para tarjetas y fichas: «2 sesiones», «4 clases» (bonos). Vacío si solo hay una.
export function etiquetaSesiones(t = {}) {
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  const clases =
    Number(t.numeroClases ?? t.NumeroClases) ||
    Number(String(t.id || "").match(/(\d+)clases$/)?.[1]) ||
    0;
  if (t.tipoProducto === "bono" || (clases && !(Number(t.sesiones) > 1))) {
    return clases > 1 ? plural(clases, "clase", "clases") : "";
  }
  const n = Number(t.sesionesCurso) || Number(t.sesiones) || 1;
  return n > 1 ? plural(n, "sesión", "sesiones") : "";
}

export function normalizarTaller(id, clase = {}) {
  const fijo = TALLERES_FIJOS[id];
  if (!fijo && !clase.dinamica) return null;

  const orden = Number(leerCampo(clase, "orden"));
  const grupo = clase.dinamica ? clase.grupo || "otros" : fijo.grupo;

  return {
    ...clase,
    id,
    nombre: leerCampo(clase, "nombre") || fijo?.nombre || id,
    grupo,
    grupos: categoriasDe({ grupo, grupos: clase.dinamica ? clase.grupos : null }),
    ruta: clase.dinamica ? `/taller/${id}` : fijo.ruta,
    rutaReserva: clase.dinamica ? `/reservar/${id}` : "",
    sesiones: Number(clase.sesiones || fijo?.sesiones || 1),
    imagen: imagenPorDefecto(id),
    estado: estadoPublico(clase),
    tipoProducto: clase.tipoProducto === "bono" ? "bono" : "taller",
    precioDesde: precioDesde(clase),
    variosPrecios:
      new Set(Object.values(clase.precios || {}).map(Number).filter((n) => n > 0)).size > 1,
    orden: Number.isFinite(orden) ? orden : 999,
    enPortada: clase.enPortada !== false,
    dinamica: !!clase.dinamica,
  };
}

export const ordenarTalleres = (a, b) =>
  a.orden - b.orden || a.nombre.localeCompare(b.nombre, "es");

// id real de un taller de siempre a partir del id con el que se vendió su
// tarjeta regalo (en algunos difiere: «creatusetmatcha» → «setmatcha»)
export function idRealDeAliasRegalo(aliasId) {
  const entrada = Object.entries(TALLERES_FIJOS).find(
    ([id, taller]) => (taller.aliasRegalo || id) === aliasId
  );
  return entrada ? entrada[0] : "";
}

// Opciones de tarjeta regalo de siempre que siguen valiendo: se quitan las de
// talleres borrados, ocultos o ya migrados (estos salen como opciones nuevas).
// «talleres» = todos, ocultos incluidos; null mientras se cargan.
export function filtrarOpcionesRegaloEstaticas(opciones = [], talleres = null) {
  if (!talleres) return opciones;

  const porId = new Map(talleres.map((t) => [t.id, t]));

  return opciones.filter((opcion) => {
    const id = idRealDeAliasRegalo(opcion.claseId);
    if (!id) return true;

    const taller = porId.get(id);
    return !!taller && !taller.dinamica && taller.estado === "activa";
  });
}

// Opciones de tarjeta regalo para los talleres gestionados desde el admin
// (nuevos y migrados). Con variantes (tipo, tamaño) o métodos con distinto
// precio, una opción por cada uno.
export function opcionesRegaloDinamicas(talleres = []) {
  const opciones = [];

  talleres
    .filter((t) => t.dinamica && t.regalable !== false)
    .forEach((t) => {
      const esBono = t.tipoProducto === "bono";
      const metodos = metodosDelTaller(t);
      const variantes = variantesDelTaller(t).filter((v) => v.precio > 0);

      const base = {
        clase: t.nombre,
        claseId: t.id,
        tipoPieza: "",
        tipoTaller: esBono ? "bono_mensual" : t.grupo,
        rutaReserva: `/reservar/${t.id}`,
        requiereTipoPieza: false,
        dinamica: true,
      };

      if (variantes.length) {
        // Si algún método suma un extra al precio, una opción por cada tipo + método
        const metodosConExtra = metodos.some((m) => m.extra > 0);
        if (metodosConExtra) {
          variantes.forEach((v) => {
            metodos.forEach((m) => {
              opciones.push({
                ...base,
                id: `taller-${t.id}-${v.id}-${m.clavePrecio}`,
                label: `${t.nombre} — ${v.nombre} — ${m.nombre} — ${formatearEuros(v.precio + m.extra)}`,
                subtipo: `${v.nombre} · ${m.nombre}`,
                tipoPieza: v.id,
                metodo: m.id,
                varianteNombre: v.nombre,
                precioVariante: v.precio,
                metodoNombre: m.nombre,
                extraMetodo: m.extra,
                precio: v.precio + m.extra,
                requiereMetodo: false,
                requiereTipoPieza: true,
              });
            });
          });
          return;
        }

        variantes.forEach((v) => {
          opciones.push({
            ...base,
            id: `taller-${t.id}-${v.id}`,
            label: `${t.nombre} — ${v.nombre} — ${formatearEuros(v.precio)}`,
            subtipo: v.nombre,
            tipoPieza: v.id,
            precio: v.precio,
            requiereMetodo: metodos.length > 0,
            requiereTipoPieza: true,
          });
        });
        return;
      }

      if (!esBono && new Set(metodos.map((m) => m.precio)).size > 1) {
        metodos.forEach((m) => {
          opciones.push({
            ...base,
            id: `taller-${t.id}-${m.clavePrecio}`,
            label: `${t.nombre} — ${m.nombre} — ${formatearEuros(m.precio)}`,
            subtipo: m.nombre,
            precio: m.precio,
            requiereMetodo: true,
          });
        });
        return;
      }

      const precio = esBono
        ? Number(t.precio || 0)
        : metodos[0]?.precio || Number(t.precio || 0);
      if (!(precio > 0)) return;

      const clases = Number(t.numeroClases ?? t.NumeroClases) || 0;
      const subtipo = esBono && clases ? `${clases} clases` : "";

      opciones.push({
        ...base,
        id: `taller-${t.id}`,
        label: `${t.nombre}${subtipo ? ` — ${subtipo}` : ""} — ${formatearEuros(precio)}`,
        subtipo,
        precio,
        requiereMetodo: !esBono && metodos.length > 0,
      });
    });

  return opciones;
}
