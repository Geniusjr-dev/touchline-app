import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { validatedVisit } from "@/lib/analytics.mjs";

export const runtime = "nodejs";
export async function POST(request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin || request.headers.get("sec-fetch-site") === "cross-site") return new Response(null, { status: 403 });
  if (request.headers.get("sec-gpc") === "1" || request.headers.get("dnt") === "1") return new Response(null, { status: 204 });
  if (!request.headers.get("content-type")?.includes("application/json")) return new Response(null, { status: 415 });
  if (Number(request.headers.get("content-length") || 0) > 1024) return new Response(null, { status: 413 });
  let visit;
  try {
    const raw = await request.text();
    if (raw.length > 1024) return new Response(null, { status: 413 });
    visit = validatedVisit(JSON.parse(raw));
  } catch { return new Response(null, { status: 400 }); }
  if (!visit) return new Response(null, { status: 400 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return new Response(null, { status: 503 });
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const hash = createHash("sha256").update(`touchline-analytics-v1:${visit.visitor}`).digest("hex");
  try {
    const { error } = await admin.rpc("record_touchline_visit", { p_visitor: hash, p_path: visit.path, p_device: visit.device, p_view: visit.kind === "view" });
    if (error) return new Response(null, { status: 503 });
    return new Response(null, { status: 204 });
  } catch { return new Response(null, { status: 503 }); }
}
