import { ImageResponse } from "next/og";
import { MOUSTACHE_PATH } from "@/components/brand/Brand";

export const alt = "Rappi Insights — disponibilidad de tiendas con Rappi AI";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#FF441F", padding: 72, color: "#fff", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <svg width="120" height="52" viewBox="0 8 64 28">
            <path d={MOUSTACHE_PATH} fill="#fff" />
          </svg>
          <div style={{ fontSize: 44, fontWeight: 700, letterSpacing: -1 }}>Rappi Insights</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>Disponibilidad de tiendas,</div>
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2, color: "#FFE3DA" }}>explicada con datos y Rappi AI.</div>
        </div>
        <div style={{ fontSize: 26, opacity: 0.85 }}>Prueba técnica independiente · RappiMakers 2026</div>
      </div>
    ),
    size,
  );
}
