import "@fontsource-variable/inter";
import "./globals.css";
import Providers from "@/components/Providers";

export const metadata = {
  title: "Touchline: grassroots live scores",
  description: "Live scores, fixtures and tables for grassroots football tournaments.",
  applicationName: "Touchline",
  appleWebApp: {
    capable: true,
    title: "Touchline",
    statusBarStyle: "default",
  },
};

export const viewport = {
  themeColor: "#101211",
  viewportFit: "cover",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: `try { var mode = localStorage.getItem("touchline-theme"); if (mode === "light" || mode === "dark") { document.documentElement.dataset.theme = mode; document.documentElement.style.colorScheme = mode; } } catch (_) {}` }} /></head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
