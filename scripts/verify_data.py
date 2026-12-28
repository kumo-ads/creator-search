#!/usr/bin/env python3
"""公開データの混入チェック (VERIFICATION.md §1).

使い方: python3 scripts/verify_data.py <ファイル> [<ファイル>...]

チェック内容:
- メールアドレスらしい文字列 (正規表現) のヒット数
- 調査メモ系フィールド名 (surveyNote / memo / survey / investigation / internalNote / hidden 等) のヒット数
  (flags 自体は公開フィールドなので対象外。内部マーカーの hidden キーのみ検出する)
- "id" の出現数 (掲載件数の目安)

ヒットが1件でもあれば終了コード 1。公開リポジトリへ入れるデータは
必ずこのチェックを通すこと (SPEC.md §6 脅威モデル)。
"""
import re
import sys

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
MEMO_FIELD_RE = re.compile(
    r'"(surveyNote|survey_note|memo|investigationNote|investigation_note|chosaMemo|internalNote|hidden)"\s*:'
)
# 調査メモ文体の強いマーカー (公開データに残ってはいけない表現)
MEMO_TEXT_RE = re.compile(
    r"先例（|surveyNote|要検証|見送りメモ|Kubota決定|Kubota 判断|調査時の|wave\d+見送り"
)
ID_RE = re.compile(r'"id"\s*:')


def check(path: str) -> int:
    with open(path, encoding="utf-8", errors="ignore") as f:
        text = f.read()
    emails = EMAIL_RE.findall(text)
    memo_fields = MEMO_FIELD_RE.findall(text)
    memo_texts = MEMO_TEXT_RE.findall(text)
    ids = len(ID_RE.findall(text))
    print(f"{path}: entries(id)={ids} emails={len(emails)} memo_fields={len(memo_fields)} memo_texts={len(memo_texts)}")
    for e in emails[:5]:
        print(f"  EMAIL HIT: {e}")
    for m in memo_fields[:5]:
        print(f"  MEMO FIELD HIT: {m}")
    for m in memo_texts[:5]:
        print(f"  MEMO TEXT HIT: {m}")
    return 1 if (emails or memo_fields or memo_texts) else 0


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: verify_data.py <file> [<file>...]")
        return 2
    rc = 0
    for path in sys.argv[1:]:
        rc |= check(path)
    print("RESULT:", "FAIL" if rc else "PASS")
    return rc


if __name__ == "__main__":
    sys.exit(main())
