// Keep competition colours recognisable while ensuring white header text
// remains readable. This affects presentation only, not saved club colours.
export function relativeLuminance(hex) {
  const channels = hex.slice(1).match(/../g).map((part) => parseInt(part, 16) / 255);
  const [r, g, b] = channels.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function competitionHeaderColour(value) {
  const colour = /^#[0-9a-f]{6}$/i.test(value || "") ? value : "#164B35";
  const rgb = colour.slice(1).match(/../g).map((part) => parseInt(part, 16));
  for (let step = 0; step <= 20; step += 1) {
    const shade = `#${rgb.map((channel) => Math.round(channel * (1 - step / 20)).toString(16).padStart(2, "0")).join("")}`;
    if (1.05 / (relativeLuminance(shade) + 0.05) >= 5.5) return shade;
  }
  return "#164B35";
}
