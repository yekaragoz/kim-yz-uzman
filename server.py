"""
Yerel Hibrit Sunucu & Admin API
Kullanim:
  python server.py              -> http://127.0.0.1:8765/ (Oyun) & /admin.html (Admin Paneli)
  python server.py --port 8800  -> farkli portta baslatir

Yalnizca 127.0.0.1 (localhost) uzerinde dinler; soru ve ayar degisikliklerini
dogrudan data/questions/*.json, js/questions.js ve js/config.js dosyalarina kaydeder.
"""
import argparse
import glob
import json
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(ROOT, "data", "questions")
QUESTIONS_JS = os.path.join(ROOT, "js", "questions.js")
CONFIG_JS = os.path.join(ROOT, "js", "config.js")

LANGS = ["tr", "en", "de", "fr", "es", "it", "ru", "ar"]
TOPICS = {"dla", "dlb", "dm", "ops", "genai", "bil", "java", "isg", "met"}

DEFAULT_CONFIG = {
    "tierSeconds": {"1": 30, "2": 35, "3": 45, "4": 50, "5": 60},
    "audio": {"master": 1.45, "music": 0.62, "sfx": 1.2},
    "safeLevels": [5, 10],
    "doubleEnabled": True,
    "doubleUnlockLevel": 10,
    "defaultLang": "tr",
    "defaultTheme": "dark",
    "pinEnabled": True,
    "adminPin": "2025",
}


def atomic_write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(text)
    os.replace(tmp, path)


def validate_question(q, idx_label=""):
    errs = []
    tag = f"{idx_label} id={q.get('id')}"
    if not isinstance(q.get("id"), str) or not q["id"].strip():
        errs.append(f"{tag}: 'id' bos olamaz")
    if q.get("topic") not in TOPICS:
        errs.append(f"{tag}: topic gecersiz ({q.get('topic')})")
    if q.get("tier") not in (1, 2, 3, 4, 5):
        errs.append(f"{tag}: tier 1-5 arasi tamsayi olmali")
    if q.get("answer") not in (0, 1, 2, 3):
        errs.append(f"{tag}: answer 0-3 arasi tamsayi olmali")
    if not isinstance(q.get("source"), str) or not q["source"].strip():
        errs.append(f"{tag}: 'source' bos olamaz")

    for lang in LANGS:
        blk = q.get(lang)
        if not isinstance(blk, dict):
            errs.append(f"{tag}: '{lang}' dili eksik")
            continue
        for k in ("q", "e", "h"):
            if not isinstance(blk.get(k), str) or not blk[k].strip():
                errs.append(f"{tag}: {lang}.{k} bos/eksik")
        opts = blk.get("o")
        if not isinstance(opts, list) or len(opts) != 4 or not all(isinstance(x, str) and x.strip() for x in opts):
            errs.append(f"{tag}: {lang}.o tam 4 dolu secenek olmali")
        elif len(set(x.strip().lower() for x in opts)) != 4:
            errs.append(f"{tag}: {lang}.o icinde tekrar eden secenek var")
        elif any(any(ch in x for ch in "()（）") for x in opts):
            errs.append(f"{tag}: {lang}.o seceneklerinde parantez kullanilamaz")
    return errs


def load_all_questions():
    all_q = []
    for path in sorted(glob.glob(os.path.join(DATA_DIR, "*.json"))):
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
            if isinstance(data, list):
                all_q.extend(data)
    return all_q


