"use strict";
// Бланк заказа: Excel (.xlsx через SheetJS, грузится только по клику) и PDF (печать браузера → «Сохранить как PDF»).
// Заказ: {no, date, customer:{name,phone,city,comment}, items:[{id,name,color,img,qty,prices,pcs,sum}], pcs, subtotal, pct, total}
window.OrderDocs = (() => {
  const SIZES = ["116-128", "134-146", "152-164", "146-170", "170", "176", "182"];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const yuan = (n) => "¥" + Number(n).toLocaleString("ru-RU", { maximumFractionDigits: 2 });
  const title = (o) => (o.no ? `Заказ №${o.no}` : "Заказ (черновик)");
  const fname = (o, ext) => `KEVIN-YOUNG-${o.no ? "zakaz-" + o.no : "chernovik"}-${new Date(o.date).toLocaleDateString("sv")}.${ext}`;
  const rows = (i) => SIZES.filter((s) => i.qty[s]).map((s) => ({ s, n: i.qty[s], p: i.prices[s] }));

  async function xlsx(o) {
    const X = await import("https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs");
    const c = o.customer || {};
    const aoa = [
      ["KEVIN YOUNG — школьная форма 2027", "", "", "", "", "", ""],
      [title(o), "", "", "", "", "", new Date(o.date).toLocaleString("ru-RU")],
      ["Клиент", c.name || "", "", "Телефон", c.phone || "", "", ""],
      ["Город, школа", c.city || "", "", "Комментарий", c.comment || "", "", ""],
      [],
      ["Модель", "Наименование", "Цвет", "Ростовка", "Кол-во, шт", "Цена, ¥", "Сумма, ¥"],
    ];
    o.items.forEach((i) => rows(i).forEach((r) => aoa.push([i.id, i.name, i.color, r.s, r.n, r.p, r.n * r.p])));
    aoa.push([], ["", "", "", "Итого", o.pcs, "", o.subtotal]);
    if (o.pct) aoa.push(["", "", "", `Скидка ${o.pct}%`, "", "", -(o.subtotal - o.total)]);
    aoa.push(["", "", "", "К оплате", "", "", o.total]);
    const ws = X.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [12, 16, 22, 11, 11, 10, 12].map((wch) => ({ wch }));
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, ws, "Заказ");
    X.writeFile(wb, fname(o, "xlsx"));
  }

  function pdf(o) {
    const c = o.customer || {};
    const base = new URL(".", location.href).href; // фото — относительные пути сайта
    const html = `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>${esc(fname(o, "pdf").replace(/\.pdf$/, ""))}</title>
<base href="${esc(base)}"><style>
@page { size: A4; margin: 14mm; }
body { font: 12px/1.4 Arial, sans-serif; color: #16213a; margin: 0; }
.h { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #1b2a4a; padding-bottom: 8px; margin-bottom: 12px; }
.h b { font-size: 18px; letter-spacing: 2px; } .h small { display: block; color: #777; }
.cl { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 24px; margin-bottom: 14px; }
.cl span { color: #777; }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; font-size: 10px; color: #777; border-bottom: 1px solid #ccc; padding: 4px; }
td { border-bottom: 1px solid #eee; padding: 5px 4px; vertical-align: top; }
tr { break-inside: avoid; }
td img { width: 46px; height: 60px; object-fit: cover; border-radius: 4px; }
.r { text-align: right; white-space: nowrap; }
.sz { font-size: 11px; color: #444; }
.tot { margin-top: 12px; margin-left: auto; width: 260px; }
.tot div { display: flex; justify-content: space-between; padding: 2px 0; }
.tot .big { font-size: 16px; font-weight: bold; border-top: 2px solid #1b2a4a; margin-top: 4px; padding-top: 6px; }
.f { margin-top: 24px; color: #777; font-size: 10px; }
</style></head><body>
<div class="h"><div><b>KEVIN YOUNG</b><small>школьная форма 2027 · опт</small></div>
<div class="r"><b style="letter-spacing:0">${esc(title(o))}</b><small>${new Date(o.date).toLocaleString("ru-RU")}</small></div></div>
<div class="cl">
  <div><span>Клиент:</span> ${esc(c.name) || "—"}</div><div><span>Телефон:</span> ${esc(c.phone) || "—"}</div>
  <div><span>Город, школа:</span> ${esc(c.city) || "—"}</div><div><span>Комментарий:</span> ${esc(c.comment) || "—"}</div>
</div>
<table><thead><tr><th></th><th>Модель</th><th>Цвет</th><th>Ростовки × цена</th><th class="r">Шт</th><th class="r">Сумма</th></tr></thead><tbody>
${o.items.map((i) => `<tr><td>${i.img ? `<img src="${esc(i.img)}">` : ""}</td>
  <td><b>${esc(i.id)}</b><br>${esc(i.name)}</td><td>${esc(i.color)}</td>
  <td class="sz">${rows(i).map((r) => `${r.s}: ${+r.n} × ${yuan(r.p)}`).join("<br>")}</td>
  <td class="r">${+i.pcs}</td><td class="r">${yuan(i.sum)}</td></tr>`).join("")}
</tbody></table>
<div class="tot"><div><span>Товаров</span><span>${+o.pcs} шт</span></div><div><span>Сумма</span><span>${yuan(o.subtotal)}</span></div>
${o.pct ? `<div><span>Скидка ${+o.pct}%</span><span>−${yuan(o.subtotal - o.total)}</span></div>` : ""}
<div class="big"><span>К оплате</span><span>${yuan(o.total)}</span></div></div>
<p class="f">Цены в юанях за штуку. ${o.no ? "" : "Черновик: заказ ещё не отправлен менеджеру."}</p>
</body></html>`;
    const f = Object.assign(document.createElement("iframe"), { style: "position:fixed;width:0;height:0;border:0;right:0;bottom:0" });
    document.body.append(f);
    f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
    const imgs = [...f.contentDocument.images];
    Promise.all(imgs.map((im) => (im.complete ? 0 : new Promise((r) => (im.onload = im.onerror = r)))))
      .then(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000); });
  }

  return { xlsx, pdf };
})();
