import type { Metadata, Viewport } from "next";
import { getLocale } from "@/lib/locale";
import { LocaleProvider } from "@/components/locale-provider";
import { ToastProvider } from "@/components/toast-provider";
import "./globals.css";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: {
    default: "Anime Plays — Seu diário de animes",
    template: "%s · Anime Plays",
  },
  description:
    "Sua prateleira de animes: assistindo, quero ver, concluído — com status e nota.",
  manifest: "/manifest.webmanifest",
  applicationName: "Anime Plays",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Anime Plays",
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
      title: "Anime Plays — Diário de animes",
    description:
      "Assistindo, quero ver, concluído: status e nota, só isso.",
    type: "website",
    locale: "pt_BR",
    siteName: "Anime Plays",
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
      </body>
    </html>
  );
}
