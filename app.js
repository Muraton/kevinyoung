"use strict";
// Витрина: каталог, карточка, корзина (localStorage), оформление → функция Supabase "order".

const SIZES = ["116-128", "134-146", "152-164", "146-170", "170", "176", "182"];
// ростовки-линейки продаются по 6 шт (как в прайсе: «Кол-во 116-128 (6шт)»), одиночные рост — поштучно
const STEP = { "116-128": 6, "134-146": 6, "152-164": 6, "146-170": 6, "170": 1, "176": 1, "182": 1 };
// Та же таблица в supabase/functions/order/index.ts — менять в обоих местах.
const TIERS = [
  [3800000, 12], [3200000, 11], [2500000, 10], [1800000, 9], [1200000, 8],
  [800000, 7], [600000, 6], [400000, 5], [250000, 4], [150000, 3], [60000, 2],
];
const SECTIONS = { all: "Все", girls: "Девочкам", boys: "Мальчикам", unisex: "Унисекс" };
const PAGE = 48;

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const yuan = (n) => "¥" + Number(n).toLocaleString("ru-RU", { maximumFractionDigits: 2 });
const discountPct = (sum) => (TIERS.find(([from]) => sum >= from) || [0, 0])[1];
const nextTier = (sum) => [...TIERS].reverse().find(([from]) => sum < from);

const COLORS = [ // ключевое слово → цвет кружка
  ["бордо", "#7a1f2b"], ["винн", "#6d1a2a"], ["красн", "#b3262e"], ["зелен", "#2f5d3a"], ["зелён", "#2f5d3a"],
  ["серо-голуб", "#8fa5b8"], ["голуб", "#9cc3e0"], ["тёмно-син", "#1c2741"], ["темно-син", "#1c2741"], ["син", "#22305a"],
  ["сер", "#8b8d91"], ["беж", "#d8c4a5"], ["молочн", "#f3ecdf"], ["корич", "#6b4a33"], ["розов", "#e8b4c0"],
  ["бел", "#ffffff"], ["черн", "#18181a"], ["чёрн", "#18181a"], ["клетк", "repeating-linear-gradient(45deg,#22305a 0 4px,#7a1f2b 4px 8px)"],
];
function swatch(color) {
  const c = color.toLowerCase();
  const parts = COLORS.filter(([k]) => c.includes(k)).map(([, v]) => v);
  if (!parts.length) return "#cfcac0";
  if (parts.length === 1 || parts[0].startsWith("repeating")) return parts[0];
  return `linear-gradient(135deg, ${parts[0]} 50%, ${parts[1]} 50%)`;
}

// Видео с Я.Диска сняты по категориям, не по моделям: изделие -> ключевые слова в имени папки
const VIDEO_BASE = (window.SHOP || {}).videoBase || "";
const VIDEO_KEYS = {
  "брюки": ["брюки"], "рубашка": ["рубашк"], "поло": ["поло", "polo"], "футболка": ["футболк", "поло"],
  "блузка": ["блуз"], "юбка": ["юбк"], "свитер": ["вязк"], "джемпер": ["вязк"], "водолазка": ["вязк"],
  "бомбер/куртка": ["бомбер"], "куртка": ["бомбер"], "тренч": ["бомбер"], "худи": ["спортив"],
  "пиджак": ["пиджак"], "жилет": ["жилет"], "платье": ["плать"], "сарафан": ["сарафан"], "фартук": ["фартук"],
};
let videos = [];
function videosFor(p) {
  const keys = VIDEO_KEYS[p.name] || [];
  return videos.filter((v) => (p.section === "unisex" || v.section === p.section) &&
    keys.some((k) => v.folder.toLowerCase().includes(k)));
}

let catalog = [], byId = new Map();
const state = { section: "all", type: "", q: "", shown: PAGE };
let cart = load();

function load() { try { return JSON.parse(localStorage.getItem("ky-cart")) || []; } catch { return []; } }
function save() { localStorage.setItem("ky-cart", JSON.stringify(cart)); renderBadge(); }
function minPrice(p) { return Math.min(...p.variants.flatMap((v) => Object.values(v.prices))); }
function lineSum(l) {
  const v = byId.get(l.id)?.variants.find((v) => v.color === l.color);
  return v ? Object.entries(l.qty).reduce((s, [k, n]) => s + (v.prices[k] || 0) * n, 0) : 0;
}
const linePcs = (l) => Object.values(l.qty).reduce((s, n) => s + n, 0);
function totals() {
  const sub = cart.reduce((s, l) => s + lineSum(l), 0);
  const pct = discountPct(sub);
  return { sub, pct, total: Math.round(sub * (100 - pct)) / 100, pcs: cart.reduce((s, l) => s + linePcs(l), 0) };
}

