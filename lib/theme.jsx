"use client";
import { createContext, useContext, useEffect, useLayoutEffect, useState } from "react";

export const THEMES = {
  dark: {
    bg: "#0D1512", card: "#18221D", divider: "#303D35", text: "#F4F7F4", dim: "#BAC6BE",
    faint: "#AEBBB3", tab: "#BEC9C2", pill: "#26332D", pillBorder: "#3D4C43", nav: "#18221D",
    navText: "#BEC9C2", accent: "#A7D1B6", green: "#86D8A4", red: "#FF9297", yellow: "#F2D15B", warningText: "#F4D76F",
    blue: "#9AC7FA", rateGreen: "#75C895", chip: "#29362F", seg: "#111B16", segActive: "#29362F",
    groupHead: "#202D25", pitch1: "#1C3427", pitch2: "#213A2B", pitchLine: "rgba(255,255,255,0.18)",
    disc: "#173321", drawPill: "#65736B", track: "#344039", hl: "#20382A", win: "#82CFA1", loss: "#EF8085",
    page: "#0D1512",
  },
  light: {
    bg: "#EEF1EF", card: "#FFFFFF", divider: "#DDE3DF", text: "#17231C", dim: "#515F56",
    faint: "#56645B", tab: "#515F56", pill: "#E4EBE6", pillBorder: "#D0DAD3", nav: "#FFFFFF",
    navText: "#515F56", accent: "#165638", green: "#22623C", red: "#A52334", yellow: "#D3A81D", warningText: "#705400",
    blue: "#16558E", rateGreen: "#22623C", chip: "#E9EEEA", seg: "#E4EBE6", segActive: "#FFFFFF",
    groupHead: "#F5F7F5", pitch1: "#22844F", pitch2: "#207C49", pitchLine: "rgba(255,255,255,0.30)",
    disc: "#1C633D", drawPill: "#69756E", track: "#DDE4DF", hl: "#E4F0E7", win: "#22623C", loss: "#A52334",
    page: "#EEF1EF",
  },
};

const ThemeCtx = createContext({ mode: "dark", t: THEMES.dark, toggle: () => {} });
const themeStorageKey = "touchline-theme";

export function ThemeProvider({ children }) {
  const [mode, setMode] = useState("dark");
  const [restored, setRestored] = useState(false);

  useLayoutEffect(() => {
    try {
      const savedMode = window.localStorage.getItem(themeStorageKey);
      if (savedMode === "light" || savedMode === "dark") setMode(savedMode);
    } catch {
      // The app still works when browser storage is unavailable.
    }
    setRestored(true);
  }, []);

  useEffect(() => {
    if (!restored) return;
    try {
      window.localStorage.setItem(themeStorageKey, mode);
    } catch {
      // Keep the selected theme in memory when browser storage is unavailable.
    }
    document.documentElement.style.background = THEMES[mode].bg;
    document.body.style.background = THEMES[mode].bg;
    document.documentElement.style.colorScheme = mode;
    document.documentElement.dataset.theme = mode;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEMES[mode].bg);
  }, [mode, restored]);

  const value = {
    mode,
    t: THEMES[mode],
    setMode,
    toggle: () => setMode((current) => (current === "dark" ? "light" : "dark")),
  };
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}
export const useTheme = () => useContext(ThemeCtx);
