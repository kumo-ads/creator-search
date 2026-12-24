#!/usr/bin/env node
/**
 * 入口2 本番データ生成 (SPEC.md §4 / 段階1)
 *
 * 入力 (リポジトリ外のワークスペースに置く。生台帳そのものはリポジトリに入れない):
 *   --famous  有名層・事務所台帳JSON (現行版)
 *   --indie   有名層・個人勢台帳JSON (現行版)
 *   --datajs  条件検索側のローカル台帳 data.js (window.CREATORS)
 *   --mid     追加する層 (中堅・新人) の入力JSON。「層の名前=パス」で指定し、何回でも書ける (例: --mid mid_wave1=/path/wave1.json)
 *             形式は { vtubers: [{name, id}], credits: [{vtuberId, role, creatorId}] }。表示ゲート (SPEC.md §4.2) を通した分だけを渡す
 *   --base    生成済みの entrance2-data.json。指定すると --famous / --indie は読まず、
 *             その中の有名層をそのまま引き継ぐ (有名層の台帳が手元に無いときに、追加の層だけを足すため)
 * 出力:
 *   entrance2-data.json (このリポジトリに置く、表示用フィールドだけのサニタイズ済みデータ)
 *
 * やること:
 *   1. 台帳のクレジットから「確認済み」のものだけを抽出する (CONFIRMED_STATUSES)
 *   2. クリエイターの受付状況を data.js と @ID (大文字小文字を吸収) で突合し、
 *      表示ステータスに変換する (open/limited/closed/consult=受付中（要相談）/unknown=未確認)
 *   3. 出力には表示に必要なフィールドだけを書く (ホワイトリスト方式)。
 *      調査メモ・note・survey・メールアドレス等は構造的に混入しない。
 *
 * 実行後に必ず: python3 scripts/verify_data.py entrance2-data.json
 */
import fs from "node:fs";
import vm from "node:vm";

const args = process.argv.slice(2);
function opt(name, def) {
  const i = args.indexOf("--" + name);
  return i >= 0 ? args[i + 1] : def;
}
const HOME = process.env.HOME;
const famousPath = opt("famous", `${HOME}/workspace/business/クリエイター調査/famous_final_ledger_2026-12-22.json`);
const indiePath = opt("indie", `${HOME}/workspace/business/クリエイター調査/indie_final_ledger_2026-12-23.json`);
const basePath = opt("base", null);
const midInputs = args.flatMap((a, i) => (a === "--mid" ? [args[i + 1]] : [])).map((s) => {
  const i = s.indexOf("=");
  if (i < 1) throw new Error("--mid は「層の名前=パス」で指定する");
  return { tier: s.slice(0, i), path: s.slice(i + 1) };
});
const datajsPath = opt("datajs", `${HOME}/workspace/creator-search-repo/data.js`);
const outPath = opt("out", new URL("../entrance2-data.json", import.meta.url).pathname);

const CONFIRMED_STATUSES = new Set([
  "X確認済み",
  "Sonnet確認済み",
  "決着済み（Web出典で本人確定）",
  "決着済み（判定採用）",
  "決着済み（役割分担で確定）",
]);

// VTuber名の訂正 (一次情報で確認済みのものだけを入れること)
// - TakamiyaRion: 台帳の主表記「高宮リオン」は誤記。正しくは「鷹宮リオン」(にじさんじ公式サイト表記)
const VTUBER_NAME_CORRECTIONS = { takamiyarion: "鷹宮リオン" };

// --- 条件検索側台帳 (data.js) を読み、@ID -> 表示用フィールド の索引を作る
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(datajsPath, "utf8"), sandbox);
const creators = sandbox.window.CREATORS;
if (!Array.isArray(creators)) throw new Error("CREATORS not found in data.js");
const byId = new Map();
for (const c of creators) byId.set(String(c.id).toLowerCase(), c);

