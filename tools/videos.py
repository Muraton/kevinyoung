"""Видео с Я.Диска -> сжатые mp4 + постеры + videos.json для сайта.

python tools/videos.py <папка-для-скачивания> <папка-репо-kevinyoung-video>
Скачанное не удаляется, повторный запуск пропускает готовое.
"""
import json, subprocess, sys, urllib.parse, urllib.request
from pathlib import Path

KEY = "https://disk.yandex.ru/d/8t5RhEnULckSZg"
API = "https://cloud-api.yandex.net/v1/disk/public/resources"
SECTION = {"для девочек": "girls", "для мальчиков": "boys"}


def api(path, endpoint=""):
    q = urllib.parse.urlencode({"public_key": KEY, "path": path, "limit": 1000})
    return json.load(urllib.request.urlopen(f"{API}{endpoint}?{q}"))


def main(dl, out):
    dl, out = Path(dl), Path(out)
    (out / "v").mkdir(parents=True, exist_ok=True)
    index = []
    for sec_name, sec in SECTION.items():
        for folder in api(f"/видео/{sec_name}")["_embedded"]["items"]:
            files = [f for f in api(folder["path"].split(":", 1)[-1])["_embedded"]["items"] if f["type"] == "file"]
            for f in sorted(files, key=lambda f: f["name"]):
                stem = Path(f["name"]).stem
                src, mp4, jpg = dl / f["name"], out / "v" / f"{stem}.mp4", out / "v" / f"{stem}.jpg"
                if not mp4.exists():
                    if not src.exists() or src.stat().st_size != f["size"]:
                        href = api(f["path"].split(":", 1)[-1], "/download")["href"]
                        urllib.request.urlretrieve(href, src)
                    # 432px по ширине, звук моно 64k: ~13 МБ на 6 минут
                    tmp = mp4.with_suffix(".part.mp4")  # оборвался — недоделанный файл не примем за готовый
                    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-vf", "scale=432:-2",
                                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "31", "-c:a", "aac", "-b:a", "64k", "-ac", "1",
                                    "-movflags", "+faststart", str(tmp)], check=True)
                    tmp.replace(mp4)
                    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "8", "-i", str(mp4), "-frames:v", "1",
                                    "-q:v", "5", str(jpg)], check=True)
                index.append({"section": sec, "folder": folder["name"], "file": f"v/{stem}.mp4", "poster": f"v/{stem}.jpg"})
                print(f"{sec} | {folder['name']} | {stem} {mp4.stat().st_size / 1e6:.1f} MB", flush=True)
    (out / "videos.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), "utf-8")
    print("total", len(index), f"{sum((out / i['file']).stat().st_size for i in index) / 1e6:.0f} MB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
