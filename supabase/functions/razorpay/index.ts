// RAKAS Car Rental — Razorpay (Curlec) Payment Links
// POST {action:'create', ...}  → cipta pautan bayaran (staf: sebarang jumlah; pelanggan: tempahan sendiri sahaja, jumlah dikira pelayan)
// POST (dari Razorpay, ada header x-razorpay-signature) → webhook: sahkan tandatangan & kemas kini status bayaran
import { createClient } from "npm:@supabase/supabase-js@2";

const KEY_ID = (Deno.env.get("RAZORPAY_KEY_ID") ?? "").trim();
const KEY_SECRET = (Deno.env.get("RAZORPAY_KEY_SECRET") ?? "").trim();
const WEBHOOK_SECRET = (Deno.env.get("RAZORPAY_WEBHOOK_SECRET") ?? "").trim();
const SITE_URL = (Deno.env.get("SITE_URL") ?? "https://mrkbarakahenterprise-cloud.github.io/Mrk.carRental/").replace(/\/?$/, "/");
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const r2 = (n: number) => Math.round(n * 100) / 100;
const msisdn = (p: string) => { let d = String(p || "").replace(/\D/g, ""); if (!d) return ""; if (d.startsWith("0")) d = "6" + d; else if (/^1\d{8,9}$/.test(d)) d = "60" + d; return "+" + d; };

async function hmacHex(secret: string, body: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(body));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, "0")).join("");
}
function safeEq(a: string, b: string) { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }

async function staffUser(req: Request) {
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data } = await db.auth.getUser(jwt);
  const uid = data?.user?.id; if (!uid) return null;
  const { data: st } = await db.from("staff").select("user_id").eq("user_id", uid).maybeSingle();
  return st ? uid : null;
}

async function createLink(p: { kind: string; target_id: string | null; purpose: string; amount: number; description: string; customer?: string; phone?: string; email?: string; source: string; created_by?: string | null }) {
  const ref = "P" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
  const body: Record<string, unknown> = {
    amount: Math.round(p.amount * 100), currency: "MYR", accept_partial: false, reference_id: ref,
    description: p.description.slice(0, 200), callback_url: SITE_URL + "bayar.html?ref=" + ref, callback_method: "get",
    notify: { sms: false, email: false }, reminder_enable: false, notes: { kind: p.kind, target_id: p.target_id ?? "", purpose: p.purpose },
    expire_by: Math.floor(Date.now() / 1000) + 7 * 86400,
  };
  const cust: Record<string, string> = {};
  if (p.customer) cust.name = p.customer.slice(0, 100);
  if (p.phone && msisdn(p.phone).length >= 11) cust.contact = msisdn(p.phone);
  if (p.email) cust.email = p.email;
  if (Object.keys(cust).length) body.customer = cust;
  const res = await fetch("https://api.razorpay.com/v1/payment_links", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Basic " + btoa(KEY_ID + ":" + KEY_SECRET) }, body: JSON.stringify(body),
  });
  const out = await res.json();
  if (!res.ok) throw new Error(out?.error?.description || "Razorpay menolak permintaan");
  const row = { ref, kind: p.kind, target_id: p.target_id, purpose: p.purpose, amount: r2(p.amount), description: p.description.slice(0, 200), customer: p.customer || null, phone: p.phone || null, email: p.email || null,
    link_id: out.id, short_url: out.short_url, source: p.source, created_by: p.created_by || null };
  const { error } = await db.from("payments").insert(row);
  if (error) throw new Error(error.message);
  return { ref, short_url: out.short_url, amount: row.amount };
}

