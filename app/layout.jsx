import "@fontsource-variable/inter";
import "./globals.css";
import Providers from "@/components/Providers";

export const metadata = {
  title: { default: "Touchline \u2014 Live grassroots football scores", template: "%s · Touchline" },
  description: "Live grassroots football scores, fixtures, results and tables.",
  icons: { icon: [{ url: "/touchline-launch-icon.svg", type: "image/svg+xml" }], apple: "/apple-icon" },
  openGraph: {
    type: "website",
    siteName: "Touchline",
    title: "Touchline \u2014 Live grassroots football scores",
    description: "Fixtures, results and live scores from grassroots football.",
    images: [{ url: "https://touchline-app-jet.vercel.app/touchline-share.png", width: 1200, height: 630, alt: "Touchline \u2014 Live grassroots football scores" }],
  },
  twitter: { card: "summary_large_image", title: "Touchline \u2014 Live grassroots football scores", description: "Fixtures, results and live scores from grassroots football.", images: ["https://touchline-app-jet.vercel.app/touchline-share.png"] },
  applicationName: "Touchline",
  appleWebApp: {
    capable: true,
    title: "Touchline",
    statusBarStyle: "default",
  },
};

export const viewport = {
  themeColor: "#0D1512",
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
