import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TabCheck",
  description:
    "Plan your budget, log spending and share a clear check-in. A little more clarity for your household, yourself or your team.",
  icons: {
    icon: "/fennuma.svg",
    shortcut: "/fennuma.svg",
  },
  appleWebApp: {
    capable: true,
    title: "TabCheck",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  // vinext's viewport shim does not emit viewportFit. Suppress its default
  // tag and use the complete, shared phone viewport below (one tag only).
  width: undefined,
  initialScale: undefined,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#0E0E10" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" /></head>
      <body>{children}</body>
    </html>
  );
}