// 再監査 (2026-12-24 最終判定) で「台帳に無い」が全件決着済みのクリエイターの @ID。
// 表示データには含めない。個別の理由は内部記録側にのみ置き、このファイルには書かない。
// (未決着の欠落ではない。「未確認」表示の対象でもない)
const SETTLED_ABSENT = new Set([
  "ashitaba_s",
  "towawa_towatowa",
  "u3n17",
  "sano_zi",
  "zenseikun",
  "ectoplusma",
  "id未確認",
]);

const STATUS_MAP = { open: "open", limited: "limited", closed: "closed" };
function displayStatus(creatorEntry) {
  if (!creatorEntry) return "unknown"; // 台帳に無い -> 未確認
  const s = creatorEntry.status;
  if (s === null || s === undefined) return "consult"; // 調査済み・明言なし -> 受付中（要相談）
  return STATUS_MAP[s] ?? "consult";
}

// role は表示用に整える: 出典・注記系の内部注釈 (※以降、出典/注記/補強/bio記載 を含む括弧) を落とす
const cleanRoleOf = (c) => String(c.role_raw ?? c.role ?? "")
  .replace(/※.*$/, "")
  .replace(/（[^）]*(出典|注記|補強|bio記載)[^）]*）/g, "")
  .trim();
// 種類の名前を揃える: 「キャラクターデザイン」は「イラスト」に寄せる
const relationOf = (c) => {
  const r = c.relation_type || (/キャラクターデザイン/.test(c.role_raw ?? c.role ?? "") ? "イラスト" : "");
  return r === "キャラクターデザイン" ? "イラスト" : r;
};
const idOf = (c) => (c.creator_x_id ? String(c.creator_x_id).replace(/^@/, "") : null);
const isRoleUnknown = (c) => /役割未詳/.test(c.role_raw ?? c.role ?? "");

