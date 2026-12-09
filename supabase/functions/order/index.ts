// POST /functions/v1/order  — принимает корзину, пересчитывает цены по catalog.json,
// сохраняет заказ и шлёт его в Telegram.
import { createClient } from "jsr:@supabase/supabase-js@2";
import catalog from "./catalog.json" with { type: "json" };

// Та же таблица, что в site/app.js (TIERS) — меняешь там, меняй и здесь.
const TIERS: [number, number][] = [
  [3_800_000, 12], [3_200_000, 11], [2_500_000, 10], [1_800_000, 9], [1_200_000, 8],
  [800_000, 7], [600_000, 6], [400_000, 5], [250_000, 4], [150_000, 3], [60_000, 2],
];
// явный порядок: JS и jsonb ставят ключ "170" раньше "116-128"
const SIZES = ["116-128", "134-146", "152-164", "146-170", "170", "176", "182"];
const discountPct = (sum: number) => TIERS.find(([from]) => sum >= from)?.[1] ?? 0;

type Variant = { color: string; prices: Record<string, number> };
type Product = { id: string; name: string; variants: Variant[] };
const byId = new Map((catalog as Product[]).map((p) => [p.id, p]));

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const money = (n: number) => n.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Неверный запрос" }, 400); }
  if (str(body?.website, 100)) return json({ ok: true, id: 0 }); // honeypot для ботов

  const c = body?.customer ?? {};
  const customer = {
    name: str(c.name, 120), phone: str(c.phone, 40), city: str(c.city, 160), comment: str(c.comment, 2000),
  };
  if (!customer.name || customer.phone.replace(/\D/g, "").length < 7)
    return json({ error: "Укажите имя и телефон" }, 400);

  const items = [];
  for (const it of Array.isArray(body?.items) ? body.items.slice(0, 500) : []) {
    const p = byId.get(it?.id);
    const v = p?.variants.find((v) => v.color === it?.color);
    if (!p || !v) return json({ error: `Модель ${it?.id} не найдена — обновите страницу` }, 400);
    const qty: Record<string, number> = {};
    let sum = 0, pcs = 0;
    for (const size of SIZES) {
      if (!(size in v.prices)) continue;
      const n = Math.floor(Number(it.qty?.[size]));
      if (!(n > 0) || n > 100_000) continue;
      qty[size] = n; pcs += n; sum += n * v.prices[size];
    }
    if (pcs) items.push({ id: p.id, name: p.name, color: v.color, qty, prices: v.prices, pcs, sum });
  }
  if (!items.length) return json({ error: "Корзина пуста" }, 400);

  const subtotal = items.reduce((s, i) => s + i.sum, 0);
  const pct = discountPct(subtotal);
  const total = Math.round(subtotal * (100 - pct)) / 100;
  const pcs = items.reduce((s, i) => s + i.pcs, 0);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data, error } = await db.from("orders")
    .insert({ ...customer, items, pcs, subtotal, discount_pct: pct, total }).select("id").single();
  if (error) { console.error(error); return json({ error: "Не удалось сохранить заказ, попробуйте ещё раз" }, 500); }

  // Telegram — не критично: заказ уже сохранён и виден в админке
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN"), chat = Deno.env.get("TELEGRAM_CHAT_ID");
  if (token && chat) {
    const lines = items.map((i) =>
      `• <b>${esc(i.id)}</b> ${esc(i.name)}, ${esc(i.color)}: ` +
      SIZES.filter((s) => i.qty[s]).map((s) => `${s}×${i.qty[s]}`).join(", ") + ` = ¥${money(i.sum)}`);
    const text = [
      `🛒 <b>Заказ №${data.id}</b>`,
      `${esc(customer.name)}, ${esc(customer.phone)}`,
      customer.city && esc(customer.city),
      customer.comment && `💬 ${esc(customer.comment)}`,
      "", ...lines, "",
      `Итого: ${pcs} шт, ¥${money(subtotal)}` + (pct ? ` − ${pct}% = <b>¥${money(total)}</b>` : ""),
    ].filter((l) => l !== "").join("\n");
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: text.slice(0, 4000), parse_mode: "HTML" }),
    }).catch((e) => console.error("telegram", e));
  }
  return json({ ok: true, id: data.id, total, pct });
});
