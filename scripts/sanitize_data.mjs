#!/usr/bin/env node
/**
 * data.js サニタイズ (公開用) v2
 *
 * 使い方: node scripts/sanitize_data.mjs <入力 data.js> <テンプレート data.js> <出力 data.js> [個別対応設定JSON]
 *   入力: ローカル台帳の data.js (window.CREATORS のみ、13,139件)
 *   テンプレート: 公開版 (main) の data.js。ヘッダーコメント・SITE_META・CATEGORIES・TAG_GROUPS を
 *                 そのまま引き継ぎ、CREATORS 配列だけをサニタイズ済みの入力で差し替える。
 *   個別対応設定JSON (任意, リポジトリ外に置く): 個別に表示を差し替える対象の指定。
 *                 { "note_label_ids": [...], "schedule_null_ids": [...], "note_overrides": {id: text} }
 *                 対象のIDや理由はこのスクリプトには書かない (SPEC §6)。
 *
 * 処理 (表示情報はできるだけ壊さない):
 *  0. flags.hidden === true のエントリは公開データに出さない (丸ごと除外する)。
 *     internalNote は内部注記フィールドなので必ず除去する。flags 自体は公開フィールド
 *     (major / commercial 等のタグ属性) なので残し、内部マーカーの hidden キーだけを除去する
 *  1. 全フィールドの文字列からメールアドレスを除去する
 *  2. statusNote が調査メモ文体の場合は status から作る表示ラベルに置き換える。
 *     文体の判定は「強いマーカー」で行う (公開版の表示文体では現れない表現だけを選定し、
 *     公開版 data.js で校正済み: 強いマーカーのヒットは公開版では 0)。
 *  3. priceText に「要検証」「実測報告」を含む場合は、その料金自体が未検証なので
 *     priceText / priceMin ともに null にする
 *  4. works 等に残る調査工程の注記 (wave見送りメモ等) の断片を除去する
 *  5. 個別対応設定がある場合は、その指定どおりに statusNote / schedule を差し替える
 *  6. surveyNote への参照を除去する
 *
 * 実行後に必ず: python3 scripts/verify_data.py <出力ファイル> で PASS を確認すること。
 */
import fs from "node:fs";
import vm from "node:vm";

const [inPath, templatePath, outPath, redactConfigPath] = process.argv.slice(2);
if (!inPath || !templatePath || !outPath) {
  console.error("usage: sanitize_data.mjs <input data.js> <template data.js> <output data.js> [redact-config.json]");
  process.exit(2);
}
const redactConfig = redactConfigPath
  ? JSON.parse(fs.readFileSync(redactConfigPath, "utf8"))
  : { note_label_ids: [], schedule_null_ids: [], note_overrides: {} };

const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(inPath, "utf8"), sandbox);
const creators = sandbox.window.CREATORS;
if (!Array.isArray(creators)) throw new Error("CREATORS not found in input");

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// 調査メモ文体の強いマーカー (公開版の表示文体では現れない表現だけを選定し、公開版で校正済み)
const MEMO_NOTE_RE = /先例|surveyNote|実測日|Kubota|文言基準|見送り|受付文言が(なく|ない)|文言では(ない|ありません)|がなく未確認|と判断|次回更新|ため(未確認|条件付き|停止中|受付中|要相談)|バッチ\d|両文記録|経路案内|案内のみ|誘導のみ|唯一(の依頼)?窓口|明確な受付文言|(のみで|なく|できず)未確認|の明示として|窓口明示で/;
// 分離方式 (v4): メモ文体の statusNote は丸ごと捨てず、判定文の断片だけを除いて
// 公開由来の事実文 (条件文など) を残す。残らなければ表示ラベルに置き換える。
const RESIDUE_RE = /先例|surveyNote|実測日|Kubota|文言基準|見送り|受付文言が(なく|ない)|文言では(ない|ありません)|がなく未確認|と判断|次回更新|バッチ\d|両文記録|経路案内|案内のみ|誘導のみ|明確な受付文言|窓口明示で|の明示として|規則\d|根拠にしない|記録する|境界件|再確認対象|を正とする|優先する/;
function cleanMemoNote(sn) {
  let s = sn
    .replace(/（[^）]*(先例|Kubota|文言基準|実測日|surveyNote)[^）]*）/g, "")
    .replace(/先例（[a-zA-Z()]+）/g, "")
    .replace(/(ため|ので)(未確認|条件付き|停止中|受付中|要相談)[^。]*/g, "");
  const sentences = s.split("。").map((x) => x.trim()).filter(Boolean)
    .filter((x) => !RESIDUE_RE.test(x));
  s = sentences.join("。");
  if (sentences.length && !/[。、）]$/.test(s)) s += "。";
  s = s.replace(/\s{2,}/g, " ").trim();
  s = s.replace(/(の|は|が)。$/, "。"); // 判定文を切った跡の文末の残り
  const open = (s.match(/（/g) || []).length, close = (s.match(/）/g) || []).length;
  if (open !== close) return null; // 括弧の対応が崩れた文は残さない
  return s.length >= 8 ? s : null;
}
const STATUS_LABEL = { open: "受付中", limited: "条件付き", closed: "停止中" };
// 個別対応の対象 (ID 自体はリポジトリ外の設定ファイルから読む)
const NOTE_LABEL_IDS = new Set((redactConfig.note_label_ids ?? []).map((x) => String(x).toLowerCase()));
const SCHEDULE_NULL_IDS = new Set((redactConfig.schedule_null_ids ?? []).map((x) => String(x).toLowerCase()));
const NOTE_OVERRIDES = redactConfig.note_overrides ?? {};

