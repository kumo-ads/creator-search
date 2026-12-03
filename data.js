/* =====================================================================
 * クリエイター検索 — 掲載データ
 * ---------------------------------------------------------------------
 * このファイルだけを編集すれば、掲載クリエイターの追加・更新ができます。
 * index.html がこのファイルを読み込み、絞り込み・並び替えはすべて
 * ブラウザ側で行います（サーバー処理なし）。
 *
 * ■ 1件分のテンプレート（コピーして CREATORS の末尾に追加）
 *
 *   {
 *     id: "x_screen_name",          // 必須。Xの@ID（@なし）。重複不可。アイコンとXリンクに使用
 *     name: "表示名",                // 必須
 *     yomi: "ひょうじめい",          // 任意。名前順ソート・検索用のよみ（ひらがな）
 *     categories: ["illust"],        // 必須。大カテゴリ（下の CATEGORIES のキー）。複数可、先頭が主カテゴリ
 *     type: "commission",            // 必須。"commission"=受託 / "product"=素材・完成品販売 / "both"=両方
 *     tags: ["立ち絵", "アイコン"],   // 必須。専門タグ。先頭2〜3個がミニカードに表示される
 *     works: ["実績1", "実績2"],      // 実績の箇条書き。無ければ []
 *     worksCount: 100,               // 実績数（販売・制作・取引件数などの代表値）。不明は null
 *     followers: 1234,               // Xフォロワー数。未取得は null
 *     followersAsOf: "2026-12-03",   // フォロワー数の取得日（任意）
 *     priceText: "10,000円〜",       // 料金目安（表示用）。不明は null（「未確認」と表示）
 *     priceMin: 10000,               // 料金の下限値（数値）。不明は null。絞り込み・並び替えに使用
 *     status: "open",                // 受付状況 "open"=受付中 / "limited"=条件付き / "closed"=停止中 / null=把握できていない
 *     statusNote: null,              // 受付状況の補足テキスト（任意）
 *     schedule: null,                // 納品・着手時期の目安（テキスト）。例："2027年2月納品分受付中"
 *     rating: null,                  // プラットフォーム評価（例：4.9）。記載がある人のみ
 *     flags: {                       // 読み取れない場合は null（＝未確認）
 *       setPlan: null,               //   セット・一括プランあり
 *       beginner: null,              //   新人・初心者歓迎の明記あり
 *       major: null,                 //   大手・有名実績あり
 *       commercial: null,            //   商用利用可（素材・完成品販売向け）
 *       english: null                //   英語対応可
 *     },
 *     icon: null                     // 任意。アイコン画像URLを個別指定したい場合のみ（通常は@IDから自動取得）
 *   },
 *
 * 省略したフィールドは index.html 側で null / [] として扱われます。
 *
 * ■ 値が null（把握できていない）のときの画面表示
 *   - 料金（priceMin / priceText）… 一覧・詳細とも「要相談」と表示
 *   - 受付状況（status）… 一覧ではバッジを出さず、詳細で「要相談」と表示
 *   - 実績数・フォロワー数・評価・納品時期・フラグ … 表示自体を省略
 *   - データ上は null のまま扱うので、絞り込みの注記では「確認できていない人」として正確に数えます
 * データに不備（id重複・未知のカテゴリなど）があるとブラウザのコンソールに警告が出ます。
 * ===================================================================== */

window.SITE_META = {
  // 掲載情報の基準時点（フッターに表示）
  dataAsOf: "2026年12月",
  // 運営者のX
  ownerX: "VMarketing_Kumo",
  // アイコン取得先（{id} が @ID に置き換わる）。取得できない場合は頭文字を表示
  avatarUrl: "https://unavatar.io/x/{id}?fallback=false",
  // 「もっと見る」1回あたりの表示件数
  pageSize: 24
};

// 大カテゴリ（表示順）
window.CATEGORIES = [
  { key: "illust", label: "イラスト系" },
  { key: "model",  label: "モデル系" },
  { key: "video",  label: "映像系" },
  { key: "design", label: "デザイン系" },
  { key: "music",  label: "音楽系" },
  { key: "other",  label: "その他" }
];

