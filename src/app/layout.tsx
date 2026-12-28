import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { getLocale } from "@/lib/locale";
import { LocaleProvider } from "@/components/locale-provider";
import { ToastProvider } from "@/components/toast-provider";
import "./globals.css";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: {
    default: "Animoteca — Sua coleção de animes",
    template: "%s · Animoteca",
  },
  description:
    "Sua prateleira de animes: assistindo, quero ver, concluído — com status e nota.",
  manifest: "/manifest.webmanifest",
  applicationName: "Animoteca",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Animoteca",
  },
  icons: {
    icon: [
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
      title: "Animoteca — Sua coleção de animes",
    description:
      "Assistindo, quero ver, concluído: status e nota, só isso.",
    type: "website",
    locale: "pt_BR",
    siteName: "Animoteca",
  },
};

export const viewport: Viewport = {
  themeColor: "#0e1120",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={cn("dark", "font-sans")}>
      <body className="app-body">
        <LocaleProvider initialLocale={locale}><ToastProvider>{children}</ToastProvider></LocaleProvider>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
