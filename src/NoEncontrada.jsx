import React from "react";
import { Link } from "react-router-dom";
import { NoIndexar } from "./utils/seo";

// Accesos a lo que suele buscar quien llega por un enlace antiguo
const ACCESOS = [
  { to: "/regalar-taller", titulo: "Regalar un taller", texto: "Tarjetas regalo" },
  { to: "/grupos", titulo: "Reservas para grupos", texto: "Desde 3 personas" },
  { to: "/gestionar-reserva", titulo: "Gestionar mi reserva", texto: "Cambiar fecha o canjear" },
];

// Ruta que no existe (enlaces antiguos de Google, direcciones mal escritas). Hay quien
// pensaba que la web estaba caída al ver un «404» suelto, así que no se enseña el número:
// se dice que la web funciona y se ofrece a dónde ir, con «Ir a la portada» como principal.
// Responde 200 (SPA), así que lleva «noindex» para que Google no la dé por «Soft 404».
export default function NoEncontrada() {
  return (
    <div className="bg-crema min-h-[70vh] flex items-center justify-center px-4 py-10 font-sans">
      <NoIndexar />
      <div className="bg-white max-w-lg w-full rounded-2xl shadow-md p-6 md:p-8 text-tinta text-center">
        <img
          src="/img/logoPCsin.png"
          alt=""
          className="h-20 w-auto mx-auto mb-4"
          decoding="async"
        />
        <h1 className="text-2xl md:text-[1.7rem] font-bold font-serif leading-tight mb-3">
          Esta página ha cambiado de sitio
        </h1>
        <p className="text-tinta-suave mb-6">
          El enlace es antiguo o está mal escrito, pero la web funciona con normalidad y puedes
          reservar como siempre.
        </p>

        <Link
          to="/portada"
          className="block w-full bg-terracota hover:bg-terracota-oscuro text-white font-semibold rounded-full px-6 py-3 shadow-md transition"
        >
          Ir a la portada
        </Link>

        <div className="grid gap-3 sm:grid-cols-3 mt-4">
          {ACCESOS.map((a) => (
            <Link
              key={a.to}
              to={a.to}
              className="rounded-xl border border-linea px-3 py-3 hover:border-mostaza hover:bg-crema transition"
            >
              <span className="block font-semibold text-sm">{a.titulo}</span>
              <span className="block text-xs text-tinta-suave mt-0.5">{a.texto}</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
