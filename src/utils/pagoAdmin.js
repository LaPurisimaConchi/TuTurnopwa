import { getAuth } from "firebase/auth";
import { esAdministrador } from "./administradores";

// `compra`: para quién es y cómo se ha cobrado (components/VentaAdmin.jsx). Devuelve
// false si no es un administrador y, si lo es, la respuesta del servidor.
export async function simularPagoAdmin(orderId, compra) {
  const user = getAuth().currentUser;
  if (!esAdministrador(user)) return false;

  const token = await user.getIdToken();
  const response = await fetch("/api/pago-admin", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ orderId, compra }),
  });

  if (!response.ok) {
    const detalle = await response.text();
    throw new Error(detalle || `No se pudo simular el pago (${response.status}).`);
  }

  return response.json().catch(() => ({ ok: true }));
}