// заказ для бланка Excel/PDF (docs.js)
function orderDoc(customer = {}, no = null) {
  const t = totals();
  const items = cart.map((l) => {
    const p = byId.get(l.id), v = p.variants.find((v) => v.color === l.color);
    return { id: p.id, name: p.name, color: l.color, img: p.img, qty: l.qty, prices: v.prices, pcs: linePcs(l), sum: lineSum(l) };
  });
  return { no, date: Date.now(), customer, items, pcs: t.pcs, subtotal: t.sub, pct: t.pct, total: t.total };
}
let lastOrder = null; // отправленный заказ — чтобы скачать бланк уже после очистки корзины
const docBtns = `<div class="docs"><button type="button" class="btn ghost" data-doc="xlsx">⬇ Excel</button>
  <button type="button" class="btn ghost" data-doc="pdf">⬇ PDF</button></div>`;
function formCustomer() {
  const f = $("#orderForm");
  return f ? Object.fromEntries(["name", "phone", "city", "comment"].map((k) => [k, f.elements[k].value.trim()])) : {};
}

function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2600);
}

// ---------- каталог ----------
function filtered() {
  const q = state.q.toLowerCase();
  return catalog.filter((p) =>
    (state.section === "all" || p.section === state.section) &&
    (!state.type || p.name === state.type) &&
    (!q || `${p.id} ${p.name} ${p.comment} ${p.composition} ${p.variants.map((v) => v.color).join(" ")}`.toLowerCase().includes(q)));
}

function renderFilters() {
  $("#sectionSeg").innerHTML = Object.entries(SECTIONS).map(([k, v]) =>
    `<button role="tab" aria-selected="${state.section === k}" data-section="${k}">${v}</button>`).join("");
  const pool = catalog.filter((p) => state.section === "all" || p.section === state.section);
  const counts = {};
  pool.forEach((p) => (counts[p.name] = (counts[p.name] || 0) + 1));
  $("#typeChips").innerHTML = [`<button class="${state.type ? "" : "on"}" data-type="">Все изделия</button>`]
    .concat(Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([n, c]) =>
      `<button class="${state.type === n ? "on" : ""}" data-type="${esc(n)}">${esc(n)} <i>${c}</i></button>`)).join("");
}

function card(p) {
  const colors = [...new Set(p.variants.map((v) => v.color))];
  const tags = (p.comment.match(/\(([^)]+)\)|[^()]+/g) || []).map((t) => t.replace(/[()（）]/g, "").trim()).filter(Boolean);
  return `<article class="card" data-id="${esc(p.id)}" tabindex="0">
    <div class="ph">${p.img ? `<img src="${p.img}" alt="${esc(p.name)} ${esc(p.id)}" loading="lazy">` : `<span class="noimg">нет фото</span>`}
      ${tags.some((t) => /бюджет/i.test(t)) ? `<span class="flag">Бюджетный</span>` : ""}</div>
    <div class="ci">
      <div class="ct"><span class="model">${esc(p.id)}</span><span class="dots">${colors.map((c) => `<i title="${esc(c)}" style="background:${swatch(c)}"></i>`).join("")}</span></div>
      <h3>${esc(p.name)}</h3>
      <p class="sub">${esc(tags.filter((t) => !/бюджет/i.test(t)).join(" · ") || p.composition.split(" ").slice(0, 3).join(" "))}</p>
      <p class="price">от <b>${yuan(minPrice(p))}</b> <span>/ шт</span></p>
    </div></article>`;
}

function renderGrid() {
  const list = filtered();
  $("#count").textContent = list.length ? `Найдено моделей: ${list.length}` : "Ничего не найдено — попробуйте изменить фильтр";
  $("#grid").innerHTML = list.slice(0, state.shown).map(card).join("");
  $("#more").hidden = list.length <= state.shown;
}

