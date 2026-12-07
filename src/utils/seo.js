// Etiquetas para Google en una SPA: todas las rutas sirven el mismo index.html con
// estado 200, así que la canónica y el «noindex» se ponen desde aquí al navegar.
import { useEffect } from "react";

// Dominio de producción (ver robots.txt y sitemap.xml): la canónica apunta siempre aquí,
// también desde staging o desde el antiguo app.lapurisimaconchi.com.
export const URL_WEB = "https://www.lapurisimaconchi.com";

// Ruta canónica: sin parámetros, sin barra final y con "/" igual a "/portada"
// (la raíz redirige a la portada).
export function rutaCanonica(pathname) {
  let ruta = String(pathname || "/").split(/[?#]/)[0] || "/";
  if (ruta.length > 1) ruta = ruta.replace(/\/+$/, "");
  if (ruta === "" || ruta === "/") ruta = "/portada";
  return `${URL_WEB}${ruta}`;
}

export function ponerCanonica(pathname) {
  if (typeof document === "undefined") return;
  let enlace = document.head.querySelector('link[rel="canonical"]');
  if (!enlace) {
    enlace = document.createElement("link");
    enlace.setAttribute("rel", "canonical");
    document.head.appendChild(enlace);
  }
  enlace.setAttribute("href", rutaCanonica(pathname));
}

// Mientras está montada, la página lleva <meta name="robots" content="noindex">.
// Para pantallas de error o vacías que responden 200 (si no, Google las da por «Soft 404»).
let montadas = 0;

export function useNoIndexar(activo = true) {
  useEffect(() => {
    if (!activo || typeof document === "undefined") return undefined;
    montadas += 1;
    let meta = document.head.querySelector('meta[name="robots"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "robots");
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", "noindex");
    return () => {
      montadas -= 1;
      if (montadas <= 0) {
        montadas = 0;
        document.head.querySelector('meta[name="robots"]')?.remove();
      }
    };
  }, [activo]);
}

export function NoIndexar() {
  useNoIndexar(true);
  return null;
}
