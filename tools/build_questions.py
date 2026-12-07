"""
Soru bankası doğrulayıcı ve derleyici.

Kullanım:
  python tools/build_questions.py                 -> tüm data/questions/*.json dosyalarını doğrular ve js/questions.js üretir
  python tools/build_questions.py --check a.json  -> yalnızca verilen dosyaları doğrular (çıktı üretmez)
"""
import glob, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ["tr", "en", "de", "fr", "es", "it", "ru", "ar"]
TOPICS = {"dla", "dlb", "dm", "ops", "genai", "bil", "java", "isg", "met"}


def validate(path):
    errs = []
    try:
        data = json.load(open(path, encoding="utf-8"))
    except Exception as e:
        return None, [f"{path}: JSON okunamadı: {e}"]
    if not isinstance(data, list):
        return None, [f"{path}: kök eleman bir dizi (array) olmalı"]
    for i, q in enumerate(data):
        tag = f"{os.path.basename(path)}[{i}] id={q.get('id')}"
        for k in ("id", "topic", "tier", "answer", "source"):
            if k not in q:
                errs.append(f"{tag}: '{k}' alanı eksik")
        if q.get("topic") not in TOPICS:
            errs.append(f"{tag}: topic geçersiz ({q.get('topic')})")
        if q.get("tier") not in (1, 2, 3, 4, 5):
            errs.append(f"{tag}: tier 1-5 arası tamsayı olmalı")
        if q.get("answer") not in (0, 1, 2, 3):
            errs.append(f"{tag}: answer 0-3 arası tamsayı olmalı")
        for lang in LANGS:
            block = q.get(lang)
            if not isinstance(block, dict):
                errs.append(f"{tag}: '{lang}' dili eksik")
                continue
            for k in ("q", "e", "h"):
                if not isinstance(block.get(k), str) or not block.get(k).strip():
                    errs.append(f"{tag}: {lang}.{k} boş/eksik")
            o = block.get("o")
            if not isinstance(o, list) or len(o) != 4 or not all(isinstance(x, str) and x.strip() for x in o):
                errs.append(f"{tag}: {lang}.o tam olarak 4 dolu seçenek olmalı")
            elif len(set(x.strip().lower() for x in o)) != 4:
                errs.append(f"{tag}: {lang}.o içinde tekrar eden seçenek var")
            elif any(any(ch in x for ch in "()（）") for x in o):
                errs.append(f"{tag}: {lang}.o seçeneklerinde parantez kullanılamaz")
    return data, errs


def main():
    args = sys.argv[1:]
    if args and args[0] == "--check":
        files = args[1:]
        ok = True
        for f in files:
            data, errs = validate(f)
            if errs:
                ok = False
                print("\n".join(errs))
            else:
                tiers = {}
                for q in data:
                    tiers[q["tier"]] = tiers.get(q["tier"], 0) + 1
                print(f"OK {f}: {len(data)} soru, tier dağılımı {dict(sorted(tiers.items()))}")
        sys.exit(0 if ok else 1)

    files = sorted(glob.glob(os.path.join(ROOT, "data", "questions", "*.json")))
    all_q, all_errs, ids = [], [], set()
    for f in files:
        data, errs = validate(f)
        all_errs += errs
        for q in data or []:
            if q.get("id") in ids:
                all_errs.append(f"Tekrarlanan id: {q.get('id')}")
            ids.add(q.get("id"))
            all_q.append(q)
    if all_errs:
        print("\n".join(all_errs))
        print(f"\n{len(all_errs)} hata bulundu, js/questions.js üretilmedi.")
        sys.exit(1)
    out = os.path.join(ROOT, "js", "questions.js")
    with open(out, "w", encoding="utf-8") as fh:
        fh.write("/* Otomatik üretildi: tools/build_questions.py — elle düzenlemeyin, data/questions/*.json dosyalarını düzenleyin. */\n")
        fh.write("window.QUESTION_BANK = ")
        json.dump(all_q, fh, ensure_ascii=False, separators=(",", ":"))
        fh.write(";\n")
    stats = {}
    for q in all_q:
        stats.setdefault(q["topic"], [0] * 5)[q["tier"] - 1] += 1
    print(f"{len(all_q)} soru -> {out}")
    for t, s in sorted(stats.items()):
        print(f"  {t:6s} tier1-5: {s}")


if __name__ == "__main__":
    main()