// ---------- карточка товара ----------
function openProduct(id, color) {
  const p = byId.get(id); if (!p) return;
  const existing = cart.find((l) => l.id === id && l.color === (color || p.variants[0].color));
  let cur = color || p.variants[0].color;
  const draft = {}; // color -> {size: qty}
  cart.filter((l) => l.id === id).forEach((l) => (draft[l.color] = { ...l.qty }));

  const tags = (p.comment.match(/\(([^)]+)\)|[^()]+/g) || []).map((t) => t.replace(/[()（）]/g, "").trim()).filter(Boolean);
  const draw = () => {
    const v = p.variants.find((v) => v.color === cur);
    const q = draft[cur] || {};
    const sum = Object.entries(q).reduce((s, [k, n]) => s + (v.prices[k] || 0) * n, 0);
    const pcs = Object.values(q).reduce((s, n) => s + n, 0);
    $("#pdInfo").innerHTML = `
        <p class="eyebrow">${SECTIONS[p.section]} · ${esc(p.id)}</p>
        <h2>${esc(p.name)}</h2>
        ${tags.length ? `<div class="tags">${tags.map((t) => `<span>${esc(t)}</span>`).join("")}</div>` : ""}
        <p class="comp"><b>Состав:</b> ${esc(p.composition)}</p>
        ${vids.length ? `<p class="lbl">Фото и видеообзор категории</p><div class="vids">${p.img ? `<button data-photo aria-label="Фото"><img src="${p.img}" alt=""><span class="ph-lbl">Фото</span></button>` : ""}${vids.map((x, i) =>
          `<button data-vid="${i}" aria-label="Видео ${i + 1}"><img src="${VIDEO_BASE + x.poster}" alt="" loading="lazy"><span>▶</span></button>`).join("")}</div>` : ""}
        <p class="lbl">Цвет</p>
        <div class="colors">${p.variants.map((x) => `<button class="${x.color === cur ? "on" : ""}" data-color="${esc(x.color)}"><i style="background:${swatch(x.color)}"></i>${esc(x.color)}${draft[x.color] && Object.values(draft[x.color]).some(Boolean) ? " ✓" : ""}</button>`).join("")}</div>
        <p class="lbl">Количество по ростовкам</p>
        <table class="sizes"><thead><tr><th>Рост</th><th>Цена/шт</th><th>Кол-во</th><th>Сумма</th></tr></thead><tbody>
        ${SIZES.filter((s) => v.prices[s]).map((s) => `<tr>
          <td>${s}${STEP[s] > 1 ? `<small>линейка ${STEP[s]} шт</small>` : ""}</td><td>${yuan(v.prices[s])}</td>
          <td><div class="step"><button data-dec="${s}" aria-label="меньше">−</button><input inputmode="numeric" data-size="${s}" value="${q[s] || ""}" placeholder="0"><button data-inc="${s}" aria-label="больше">+</button></div></td>
          <td class="ls">${q[s] ? yuan(q[s] * v.prices[s]) : "—"}</td></tr>`).join("")}
        </tbody></table>
        <div class="pd-foot"><div><span>${pcs} шт</span><b>${yuan(sum)}</b></div>
          <button class="btn" id="addBtn">${existing ? "Обновить корзину" : "В корзину"}</button></div>`;
  };
  const setQty = (s, n) => {
    const step = STEP[s];
    n = Math.max(0, Math.ceil((Number(n) || 0) / step) * step);
    draft[cur] = { ...(draft[cur] || {}), [s]: n };
    if (!n) delete draft[cur][s];
  };
  const vids = videosFor(p);
  $("#pd").innerHTML = `<div class="pd-ph" id="pdPh">${p.img ? `<img src="${p.img}" alt="${esc(p.name)} ${esc(p.id)}">` : ""}</div><div class="pd-info" id="pdInfo"></div>`;
  draw();
  const pd = $("#pd");
  pd.onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-photo")) {
      $("#pdPh").innerHTML = `<img src="${p.img}" alt="${esc(p.name)} ${esc(p.id)}">`;
    }
    else if (b.dataset.vid) {
      const x = vids[+b.dataset.vid];
      $("#pdPh").innerHTML = `<video src="${VIDEO_BASE + x.file}?a=1" poster="${VIDEO_BASE + x.poster}" controls autoplay playsinline></video>`;
      $("#pdPh").scrollIntoView({ behavior: "smooth", block: "start" });
    }
    else if (b.dataset.color) { cur = b.dataset.color; draw(); }
    else if (b.dataset.inc) { setQty(b.dataset.inc, ((draft[cur] || {})[b.dataset.inc] || 0) + STEP[b.dataset.inc]); draw(); }
    else if (b.dataset.dec) { setQty(b.dataset.dec, ((draft[cur] || {})[b.dataset.dec] || 0) - STEP[b.dataset.dec]); draw(); }
    else if (b.id === "addBtn") {
      cart = cart.filter((l) => l.id !== id);
      p.variants.forEach((x) => {
        const q = draft[x.color];
        if (q && Object.values(q).some(Boolean)) cart.push({ id, color: x.color, qty: q });
      });
      save(); $("#product").close();
      toast(cart.some((l) => l.id === id) ? "Добавлено в корзину" : "Удалено из корзины");
    }
  };
  pd.onchange = (e) => { if (e.target.dataset.size) { setQty(e.target.dataset.size, e.target.value); draw(); } };
  $("#product").showModal();
}

