import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/hooks";
import { Header } from "@/components/Header";

export const metadata: Metadata = {
  title: { default: "Pichanga", template: "%s · Pichanga" },
  description: "Arma tu pichanga, confirma en un toque y mira cómo quedan los equipos.",
  metadataBase: new URL(process.env.URL || process.env.APP_URL || "http://localhost:3000"),
};

export const viewport: Viewport = { themeColor: "#0b1410", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <AuthProvider>
          <Header />
          <main className="container">{children}</main>
        </AuthProvider>
      </body>
    </html>
  );
}
