// Hantar push notifikasi kepada telefon staf. Dipanggil oleh database (notify_staff) melalui pg_net.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  const { data: cfg } = await sb.from("push_config").select("*").eq("id", 1).single();
  if (!cfg || req.headers.get("x-push-key") !== cfg.push_key) return new Response("forbidden", { status: 403 });
  let pub = cfg.vapid_public, priv = cfg.vapid_private;
  if (!pub || !priv) { const k = webpush.generateVAPIDKeys(); pub = k.publicKey; priv = k.privateKey; await sb.from("push_config").update({ vapid_public: pub, vapid_private: priv }).eq("id", 1); }
  webpush.setVapidDetails("mailto:admin@klangvalleycarrental.my", pub, priv);
  const b = await req.json().catch(() => ({}));
  let q = sb.from("push_subs").select("*"); if (b.user_id) q = q.eq("user_id", b.user_id); else q = q.eq("kind", "staf"); // siaran umum hanya ke telefon staf, bukan rakan armada
  const { data: subs } = await q;
  const payload = JSON.stringify({ title: String(b.title || "Klang Valley Car Rental").slice(0, 120), body: String(b.body || "").slice(0, 300), url: b.url || "admin.html#notis", tag: b.tag || undefined });
  let ok = 0, gone = 0;
  await Promise.all((subs || []).map(async (s) => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400, urgency: "high" }); ok++; await sb.from("push_subs").update({ last_ok: new Date().toISOString() }).eq("id", s.id); }
    catch (e) { const c = (e as { statusCode?: number }).statusCode; if (c === 404 || c === 410) { gone++; await sb.from("push_subs").delete().eq("id", s.id); } }
  }));
  return new Response(JSON.stringify({ ok, gone, total: subs?.length || 0 }), { headers: { "Content-Type": "application/json" } });
});