async function applyToTarget(pay: Record<string, any>, delta: number, fullyPaid: boolean) {
  if (!pay.target_id || !delta) return;
  const add = async (table: string) => {
    const { data } = await db.from(table).select("*").eq("id", pay.target_id).maybeSingle(); if (!data) return null;
    const paid = r2((+data.paid_amount || 0) + delta); await db.from(table).update({ paid_amount: paid }).eq("id", pay.target_id); return { ...data, paid_amount: paid };
  };
  if (pay.kind === "tempahan") { const b = await add("bookings"); if (b && b.status === "baru" && fullyPaid) await db.from("bookings").update({ status: "disahkan" }).eq("id", b.id); }
  if (pay.kind === "jadual") await add("car_blocks");
  if (pay.kind === "manual") await applyToDoc(pay, delta);
  if (pay.kind === "jualan") { const s = await add("sales"); if (s && s.paid_amount >= (+s.total || 0) + (+s.delivery_fee || 0)) await db.from("sales").update({ payment: "Dibayar", method: "Razorpay" }).eq("id", s.id); }
}

// Bayaran online untuk invois → kemas kini invois & jana resit automatik
async function applyToDoc(pay: Record<string, any>, delta: number) {
  const { data: inv } = await db.from("documents").select("*").eq("id", pay.target_id).eq("kind", "invois").maybeSingle();
  if (!inv || delta <= 0) return;
  const paid = r2((+inv.paid || 0) + delta), done = paid >= r2(+inv.total || 0);
  await db.from("documents").update({ paid, status: done ? "dibayar" : inv.status }).eq("id", inv.id);
  await db.from("documents").insert({ kind: "resit", customer: inv.customer, phone: inv.phone, email: inv.email, address: inv.address, company: inv.company,
    items: inv.items, discount: inv.discount, deposit: inv.deposit, subtotal: inv.subtotal, total: inv.total, paid: delta, status: "dibayar",
    pay_method: "online", pay_ref: pay.payment_id || pay.ref, parent_id: inv.id, source_kind: inv.source_kind, source_id: inv.source_id, car_id: inv.car_id, created_by: null });
}

