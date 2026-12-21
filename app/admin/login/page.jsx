"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { hasSupabase } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";
import { BrandMark } from "@/components/ui";

export default function Login() {
  const { t, mode, toggle } = useTheme();
  const { signIn } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setErr(""); setBusy(true);
    const { error } = await signIn(email.trim(), password);
    setBusy(false);
    if (error) setErr(error.message);
    else router.push("/admin");
  }

  return (
    <div data-admin-theme data-theme={mode} style={{ minHeight: "100vh", background: "var(--tl-color-page)", color: "var(--tl-color-text)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ width: "100%", maxWidth: 360 }}>
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}><button type="button" onClick={toggle} style={{ background: "var(--tl-color-pill)", color: "var(--tl-color-text)", border: `1px solid var(--tl-color-pill-border)`, borderRadius: 8, padding: "6px 10px", cursor: "pointer" }}>{mode === "dark" ? "Light mode" : "Dark mode"}</button></div>
        <h1 className="admin-brand" style={{ fontSize: 30, marginBottom: 4 }}><BrandMark /> Touchline</h1>
        <div style={{ color: "var(--admin-dim)", fontSize: 14, marginBottom: 24 }}>Admin and scorer sign in</div>
        {!hasSupabase() && (
          <div style={{ background: "var(--admin-danger-bg)", color: "var(--admin-danger-text)", padding: 12, borderRadius: "var(--tl-radius-control)", fontSize: 13, marginBottom: 16 }}>
            Sign-in is unavailable. Check the app configuration.
          </div>
        )}
        <form onSubmit={submit}>
          <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required
            style={inp} />
          <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required
            style={inp} />
          {err && <div style={{ color: "var(--tl-color-red)", fontSize: 13, marginBottom: 10 }}>{err}</div>}
          <button type="submit" disabled={busy}
            style={{ width: "100%", padding: 12, borderRadius: "var(--tl-radius-control)", border: "none", background: "var(--admin-primary-bg)", color: "var(--admin-primary-fg)", fontWeight: 800, cursor: "pointer" }}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
        <div style={{ color: "var(--admin-dim)", fontSize: 12, marginTop: 16 }}>
          Accounts are created by the admin in the Supabase dashboard (Authentication → Users).
        </div>
      </div>
    </div>
  );
}
const inp = { width: "100%", padding: 12, borderRadius: "var(--tl-radius-control)", border: "1px solid var(--admin-divider)", background: "var(--admin-card)", color: "var(--admin-text)", fontSize: 15, marginBottom: 12, outline: "none" };
