"use client";
import { createContext, useContext, useEffect, useState } from "react";

export const THEMES = {
  dark: {
    bg: "#101211", card: "#1B1E1D", divider: "#2B302E", text: "#F5F5F5", dim: "#A3A7A5",
    faint: "#838985", tab: "#A3A7A5", pill: "#292E2B", pillBorder: "#353B37", nav: "#1B1E1D",
    navText: "#A3A7A5", accent: "#35C77A", green: "#3FC463", red: "#F04444", yellow: "#F5C518",
    blue: "#1E9BF0", rateGreen: "#2FA85A", chip: "#292E2B", seg: "#141715", segActive: "#292E2B",
    groupHead: "#1B1E1D", pitch1: "#1B1B1B", pitch2: "#202020", pitchLine: "rgba(255,255,255,0.11)",
    disc: "#0E2C1A", drawPill: "#5B6069", track: "#2C2F33", hl: "#1C2A22", win: "#3FC463", loss: "#F04444",
    page: "#101211",
  },
  light: {
    bg: "#F3F4F5", card: "#FFFFFF", divider: "#E8E9EB", text: "#181818", dim: "#62676C",
    faint: "#737980", tab: "#62676C", pill: "#EAF0EC", pillBorder: "#E1E5E2", nav: "#FFFFFF",
    navText: "#62676C", accent: "#00834B", green: "#1E9E4B", red: "#E23B3B", yellow: "#E8B90C",
    blue: "#1877D2", rateGreen: "#22945A", chip: "#F0F2F4", seg: "#E8E9EB", segActive: "#FFFFFF",
    groupHead: "#FFFFFF", pitch1: "#0AA466", pitch2: "#07975E", pitchLine: "rgba(255,255,255,0.24)",
    disc: "#1C6E38", drawPill: "#9CA1A9", track: "#E3E6EA", hl: "#E9F6EE", win: "#1F9E4B", loss: "#E23B3B",
    page: "#F3F4F5",
  },
};

const ThemeCtx = createContext({ mode: "dark", t: THEMES.dark, toggle: () => {} });
const themeStorageKey = "touchline-theme";

export function ThemeProvider({ children }) {
  const [mode, setMode] = useState("dark");
  const [restored, setRestored] = useState(false);

  useEffect(() => {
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