// 専門タグ → 所属カテゴリ（タグ絞り込み欄の見出し分けと並び順に使用）
// ここに無いタグも使えます（「その他」欄に表示されます）
window.TAG_GROUPS = {
  illust: ["キャラクターデザイン", "立ち絵", "アイコン", "SD・ミニキャラ", "イラスト＋Live2D一括"],
  model:  ["Live2Dモデリングのみ", "3Dモデリング"],
  video:  ["歌ってみたMV", "ティザーPV", "動画編集・切り抜き"],
  design: ["サムネイル", "ロゴ", "配信画面・オーバーレイ", "配信背景", "待機画面", "スケジュール表"],
  music:  ["MIX・マスタリング", "ボーカルMIX", "カラオケ音源制作", "作詞", "作曲・編曲", "BGM・SE", "ボーカル指導"],
  other:  []
};

window.CREATORS = [
  {
    id: "ui_shig", name: "しぐれうい", yomi: "しぐれうい",
    categories: ["illust"], type: "commission",
    tags: ["キャラクターデザイン", "立ち絵"],
    works: ["大空スバル、千燈ゆうひ のキャラクターデザイン"],
    worksCount: null, followers: 1378000, followersAsOf: "2026-12-03",
    priceText: null, priceMin: null, status: null,
    flags: { major: true }
  },
  {
    id: "nana_kaguraaa", name: "ななかぐら", yomi: "ななかぐら",
    categories: ["illust"], type: "commission",
    tags: ["キャラクターデザイン", "立ち絵"],
    works: ["百鬼あやめ、飴宮なずな のキャラクターデザイン"],
    worksCount: null, followers: 499000, followersAsOf: "2026-12-03",
    priceText: null, priceMin: null, status: null,
    flags: { major: true }
  },
  {
    id: "lalalalack", name: "lack", yomi: "らっく",
    categories: ["illust"], type: "commission",
    tags: ["キャラクターデザイン", "立ち絵"],
    works: ["不知火フレア、魔界ノりりむ 等"],
    worksCount: null, followers: 854000, followersAsOf: "2026-12-03",
    priceText: null, priceMin: null, status: null,
    flags: { major: true }
  },
  {
    id: "rariemonn765", name: "rariemonn", yomi: "らりえもん",
    categories: ["model"], type: "commission",
    tags: ["Live2Dモデリングのみ"],
    works: ["猫又おかゆ、戌神ころね のLive2Dモデル"],
    worksCount: null, followers: 234000, followersAsOf: "2026-12-03",
    priceText: null, priceMin: null, status: null,
    flags: { major: true }
  },
  {
    id: "to10la", name: "トーラ", yomi: "とーら",
    categories: ["model"], type: "commission",
    tags: ["Live2Dモデリングのみ"],
    works: [], // 実績は本人のページ参照
    worksCount: null, followers: 2426, followersAsOf: "2026-12-03",
    priceText: "60,000円〜", priceMin: 60000, status: null
  },
  {
    id: "yuki_sei831", name: "有機星", yomi: "ゆうきせい",
    categories: ["video"], type: "commission",
    tags: ["歌ってみたMV"],
    works: ["映像制作多数"],
    worksCount: null, followers: 558, followersAsOf: "2026-12-03",
    priceText: "20,000円〜", priceMin: 20000,
    status: "open", schedule: "2027年2月納品分を受付中"
  },
  {
    id: "nEs_0305", name: "NES.", yomi: "ねす",
    categories: ["video"], type: "commission",
    tags: ["歌ってみたMV", "ティザーPV"],
    works: ["映像制作多数"],
    worksCount: null, followers: 823, followersAsOf: "2026-12-03",
    priceText: "MV 50,000円〜200,000円、ティザー 20,000円〜50,000円", priceMin: 20000, status: null
  },
  {
    id: "anon_n0n81", name: "あのん", yomi: "あのん",
    categories: ["design"], type: "commission",
    tags: ["サムネイル"],
    works: ["デザイン制作"],
    worksCount: null, followers: 475, followersAsOf: "2026-12-03",
    priceText: "1,500円／3,000円／5,000円のプラン制", priceMin: 1500, status: null
  },
  {
    id: "yoake_no_design", name: "よあけのでざいん", yomi: "よあけのでざいん",
    categories: ["design"], type: "commission",
    tags: ["サムネイル"],
    works: ["デザイン制作"],
    worksCount: null, followers: 3077, followersAsOf: "2026-12-03",
    priceText: "8,000円〜", priceMin: 8000, status: null
  },
  {
    id: "ayao_mike", name: "AYAO", yomi: "あやお",
    categories: ["design"], type: "commission",
    tags: ["ロゴ"],
    works: ["ロゴ制作"],
    worksCount: null, followers: 2773, followersAsOf: "2026-12-03",
    priceText: "25,000円〜", priceMin: 25000, status: "open"
  },
  {
    id: "peso2pancake", name: "PESOPESO PANCAKE", yomi: "ぺそぺそぱんけーき",
    categories: ["design"], type: "commission",
    tags: ["配信背景", "待機画面"],
    works: ["3D配信背景制作"],
    worksCount: null, followers: 2028, followersAsOf: "2026-12-03",
    priceText: "3D配信背景 90,000円〜、待機画面 28,000円〜", priceMin: 28000, status: null
  },
  {
    id: "yoyo_0123", name: "YOUMIX", yomi: "ゆーみっくす",
    categories: ["music"], type: "commission",
    tags: ["MIX・マスタリング", "ボーカル指導"],
    works: ["MIX実績3,000件以上", "VOISING公式ボイストレーニング指導"],
    worksCount: 3000, followers: 1132, followersAsOf: "2026-12-03",
    priceText: "フルコーラスMIX 7,000円", priceMin: 7000, status: null,
    flags: { major: true }
  },
  {
    id: "forestsoundsmix", name: "Forest Sounds", yomi: "ふぉれすとさうんず",
    categories: ["music"], type: "commission",
    tags: ["MIX・マスタリング"],
    works: ["MIX制作"],
    worksCount: null, followers: 357, followersAsOf: "2026-12-03",
    priceText: "フル 6,000円", priceMin: 6000, status: null
  },
  {
    id: "yamada3tsuyoshi", name: "山田紅莉子", yomi: "やまだ",
    categories: ["music"], type: "commission",
    tags: ["ボーカルMIX", "カラオケ音源制作"],
    works: ["にじさんじ、すとぷり、ホロライブへの実績明記"],
    worksCount: null, followers: 871, followersAsOf: "2026-12-03",
    priceText: "ボーカルMIX 10,000円〜、カラオケ音源 50,000円〜", priceMin: 10000, status: null,
    flags: { major: true }
  },
  {
    id: "suzuna_sb", name: "すずな", yomi: "すずな",
    categories: ["illust"], type: "commission",
    tags: ["立ち絵", "アイコン"],
    works: ["イラスト制作"],
    worksCount: null, followers: 3649, followersAsOf: "2026-12-03",
    priceText: "全身 3,000円、アイコン 2,000円", priceMin: 2000,
    status: "open", schedule: "2027年2月納品分受付中"
  },
  {
    id: "Shiroinu_Hakuto", name: "白犬はくと", yomi: "しろいぬはくと",
    categories: ["design", "video"], type: "commission",
    tags: ["サムネイル", "ティザーPV", "歌ってみたMV"],
    works: ["デザイン・映像制作"],
    worksCount: null, followers: 1924, followersAsOf: "2026-12-03",
    priceText: "サムネ 2,000円、ティザーPV 2,000円、MV 3,000円", priceMin: 2000, status: null
  },
  {
    id: "mizukuni_Live2D", name: "水国水", yomi: "みずくに",
    categories: ["model"], type: "commission",
    tags: ["Live2Dモデリングのみ"],
    works: ["Live2D制作"],
    worksCount: null, followers: 46, followersAsOf: "2026-12-03",
    priceText: "20,000円／50,000円／80,000円のプラン制", priceMin: 20000, status: null
  },
  {
    id: "Teno_mix", name: "テノ", yomi: "ての",
    categories: ["music"], type: "commission",
    tags: ["MIX・マスタリング"],
    works: ["MIX実績600件以上"],
    worksCount: 600, followers: 571, followersAsOf: "2026-12-03",
    priceText: "フル 5,000円", priceMin: 5000, status: null
  },
  {
    id: "yasao0830", name: "やさを", yomi: "やさを",
    categories: ["design"], type: "commission",
    tags: ["配信背景"],
    works: ["つなぐ販売22件・評価5.0"],
    worksCount: 22, rating: 5.0, followers: 766, followersAsOf: "2026-12-03",
    priceText: "15,000円〜", priceMin: 15000, status: null
  },
  {
    id: "kaizuki_ren", name: "海月蓮", yomi: "かいづきれん",
    categories: ["illust"], type: "commission",
    tags: ["立ち絵"],
    works: ["イラスト制作"],
    worksCount: null, followers: 559, followersAsOf: "2026-12-03",
    priceText: "全身 10,000円", priceMin: 10000, status: null
  },
  {
    id: "PaletteRecord", name: "パレコサウンド", yomi: "ぱれこさうんど",
    categories: ["music"], type: "commission",
    tags: ["MIX・マスタリング"],
    works: ["ココナラ販売1,200件超・評価5.0"],
    worksCount: 1200, rating: 5.0, followers: 880, followersAsOf: "2026-12-03",
    priceText: "4,000円〜", priceMin: 4000, status: "open"
  },
  {
    id: "naru_seina", name: "鳴聖奈", yomi: "なるせいな",
    categories: ["model"], type: "commission",
    tags: ["Live2Dモデリングのみ"],
    works: ["ココナラ販売1,033件"],
    worksCount: 1033, followers: 1379, followersAsOf: "2026-12-03",
    priceText: "20,000円〜", priceMin: 20000, status: "open"
  },
  {
    id: "itigoiroha_", name: "苺彩果", yomi: "いちごいろは",
    categories: ["illust", "model"], type: "commission",
    tags: ["イラスト＋Live2D一括", "立ち絵"],
    works: ["SKIMA販売507件"],
    worksCount: 507, followers: 1267, followersAsOf: "2026-12-03",
    priceText: "一括プラン 150,000円、量産イラスト 1,500円〜", priceMin: 1500, status: null,
    flags: { setPlan: true }
  },
  {
    id: "akatsukihina", name: "あかつき ひな", yomi: "あかつきひな",
    categories: ["illust"], type: "commission",
    tags: ["アイコン", "SD・ミニキャラ", "立ち絵"],
    works: ["ココナラ販売4,013件・評価5.0", "VTuberのママ実績"],
    worksCount: 4013, rating: 5.0, followers: 5073, followersAsOf: "2026-12-03",
    priceText: "ミニキャラ 8,000円、アイコン 9,000円、立ち絵 20,000円", priceMin: 8000, status: null
  },
  {
    id: "sizuku_156", name: "椎名しずく", yomi: "しいなしずく",
    categories: ["video"], type: "commission",
    tags: ["動画編集・切り抜き"],
    works: ["累計500件以上の動画編集案件", "ココナラ評価5.0"],
    worksCount: 500, rating: 5.0, followers: 81, followersAsOf: "2026-12-03",
    priceText: "3,000円〜", priceMin: 3000, status: null
  },
  {
    id: "shinkaitakibi", name: "森海タキビ", yomi: "しんかいたきび",
    categories: ["other"], type: "commission",
    tags: ["ボーカル指導"],
    works: ["VTuber特化オンラインボイトレ運営"],
    worksCount: null, followers: 1486, followersAsOf: "2026-12-03",
    priceText: "月2回50分 9,000円／月〜、単発50分 6,000円", priceMin: 6000, status: "open"
  },
  {
    id: "nagitsuneeee", name: "Nagitsune", yomi: "なぎつね",
    categories: ["music"], type: "commission",
    tags: ["作詞", "作曲・編曲", "BGM・SE"],
    works: ["VSinger 綿芽なの等への作詞作編曲"],
    worksCount: null, followers: 1010, followersAsOf: "2026-12-03",
    priceText: "作詞 10,000円〜、作編曲 40,000円〜", priceMin: 10000, status: null
  },
  {
    id: "creator_kanon_", name: "Kanon", yomi: "かのん",
    categories: ["design"], type: "commission",
    tags: ["ロゴ"],
    works: ["取引1,700件以上", "ロゴ制作730件以上"],
    worksCount: 1700, followers: 3164, followersAsOf: "2026-12-03",
    priceText: null, priceMin: null, status: null
  },
  {
    id: "irisunana", name: "入洲ナナ", yomi: "いりすなな",
    categories: ["design"], type: "commission",
    tags: ["配信画面・オーバーレイ", "待機画面"],
    works: ["制作実績100名以上", "SKIMA評価75件"],
    worksCount: 100, followers: 881, followersAsOf: "2026-12-03",
    priceText: "9,000円〜", priceMin: 9000,
    status: "limited", statusNote: "SKIMA経由は受付停止中（DM相談可）"
  },
  {
    id: "fuyusuzuberu", name: "冬鈴ベル", yomi: "ふゆすずべる",
    categories: ["design"], type: "commission",
    tags: ["スケジュール表", "サムネイル"],
    works: ["SKIMA評価73件"],
    worksCount: 73, // 評価件数（＝最低限の取引件数）を代表値とした
    followers: 1065, followersAsOf: "2026-12-03",
    priceText: "3,000円〜", priceMin: 3000, status: null
  }
];
