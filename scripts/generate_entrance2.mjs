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
  "Sonnet確認済み",
  "決着済み（Web出典で本人確定）",
  "決着済み（判定採用）",
  "決着済み（役割分担で確定）",
]);

// --- 条件検索側台帳 (data.js) を読み、@ID -> 表示用フィールド の索引を作る
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(datajsPath, "utf8"), sandbox);
const creators = sandbox.window.CREATORS;
if (!Array.isArray(creators)) throw new Error("CREATORS not found in data.js");
const byId = new Map();
for (const c of creators) byId.set(String(c.id).toLowerCase(), c);

// 再監査 (famous_reaudit_final_2026-12-24.md) で「台帳に無い」が全件決着済みのクリエイター。
// 表示データには含めず、meta.excluded_settled に理由つきで記録する。
// (未決着の欠落ではない。「未確認」表示の対象でもない)
const SETTLED_ABSENT = {
  ashitaba_s: "故人のため掲載除外",
  towawa_towatowa: "故人のため掲載除外",
  u3n17: "鍵アカウントで判定不可のため保留",
  sano_zi: "鍵アカウントで判定不可のため保留",
  zenseikun: "凍結のため保留",
  ectoplusma: "未掲載保留リスト登録済み (調査待ちとして管理下)",
  "id未確認": "プレースホルダー (実在の@IDではない)",
};

const STATUS_MAP = { open: "open", limited: "limited", closed: "closed" };
function displayStatus(creatorEntry) {
  if (!creatorEntry) return "unknown"; // 台帳に無い -> 未確認
  const s = creatorEntry.status;
  if (s === null || s === undefined) return "consult"; // 調査済み・明言なし -> 受付中（要相談）
  return STATUS_MAP[s] ?? "consult";
}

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
  creators_unique: new Set(),
  status_counts: { open: 0, limited: 0, closed: 0, consult: 0, unknown: 0 },
};
const outVtubers = [];
const excludedSettled = [];
for (const path of [famousPath, indiePath]) {
  const ledger = loadLedger(path);
  for (const v of ledger.vtubers) {
    stats.vtubers += 1;
    const credits = [];
    for (const c of v.credits ?? []) {
      stats.credit_rows_total += 1;
      if (!CONFIRMED_STATUSES.has(c.status)) { stats.credits_excluded_unconfirmed += 1; continue; }
      const xid = c.creator_x_id ? String(c.creator_x_id).replace(/^@/, "") : null;
      if (!xid) { stats.credits_excluded_no_id += 1; continue; }
      const settledReason = SETTLED_ABSENT[xid.toLowerCase()];
      if (settledReason) {
        stats.credits_excluded_settled += 1;
        excludedSettled.push({ creator_x_id: xid, creator_name: c.creator_name, vtuber: v.name, reason: settledReason });
        continue;
      }
      const entry = byId.get(xid.toLowerCase());
      const ds = displayStatus(entry);
      stats.status_counts[ds] += 1;
      stats.creators_unique.add(xid.toLowerCase());
      stats.credits_included += 1;
      credits.push({
        creator_name: c.creator_name,
        creator_x_id: xid,
        relation_type: c.relation_type,
        role: c.role_raw ?? c.role ?? "",
        display_status: ds,
        ...(entry ? {
          ledger_name: entry.name,
          priceMin: entry.priceMin ?? null,
          priceText: entry.priceText ?? null,
          categories: entry.categories ?? [],
        } : {}),
      });
    }
    outVtubers.push({
      name: v.name,
      x_id: v.x_id ? String(v.x_id).replace(/^@/, "") : null,
      agency: v.agency ?? "",
      credits,
    });
  }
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
    excluded_settled: excludedSettled,
  },
  vtubers: outVtubers,
};
fs.writeFileSync(outPath, JSON.stringify(out, null, 1));
console.log("wrote", outPath);
console.log(JSON.stringify(stats, null, 1));
