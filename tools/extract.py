"""Excel KEVINYOUNG -> site/catalog.json + site/img/*.webp

python -I tools/extract.py "path/to/KEVINYOUNG ШКОЛА 2027.xlsx"
"""
import io, json, re, sys, zipfile
from pathlib import Path

import openpyxl
from PIL import Image

SIZES = ["116-128", "134-146", "152-164", "146-170", "170", "176", "182"]
SECTIONS = {"д.д.": "girls", "д.м.": "boys", "унисекс": "unisex"}
OUT = Path(__file__).resolve().parent.parent / "site"


def clean(s):
    return re.sub(r"\s+", " ", str(s)).strip() if s is not None else ""


def color_ru(s):
    # "черный(黑色）" -> "черный"; китайская часть поставщику, покупателю не нужна
    return clean(re.split(r"[（(]", str(s))[0]) or clean(s)


def photos(xlsx):
    """row number (1-based) -> image bytes, from floating pictures in column B."""
    z = zipfile.ZipFile(xlsx)
    d = z.read("xl/drawings/drawing1.xml").decode()
    rels = dict(re.findall(r'Id="(rId\d+)"[^>]*Target="([^"]+)"',
                           z.read("xl/drawings/_rels/drawing1.xml.rels").decode()))
    out = {}
    for row, rid in re.findall(r"<xdr:from><xdr:col>\d+</xdr:col>.*?<xdr:row>(\d+)</xdr:row>.*?r:embed=\"(rId\d+)\"", d, re.S):
        out[int(row) + 1] = z.read("xl/" + rels[rid].replace("../", ""))
    return out


def main(xlsx):
    ws = openpyxl.load_workbook(xlsx, data_only=True).active
    pics = photos(xlsx)
    products, by_model = [], {}
    for r in range(5, ws.max_row + 1):
        v = [c.value for c in ws[r]]
        model = clean(v[0])
        if not model or not isinstance(v[0], str):
            continue
        prices = {s: v[7 + i] for i, s in enumerate(SIZES) if isinstance(v[7 + i], (int, float)) and v[7 + i] > 0}
        if not prices:
            continue
        p = by_model.get(model)
        if p is None:
            p = by_model[model] = {
                "id": model, "comment": clean(v[2]), "section": SECTIONS.get(clean(v[3]), "unisex"),
                "name": clean(v[4]), "composition": clean(v[6]), "img": None, "variants": [],
            }
            products.append(p)
        p["variants"].append({"color": color_ru(v[5]), "prices": prices})
        # фото стоит у первой строки модели, но иногда у второго цвета
        if r in pics and not p["img"]:
            name = re.sub(r"[^\w-]", "_", model) + ".webp"
            im = Image.open(io.BytesIO(pics[r])).convert("RGB")
            im.thumbnail((900, 1200))
            im.save(OUT / "img" / name, "WEBP", quality=78)
            p["img"] = "img/" + name
    # -X / -2X = большое / очень большое лекало той же модели: берём её фото
    for p in products:
        if not p["img"]:
            base = by_model.get(re.sub(r"-2?X$", "", p["id"]))
            p["img"] = base["img"] if base else None
    data = json.dumps(products, ensure_ascii=False, separators=(",", ":"))
    (OUT / "catalog.json").write_text(data, "utf-8")
    # та же копия для функции заказа: цены пересчитываются на сервере, не берутся из браузера
    (OUT.parent / "supabase" / "functions" / "order" / "catalog.json").write_text(data, "utf-8")
    print(f"products {len(products)}, variants {sum(len(p['variants']) for p in products)}, "
          f"with photo {sum(1 for p in products if p['img'])}")


if __name__ == "__main__":
    main(sys.argv[1])
