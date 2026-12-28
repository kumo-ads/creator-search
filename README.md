# creator-search

新人Streamer（VTuber・歌い手など）が、イラスト・Live2D・MV・サムネイル・MIXなどの制作を依頼できるクリエイターを探すための、個人運営の**非公式リンク集**です。
運営：Kumo（[@VMarketing_Kumo](https://x.com/VMarketing_Kumo)）

## 構成

| ファイル | 役割 |
| --- | --- |
| `index.html` | サイト本体（HTML／CSS／JavaScript を1ファイルに同梱。外部ライブラリ不使用。文字は Google Fonts の LINE Seed JP） |
| `data.js` | 掲載データ（`CREATORS` 配列）と、カテゴリ・タグの定義 |
| `entrance2-data.json` | 「VTuberから探す」のデータ（有名層と中堅層 wave-1 のVTuberと、関わったクリエイター・受付状況）。`scripts/generate_entrance2.mjs` で生成し、手では直さない |
| `icons/` | アイコン画像（`{X IDの小文字}.webp`）。`scripts/fetch_icons.py` が自動取得して保存（`manifest.json`・`icons_missing.md` も自動生成） |
| `scripts/fetch_icons.py` | X の公開プロフィールページからアイコン画像を取得し、200×200 の WebP で `icons/` に保存するスクリプト |
| `.github/workflows/icons.yml` | 上記スクリプトを毎日 06:00（日本時間）・`data.js` 更新時・手動で実行し、取得したアイコンを自動コミットする GitHub Actions |

サーバー処理はありません。検索・絞り込み・並び替えはすべてブラウザ側で動作します。GitHub Pages（`main` ブランチ / ルート）でそのまま公開できます。

## 主な機能

仕様の正本は `SPEC.md`、検証手順は `VERIFICATION.md` です。

- **条件で探す（入口1）**：制作の種類・料金・受付状況を文章の空欄で選ぶ。「ほかの条件」で、名前・よみ・@ID、対応タイプ、実績数、評価、こだわり、日本語のみを組み合わせられる（軸どうしは AND、制作の種類どうしは OR）
  - 初期条件：料金は問わず（料金非公開の人も並べる）、受付状況は停止中だけ外す、並び替えは掲載順
- **VTuberから探す（入口2）**：VTuber・歌い手の名前、@ID、URL から、関わったクリエイターを受付状況つきで表示
  - 受付状況は `entrance2-data.json` の `display_status` をそのまま使う
  - 行を押すと `data.js` の掲載情報（料金・実績など）を開く。`data.js` にいない人は「条件で探す」に掲載がないことを書く
- **受付状況の灯り**：全体＝受付中、途切れ＝条件付き、下半分＝受付中（要相談）、消灯＝停止中
- **条件をURLに保存**：`#/search?…`（条件）、`#/v/名前`（VTuber）。以前の形の共有リンク（`?cat=illust&pmax=10000` など）も読みかえる
- **アイコン**：`icons/{X IDの小文字}.webp` → unavatar.io → 名前の1文字目、の順
- 初回訪問時の告知（「ご利用の前に」から再表示可）、スマホ対応、WebGL を使えない環境向けの軽量表示（`?lite=1` で確認できる）

## データの追加・更新

`data.js` の `CREATORS` 配列に1件ずつオブジェクトを追加します。ファイル冒頭にテンプレートとフィールドの説明があります。

主なフィールド：

| フィールド | 型 | 説明 |
| --- | --- | --- |
| `id` | 文字列（必須） | Xの@ID（@なし）。アイコンとXリンクに使用 |
| `name` / `yomi` | 文字列 | 表示名／よみ（名前順ソート・検索用、任意） |
| `categories` | 配列（必須） | `illust` `model` `video` `design` `music` `other`。複数可 |
| `type` | 文字列 | `commission`（受託）／`product`（素材・完成品販売）／`both`（両方） |
| `tags` | 配列（必須） | 専門タグ。先頭3個までが一覧に表示される |
| `works` / `worksCount` | 配列／数値 | 実績の箇条書き／実績数の代表値（不明は `null`） |
| `priceText` / `priceMin` | 文字列／数値 | 料金目安（表示用）／料金の下限値（絞り込み・並び替え用。不明は `null`） |
| `followers` | 数値 | Xフォロワー数（未取得は `null`。数値がある人だけカードに表示） |
| `status` / `statusNote` | 文字列 | `open`（受付中）／`limited`（条件付き）／`closed`（停止中）／`null`（把握できていない）／受付状況の補足文（下の説明を参照） |
| `language` | 文字列 | 主な言語。`'ja'`（日本語メイン）／`'en'`（英語メイン）／`'other'`（その他の外国語）／`null`（不明）。`en` は「EN」、`other` は「外国語」のバッジをカードに表示 |
| `schedule` | 文字列 | 納品・着手時期の目安 |
| `rating` | 数値 | プラットフォーム評価（例：4.9） |
| `flags` | オブジェクト | `setPlan` `beginner` `major` `commercial` `english`。読み取れない場合は `null` |
| `checkedAt` | 文字列 | 最終確認日（`"2026-12-16"` または `"2026-12"`）。一覧に「最終確認日 12月16日」と小さく表示。無い場合は表示しない |

- 値が `null`（把握できていない）の項目は、料金は「料金非公開」、受付状況は「受付中（要相談）」と表示します
- `statusNote` に「受付中」などの呼び名だけではない文を入れると、「条件で探す」の一覧（2行まで）と詳細（全文）に出ます。呼び名だけ・空のとき、体調や家庭の事情などの語（`index.html` の `PRIVATE`）を含むときは、決まった言葉になります
- `works`・`schedule` は画面に出しません
- タグの表記は `index.html` の `TAG_ALIAS` で画面の呼び名にまとめます（例：`3D・VRM` → `3Dモデリング`）。選択肢に出る細かい種類は `CATS` で決めています
- アイコンの取得先は `SITE_META.avatarUrl`（`icons/` にない人の取得先）で変更できます

## ローカルでの確認

`python3 -m http.server` を実行し、`http://localhost:8000/` を開きます。`index.html` を直接開くと「条件で探す」だけが動きます（ブラウザの制限で `entrance2-data.json` を読み込めないため）。
