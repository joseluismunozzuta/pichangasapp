import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/lib/hooks";
import { Header } from "@/components/Header";
import { AppNudges } from "@/components/AppNudges";

const barlow = Barlow({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-barlow" });
const condensed = Barlow_Condensed({ subsets: ["latin"], weight: ["600", "700", "800"], variable: "--font-barlow-condensed" });

export const metadata: Metadata = {
  title: { default: "Pichangas PUCP", template: "%s · Pichangas PUCP" },
  description: "Arma la pichanga, confirma en un toque y mira cómo quedan los equipos en la cancha.",
  metadataBase: new URL(process.env.URL || process.env.APP_URL || "http://localhost:3000"),
  appleWebApp: { capable: true, title: "Pichangas", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#060e1d", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${barlow.variable} ${condensed.variable}`}>
      <body>
        <AuthProvider>
          <Header />
          <main className="container">
            <AppNudges />
            {children}
          </main>
        </AuthProvider>
      </body>
    </html>
  );
}
