import { ImageResponse } from "next/og";
import { createElement } from "react";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    createElement(
      "div",
      {
        style: {
          alignItems: "center",
          background: "#16452E",
          color: "#FFFFFF",
          display: "flex",
          fontSize: 120,
          fontWeight: 900,
          height: "100%",
          justifyContent: "center",
          width: "100%",
        },
      },
      createElement("svg", { width: 180, height: 180, viewBox: "0 0 32 32" },
        createElement("path", { d: "M7 8h18v5h-7v13h-5V13H7z", fill: "#FFFFFF" }),
        createElement("path", { d: "M23 18v8h-3v-8z", fill: "#A7D1B6" }),
      ),
    ),
    size,
  );
}
