import { ImageResponse } from "next/og";
import { MOUSTACHE_PATH } from "@/components/brand/Brand";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#FF441F" }}>
        <svg width="132" height="58" viewBox="0 8 64 28">
          <path d={MOUSTACHE_PATH} fill="#fff" />
        </svg>
      </div>
    ),
    size,
  );
}
