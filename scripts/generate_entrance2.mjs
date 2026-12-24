#!/usr/bin/env node
/**
 * 入口2 本番データ生成 (SPEC.md §4 / 段階1)
 *
 * 入力 (リポジトリ外のワークスペースに置く。生台帳そのものはリポジトリに入れない):
 *   --famous  有名層・事務所台帳JSON (現行版)
 *   --indie   有名層・個人勢台帳JSON (現行版)
 *   --datajs  条件検索側のローカル台帳 data.js (window.CREATORS)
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
for (const path of [famousPath, indiePath]) {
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

const out = {
  meta: {
    generated: new Date().toISOString().slice(0, 10),
    scope: "有名層のみ (事務所+個人勢)",
    source_counts: stats,
    status_labels: {
      open: "受付中",
      limited: "条件付き",
      closed: "停止中",
      consult: "受付中（要相談）",
      unknown: "未確認",
    },
    consult_note: "受付中（要相談）のクリエイター様は、受注についての情報を明言されていない方です。ご依頼については改めてご確認・ご相談をお願いします",
    // 表示対象外にした決着済みクレジットは件数だけを記録する (対象者と理由は内部記録側にのみ置く)
    excluded_settled_count: stats.credits_excluded_settled,
  },
  vtubers: outVtubers,
};
fs.writeFileSync(outPath, JSON.stringify(out, null, 1));
console.log("wrote", outPath);
console.log(JSON.stringify(stats, null, 1));
