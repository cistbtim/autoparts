"""Backfill 400px "<file>_thumb.jpg" copies for existing Supabase Storage photos.

Usage:  python python/backfill_thumbs.py            # dry run: only counts
        python python/backfill_thumbs.py --run      # create the missing thumbnails
        python python/backfill_thumbs.py --run --limit 50   # try a few first

Reads VITE_SUPABASE_URL / VITE_SUPABASE_KEY from .env.local. Safe to stop and re-run: files that already
have a thumbnail are skipped. Never changes or deletes originals.
"""
import io, os, sys, time, urllib.parse
import requests
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageOps

BUCKET = "cars_parts"
EXT = (".jpg", ".jpeg", ".png", ".webp")
env = {}
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
for line in open(os.path.join(root, ".env.local"), encoding="utf-8"):
    if "=" in line and not line.strip().startswith("#"):
        k, v = line.strip().split("=", 1); env[k] = v.strip().strip('"')
URL, KEY = env["VITE_SUPABASE_URL"].rstrip("/"), env["VITE_SUPABASE_KEY"]
H = {"apikey": KEY, "Authorization": f"Bearer {KEY}"}
RUN = "--run" in sys.argv
LIMIT = int(sys.argv[sys.argv.index("--limit") + 1]) if "--limit" in sys.argv else None

def list_dir(prefix):
    out, off = [], 0
    while True:
        r = requests.post(f"{URL}/storage/v1/object/list/{BUCKET}", headers=H, timeout=60,
                          json={"prefix": prefix, "limit": 1000, "offset": off, "sortBy": {"column": "name", "order": "asc"}})
        r.raise_for_status(); batch = r.json(); out += batch
        if len(batch) < 1000: return out
        off += 1000

def walk(prefix=""):
    for it in list_dir(prefix):
        path = f"{prefix}{it['name']}"
        if it.get("id") is None: yield from walk(path + "/")   # folder
        else: yield path

def q(p): return urllib.parse.quote(p, safe="/")

def make_thumb(path):
    r = requests.get(f"{URL}/storage/v1/object/public/{BUCKET}/{q(path)}", timeout=60)
    r.raise_for_status()
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(r.content)))
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA"); bg = Image.new("RGB", im.size, "white"); bg.paste(im, mask=im.split()[3]); im = bg
    else: im = im.convert("RGB")
    if im.width > 400: im = im.resize((400, max(1, round(im.height * 400 / im.width))), Image.LANCZOS)
    buf = io.BytesIO(); im.save(buf, "JPEG", quality=75, optimize=True)
    u = requests.put(f"{URL}/storage/v1/object/{BUCKET}/{q(path + '_thumb.jpg')}", timeout=60,
                     headers={**H, "Content-Type": "image/jpeg", "x-upsert": "false"}, data=buf.getvalue())
    return u.ok or "already exists" in u.text.lower() or u.status_code in (400, 409)

print("Listing files ...")
files = list(walk())
have = {f for f in files if f.endswith("_thumb.jpg")}
todo = [f for f in files if f.lower().endswith(EXT) and not f.endswith("_thumb.jpg") and (f + "_thumb.jpg") not in have]
print(f"{len(files)} files, {len(have)} thumbnails exist, {len(todo)} photos still need one")
if not RUN: print("Dry run. Add --run to create them."); sys.exit()
if LIMIT: todo = todo[:LIMIT]
ok = bad = 0; t0 = time.time()
def work(f):
    try: return f, make_thumb(f)
    except Exception as e: return f, str(e)
with ThreadPoolExecutor(6) as ex:
    for i, (f, r) in enumerate(ex.map(work, todo), 1):
        if r is True: ok += 1
        else: bad += 1; print("FAILED", f, r)
        if i % 100 == 0: print(f"{i}/{len(todo)}  ok={ok} failed={bad}  {time.time()-t0:.0f}s")
print(f"Done. created={ok} failed={bad}")