async function webhook(req: Request, raw: string) {
  if (!WEBHOOK_SECRET) return json({ error: "webhook belum dikonfigurasi" }, 500);
  const sig = req.headers.get("x-razorpay-signature") || "";
  if (!safeEq(await hmacHex(WEBHOOK_SECRET, raw), sig)) return json({ error: "tandatangan tidak sah" }, 401);
  const ev = JSON.parse(raw), link = ev?.payload?.payment_link?.entity, pmt = ev?.payload?.payment?.entity;
  if (!link?.id) return json({ ok: true, ignored: ev?.event });
  const { data: pay } = await db.from("payments").select("*").eq("link_id", link.id).maybeSingle();
  if (!pay) return json({ ok: true, unknown_link: link.id });
  const map: Record<string, string> = { "payment_link.paid": "dibayar", "payment_link.partially_paid": "separa", "payment_link.cancelled": "batal", "payment_link.expired": "tamat" };
  const status = map[ev.event] || pay.status, paidNow = r2((+link.amount_paid || 0) / 100), delta = r2(paidNow - (+pay.amount_paid || 0));
  await db.from("payments").update({ status, amount_paid: Math.max(paidNow, +pay.amount_paid || 0), payment_id: pmt?.id ?? pay.payment_id, method: pmt?.method ?? pay.method,
    paid_at: status === "dibayar" ? new Date().toISOString() : pay.paid_at, raw: ev }).eq("id", pay.id);
  if (delta > 0) await applyToTarget({ ...pay, payment_id: pmt?.id ?? pay.payment_id }, delta, status === "dibayar");
  return json({ ok: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method === "GET" && new URL(req.url).searchParams.has("semak")) {
    // diagnostik selamat: tiada nilai rahsia didedahkan
    let api = "tiada kunci";
    if (KEY_ID && KEY_SECRET) { const r = await fetch("https://api.razorpay.com/v1/payment_links?count=1", { headers: { Authorization: "Basic " + btoa(KEY_ID + ":" + KEY_SECRET) } }); const o = await r.json().catch(() => ({})); api = r.ok ? "OK" : `${r.status} ${o?.error?.description || ""}`; }
    return json({ api, key_hint: KEY_ID ? KEY_ID.slice(0, 9) + "…" + KEY_ID.slice(-4) : "", key_id_len: KEY_ID.length, secret_len: KEY_SECRET.length, webhook_len: WEBHOOK_SECRET.length });
  }
  if (req.method !== "POST") return json({ error: "POST sahaja" }, 405);
  const raw = await req.text();
  if (req.headers.get("x-razorpay-signature")) return webhook(req, raw);
  let b: Record<string, any> = {}; try { b = JSON.parse(raw || "{}"); } catch { return json({ error: "JSON tidak sah" }, 400); }
  if (b.action === "config") return json({ enabled: !!(KEY_ID && KEY_SECRET), mode: KEY_ID.startsWith("rzp_live_") ? "live" : KEY_ID.startsWith("rzp_test_") ? "test" : "?", key_hint: KEY_ID ? KEY_ID.slice(0, 9) + "…" + KEY_ID.slice(-4) + " (" + KEY_ID.length + ")" : "", secret_len: KEY_SECRET.length, webhook_len: WEBHOOK_SECRET.length });
  if (b.action !== "create") return json({ error: "tindakan tidak dikenali" }, 400);
  if (!KEY_ID || !KEY_SECRET) return json({ error: "Pembayaran online belum diaktifkan" }, 503);
  try {
    const staff = await staffUser(req);
    if (staff) {
      const amount = r2(+b.amount);
      if (!(amount >= 1 && amount <= 100000)) return json({ error: "Jumlah tidak sah (RM1 – RM100,000)" }, 400);
      if (!["tempahan", "jadual", "jualan", "perjanjian", "manual"].includes(b.kind)) return json({ error: "jenis tidak sah" }, 400);
      return json(await createLink({ kind: b.kind, target_id: b.target_id || null, purpose: ["penuh", "deposit", "baki", "lain"].includes(b.purpose) ? b.purpose : "lain",
        amount, description: String(b.description || "Bayaran sewa kereta RAKAS"), customer: b.customer, phone: b.phone, email: b.email, source: "staf", created_by: staff }));
    }
    // pelanggan: hanya tempahan yang dokumennya telah DILULUSKAN staf; jumlah dikira daripada rekod tempahan
    if (b.kind !== "tempahan" || !/^[a-f0-9]{32}$/.test(String(b.token || ""))) return json({ error: "Sila lengkapkan pengesahan dokumen dahulu." }, 403);
    const { data: bk } = await db.from("bookings").select("*").eq("verify_token", b.token).maybeSingle();
    if (!bk || bk.status === "batal" || bk.status === "selesai") return json({ error: "Tempahan tidak dijumpai" }, 404);
    if (bk.verify_status !== "lulus") return json({ error: "Dokumen anda belum diluluskan oleh staf RAKAS." }, 403);
    const purpose = b.purpose === "deposit" ? "deposit" : "penuh";
    if (purpose === "deposit" && (+bk.paid_amount || 0) >= (+bk.deposit || 0)) return json({ error: "Deposit sudah dibayar" }, 400);
    const amount = r2(purpose === "deposit" ? (+bk.deposit || 0) : (+bk.est_total || 0) + (+bk.deposit || 0) - (+bk.paid_amount || 0));
    if (!(amount >= 1)) return json({ error: "Tiada jumlah untuk dibayar" }, 400);
    const { data: ex } = await db.from("payments").select("ref,short_url,amount").eq("kind", "tempahan").eq("target_id", bk.id).eq("purpose", purpose).eq("status", "menunggu").eq("amount", amount).limit(1).maybeSingle();
    if (ex) return json(ex);
    return json(await createLink({ kind: "tempahan", target_id: bk.id, purpose, amount, description: `${purpose === "deposit" ? "Deposit" : "Bayaran"} tempahan ${bk.ref} · ${bk.car_label || ""}`,
      customer: bk.customer, phone: bk.phone, source: "pelanggan" }));
  } catch (e) { return json({ error: (e as Error).message }, 502); }
});