// ---------- корзина ----------
function renderBadge() {
  const { pcs } = totals();
  $("#cartCount").textContent = pcs > 999 ? "999+" : pcs;
  $("#cartCount").classList.toggle("on", pcs > 0);
}

function renderCart() {
  const t = totals();
  $("#cartTitle").textContent = "Корзина";
  if (!cart.length) {
    $("#cartBody").innerHTML = `<div class="empty"><p>Корзина пуста</p><button class="btn ghost" data-close>Перейти в каталог</button></div>`;
    return;
  }
  const nt = nextTier(t.sub);
  $("#cartBody").innerHTML = `
    <ul class="lines">${cart.map((l, i) => {
      const p = byId.get(l.id);
      if (!p) return "";
      return `<li><img src="${p.img || ""}" alt="" loading="lazy">
        <div><b>${esc(p.id)}</b> ${esc(p.name)}<small>${esc(l.color)}</small>
        <small>${SIZES.filter((s) => l.qty[s]).map((s) => [s, l.qty[s]]).map(([s, n]) => `${s}: ${n}`).join(" · ")}</small>
        <span class="lbtns"><button class="link" data-edit="${i}">Изменить</button><button class="link" data-del="${i}">Удалить</button></span></div>
        <span class="lsum">${yuan(lineSum(l))}<small>${linePcs(l)} шт</small></span></li>`;
    }).join("")}</ul>
    <div class="sum">
      <div><span>Товаров</span><span>${t.pcs} шт</span></div>
      <div><span>Сумма</span><span>${yuan(t.sub)}</span></div>
      ${t.pct ? `<div class="disc"><span>Скидка ${t.pct}%</span><span>−${yuan(t.sub - t.total)}</span></div>` : ""}
      <div class="tot"><span>Итого</span><span>${yuan(t.total)}</span></div>
      ${nt ? `<div class="prog"><i style="width:${Math.min(100, (t.sub / nt[0]) * 100)}%"></i></div>
        <p class="hint">До скидки ${nt[1]}% осталось ${yuan(nt[0] - t.sub)}</p>` : ""}
      ${docBtns}
    </div>
    <form id="orderForm" class="order" novalidate>
      <h3>Оформление заказа</h3>
      <label>Имя или организация *<input name="name" required maxlength="120" autocomplete="name"></label>
      <label>Телефон / WhatsApp *<input name="phone" required type="tel" maxlength="40" autocomplete="tel" placeholder="+7 …"></label>
      <label>Город, школа<input name="city" maxlength="160"></label>
      <label>Комментарий<textarea name="comment" rows="3" maxlength="2000" placeholder="Сроки, доставка, пожелания"></textarea></label>
      <input name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <p class="err" id="orderErr" role="alert"></p>
      <button class="btn wide" type="submit">Отправить заказ · ${yuan(t.total)}</button>
      <p class="hint">Менеджер свяжется с вами для подтверждения и оплаты.</p>
    </form>`;
}

