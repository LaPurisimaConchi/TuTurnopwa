// src/components/VentaAdmin.jsx
// Bloque del resumen de pago que solo ve un administrador (no pasa por el TPV): para
// quién es la compra, cómo se ha cobrado, el importe y si se envía la confirmación.
import React, { useEffect, useMemo, useState } from "react";
import { get, ref } from "firebase/database";
import { dbRealtime } from "../firebase";
import { COBROS, cobroPorId } from "../utils/ventaAdmin";
import { euros } from "../utils/formatoPrecio";

const campo = "w-full rounded-xl border border-linea bg-white px-3 py-2 text-sm text-tinta";

function Opcion({ activa, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activa}
      className={`rounded-xl border px-3 py-2 text-sm font-semibold ${
        activa ? "border-mostaza bg-mostaza-suave text-tinta" : "border-linea bg-white text-tinta-suave"
      }`}
    >
      {children}
    </button>
  );
}

export default function VentaAdmin({ venta, onChange, total, esBono = false }) {
  const [usuarios, setUsuarios] = useState(null);
  const [busqueda, setBusqueda] = useState("");
  const paraCliente = venta.destino === "cliente";
  const cobro = cobroPorId(venta.cobro);

  // Las cuentas se leen solo al elegir «Para un cliente» (los invitados no cuentan)
  useEffect(() => {
    if (!paraCliente || usuarios) return;
    get(ref(dbRealtime, "usuarios"))
      .then((snap) => {
        const lista = [];
        snap.forEach((hijo) => {
          const u = hijo.val() || {};
          if (u.invitado === true || !u.email) return;
          lista.push({
            uid: hijo.key,
            nombre: u.nombre || u.displayName || "",
            email: u.email,
            telefono: u.telefono || u.phoneNumber || "",
          });
        });
        setUsuarios(lista);
      })
      .catch((error) => {
        console.error("No se pudieron leer los usuarios:", error);
        setUsuarios([]);
      });
  }, [paraCliente, usuarios]);

  const coincidencias = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    if (texto.length < 2) return [];
    return (usuarios || [])
      .filter((u) => `${u.nombre} ${u.email} ${u.telefono}`.toLowerCase().includes(texto))
      .slice(0, 5);
  }, [usuarios, busqueda]);

  const cambiar = (cambios) => onChange({ ...venta, ...cambios });
  const cambiarCliente = (cambios) => cambiar({ cliente: { ...venta.cliente, ...cambios } });

  return (
    <fieldset className="mb-4 rounded-xl border border-linea bg-crema p-3 text-left space-y-3">
      <legend className="px-1 text-xs font-bold uppercase tracking-wide text-terracota">
        Solo administradores
      </legend>

      <div>
        <p className="mb-1 text-sm font-semibold text-tinta">¿Para quién es?</p>
        <div className="grid grid-cols-2 gap-2">
          <Opcion
            activa={paraCliente}
            // Con un cliente hay que decir cómo ha pagado: no se da nada por hecho
            onClick={() => !paraCliente && cambiar({ destino: "cliente", cobro: "" })}
          >
            Para un cliente
          </Opcion>
          <Opcion
            activa={!paraCliente}
            onClick={() => paraCliente && cambiar({ destino: "propia", cobro: "prueba" })}
          >
            Para mí / prueba
          </Opcion>
        </div>
      </div>

      {paraCliente && (
        <div className="space-y-2">
          <input
            type="search"
            className={campo}
            placeholder="Buscar cuenta (nombre o correo)"
            aria-label="Buscar una cuenta"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
          {coincidencias.length > 0 && (
            <ul className="rounded-xl border border-linea bg-white divide-y divide-linea">
              {coincidencias.map((u) => (
                <li key={u.uid}>
                  <button
                    type="button"
                    className="w-full px-3 py-2 text-left text-sm text-tinta hover:bg-mostaza-suave"
                    onClick={() => {
                      cambiarCliente({ nombre: u.nombre, email: u.email, telefono: u.telefono });
                      setBusqueda("");
                    }}
                  >
                    <strong>{u.nombre || "Sin nombre"}</strong>
                    <span className="block text-xs text-tinta-suave break-all">{u.email}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <input
            className={campo}
            placeholder="Nombre y apellidos"
            aria-label="Nombre del cliente"
            autoComplete="off"
            value={venta.cliente.nombre}
            onChange={(e) => cambiarCliente({ nombre: e.target.value })}
          />
          <input
            type="email"
            className={campo}
            placeholder="Correo"
            aria-label="Correo del cliente"
            autoComplete="off"
            value={venta.cliente.email}
            onChange={(e) => cambiarCliente({ email: e.target.value })}
          />
          <input
            type="tel"
            className={campo}
            placeholder="Teléfono"
            aria-label="Teléfono del cliente"
            autoComplete="off"
            value={venta.cliente.telefono}
            onChange={(e) => cambiarCliente({ telefono: e.target.value })}
          />
          <p className="text-xs text-tinta-suave">
            {esBono
              ? "El bono se guarda en su perfil: el correo tiene que ser el de una cuenta registrada."
              : "Si el correo tiene cuenta, aparecerá en su perfil. Si no, podrá gestionarlo con su código y ese correo."}
          </p>
        </div>
      )}

      <label className="block text-sm font-semibold text-tinta">
        ¿Cómo se ha cobrado?
        <select
          className={`${campo} mt-1 font-normal`}
          value={venta.cobro}
          onChange={(e) => cambiar({ cobro: e.target.value })}
        >
          <option value="">-- Elige --</option>
          {COBROS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.etiqueta}
              {c.cuenta ? "" : " (no cuenta en ingresos)"}
            </option>
          ))}
        </select>
      </label>

      {cobro?.cuenta && (
        <label className="block text-sm font-semibold text-tinta">
          Importe cobrado (€)
          <input
            className={`${campo} mt-1 font-normal`}
            inputMode="decimal"
            placeholder={total > 0 ? euros(total) : ""}
            value={venta.importe}
            onChange={(e) => cambiar({ importe: e.target.value })}
          />
          <span className="mt-1 block text-xs font-normal text-tinta-suave">
            Déjalo vacío si has cobrado el precio completo.
          </span>
        </label>
      )}

      <label className="flex items-center gap-2 text-sm text-tinta">
        <input
          type="checkbox"
          checked={venta.enviarCorreo}
          onChange={(e) => cambiar({ enviarCorreo: e.target.checked })}
        />
        Enviar la confirmación {paraCliente ? "al cliente" : "a mi correo"}
      </label>
    </fieldset>
  );
}
