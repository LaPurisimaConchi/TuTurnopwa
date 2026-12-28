// src/utils/plegar.js
// Animación de lo que aparece y desaparece en una lista: se despliega o se pliega su altura y
// el hueco que deja, para que lo de debajo no dé un salto. Respeta «reducir movimiento».
import { useLayoutEffect, useRef } from "react";

export const MS_PLEGAR = 320;

const sinMovimiento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function fotogramas(bloque) {
  const { marginTop } = getComputedStyle(bloque);
  const siguiente = bloque.nextElementSibling;
  const anterior = bloque.previousElementSibling;
  // El hueco con lo de debajo: el `gap` de las filas o, en el primer apartado, el margen del
  // siguiente (que lo pierde al pasar a ser el primero)
  let hueco = "0px";
  if (bloque.matches("li")) hueco = `-${parseFloat(getComputedStyle(bloque.parentElement).rowGap) || 0}px`;
  else if (siguiente?.className === bloque.className && anterior?.className !== bloque.className)
    hueco = `-${getComputedStyle(siguiente).marginTop}`;

  return [
    { height: `${bloque.offsetHeight}px`, opacity: 1, marginTop, marginBottom: "0px", overflow: "hidden" },
    { opacity: 0, offset: 0.5 },
    { height: "0px", opacity: 0, marginTop: "0px", marginBottom: hueco, overflow: "hidden" },
  ];
}

// Pliega los bloques antes de quitarlos. Devuelve { fin, deshacer }: `fin` se cumple cuando ya
// se pueden quitar y `deshacer` los vuelve a enseñar si al final no se quitan.
export function plegar(...bloques) {
  if (sinMovimiento()) return { fin: Promise.resolve(), deshacer: () => {} };
  const animaciones = bloques
    .filter(Boolean)
    .map((b) => b.animate(fotogramas(b), { duration: MS_PLEGAR, easing: "ease-in-out", fill: "forwards" }));
  return {
    // Un temporizador y no `animacion.finished`, que se retrasa si el navegador no está pintando
    fin: new Promise((listo) => setTimeout(listo, MS_PLEGAR)),
    deshacer: () => animaciones.forEach((a) => a.cancel()),
  };
}

// Despliega los elementos `[data-plegable]` que van apareciendo dentro del contenedor (ref). Lo
// que ya estaba la primera vez no se anima, ni lo que llega dentro de otro que también es nuevo.
export function useDesplegarNuevos(contenedor) {
  const conocidos = useRef(null);

  useLayoutEffect(() => {
    if (!contenedor.current) {
      conocidos.current = null;
      return;
    }
    const actuales = [...contenedor.current.querySelectorAll("[data-plegable]")];
    const antes = conocidos.current;
    conocidos.current = new Set(actuales);
    if (!antes || sinMovimiento()) return;

    const nuevos = actuales.filter((el) => !antes.has(el));
    nuevos
      .filter((el) => !nuevos.some((otro) => otro !== el && otro.contains(el)))
      // Primero se mide todo y luego se anima
      .map((el) => [el, fotogramas(el)])
      .forEach(([el, pasos]) => {
        const animacion = el.animate(pasos, {
          duration: MS_PLEGAR,
          easing: "ease-in-out",
          direction: "reverse",
        });
        // Si el navegador no está pintando, la animación se para al principio y no se vería nada
        setTimeout(() => animacion.cancel(), MS_PLEGAR * 2);
      });
  });
}
