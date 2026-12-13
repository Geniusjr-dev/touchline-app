export const IMEC_ID = "013f3c6e-4aa1-486f-a0f9-1d031265655e";

export function competitionLabel(name, id) {
  if (id === IMEC_ID || name?.trim().toLowerCase() === "ijon memorial championship") return "IMEC";
  return shortBowmarieName(name);
}

// Display alias only: preserve competition IDs, official database names and links.
export function shortBowmarieName(name) {
  return /^bowmarie community gala$/i.test(String(name || "").trim()) ? "Bowmarie Gala" : name;
}
