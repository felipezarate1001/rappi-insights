import type { Metadata, Viewport } from "next";
import { Inter, Poppins } from "next/font/google";
import "./globals.css";

const poppins = Poppins({ variable: "--font-poppins", subsets: ["latin"], weight: ["500", "600", "700"] });
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "Rappi Insights · Disponibilidad de tiendas", template: "%s · Rappi Insights" },
  description:
    "Dashboard analítico y asistente con IA (Rappi AI) para explorar la disponibilidad histórica de tiendas. Prueba técnica RappiMakers 2026.",
  applicationName: "Rappi Insights",
  authors: [{ name: "Prueba técnica independiente — RappiMakers 2026" }],
  openGraph: {
    type: "website",
    locale: "es_CO",
    siteName: "Rappi Insights",
    title: "Rappi Insights · Disponibilidad de tiendas",
    description: "Visualiza y conversa con los datos de disponibilidad de tiendas usando Rappi AI.",
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#ff441f",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-CO" className={`${poppins.variable} ${inter.variable} h-full`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