// --- 有名層台帳2本を読み、確認済みクレジットだけを抽出する
function loadLedger(path) {
  return JSON.parse(fs.readFileSync(path, "utf8"));
}
const stats = {
  datajs_entries: creators.length,
  vtubers: 0,
  credit_rows_total: 0,
  credits_included: 0,
  credits_excluded_unconfirmed: 0,
  credits_excluded_no_id: 0,
  credits_excluded_settled: 0,
  credits_excluded_selfid: 0,
  credits_deduped: 0,
  vtuber_rows_excluded_junk: 0,
  vtuber_rows_merged_duplicates: 0,
  creators_unique: new Set(),
  status_counts: { open: 0, limited: 0, closed: 0, consult: 0, unknown: 0 },
};
const outVtubers = [];
for (const path of basePath ? [] : [famousPath, indiePath]) {
  const ledger = loadLedger(path);
  for (const v of ledger.vtubers) {
    stats.vtubers += 1;
    const credits = [];
    const seenCreditKeys = new Set();
    // この VTuber について、役割が確定しているクリエイターの @ID
    const roleKnownIds = new Set((v.credits ?? [])
      .filter((c) => CONFIRMED_STATUSES.has(c.status) && !isRoleUnknown(c) && !String(c.role_raw ?? c.role ?? "").startsWith("本人@ID"))
      .map((c) => idOf(c)?.toLowerCase()).filter(Boolean));
    for (const c of v.credits ?? []) {
      stats.credit_rows_total += 1;
      if (!CONFIRMED_STATUSES.has(c.status)) { stats.credits_excluded_unconfirmed += 1; continue; }
      // role が「本人@ID」で始まる行は本人のID対応づけ記録であってクレジットではないので表示に入れない
      if (String(c.role_raw ?? c.role ?? "").startsWith("本人@ID")) { stats.credits_excluded_selfid += 1; continue; }
      const xid = idOf(c);
      if (!xid) { stats.credits_excluded_no_id += 1; continue; }
      if (SETTLED_ABSENT.has(xid.toLowerCase())) {
        stats.credits_excluded_settled += 1;
        continue;
      }
      // 「役割未詳」の行は、同じ VTuber・同じクリエイターの役割が確定した行があれば、置き換え済みとして落とす
      if (isRoleUnknown(c) && roleKnownIds.has(xid.toLowerCase())) { stats.credits_excluded_settled += 1; continue; }
      const entry = byId.get(xid.toLowerCase());
      const ds = displayStatus(entry);
      const cleanRole = cleanRoleOf(c);
      const relation = relationOf(c);
      // 同一VTuber内の完全重複クレジットは1件に畳む (数える前に判定する)
      const creditKey = [xid.toLowerCase(), relation, cleanRole].join("|");
      if (seenCreditKeys.has(creditKey)) { stats.credits_deduped += 1; continue; }
      seenCreditKeys.add(creditKey);
      stats.status_counts[ds] += 1;
      stats.creators_unique.add(xid.toLowerCase());
      stats.credits_included += 1;
      // 表示名は台帳側の表示名を優先する (台帳側クレジット名には内部注記が混じる場合があるため)。
      // 内部注記を含む priceText は表示に使わない。
      const cleanName = String(c.creator_name ?? "").replace(/（[^）]*未確認[^）]*）/g, "").trim();
      const priceText = entry && entry.priceText && !/要検証|未確認/.test(entry.priceText) ? entry.priceText : null;
      credits.push({
        creator_name: entry ? entry.name : cleanName,
        creator_x_id: xid,
        relation_type: relation,
        role: cleanRole,
        display_status: ds,
        ...(entry ? {
          priceMin: entry.priceMin ?? null,
          priceText,
          categories: entry.categories ?? [],
        } : {}),
      });
    }
    // 名前が無い行 (台帳側のプレースホルダー行) は表示データに入れない
    let cleanVtuberName = String(v.name ?? "").replace(/（[^）]*出典表記[^）]*）/g, "").trim();
    if (!cleanVtuberName || cleanVtuberName === "（なし）") { stats.vtuber_rows_excluded_junk += 1; continue; }
    const rawXid = v.x_id ? String(v.x_id).replace(/^@/, "") : null;
    if (rawXid && VTUBER_NAME_CORRECTIONS[rawXid.toLowerCase()]) cleanVtuberName = VTUBER_NAME_CORRECTIONS[rawXid.toLowerCase()];
    outVtubers.push({
      name: cleanVtuberName,
      // @ID として妥当な文字列 (英数字とアンダースコア) の場合だけ採用する。それ以外は未確認として null
      x_id: rawXid && /^[A-Za-z0-9_]+$/.test(rawXid) ? rawXid : null,
      agency: v.agency ?? "",
      credits,
    });
  }
}
// 同一人物の重複行 (表記ゆれ等で台帳に二重にある行) を統合する。
// @ID が同じでも名前が違う場合は統合しない (共有アカウントで活動する別々のVTuberがいるため)。
{
  const merged = [];
  const index = new Map();
  for (const v of outVtubers) {
    const key = (v.x_id ? "x:" + v.x_id.toLowerCase() : "n:") + "|" + v.name;
    if (index.has(key)) {
      const base = merged[index.get(key)];
      base.credits.push(...v.credits);
      if (!base.agency && v.agency) base.agency = v.agency;
      stats.vtuber_rows_merged_duplicates += 1;
    } else {
      index.set(key, merged.length);
      merged.push(v);
    }
  }
  outVtubers.length = 0;
  outVtubers.push(...merged);
  stats.vtubers = merged.length;
}
stats.creators_unique = stats.creators_unique.size;

