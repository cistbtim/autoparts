"""Backfill 400px "<file>_thumb.jpg" copies for existing Supabase Storage photos.

Usage:  python python/backfill_thumbs.py            # dry run: only counts
        python python/backfill_thumbs.py --run      # create the missing thumbnails
        python python/backfill_thumbs.py --run --limit 50   # try a few first

Reads VITE_SUPABASE_URL / VITE_SUPABASE_KEY from .env.local. Safe to stop and re-run: files that already
have a thumbnail are skipped. Never changes or deletes originals.
"""
import io, os, sys, time, urllib.parse
import requests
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
    out, off, PAGE = [], 0, 200
    while True:
        for attempt in range(8):                      # big buckets make Supabase time out (544): retry with a pause
            try:
                r = requests.post(f"{URL}/storage/v1/object/list/{BUCKET}", headers=H, timeout=90,
                                  json={"prefix": prefix, "limit": PAGE, "offset": off, "sortBy": {"column": "name", "order": "asc"}})
                r.raise_for_status(); break
            except Exception as e:
                if attempt == 7: raise
                time.sleep(3 * (attempt + 1))
        batch = r.json(); out += batch
        if len(batch) < PAGE: return out
        off += PAGE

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

import queue, threading
lock = threading.Lock()
ok = bad = seen = skipped = 0; t0 = time.time()
Q = queue.Queue(); Q.put("")
WORKERS = 12

def handle(prefix):
    """List one folder, make missing thumbnails for its photos, queue its sub-folders."""
    global ok, bad, seen, skipped
    items = list_dir(prefix)
    names = {it["name"] for it in items if it.get("id") is not None}
    todo, c_ok, c_bad, c_skip, c_seen = [], 0, 0, 0, 0
    for it in items:
        n = it["name"]
        if it.get("id") is None: Q.put(f"{prefix}{n}/"); continue
        c_seen += 1
        if n.endswith("_thumb.jpg") or not n.lower().endswith(EXT): continue
        if n + "_thumb.jpg" in names: c_skip += 1; continue
        todo.append(prefix + n)
    for f in todo:
        if not RUN: c_ok += 1; continue
        try: good = make_thumb(f)
        except Exception as e: good = str(e)
        if good is True: c_ok += 1
        else: c_bad += 1; print("FAILED", f, good, flush=True)
    with lock:
        ok += c_ok; bad += c_bad; skipped += c_skip; seen += c_seen
        print(f"[{time.time()-t0:.0f}s] {prefix or '/'}: {len(todo)} | seen={seen} created={ok} failed={bad} already_had={skipped}", flush=True)

def worker():
    while True:
        try: prefix = Q.get(timeout=20)
        except queue.Empty:
            if Q.unfinished_tasks == 0: return
            continue
        try: handle(prefix)
        except Exception as e: print("FOLDER FAILED", prefix, e, flush=True)
        finally: Q.task_done()

print(f"Working through folders ({WORKERS} at a time) ...", flush=True)
ts = [threading.Thread(target=worker, daemon=True) for _ in range(WORKERS)]
[t.start() for t in ts]; [t.join() for t in ts]
print(f"Done. {'created' if RUN else 'would create'}={ok} failed={bad} already_had={skipped} files_seen={seen}")
