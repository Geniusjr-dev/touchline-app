export default function CaptainBadge({ style }) {
  return <span aria-label="Captain" title="Captain" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 18, height: 18, flexShrink: 0, borderRadius: 5, background: "#F4CB51", border: "1px solid #B28A25", color: "#18201A", fontSize: 11, fontWeight: 900, lineHeight: 1, ...style }}>C</span>;
}
