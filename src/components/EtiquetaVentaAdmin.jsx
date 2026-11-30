// Etiqueta del panel para lo que vendió un administrador sin pasar por el TPV: cómo se
// cobró y cuánto cuenta. En los ingresos solo suma lo que dice `importe`.
import { cobroPorId } from "../utils/ventaAdmin";
import { euros } from "../utils/formatoPrecio";
import { fechaHoraLegible } from "../utils/formatoFecha";

export default function EtiquetaVentaAdmin({ venta, style }) {
  if (!venta) return null;

  const cobro = cobroPorId(venta.cobro);
  const nombre = cobro?.corta || cobro?.etiqueta || "Venta del panel";
  const cuenta = venta.cuentaIngresos === true;

  return (
    <span
      title={`Registrada por ${venta.registradaPor || "Administración"} el ${fechaHoraLegible(venta.registradaEn)}${
        cuenta ? "" : ". No cuenta en los ingresos"
      }`}
      style={{
        display: "inline-block",
        marginLeft: 6,
        padding: "1px 8px",
        borderRadius: 999,
        border: `1px solid ${cuenta ? "#4d7c4d" : "#9a9a9a"}`,
        background: cuenta ? "#e8f3e4" : "#efefef",
        color: cuenta ? "#2f5d2f" : "#555555",
        fontSize: 11,
        fontWeight: 700,
        lineHeight: 1.6,
        verticalAlign: "middle",
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {cuenta && Number(venta.importe) > 0 ? `${nombre} · ${euros(venta.importe)}` : nombre}
    </span>
  );
}