async function submitOrder(form) {
  const f = Object.fromEntries(new FormData(form));
  const err = $("#orderErr");
  if (!f.name.trim() || f.phone.replace(/\D/g, "").length < 7) { err.textContent = "Укажите имя и телефон"; return; }
  const btn = form.querySelector("button[type=submit]");
  btn.disabled = true; btn.textContent = "Отправляем…"; err.textContent = "";
  const { supabaseUrl, supabaseAnonKey } = window.SHOP || {};
  try {
    if (!supabaseUrl) throw new Error("Магазин ещё не подключён к базе (config.js). Заказ не отправлен.");
    const r = await fetch(`${supabaseUrl}/functions/v1/order`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: supabaseAnonKey, Authorization: `Bearer ${supabaseAnonKey}` },
      body: JSON.stringify({ customer: f, website: f.website, items: cart }),
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok || !res.ok) throw new Error(res.error || "Не удалось отправить заказ. Попробуйте ещё раз.");
    lastOrder = orderDoc({ name: f.name, phone: f.phone, city: f.city, comment: f.comment }, res.id);
    cart = []; save();
    $("#cartTitle").textContent = "Спасибо!";
    $("#cartBody").innerHTML = `<div class="empty done"><div class="ok">✓</div><p>Заказ <b>№${res.id}</b> принят.</p>
      <p class="hint">Менеджер свяжется с вами по номеру ${esc(f.phone)}.</p>
      <p class="hint">Скачайте бланк заказа:</p>${docBtns}<button class="btn ghost" data-close>Вернуться в каталог</button></div>`;
  } catch (e) {
    err.textContent = e.message;
    btn.disabled = false; btn.textContent = "Отправить заказ";
  }
}

// ---------- события ----------
document.addEventListener("click", (e) => {
  const t = e.target;
  if (t.closest("[data-close]")) return t.closest("dialog").close();
  if (t.tagName === "DIALOG") return t.close(); // клик по фону
  const sec = t.closest("[data-section]");
  if (sec) { state.section = sec.dataset.section; state.type = ""; state.shown = PAGE; renderFilters(); renderGrid(); return; }
  const ty = t.closest("[data-type]");
  if (ty) { state.type = ty.dataset.type; state.shown = PAGE; renderFilters(); renderGrid(); return; }
  const c = t.closest(".card");
  if (c) return openProduct(c.dataset.id);
  if (t.closest("#more")) { state.shown += PAGE; renderGrid(); return; }
  if (t.closest("#cartBtn")) { renderCart(); $("#cart").showModal(); return; }
  if (t.dataset.doc) {
    const o = cart.length ? orderDoc(formCustomer()) : lastOrder;
    if (!o) return;
    if (t.dataset.doc === "pdf") OrderDocs.pdf(o);
    else OrderDocs.xlsx(o).catch(() => toast("Не удалось создать Excel, проверьте интернет"));
    return;
  }
  if (t.dataset.del) { cart.splice(+t.dataset.del, 1); save(); renderCart(); return; }
  if (t.dataset.edit) { const l = cart[+t.dataset.edit]; $("#cart").close(); openProduct(l.id, l.color); }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.classList?.contains("card")) openProduct(e.target.dataset.id);
});
document.addEventListener("submit", (e) => { if (e.target.id === "orderForm") { e.preventDefault(); submitOrder(e.target); } });
let qt;
$("#search").addEventListener("input", (e) => {
  clearTimeout(qt); qt = setTimeout(() => { state.q = e.target.value.trim(); state.shown = PAGE; renderGrid(); }, 150);
});

// ---------- старт ----------
(async () => {
  const cfg = window.SHOP || {};
  if (cfg.videoUrl) $("#videoLink").href = cfg.videoUrl; else $("#videoLink").hidden = true;
  if (cfg.phone) Object.assign($("#phoneLink"), { hidden: false, href: "tel:" + cfg.phone.replace(/[^\d+]/g, ""), textContent: cfg.phone });
  $("#tiersList").innerHTML = [...TIERS].reverse().map(([from, pct]) =>
    `<span>от ${from >= 1e6 ? from / 1e6 + " млн" : from / 1e3 + " тыс"} ¥ — <b>${pct}%</b></span>`).join("");
  if (VIDEO_BASE) fetch(VIDEO_BASE + "videos.json").then((r) => r.json()).then((v) => (videos = v)).catch(() => {});
  catalog = await (await fetch("catalog.json")).json();
  byId = new Map(catalog.map((p) => [p.id, p]));
  cart = cart.filter((l) => byId.has(l.id)); // модель убрали из каталога — убираем из корзины
  renderFilters(); renderGrid(); renderBadge();
})();
