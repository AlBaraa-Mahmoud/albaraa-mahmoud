#!/usr/bin/env python3
"""Fetch Baraa's Medium RSS feed and merge it into data/articles.json for the Writing section.

Medium's feed only lists the latest 10 stories, so the file is an archive: new stories
are added, nothing already in the file is dropped, and duplicates (same link or same
title) are skipped.

Runs in GitHub Actions on a schedule (see medium.yml). Standard library only.
Only plain fields are kept (title, link, date, image, tags); no HTML from the feed
is ever written, and links/images are limited to Medium's own hosts.
"""
import hashlib, json, os, re, sys, urllib.request, xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from urllib.parse import urlsplit

FEED = "https://medium.com/feed/@elbaraaa2"
OUT = sys.argv[1] if len(sys.argv) > 1 else "data/articles.json"
MAX_ITEMS = 300
LINK_HOSTS = {"medium.com", "elbaraaa2.medium.com"}
IMG_HOSTS = {"cdn-images-1.medium.com", "miro.medium.com"}
COVER_DIR = "images/articles"     # covers are kept with the site, so they load without Medium
COVER_MAX = 3_000_000
MAGIC = {b"\xff\xd8\xff": "jpg", b"\x89PNG\r\n\x1a\n": "png", b"RIFF": "webp"}
NS = {"content": "http://purl.org/rss/1.0/modules/content/"}

def clean_url(u, hosts):
    try:
        p = urlsplit((u or "").strip())
    except ValueError:
        return ""
    if p.scheme != "https" or p.hostname not in hosts:
        return ""
    return f"https://{p.hostname}{p.path}"  # drops ?source= tracking and any fragment

def clean_text(t, n):
    t = re.sub(r"[\x00-\x1f\x7f]", " ", t or "")
    return re.sub(r"\s+", " ", t).strip()[:n]

def parse(xml_bytes):
    root = ET.fromstring(xml_bytes)
    items = []
    for it in root.iterfind("./channel/item"):
        link = clean_url(it.findtext("link"), LINK_HOSTS)
        if link.startswith("https://medium.com/") and not link.startswith("https://medium.com/@elbaraaa2/"):
            link = ""
        title = clean_text(it.findtext("title"), 160)
        if not link or not title:
            continue
        try:
            date = parsedate_to_datetime(it.findtext("pubDate")).date().isoformat()
        except (TypeError, ValueError):
            date = ""
        body = it.findtext("content:encoded", default="", namespaces=NS)
        m = re.search(r'<img[^>]+src="([^"]+)"', body)
        image = clean_url(m.group(1), IMG_HOSTS) if m else ""
        tags = [clean_text(c.text, 40) for c in it.findall("category") if c.text][:3]
        items.append({"title": title, "link": link, "date": date, "image": image, "tags": tags, "source": "medium"})
    return items

def norm(t):
    return re.sub(r"[^a-z0-9]+", " ", (t or "").lower()).strip()

def merge(old_items, new_items):
    by_link = {i.get("link"): i for i in old_items}
    titles = {norm(i.get("title")): i for i in old_items}
    out = list(old_items)
    for it in new_items:
        if it["link"] in by_link:          # refresh what Medium says about a known story
            by_link[it["link"]].update(it)
        elif norm(it["title"]) in titles:  # same story already listed (e.g. from the site's blog)
            continue
        else:
            out.append(it)
    out.sort(key=lambda x: x.get("date", ""), reverse=True)
    return out[:MAX_ITEMS]

def cover_ext(data):
    for sig, ext in MAGIC.items():
        if data.startswith(sig) and (ext != "webp" or data[8:12] == b"WEBP"):
            return ext
    return ""

def save_covers(items, fetch=None):
    """Store a copy of each Medium cover under images/articles/ and point "cover" at it."""
    fetch = fetch or (lambda u: urllib.request.urlopen(
        urllib.request.Request(u, headers={"User-Agent": "portfolio-site-feed/1.0"}), timeout=30).read(COVER_MAX + 1))
    os.makedirs(COVER_DIR, exist_ok=True)
    for it in items:
        src = clean_url(it.get("image"), IMG_HOSTS)
        if not src or (it.get("cover") and os.path.exists(it["cover"])):
            continue
        try:
            data = fetch(src)
        except Exception as e:  # a missing cover never stops the update
            print(f"cover skipped: {e}")
            continue
        ext = cover_ext(data)
        if not ext or len(data) > COVER_MAX:
            continue
        path = f"{COVER_DIR}/{hashlib.sha1(src.encode()).hexdigest()[:12]}.{ext}"
        with open(path, "wb") as f:
            f.write(data)
        it["cover"] = path

def main():
    req = urllib.request.Request(FEED, headers={"User-Agent": "portfolio-site-feed/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        data = r.read(5_000_000)
    items = parse(data)
    if not items:
        sys.exit("feed had no usable items; keeping the old file")
    try:
        old = open(OUT, encoding="utf-8").read()
        old_items = json.loads(old).get("items", [])
    except FileNotFoundError:
        old, old_items = "", []
    merged = merge(old_items, items)
    save_covers(merged)
    out = {"profile": "https://medium.com/@elbaraaa2", "items": merged}
    new = json.dumps(out, ensure_ascii=False, indent=1) + "\n"
    if new != old:
        open(OUT, "w", encoding="utf-8").write(new)
        print(f"updated {OUT}: {len(items)} articles")
    else:
        print("no change")

if __name__ == "__main__":
    main()