const stats = {
  entries: creators.length,
  hidden_dropped: 0,
  internal_fields_stripped: 0,
  emails_removed: 0,
  statusNote_replaced: 0,
  statusNote_cleaned: 0,
  price_unverified_nulled: 0,
  works_notes_stripped: 0,
  survey_refs_removed: 0,
  individual_notes_replaced: 0,
};

function stripEmails(s) {
  return s.replace(/[（(【「]?\s*[▷▶→・:：]?\s*[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, (m) => {
    stats.emails_removed += 1;
    return /^(（|\(|【|「)/.test(m) ? m[0] : "";
  }).replace(/\s{2,}/g, " ");
}
function stripWorksNotes(s) {
  let out = s
    .replace(/\s*※wave\d+見送りメモより/g, () => { stats.works_notes_stripped += 1; return ""; })
    .replace(/、?wave\d+調査時の実測/g, () => { stats.works_notes_stripped += 1; return ""; })
    .replace(/（[^）]*(見送り|調査時)[^）]*）/g, () => { stats.works_notes_stripped += 1; return ""; });
  return out;
}
function cleanString(s, field) {
  let out = stripEmails(s);
  if (field === "works") out = stripWorksNotes(out);
  if (/surveyNote/.test(out)) {
    out = out.replace(/（[^）]*surveyNote[^）]*）/g, () => { stats.survey_refs_removed += 1; return ""; });
    out = out.replace(/surveyNote/g, () => { stats.survey_refs_removed += 1; return ""; });
  }
  return out;
}
function walk(v, field) {
  if (typeof v === "string") return cleanString(v, field);
  if (Array.isArray(v)) return v.map((x) => walk(x, field));
  if (v && typeof v === "object") { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = walk(x, k); return o; }
  return v;
}

// 非表示エントリ (flags.hidden) は公開データに出さない
const visible = [];
for (const c of creators) {
  if (c.flags && c.flags.hidden === true) { stats.hidden_dropped += 1; continue; }
  visible.push(c);
}

for (const c of visible) {
  if ("internalNote" in c || (c.flags && "hidden" in c.flags)) {
    delete c.internalNote;
    if (c.flags) {
      delete c.flags.hidden;
      if (Object.keys(c.flags).length === 0) delete c.flags;
    }
    stats.internal_fields_stripped += 1;
  }
  for (const k of Object.keys(c)) c[k] = walk(c[k], k);
  if (typeof c.priceText === "string" && /要検証|実測報告/.test(c.priceText)) {
    c.priceText = null;
    c.priceMin = null;
    stats.price_unverified_nulled += 1;
  }
  const lowerId = String(c.id).toLowerCase();
  if (NOTE_OVERRIDES[c.id] || NOTE_OVERRIDES[lowerId]) {
    c.statusNote = NOTE_OVERRIDES[c.id] ?? NOTE_OVERRIDES[lowerId];
    stats.individual_notes_replaced += 1;
  } else if (NOTE_LABEL_IDS.has(lowerId)) {
    if (c.statusNote) { c.statusNote = STATUS_LABEL[c.status] ?? "要相談"; stats.individual_notes_replaced += 1; }
  } else if (typeof c.statusNote === "string" && MEMO_NOTE_RE.test(c.statusNote)) {
    // 分離方式で事実文を残すのは条件付き (limited) のみ (2026-12-24 Kubota 決定:
    // 載せるのは条件の内容。線引きはステータスではなく中身で、個人的事情は載せない)。
    // 他ステータスは従来どおり表示ラベルに置き換える。
    const cleaned = c.status === "limited" ? cleanMemoNote(c.statusNote) : null;
    if (cleaned) { c.statusNote = cleaned; stats.statusNote_cleaned += 1; }
    else { c.statusNote = STATUS_LABEL[c.status] ?? "要相談"; stats.statusNote_replaced += 1; }
  }
  if (SCHEDULE_NULL_IDS.has(lowerId)) c.schedule = null;
}

// テンプレート (公開版) の CREATORS 以外を引き継ぐ
const template = fs.readFileSync(templatePath, "utf8");
const marker = "window.CREATORS = [";
const head = template.slice(0, template.indexOf(marker));
const body = visible.map((c) => "  " + JSON.stringify(c)).join(",\n");
fs.writeFileSync(outPath, head + marker + "\n" + body + "\n];\n");
console.log("wrote", outPath);
console.log(JSON.stringify(stats, null, 1));