// --- 有名層の件数。--base のときは、生成済みデータの記録と本体をそのまま引き継ぐ
let famousStats = stats;
if (basePath) {
  const base = JSON.parse(fs.readFileSync(basePath, "utf8"));
  famousStats = base.meta.layers?.famous ?? base.meta.source_counts;
  outVtubers.push(...base.vtubers.filter((v) => !v.tier));
  // 受付状況などが今の data.js と食い違っていたら止める (古い状態を引き継がない)
  for (const c of outVtubers.flatMap((v) => v.credits)) {
    const e = byId.get(c.creator_x_id.toLowerCase());
    if (displayStatus(e) !== c.display_status || (e && (e.priceMin ?? null) !== c.priceMin)) {
      throw new Error("--base の有名層が data.js と食い違う。台帳から作り直すこと: " + c.creator_x_id);
    }
  }
}

// --- 追加の層 (中堅・新人)。有名層と同じく data.js と突合して、受付状況・料金・カテゴリを付ける
const tagsOf = (e) => (e.tags ?? []).join(" ");
// 役割の種類。文字で分かるものは文字で決める。「パパ」「モデラー」「2D」のように Live2D か 3D か
// 書かれていない役割は、その人が data.js で片方だけを掲げているときだけ決め、それ以外は「その他」にする
function midRelationOf(c, role, entry) {
  if (c.relation_type) return relationOf(c); // 入力に種類があれば、有名層と同じ正規化だけをする
  if (/ロゴ/.test(role)) return "ロゴ";
  if (/Live2D|rigger/i.test(role)) return "Live2D";
  if (/3D/i.test(role)) return "3D";
  if (/2D|パパ|ぱぱ|父|モデラー|モデリング|^モデル/.test(role) && !/キャラクターデザイン/.test(role)) {
    const l2d = /Live2D/.test(tagsOf(entry)), d3 = /3D/.test(tagsOf(entry));
    return l2d && !d3 ? "Live2D" : d3 && !l2d ? "3D" : "その他";
  }
  if (/キャラクターデザイン|ママ|まま|母|イラスト|原画|^絵$|^デザイン$/.test(role)) return "イラスト";
  return "その他";
}
// 有名層と同じ注記除去に加えて、調べたときの書き込み (表記・補足・再掲など) も役割から落とす
const cleanMidRole = (c) => cleanRoleOf(c)
  .replace(/（[^）]*(補足|再掲|表記|父母欄|\d+歳)[^）]*）/g, "")
  .trim();
