# TuTurno PWA — La Purísima Conchi

Documentación técnica de entrega del proyecto. Pensada para que un desarrollador pueda continuar el mantenimiento, el despliegue y las evoluciones futuras.

**Producción:** [https://www.lapurisimaconchi.com](https://www.lapurisimaconchi.com)  
**Firebase:** proyecto `la-purisima-conchi` (Realtime Database, región `europe-west1`)

---

## Resumen del proyecto

TuTurno es una **SPA React** (PWA parcial) para el taller de cerámica **La Purísima Conchi**. Permite:

- Reservar clases y talleres individuales
- Gestionar reservas de grupos (pago completo o pago individual por asistente)
- Comprar y canjear tarjetas regalo
- Comprar y consumir bonos mensuales
- Pagar online mediante **Redsys TPV**
- Administrar reservas, usuarios, clases, bonos, tarjetas y fechas desde un panel admin

La aplicación usa **Firebase Realtime Database** como backend de datos y **Firebase Auth** (email/contraseña). No utiliza Firestore ni Firebase Storage en el cliente.

---
## Estado actual del proyecto

Situación en junio de 2026:

- Aplicación operativa en producción.
- Reservas individuales funcionando.
- Reservas de grupo funcionando.
- Bonos funcionando.
- Tarjetas regalo funcionando.
- Panel de administración operativo.
- Pagos Redsys operativos.
- Aplicación utilizada actualmente por el taller para la gestión diaria de reservas.

Existen mejoras técnicas identificadas y documentadas en este README, pero no impiden el funcionamiento actual de la aplicación.

## Contexto del desarrollo

Proyecto desarrollado inicialmente por una única desarrolladora.

La aplicación evolucionó durante el desarrollo incorporando funcionalidades que no formaban parte del alcance inicial:

- Reservas de grupo.
- Pago individual por participante.
- Bonos.
- Tarjetas regalo.
- Panel avanzado de administración.
- Integración Redsys.

## Tecnologías usadas

| Capa | Tecnología | Versión aprox. |
|------|------------|----------------|
| Frontend | React | 19.x |
| Routing | React Router DOM | 7.x |
| Build | Vite | 6.x |
| Estilos | Tailwind CSS | 3.x |
| Base de datos | Firebase Realtime Database | SDK 11.x |
| Autenticación | Firebase Auth | SDK 11.x |
| Pagos | Redsys TPV (HMAC_SHA256_V1) | — |
| API serverless | Vercel Functions (Node.js) | — |
| Hosting | Vercel | — |
| Fechas | date-fns, react-datepicker | — |
| Lint | ESLint 9 (flat config) | — |

**Notas:**

- No hay TypeScript ni tests automatizados en el repositorio.
- `firebase-admin` está en `package.json` del frontend pero solo se usa en `api/` (Vercel).
- La PWA tiene `manifest.json` pero **no incluye service worker** (instalable de forma limitada, sin caché offline).

---

## Cómo ejecutar en local

### Requisitos

- Node.js 18+ (recomendado 20+)
- npm

### Pasos

```bash
git clone <repo-url>
cd TuTurnopwa
npm install
npm run dev
```

La app estará en **http://localhost:5173/**

### Proxy de API en desarrollo

En local, las llamadas a `/api/*` se redirigen a producción mediante `vite.config.js`:

```js
proxy: {
  "/api": {
    target: "https://www.lapurisimaconchi.com",
    changeOrigin: true,
    secure: true
  }
}
```

**Implicación:** en desarrollo, los pagos Redsys y el webhook usan la infraestructura de producción. Las cuentas administradoras pueden simular la confirmación de un pago sin abrir Redsys; para probar pagos reales con Redsys sin afectar producción, conviene desplegar un entorno de staging en Vercel con credenciales de test.

### Otros comandos

```bash
npm run build    # Build de producción → carpeta dist/
npm run preview  # Previsualizar el build local
npm run lint     # ESLint
```

---

## Variables de entorno

### Frontend (`src/firebase.js`)

La configuración de Firebase está **hardcodeada** en el cliente. Es el patrón habitual de Firebase (la seguridad real depende de las **reglas de Realtime Database** en consola).

Para entornos separados (staging/prod), se recomienda migrar a `import.meta.env.VITE_*`.

### Vercel — API serverless (`api/`)

Configurar en el panel de Vercel → Project → Settings → Environment Variables:

| Variable | Uso | Archivo(s) |
|----------|-----|--------------|
| `REDSYS_SECRET_KEY` | Clave secreta Redsys (base64) para firma HMAC V1 | `api/crear-sesion.js`, `api/notificacionTPV.js` |
| `FIREBASE_ADMIN_PROJECT_ID` | ID del proyecto Firebase | `api/_firebaseAdmin.js` |
| `FIREBASE_ADMIN_CLIENT_EMAIL` | Email de la service account | `api/_firebaseAdmin.js` |
| `FIREBASE_ADMIN_PRIVATE_KEY` | Clave privada de la service account (con `\n` escapados) | `api/_firebaseAdmin.js` |
| `FIREBASE_DATABASE_URL` | URL de Realtime Database | `api/_firebaseAdmin.js` |

**Valores actualmente hardcodeados en código** (migrar a env si se desea):

| Valor | Archivo | Línea aprox. |
|-------|---------|--------------|
| `FUC = "368564464"` | `api/crear-sesion.js` | comentado como `process.env.REDSYS_FUC` |
| `TERMINAL = "001"` | `api/crear-sesion.js` | — |
| `CURRENCY = "978"` | `api/crear-sesion.js` | EUR |

### Archivos de entorno de referencia

No existe `.env.example` en el repositorio. Crear uno al configurar un nuevo entorno.

---

## Estructura de carpetas

```
TuTurnopwa/
├── api/                      # Vercel Serverless Functions (PRODUCCIÓN para pagos)
│   ├── crear-sesion.js       # Crea sesión Redsys y redirige al TPV
│   ├── notificacionTPV.js    # Webhook de confirmación de pago
│   ├── pago-admin.js         # Confirma pagos simulados con autenticación admin
│   ├── _firmaRedsys.js       # Firma HMAC_SHA256_V1 (sesión y aviso del TPV)
│   ├── _firebaseAdmin.js     # Inicialización Admin SDK
│   └── _cors.js
├── docs/                     # Manuales de usuario/admin (HTML)
├── public/
│   ├── manifest.json         # PWA manifest
│   └── img/                  # Assets estáticos (iconos, imágenes)
├── src/
│   ├── App.jsx               # Router central (~100 rutas)
│   ├── AppLayout.jsx         # Layout con Outlet + Footer
│   ├── firebase.js           # Config Firebase cliente
│   ├── main.jsx
│   ├── components/           # Solo DateInputReserva.jsx
│   ├── utils/
│   │   ├── bonos.js          # Lógica de bonos
│   │   ├── contarPlazasDia.js # Conteo de plazas ocupadas
│   │   └── tarjetasRegalo.js
│   ├── RutaAdmin.jsx         # Guard de rutas admin (emails hardcodeados)
│   ├── Reserva*.jsx          # ~25 formularios de reserva (patrón repetido)
│   ├── CreaTu*.jsx / PintaTu*.jsx  # Landings informativas de clases
│   ├── Admin*.jsx            # Panel de administración
│   ├── ResumenPago.jsx       # Resumen previo a Redsys
│   ├── PagoGrupoIndividual.jsx
│   └── ...
├── index.html
├── vite.config.js
├── vercel.json               # Rewrites SPA, cron y cabeceras de seguridad
├── firebase.json             # Reglas RTDB (database.rules.json)
├── tailwind.config.js
└── package.json
```

### Convención de archivos

Cada taller suele tener **dos archivos**:

| Tipo | Ejemplo | Rol |
|------|---------|-----|
| Landing | `CreaTuBrunchBowl.jsx` | Información, galería, botón reservar |
| Reserva | `ReservaCreaTuBrunchBowl.jsx` | Formulario, validación, escritura en Firebase |

Añadir una clase nueva implica crear ambos archivos, registrar rutas en `App.jsx` y configurar el nodo correspondiente en Firebase `clases/`.

---

## Estructura de Firebase Realtime Database

```
/
├── clases/{claseId}                    # Config: precios, plazas, horarios, activa
│                                       #   (dinamica: true = creado desde el admin)
├── imagenesClases/{claseId}/           # Fotos subidas desde el admin (data URL WebP)
│   ├── miniatura                       # ~480px, portada y listados
│   └── galeria/{imgId}                 # { src ~1200px, miniatura, orden }
├── reservas/
│   └── {ClasePathKey}/
│       └── {fecha}/{turno}/{metodo}/{reservaId}
├── reservasGrupos/{grupoId}/
│   └── pagosIndividuales/{pagoId}      # Solo modo pago individual
├── pedidosPendientes/{orderId}         # Puente hacia Redsys (webhook)
├── usuarios/{uid}/
│   ├── nombre, telefono, email
│   ├── listaReservas/{reservaId}
│   ├── bonos/{bonoId}/
│   │   └── sesionesConsumidas/
│   └── tarjetasRegalo/{orderId}
├── tarjetasRegalo/{orderId}            # Tarjetas compradas (canje)
├── codigosTarjetaRegalo/{codigo}       # Índice código → orderId
├── bloqueosFechas/{YYYY-MM-DD}         # Fechas bloqueadas
├── fechasHabilitadas/{YYYY-MM-DD}      # Aperturas especiales
├── reservasNotas/{orderId}/notasInternas/
├── usuariosNotas/{uid}/notasInternas/
└── clasesNotas/{claseId}/notasInternas/
```

### Estados habituales

| Entidad | Campo | Valores |
|---------|-------|---------|
| Reserva individual | `estado` | `Pendiente`, `Confirmada` |
| | `estadoPago` | `pendiente`, `pagado` |
| Grupo | `estado` | `Pendiente`, `pendiente_pago_individual`, `Confirmada`, `Cancelada` |
| | `estadoPago` | `pendiente`, `parcial`, `pagado`, `cancelado` |
| Pago individual grupo | `estadoPago` | `pendiente_redsys`, `pagado`, `pagado_manual` |
| Bono | `estadoBono` | `activo`, `agotado`, `caducado` |
| Tarjeta regalo | `estadoCanje` | `pendiente`, `canjeado`, `usada` |

**Importante:** las reglas de Realtime Database **no están versionadas en este repositorio**. Exportarlas desde Firebase Console y añadir `database.rules.json` al repo es una tarea prioritaria para el siguiente desarrollador.

---

## Flujos principales

### 1. Reserva individual

```
Usuario logueado → Reserva*.jsx → validación plazas/bloqueos
  → push en reservas/{clase}/{fecha}/{turno}/{metodo}/{id}
     (estado: Pendiente, estadoPago: pendiente)
  → /resumen-pago → /api/codigo-reserva (tipo prepararPago): el servidor crea
     pedidosPendientes/{orderId} con el importe calculado de la ficha (clases/{id})
  → /api/crear-sesion?orderId → firma ese importe → redirect Redsys
  → webhook /api/notificacionTPV
  → estado: Confirmada, estadoPago: pagado
  → copia en usuarios/{uid}/listaReservas
  → /pago/exito
```

**Pago de prueba para administradores:** al confirmar un pago desde los resúmenes de pago o desde el pago individual de grupo, una cuenta autorizada evita Redsys y confirma el pedido mediante `POST /api/pago-admin`. El servidor verifica el token de Firebase, el email administrador y que el pedido pertenezca a esa cuenta antes de actualizar los registros. La lista de emails autorizados se comparte desde `src/utils/administradores.js`. Las cuentas normales continúan usando Redsys.

**Canje con tarjeta regalo:** algunos flujos confirman directamente sin pasarela (`desdeTarjetaRegalo: true`).

**Conteo de plazas:** `utils/contarPlazasDia.js` solo cuenta reservas con `Confirmada` + `pagado` en el nodo `reservas/`.

### 2. Reservas de grupo

**Entrada:** `/reserva-grupos`

**Requisitos:** login, mínimo 5 personas, confirmación previa con Berto por WhatsApp (checkbox manual).

**Modo pago completo:**
```
ReservaGrupos → reservasGrupos/{grupoId}
  → /resumen-pago (tipo: grupo)
  → Redsys → webhook → grupo Confirmada + pagado
```

**Modo pago individual:**
```
ReservaGrupos → reservasGrupos/{grupoId}
  (estado: pendiente_pago_individual, plazo 72h)
  → enlace /pago-grupo/{grupoId}
  → cada asistente paga en PagoGrupoIndividual (sin login)
  → pedidosPendientes (tipo: pago_grupo_individual)
  → Redsys → webhook confirmarPagoIndividualGrupo
  → plazasPagadas++ hasta completar grupo → Confirmada
```

**Pantallas relacionadas:**

| Ruta | Componente |
|------|------------|
| `/pago-grupo/:grupoId` | `PagoGrupoIndividual.jsx` |
| `/pago-grupo-exitoso/:grupoId` | `PagoGrupoExitoso.jsx` |
| `/pago-grupo-error/:grupoId` | `PagoGrupoError.jsx` |
| `/admin-reservas-grupos` | `AdminReservasGrupos.jsx` |

### 3. Bonos

```
Compra: ReservaTornoAlfarero*.jsx / ReservaModelaAMano*.jsx
  → tipo: "bono" → /resumen-pago
  → webhook guardarBonoPagado → usuarios/{uid}/bonos/{orderId}

Uso: /usar-bono/:bonoId
  → reserva a precio 0 + usarSesionDeBono() (decrementa clasesRestantes)
```

Lógica compartida en `src/utils/bonos.js`.

### 4. Tarjetas regalo

```
Compra: /comprar-tarjeta-regalo → tipo: tarjeta_regalo → Redsys
  → webhook genera código en tarjetasRegalo/ + codigosTarjetaRegalo/

Canje: /canjear-tarjeta → valida código → redirige a ruta de reserva
  → reserva confirmada + marca tarjeta usada
```

Catálogo de opciones: `src/opcionesTarjetaRegalo.js`.

### 5. Compra sin registro (invitados)

Las pantallas de reserva y pago (`/reserva-*`, `/reservar/:id`, `/resumen-pago*`, `/canjear-tarjeta*`, `/usar-bono/*`) van envueltas en `AccesoCompra.jsx`. Sin sesión, pide nombre, email y teléfono y abre una **sesión anónima de Firebase** (`src/utils/invitado.js`); los datos se guardan en `usuarios/{uid}` con `invitado: true`, así que reglas, webhook y panel admin funcionan igual. Si el invitado se registra después, `Registro.jsx` enlaza la cuenta (`linkWithCredential`) y conserva el mismo `uid` con sus reservas, bonos y tarjetas.

**Requisito:** activar el proveedor **Anónimo** en Firebase Console → Authentication → Sign-in method (en staging y en producción).

### 6. Talleres creados desde el admin

`/admin-taller` (botón «Añadir taller nuevo» en el dashboard y en Clases) crea `clases/{id}` con `dinamica: true`: nombre, categoría, descripciones, precios (torno/modelado o precio único), plazas, horario semanal, visibilidad y fotos. No hace falta tocar código:

- Página pública: `/taller/:id` (`TallerDinamico.jsx`)
- Reserva: `/reservar/:id` (`ReservaTallerDinamico.jsx`), guarda en `reservas/{id}/{fecha}/{turno}[/{metodo}]/{reservaId}` y sigue el flujo normal de pago
- Aparece en la portada, en su categoría (`TalleresNuevos.jsx`) y como opción de tarjeta regalo

Un taller creado aquí se puede **borrar** desde su ficha si no tiene reservas confirmadas de hoy en adelante ni tarjetas regalo sin canjear (si no, hay que ocultarlo). Se eliminan `clases/{id}`, `imagenesClases/{id}` y `clasesNotas/{id}`; las reservas pasadas se conservan.

**Talleres de siempre.** Los 19 talleres originales (con páginas hechas a mano: `CreaTu*.jsx`, `Reserva*.jsx`, `Torno*.jsx`…) se pueden migrar desde `/admin-migrar-talleres` (botón «Migrar talleres existentes al panel» en Ver clases). La migración, que es reversible («Deshacer»):

- Marca `clases/{id}` con `dinamica: true` y completa su ficha (textos y secciones, tipo de producto, métodos, tipos/tamaños con precio, ruta de reservas `reservasPath`…) **sin pisar** lo que ya hay en Firebase (precios, plazas, horarios, textos editados).
- Copia sus fotos a `imagenesClases/{id}` (reducidas, en la base de datos).
- Desde ese momento se editan, ocultan y borran como los creados desde el panel, y sus direcciones de siempre (`/crea-tu-brunch-bowl`, `/reserva-…`) redirigen a `/taller/:id` y `/reservar/:id` (`RutaTaller.jsx`).
- Las reservas nuevas se siguen guardando en la misma carpeta que las antiguas (`reservas/{reservasPath}`), así que el calendario, el conteo de plazas y el historial no cambian.
- Los bonos migrados usan `ReservaBonoDinamico.jsx` y `UsarBono.jsx` sigue funcionando con su carpeta de reservas.

El contenido de las páginas antiguas está en `src/migracion/contenidoTalleres.json` y la configuración que no estaba en Firebase en `src/migracion/migrarTalleres.js`. Las tarjetas regalo ya vendidas de un taller migrado siguen canjeándose (su ruta antigua redirige).

Para los talleres de siempre sin migrar, `/admin-taller?id=…` solo cambia fotos, orden y si salen en la portada. El catálogo común está en `src/catalogoTalleres.js`. Las fotos se reducen en el navegador (`src/utils/imagenes.js`) y se guardan en `imagenesClases/`; las imágenes por defecto de la portada son `public/img/miniaturas/`.

### 7. Tarjetas regalo para varias personas

`ComprarTarjetaRegalo.jsx` permite elegir de 1 a 10 plazas (los bonos mensuales, siempre 1). El total es precio × plazas y la tarjeta guarda `plazas`. Al canjearla, `CanjearTarjetaRegalo.jsx` pasa `plazasTarjeta` y la pantalla de reserva fija ese número de plazas (todas el mismo día y turno).

### 8. Pagos Redsys (flujo técnico)

**Creación de sesión:** `GET /api/crear-sesion`

Parámetros: `orderId` (12 dígitos), `okUrl` y, opcional, `mode=json` (devuelve los datos firmados en vez del HTML que redirige). Solo firma pedidos que ha preparado el servidor (`importeServidor: true`, pendientes) y con su `precioTotal`; lo que mande el navegador como importe (`amountCents`, `amount`) no cuenta. Las URLs de vuelta son siempre `/pago/exito` y `/pago/error` de esta web: de `okUrl` solo se usa el dominio, y solo si es el mismo que recibe la petición (un Preview de Vercel); si no, `APP_BASE_URL`. La URL de notificación la fija el servidor.

Redirige automáticamente al TPV de Redsys (`https://sis.redsys.es/sis/realizarPago`).

**Importe y pedido:** `ResumenPago.jsx` llama a `POST /api/codigo-reserva` con `tipo: "prepararPago"` (`src/utils/pagoServidor.js` → `api/_pedidoServidor.js`), y el servidor crea `pedidosPendientes/{orderId}` con el importe calculado a partir de la ficha del taller (`src/utils/precioPedido.js`; un taller de siempre sin migrar se cobra con la ficha que tendría al migrarlo, `fichaParaCobrar` en `src/migracion/parcheTalleres.js`):

| `pedido` | Qué se cobra |
|----------|--------------|
| `reserva` | Las reservas pendientes del pedido (una, o una por sesión en talleres de varias sesiones y monográficos): precio por persona de la ficha × plazas. Las apunta en `reservasPedido`: al pagar solo se confirman esas. |
| `bono` | Precio del bono (más el cambio a torno si la ficha lo permite). El bono que se crea al pagar (`datosBono`) lo construye el servidor. |
| `grupo` | La reserva de grupo del pedido (`grupoId`): precio por persona de la opción elegida (`opcionTaller`) × personas. |
| `tarjeta_regalo` | La opción de `/comprar-tarjeta-regalo` (`opcionId`) × plazas. |

Si el importe no coincide con el que enseñaba la pantalla, `ResumenPago` enseña el del servidor y pide confirmar otra vez. El navegador no puede escribir en `pedidosPendientes` (reglas).

**Webhook:** `POST /api/notificacionTPV`

Procesa según `pedidosPendientes/{orderId}.tipo`:

| tipo / flag | Acción webhook |
|-------------|----------------|
| (default) reserva | `marcarReservaComoPagadaPorOrderId` |
| grupo (pago completo) | `marcarReservaGrupoComoPagada` |
| `pago_grupo_individual` | `confirmarPagoIndividualGrupo` |
| `tarjeta_regalo` | `guardarTarjetaRegaloPagada` |
| `esBono: true` | `guardarBonoPagado` |

**Simulación admin:** `POST /api/pago-admin` recibe `orderId` y un token Firebase en `Authorization: Bearer ...`. Solo permite emails de `src/utils/administradores.js` y pedidos pertenecientes al usuario autenticado. Confirma el pedido y registra `simuladoPorAdministrador: true`; no inicia un cargo en Redsys.

---

## Rutas principales

### Usuario

| Ruta | Descripción |
|------|-------------|
| `/portada` | Página de inicio |
| `/login`, `/registro` | Autenticación |
| `/perfil`, `/editar-perfil` | Perfil de usuario |
| `/reserva-*` | Formularios de reserva por clase |
| `/reserva-grupos` | Reserva de grupos |
| `/resumen-pago` | Resumen antes de pagar |
| `/pago/exito`, `/pago/error` | Confirmación / error de pago |
| `/pago-grupo/:grupoId` | Pago individual de plaza en grupo |
| `/comprar-tarjeta-regalo`, `/canjear-tarjeta` | Tarjetas regalo |
| `/usar-bono/:bonoId` | Consumir sesión de bono |

### Admin

Todas protegidas con `<RutaAdmin>` (lista de emails en `src/RutaAdmin.jsx`).

| Ruta | Componente | Función |
|------|------------|---------|
| `/admin-dashboard` | `AdminDashboard` | Hub admin: clases de hoy y mañana, pendientes, últimas compras, próximos 7 días y dinero del mes |
| `/admin-compras` | `AdminCompras` | Todas las compras pagadas, con buscador y filtros |
| `/admin-reservas-nuevo` | `AdminReservasNuevo` | Listado de reservas |
| `/admin-detalle-reserva` | `AdminDetalleReservaNuevo` | Detalle, cancelar, reprogramar |
| `/admin-reservas-grupos` | `AdminReservasGrupos` | Grupos y pagos parciales |
| `/admin-calendario-reservas` | `AdminCalendarioReservas` | Calendario |
| `/admin-historial-nuevo` | `AdminHistorialNuevo` | Historial (sin enlace en dashboard) |
| `/admin-clases-nuevo` | `AdminClasesNuevo` | Gestión de clases |
| `/admin-detalle-clase` | `AdminDetalleClaseNuevo` | Detalle de clase |
| `/admin-usuarios-nuevo` | `AdminUsuariosNuevo` | Usuarios |
| `/admin-detalle-usuario` | `AdminDetalleUsuarioNuevo` | Detalle de usuario |
| `/admin-bonos-nuevo` | `AdminBonosNuevo` | Bonos |
| `/admin-detalle-bono` | `AdminDetalleBonoNuevo` | Detalle de bono |
| `/admin-tarjetas-regalo` | `AdminTarjetasRegalo` | Tarjetas regalo |
| `/admin-detalle-tarjeta-regalo` | `AdminDetalleTarjetaRegaloNuevo` | Detalle tarjeta |
| `/admin-bloqueos-fechas` | `AdminBloqueosFechas` | Bloquear fechas |
| `/admin-habilitar-fechas` | `AdminHabilitarFechas` | Habilitar fechas |

**Acceso admin:** tras login, los usuarios admin ven el botón «Panel admin» en la cabecera (`Header.jsx`). Emails autorizados definidos en `utils/administradores.js`.

---

## Despliegue en Vercel

1. Conectar el repositorio a Vercel.
2. **Framework preset:** Vite
3. **Build command:** `npm run build`
4. **Output directory:** `dist`
5. Configurar variables de entorno (sección anterior).
6. El archivo `vercel.json` define:
   - Rewrites SPA: todas las rutas → `/` (excepto `/api/*`)
   - Cabeceras de seguridad en todas las rutas: `Content-Security-Policy` (solo `frame-ancestors`, `base-uri` y `object-src`: no limita scripts ni estilos), `X-Content-Type-Options`, `Referrer-Policy` y `Permissions-Policy`. HSTS lo pone Vercel.
   - CORS: no hay `Access-Control-Allow-Origin: *`. La web y `/api` van en el mismo dominio; `api/_cors.js` solo da permiso a los orígenes de su lista.

**Dominio de producción:** `www.lapurisimaconchi.com` (desde diciembre de 2026). `lapurisimaconchi.com` y el antiguo `app.lapurisimaconchi.com` redirigen a `www` con un 308 configurado en Vercel (Settings → Domains), también `/api`.

Las URLs de vuelta de Redsys (`UrlOK`, `UrlKO`) salen del dominio desde el que se paga; la del aviso de pago (`MerchantURL`), de `APP_BASE_URL` (`api/crear-sesion.js`). Redsys no sigue redirecciones en el aviso: `APP_BASE_URL` tiene que ser un dominio que sirva `/api` sin redirigir.

### Firebase

- Proyecto: `la-purisima-conchi` (`.firebaserc`)
- `firebase.json` solo despliega las reglas RTDB (`database.rules.json`); no hay Cloud Functions ni hosting
- Reglas de base de datos: gestionar manualmente en [Firebase Console](https://console.firebase.google.com)

---

## Servicios externos

| Servicio | Uso |
|----------|-----|
| **Firebase Auth** | Registro/login de usuarios |
| **Firebase Realtime Database** | Toda la persistencia de datos |
| **Redsys TPV** | Pasarela de pago con tarjeta |
| **Vercel** | Hosting SPA + API serverless |
| **WhatsApp** | Confirmación manual de reservas de grupo (enlace a Berto; no integración API) |

---

## Cuentas y accesos que deben migrarse

Al transferir el proyecto, el nuevo responsable necesitará acceso a:

| Cuenta / recurso | Qué gestiona |
|------------------|--------------|
| **Firebase Console** (`la-purisima-conchi`) | Auth, Realtime Database, reglas, service account |
| **Vercel** | Despliegue, dominio, variables de entorno, functions |
| **Redsys / banco** | TPV, clave secreta, FUC, terminal, URLs de notificación |
| **Dominio** `lapurisimaconchi.com` | DNS en cdmon: `www`, la raíz y `app.` apuntan a Vercel; el correo (`mail`, MX, SPF) va aparte |
| **Emails admin** | Definidos en `utils/administradores.js` |
| **WhatsApp del taller** | Número de Berto usado en reservas de grupo |

### Service account Firebase

La API serverless usa una service account cuyas credenciales van en variables de entorno de Vercel (`FIREBASE_ADMIN_*`). Generar una nueva clave en Firebase Console → Project Settings → Service Accounts si es necesario rotarla.

---

## Puntos de atención para futuros desarrollos

Los siguientes aspectos no impiden el funcionamiento actual de la aplicación y se documentan para facilitar futuras tareas de mantenimiento, evolución o ampliación del proyecto.

### Seguridad y autorización

- **Reglas RTDB no versionadas** en el repositorio. Exportar desde consola y añadir al repo.
- **Admin autorizado por lista de emails en frontend** (`RutaAdmin.jsx`). Ocultar rutas no impide acceso directo al SDK si las reglas RTDB son permisivas. Valorar custom claims de Firebase.
- **`/api/crear-sesion`** no autentica al usuario; el importe proviene del pedido que preparó el servidor (`prepararPago`), nunca del navegador.
- **`/api/disponibilidad`** (pública, sin sesión): guarda 5 segundos en la propia función cada lectura de la base de datos, así que cambiar los parámetros de la URL no obliga a leer otra vez todas las reservas, y limita a 120 consultas por minuto y por IP (nodo `limitesDisponibilidad`). El cron semanal (`api/limpiar-invitados.js`) borra los contadores de los límites con más de un día.
- **Códigos de tarjeta regalo:** `REGALO-` y 10 caracteres de `crypto` (`api/_codigosTarjeta.js`); los antiguos de 6 siguen valiendo. Comprobar o canjear un código tiene límite por IP (`api/_limiteIntentos.js`, nodo `limitesTarjetaRegalo`, solo servidor): 30 intentos cada 15 minutos y 8 códigos inexistentes por hora.

### Redsys (ver sección específica más abajo)

- La integración funciona en producción con HMAC_SHA256_V1.
- El webhook solo confirma pedidos con la firma de Redsys válida (detalle en notas Redsys).

### Reservas de grupo (ver sección específica)

- Los grupos en pago individual tienen lógica propia y plazo de 72 horas.
- El contador de plazas de reservas individuales (`contarPlazasDia.js`) **no incluye** grupos parcialmente pagados en `reservasGrupos/`.

### Código y mantenimiento

- **~25 archivos `Reserva*.jsx`** con lógica duplicada (~600–800 líneas cada uno). Un cambio transversal requiere tocar muchos archivos.
- **Archivos legacy** en repo: pantallas de siempre (`Reserva*.jsx`).
- **Rutas Firebase duplicadas** para tarjetas: `tarjetasRegalo` vs `tarjetas_regalo` (nodo antiguo: ya no lo usa el código, solo queda su regla).
- **Estados inconsistentes** en capitalización (`Pendiente` vs `pendiente_pago_individual`).

### PWA

- Manifest presente; **sin service worker**. No hay soporte offline.

---

## Notas sobre Redsys

> **Estado actual:** la integración Redsys está **operativa** en producción a través de `api/crear-sesion.js` y `api/notificacionTPV.js`.

**Archivos activos (producción):**

- `api/crear-sesion.js` — crea sesión, firma HMAC_SHA256_V1, redirect al TPV
- `api/notificacionTPV.js` — webhook de notificación de pago
- `api/_firmaRedsys.js` — la firma, compartida por los dos

**Firma del aviso:** `api/notificacionTPV.js` calcula la firma de Redsys (clave del pedido con 3DES a partir de `Ds_Order` y HMAC-SHA256 de `Ds_MerchantParameters`, comparada en base64 URL) y solo confirma el pedido si coincide, la respuesta es de pago (`Ds_Response` 0–99) y el importe es el del pedido. Si la firma no coincide responde 403, no confirma nada y deja `firmaValida: false`, `firmaError` y `avisoRechazadoEn` en `pedidosPendientes/{orderId}`: si aparecen en pedidos pagados de verdad, la `REDSYS_SECRET_KEY` de ese entorno no es la del TPV. **Cualquier cambio en la firma debe probarse antes en staging con el TPV de pruebas.**

**FUC y terminal** están parcialmente hardcodeados en `crear-sesion.js`. Migrar a variables de entorno si se cambia de comercio o entorno.

---

## Notas sobre reservas de grupo con pago individual

Flujo resumido:

1. Organizador crea reserva en `/reserva-grupos` con modo **"Dividir el pago entre asistentes"**.
2. Se genera enlace `/pago-grupo/{grupoId}` con plazo de **72 horas** (`fechaLimitePago`).
3. Cada asistente paga su plaza sin login.
4. El webhook incrementa `plazasPagadas` en `reservasGrupos/{grupoId}`.
5. Cuando `plazasPagadas >= plazas`, el grupo pasa a `Confirmada`.

**Comportamientos a tener en cuenta:**

- El organizador **también debe pagar** su plaza desde el mismo enlace (documentado en pantalla post-creación y en perfil).
- Los incrementos de `plazasPagadas` en el webhook son **read-modify-write** sin transacciones Firebase.
- Los grupos en pago parcial **no restan aforo** en `contarPlazasDia.js` (solo cuenta `reservas/` confirmadas). Si aumenta el uso de grupos grandes, conviene revisar esta lógica.
- La caducidad de 72 h se valida en cliente (`PagoGrupoIndividual.jsx`); no hay job automático que marque `cancelada_por_caducidad` en servidor.

---

## Mejoras futuras recomendadas

Priorizadas por impacto, sin orden estricto:

1. Versionar y endurecer `database.rules.json` + custom claims admin
2. Extraer componente/hook genérico de reserva para eliminar duplicación
3. Añadir `.env.example` y migrar config Firebase a variables `VITE_*`
4. Unificar estados (`Confirmada`/`confirmada`) y rutas `tarjetasRegalo`
5. Transacciones RTDB en pagos de grupo individual
6. Revisar bloqueo de aforo para grupos en pago parcial
7. Completar PWA con service worker o documentar que no es offline
8. Eliminar archivos legacy del repositorio (pantallas de siempre `Reserva*.jsx`)
10. Añadir tests mínimos en webhook y conteo de plazas
11. Unificar panel admin (un solo dashboard, sidebar, enlazar historial)
12. Centralizar lista de admins (env var o nodo RTDB protegido)
13. TypeScript gradual en `utils/` y modelos de datos

---

## Guía para el desarrollador: qué NO tocar sin probar

| Área | Riesgo | Recomendación |
|------|--------|---------------|
| `api/notificacionTPV.js` | Confirmación de todos los pagos | No modificar sin entorno test Redsys + verificar firma |
| `api/crear-sesion.js` | Redirect al TPV | Probar con importe mínimo en test antes de desplegar |
| `utils/contarPlazasDia.js` | Disponibilidad de plazas | Cualquier cambio afecta sobreventa/subventa |
| `Reserva*.jsx` (todos) | Lógica duplicada | Cambiar uno implica revisar los ~25 equivalentes |
| Reglas Firebase (consola) | Seguridad de toda la app | Exportar backup antes de cambiar |
| `pedidosPendientes/` schema | Webhook depende de la estructura | No renombrar campos sin actualizar webhook |
| Dominio de producción (`www.lapurisimaconchi.com`) | Aviso de pago de Redsys | `APP_BASE_URL` debe servir `/api` sin redirigir; buscar el dominio en el proyecto antes de cambiarlo |

### Checklist antes de desplegar cambios sensibles

- [ ] `npm run build` sin errores
- [ ] Probar login, reserva, resumen de pago (sin completar TPV si no es necesario)
- [ ] Si se tocó pagos: transacción test en Redsys + verificar webhook en logs Vercel
- [ ] Si se tocó plazas: reservar en fecha con aforo limitado y verificar contador
- [ ] Si se tocó admin: probar acceso con usuario admin y no-admin

---

## Documentación adicional

| Recurso | Ubicación |
|---------|-----------|
| Manual de usuario | `docs/Manual_La_Purisima_Conchi.html` |
| Manual admin (premium) | `docs/Manual_La_Purisima_Conchi_Premium.html` |
| Router completo | `src/App.jsx` |

---

## Contacto y negocio

**Taller:** La Purísima Conchi  
**App:** TuTurno PWA  
**WhatsApp reservas grupo:** número de Berto configurado en `ReservaGrupos.jsx` (`WHATSAPP_BERTO`)

---

*Última actualización de este README: entrega del proyecto — junio 2026.*
