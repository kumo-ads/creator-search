#!/usr/bin/env python3
"""クリエイター検索サイト用アイコン自動取得スクリプト。

設計（2026-12-05）:
- 外部サービス（unavatar 等）を使わず、X の公開プロフィールページから
  本人のアイコン画像 URL（pbs.twimg.com）を直接引く。
- data.js の掲載 ID を読み、icons/{id}.webp が無いものを新規取得する。
- 既存分は「更新チェック対象スライス」（日替わりで全体の 1/7）だけ
  プロフィールページを再訪し、画像 URL が変わっていたら取り直す。
- 取得できた分だけを書き出すので、途中で止まっても次回続きから進む。
- X 側が 429 を返したら、その回は穏当に終了する（迂回しない）。

使い方:
  python3 scripts/fetch_icons.py [--data data.js] [--icons-dir icons]
                                 [--refresh-denominator 7] [--limit N]
"""

import argparse
import concurrent.futures
import datetime
import json
import os
import re
import sys
import time
import urllib.request
import urllib.error
from io import BytesIO

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0 Safari/537.36"
)
OG_IMAGE_RE = re.compile(r'property="og:image" content="([^"]+)"')
ID_RE = re.compile(r'"id":\s*"([^"]+)"')


def http_get(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.status, resp.read()


def fetch_profile_image_url(handle):
    """x.com の公開プロフィールページからアイコン画像 URL を引く。"""
    status, body = http_get(f"https://x.com/{handle}")
    if status != 200:
        raise RuntimeError(f"profile HTTP {status}")
    m = OG_IMAGE_RE.search(body.decode("utf-8", errors="replace"))
    if not m:
        raise RuntimeError("og:image not found (account may not exist)")
    return m.group(1)


def download_icon(img_url, out_path):
    """画像を取得し 200x200 WebP(q85) に変換して保存する。"""
    from PIL import Image

    status, body = http_get(img_url)
    if status != 200:
        raise RuntimeError(f"image HTTP {status}")
    img = Image.open(BytesIO(body)).convert("RGB")
    img = img.resize((200, 200), Image.LANCZOS)
    tmp_path = out_path + ".tmp"
    img.save(tmp_path, "WEBP", quality=85)
    os.replace(tmp_path, out_path)


def process_one(task):
    handle, out_path, old_src = task
    last_err = None
    for attempt in range(3):
        try:
            src = fetch_profile_image_url(handle)
            if old_src is not None and src == old_src:
                return (handle, "unchanged", src, None)
            download_icon(src, out_path)
            return (handle, "fetched", src, None)
        except urllib.error.HTTPError as e:
            last_err = f"HTTP {e.code}"
            if e.code == 429:
                return (handle, "rate_limited", None, last_err)
            if e.code in (403, 404):
                # 403/404 は短時間のリトライでは回復しないため即失敗にする
                # （2026-12-09 変更： 試行の無駄を削減）
                return (handle, "failed", None, last_err)
            time.sleep(2 * (attempt + 1))
        except Exception as e:  # noqa: BLE001
            last_err = str(e)
            time.sleep(2 * (attempt + 1))
    return (handle, "failed", None, last_err)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data.js")
    ap.add_argument("--icons-dir", default="icons")
    ap.add_argument("--refresh-denominator", type=int, default=7)
    ap.add_argument("--limit", type=int, default=0, help="テスト用: 最大処理件数")
    args = ap.parse_args()

    with open(args.data, encoding="utf-8") as f:
        ids = ID_RE.findall(f.read())
    # 重複を除きつつ順序を保持
    seen = set()
    handles = []
    for i in ids:
        key = i.lower()
        if key not in seen:
            seen.add(key)
            handles.append(i)

    os.makedirs(args.icons_dir, exist_ok=True)
    manifest_path = os.path.join(args.icons_dir, "manifest.json")
    manifest = {}
    if os.path.exists(manifest_path):
        with open(manifest_path, encoding="utf-8") as f:
            manifest = json.load(f)

    day_index = datetime.date.today().toordinal() % max(1, args.refresh_denominator)
    tasks = []
    for idx, handle in enumerate(handles):
        key = handle.lower()
        out_path = os.path.join(args.icons_dir, f"{key}.webp")
        if not os.path.exists(out_path):
            tasks.append((handle, out_path, None))
        elif idx % args.refresh_denominator == day_index:
            tasks.append((handle, out_path, manifest.get(key, {}).get("src")))
    if args.limit:
        tasks = tasks[: args.limit]

    print(f"targets: {len(tasks)} / total listed: {len(handles)}", flush=True)

    fetched = unchanged = failed = 0
    failures = []
    rate_limited = False
    # 小分けに投入し、429 が返ったら新規投入を止める（残りは次回に回す）
    WAVE = 32
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        for start in range(0, len(tasks), WAVE):
            if rate_limited:
                break
            wave = tasks[start : start + WAVE]
            futures = {ex.submit(process_one, t): t for t in wave}
            for fut in concurrent.futures.as_completed(futures):
                handle, status, src, err = fut.result()
                key = handle.lower()
                if status == "fetched":
                    fetched += 1
                    manifest[key] = {
                        "src": src,
                        "fetched": datetime.datetime.now(datetime.timezone.utc)
                        .date()
                        .isoformat(),
                    }
                elif status == "unchanged":
                    unchanged += 1
                elif status == "rate_limited":
                    rate_limited = True
                    failures.append((handle, err))
                else:
                    failed += 1
                    failures.append((handle, err))

    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=1, sort_keys=True)

    missing_path = os.path.join(args.icons_dir, "icons_missing.md")
    with open(missing_path, "w", encoding="utf-8") as f:
        f.write("# アイコン未取得リスト（自動生成）\n\n")
        for handle, err in failures:
            f.write(f"- {handle}: {err}\n")

    print(
        f"done: fetched={fetched} unchanged={unchanged} failed={failed} "
        f"rate_limited_stop={rate_limited}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
