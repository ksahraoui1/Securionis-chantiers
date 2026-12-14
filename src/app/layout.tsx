import type { Metadata, Viewport } from "next";
import { SwRegister } from "@/components/ui/sw-register";
import "./globals.css";
import { NOM_MARQUE } from "@/lib/marque";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: NOM_MARQUE,
  description: "Contrôle de chantiers SST — la plateforme suisse du chantier",
  manifest: "/manifest.json",
  icons: { icon: "/marque/favicon-32.png", apple: "/marque/app-180.png" },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: NOM_MARQUE,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#002855",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr">
      <body className="font-sans antialiased">
        <SwRegister />
        {children}
      </body>
    </html>
  );
}