def save_all_questions(questions):
    if not isinstance(questions, list):
        return ["Soru listesi bir dizi olmali"]
    errs = []
    seen_ids = set()
    by_topic = {t: [] for t in TOPICS}

    for i, q in enumerate(questions):
        if not isinstance(q, dict):
            errs.append(f"[{i}]: soru nesne olmali")
            continue
        errs.extend(validate_question(q, f"[{i}]"))
        qid = q.get("id")
        if qid in seen_ids:
            errs.append(f"Tekrarlanan id: {qid}")
        seen_ids.add(qid)
        topic = q.get("topic")
        if topic in by_topic:
            by_topic[topic].append(q)

    if errs:
        return errs

    # Write topic JSON files atomically
    for topic, items in by_topic.items():
        items_sorted = sorted(items, key=lambda x: (x.get("tier", 1), x.get("id", "")))
        path = os.path.join(DATA_DIR, f"{topic}.json")
        atomic_write(path, json.dumps(items_sorted, ensure_ascii=False, indent=2) + "\n")

    # Compile js/questions.js atomically
    ordered = []
    for topic in sorted(by_topic.keys()):
        ordered.extend(sorted(by_topic[topic], key=lambda x: (x.get("tier", 1), x.get("id", ""))))

    js_content = (
        "/* Otomatik uretildi: server.py / tools/build_questions.py */\n"
        "window.QUESTION_BANK = "
        + json.dumps(ordered, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )
    atomic_write(QUESTIONS_JS, js_content)
    return []


def load_config():
    if not os.path.exists(CONFIG_JS):
        return dict(DEFAULT_CONFIG)
    raw = open(CONFIG_JS, encoding="utf-8").read()
    idx = raw.find("{")
    end = raw.rfind("}")
    if idx != -1 and end > idx:
        try:
            parsed = json.loads(raw[idx : end + 1])
            merged = dict(DEFAULT_CONFIG)
            merged.update(parsed)
            return merged
        except Exception:
            pass
    return dict(DEFAULT_CONFIG)


def sanitize_config(cfg):
    base = dict(DEFAULT_CONFIG)
    if not isinstance(cfg, dict):
        return base

    ts = {}
    src_ts = cfg.get("tierSeconds", {})
    for t in ("1", "2", "3", "4", "5"):
        try:
            val = int(src_ts.get(t, DEFAULT_CONFIG["tierSeconds"][t]))
            ts[t] = max(10, min(180, val))
        except Exception:
            ts[t] = DEFAULT_CONFIG["tierSeconds"][t]
    base["tierSeconds"] = ts

    aud = cfg.get("audio", {})
    def clamp_f(val, lo, hi, fallback):
        try:
            return round(max(lo, min(hi, float(val))), 2)
        except Exception:
            return fallback

    base["audio"] = {
        "master": clamp_f(aud.get("master"), 0.2, 2.0, 1.45),
        "music": clamp_f(aud.get("music"), 0.0, 1.2, 0.62),
        "sfx": clamp_f(aud.get("sfx"), 0.0, 1.8, 1.2),
    }

    safe = cfg.get("safeLevels", [5, 10])
    if isinstance(safe, list) and len(safe) == 2:
        try:
            s1 = max(1, min(13, int(safe[0])))
            s2 = max(s1 + 1, min(14, int(safe[1])))
            base["safeLevels"] = [s1, s2]
        except Exception:
            pass

    base["doubleEnabled"] = bool(cfg.get("doubleEnabled", True))
    try:
        base["doubleUnlockLevel"] = max(1, min(14, int(cfg.get("doubleUnlockLevel", 10))))
    except Exception:
        base["doubleUnlockLevel"] = 10

    lang = cfg.get("defaultLang", "tr")
    base["defaultLang"] = lang if lang in LANGS else "tr"

    theme = cfg.get("defaultTheme", "dark")
    base["defaultTheme"] = theme if theme in ("dark", "light") else "dark"

    base["pinEnabled"] = bool(cfg.get("pinEnabled", True))
    pin = str(cfg.get("adminPin", "2025")).strip()
    base["adminPin"] = pin if 4 <= len(pin) <= 16 else "2025"
    return base


def save_config(cfg):
    clean = sanitize_config(cfg)
    js_content = (
        "/* ==========================================================================\n"
        "   Varsayilan Oyun Yapilandirmasi (Admin Paneli ile guncellenebilir)\n"
        "   ========================================================================== */\n"
        "window.GAME_CONFIG = "
        + json.dumps(clean, ensure_ascii=False, indent=2)
        + ";\n"
    )
    atomic_write(CONFIG_JS, js_content)
    return clean


class QuizAdminHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def _send_json(self, payload, status=200):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > 20 * 1024 * 1024:
            return None
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/status":
            self._send_json({"ok": True, "mode": "server", "root": ROOT})
            return
        if path == "/api/data":
            self._send_json({
                "ok": True,
                "questions": load_all_questions(),
                "config": load_config(),
            })
            return
        super().do_GET()

    def do_POST(self):
        path = urlparse(self.path).path
        try:
            body = self._read_json()
        except Exception as exc:
            self._send_json({"ok": False, "errors": [f"Gecersiz JSON: {exc}"]}, 400)
            return

        if path == "/api/questions/save":
            questions = body.get("questions") if isinstance(body, dict) else None
            errs = save_all_questions(questions)
            if errs:
                self._send_json({"ok": False, "errors": errs[:25]}, 400)
            else:
                self._send_json({"ok": True, "count": len(questions)})
            return

        if path == "/api/config/save":
            cfg = body.get("config") if isinstance(body, dict) else None
            saved = save_config(cfg)
            self._send_json({"ok": True, "config": saved})
            return

        self._send_json({"ok": False, "errors": ["Bilinmeyen uc nokta"]}, 404)

    def log_message(self, fmt, *args):
        sys.stderr.write(f"[QuizServer] {self.address_string()} - {fmt % args}\n")


def main():
    parser = argparse.ArgumentParser(description="Kim YZ Uzmani Yerel Sunucu & Admin API")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()

    server = ThreadingHTTPServer(("127.0.0.1", args.port), QuizAdminHandler)
    print(f"Oyun:        http://127.0.0.1:{args.port}/")
    print(f"Admin Panel: http://127.0.0.1:{args.port}/admin.html")
    print("Durdurmak icin Ctrl+C")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nSunucu kapatildi.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
