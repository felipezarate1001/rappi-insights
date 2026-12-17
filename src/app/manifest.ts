import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Rappi Insights",
    short_name: "Insights",
    description: "Disponibilidad histórica de tiendas con Rappi AI",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f6f8",
    theme_color: "#ff441f",
    lang: "es-CO",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