const layers = { famous: famousStats };
const knownIds = new Set(outVtubers.map((v) => v.x_id?.toLowerCase()).filter(Boolean));
for (const { tier, path } of midInputs) {
  const input = JSON.parse(fs.readFileSync(path, "utf8"));
  const st = {
    vtubers: 0, credit_rows_total: input.credits.length, credits_included: 0,
    credits_excluded_unconfirmed: 0, credits_excluded_not_listed: 0, credits_excluded_reference: 0,
    credits_excluded_settled: 0, credits_deduped: 0,
    creators_unique: 0, status_counts: { open: 0, limited: 0, closed: 0, consult: 0, unknown: 0 },
  };
  const creatorsHere = new Set();
  const own = new Map();
  for (const v of input.vtubers) {
    const key = String(v.id).toLowerCase();
    if (!/^[A-Za-z0-9_]{1,15}$/.test(v.id)) throw new Error("@ID の形が正しくない: " + v.id);
    if (knownIds.has(key)) throw new Error("すでに掲載済みの VTuber: " + v.id);
    knownIds.add(key);
    const row = { name: v.name, x_id: v.id, agency: v.agency ?? "", tier, credits: [] };
    // この VTuber について、役割が確定しているクリエイターの @ID (有名層と同じ置き換えの規則に使う)
    const roleKnownIds = new Set(input.credits
      .filter((c) => String(c.vtuberId).toLowerCase() === key && !isRoleUnknown(c) && !/^参考のみ/.test(c.role))
      .map((c) => String(c.creatorId).toLowerCase()));
    own.set(key, { row, seen: new Set(), roleKnownIds });
    outVtubers.push(row);
    st.vtubers += 1;
  }
  for (const c of input.credits) {
    const target = own.get(String(c.vtuberId).toLowerCase());
    if (!target) throw new Error("VTuber が見つからないクレジット: " + c.vtuberId);
    const key = String(c.creatorId).toLowerCase();
    const entry = byId.get(key);
    // 入力はゲート通過済み (X確認済み) の行だけのはずだが、status が付いていれば有名層と同じ語彙で確かめる
    if (c.status && !CONFIRMED_STATUSES.has(c.status)) { st.credits_excluded_unconfirmed += 1; continue; }
    if (!entry) { st.credits_excluded_not_listed += 1; continue; }
    if (isRoleUnknown(c) && target.roleKnownIds.has(key)) { st.credits_excluded_settled += 1; continue; }
    // 「参考のみ」の行は確認済みのクレジットではないので表示に入れない
    if (/^参考のみ/.test(c.role)) { st.credits_excluded_reference += 1; continue; }
    // 役割に「候補」が付いた行は未確定なので落とす (確認が取れて「候補」が外れたら、次の生成で戻る)
    if (/候補/.test(c.role)) { st.credits_excluded_settled += 1; continue; }
    const role = cleanMidRole(c);
    const relation = midRelationOf(c, role, entry);
    // 同じ VTuber・同じ人・同じ役割の行は1件に畳む (有名層と同じ)
    const creditKey = [key, relation, role].join("|");
    if (target.seen.has(creditKey)) { st.credits_deduped += 1; continue; }
    target.seen.add(creditKey);
    const ds = displayStatus(entry);
    st.status_counts[ds] += 1;
    st.credits_included += 1;
    creatorsHere.add(key);
    target.row.credits.push({
      creator_name: entry.name,
      creator_x_id: entry.id,
      relation_type: relation,
      role,
      display_status: ds,
      priceMin: entry.priceMin ?? null,
      priceText: entry.priceText && !/要検証|未確認/.test(entry.priceText) ? entry.priceText : null,
      categories: entry.categories ?? [],
    });
  }
  st.creators_unique = creatorsHere.size;
  layers[tier] = st;
}

// --- 全体の件数は、書き出す本体から数え直す
const allCredits = outVtubers.flatMap((v) => v.credits);
const total = {
  datajs_entries: creators.length,
  vtubers: outVtubers.length,
  credits_included: allCredits.length,
  creators_unique: new Set(allCredits.map((c) => c.creator_x_id.toLowerCase())).size,
  status_counts: { open: 0, limited: 0, closed: 0, consult: 0, unknown: 0 },
};
for (const c of allCredits) total.status_counts[c.display_status] += 1;
const TIER_LABELS = { mid_wave1: "中堅層 wave-1", mid_wave2: "中堅層 wave-2", mid_wave3: "中堅層 wave-3", newcomer: "新人層" };

const out = {
  meta: {
    generated: new Date().toISOString().slice(0, 10),
    scope: ["有名層 (事務所+個人勢)", ...midInputs.map((m) => TIER_LABELS[m.tier] ?? m.tier)].join(" + "),
    source_counts: total,
    // 層ごとの件数
    layers,
    status_labels: {
      open: "受付中",
      limited: "条件付き",
      closed: "停止中",
      consult: "受付中（要相談）",
      unknown: "未確認",
    },
    consult_note: "受付中（要相談）のクリエイター様は、受注についての情報を明言されていない方です。ご依頼については改めてご確認・ご相談をお願いします",
    // 表示対象外にした決着済みクレジットは件数だけを記録する (対象者と理由は内部記録側にのみ置く)
    excluded_settled_count: Object.values(layers).reduce((n, l) => n + l.credits_excluded_settled, 0),
  },
  vtubers: outVtubers,
};
fs.writeFileSync(outPath, JSON.stringify(out, null, 1));
console.log("wrote", outPath);
console.log(JSON.stringify({ total, layers }, null, 1));
