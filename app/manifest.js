export default function manifest() {
  return {
    name: "Touchline",
    short_name: "Touchline",
    description: "Live grassroots football scores, fixtures, results and alerts.",
    start_url: "/",
    display: "standalone",
    background_color: "#0D1512",
    theme_color: "#0D1512",
    icons: [
      {
        src: "/touchline-launch-icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any maskable",
      },
    ],
  };
}
