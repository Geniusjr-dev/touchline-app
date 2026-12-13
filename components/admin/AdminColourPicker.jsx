"use client";

import { TEAM_COLOURS } from "@/lib/teamColors";

// Native controls keep the palette compact, keyboard-accessible and usable on phones.
export default function AdminColourPicker({ value, onChange, label = "Colour" }) {
  const colour = /^#[0-9a-f]{6}$/i.test(value || "") ? value.toUpperCase() : TEAM_COLOURS[0].value;
  const preset = TEAM_COLOURS.find((option) => option.value === colour);
  return (
    <div className="admin-colour-field">
      <span className="admin-field-label">{label}</span>
      <div className="admin-colour-picker">
        <input type="color" aria-label={`${label}: choose custom shade`} title="Choose any colour" value={colour} onChange={(event) => onChange(event.target.value.toUpperCase())} />
        <select aria-label={`${label}: select preset`} value={preset ? colour : "custom"} onChange={(event) => { if (event.target.value !== "custom") onChange(event.target.value); }}>
          {!preset && <option value="custom">Custom ({colour})</option>}
          {TEAM_COLOURS.map((option) => <option value={option.value} key={option.value}>{option.name}</option>)}
        </select>
      </div>
    </div>
  );
}
