#!/usr/bin/env node
/**
 * data.js サニタイズ (公開用)
 *
 * 入力: ローカル台帳の data.js (window.CREATORS)
 * 出力: 公開用 data.js
 *
 * 処理 (表示情報はできるだけ壊さない):
 *  1. 全フィールドの文字列からメールアドレスを除去する (前置の区切り記号も一緒に落とす)
 *  2. statusNote が調査メモ文体 (先例コード / surveyNote 参照 / 実測日 / 「〜ため未確認」等の判定文)
 *     の場合は、status から作る表示ラベル (受付中/条件付き/停止中/要相談) に置き換える。
 *     詳細カードは statusNote が無い場合も status から表示するため、表示の意味は変わらない。
 *  3. priceText 等に残る surveyNote 参照の括弧書きを除去する。
 *
 * 実行後に必ず: python3 scripts/verify_data.py <出力ファイル> で PASS を確認すること。
 */
import fs from "node:fs";
import vm from "node:vm";

const [inPath, outPath] = process.argv.slice(2);
if (!inPath || !outPath) { console.error("usage: sanitize_data.mjs <input data.js> <output data.js>"); process.exit(2); }

const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(inPath, "utf8"), sandbox);
const creators = sandbox.window.CREATORS;
if (!Array.isArray(creators)) throw new Error("CREATORS not found");

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const MEMO_NOTE_RE = /先例|surveyNote|実測日|ため(未確認|条件付き|停止中|受付中|要相談)/;
const STATUS_LABEL = { open: "受付中", limited: "条件付き", closed: "停止中" };

const stats = { entries: creators.length, emails_removed: 0, statusNote_replaced: 0, survey_refs_removed: 0 };

function stripEmails(s) {
  return s.replace(/[（(【「]?\s*[▷▶→・:：]?\s*[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, (m) => {
    stats.emails_removed += 1;
    return m.startsWith("（") || m.startsWith("(") || m.startsWith("【") || m.startsWith("「") ? m[0] : "";
  }).replace(/\s{2,}/g, " ");
}
function cleanString(s) {
  let out = stripEmails(s);
  if (/surveyNote/.test(out)) {
    out = out.replace(/（[^）]*surveyNote[^）]*）/g, () => { stats.survey_refs_removed += 1; return ""; });
    out = out.replace(/surveyNote/g, () => { stats.survey_refs_removed += 1; return ""; });
  }
  return out;
}
function walk(v) {
  if (typeof v === "string") return cleanString(v);
  if (Array.isArray(v)) return v.map(walk);
  if (v && typeof v === "object") { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = walk(x); return o; }
  return v;
}

for (const c of creators) {
  for (const k of Object.keys(c)) c[k] = walk(c[k]);
  if (typeof c.statusNote === "string" && MEMO_NOTE_RE.test(c.statusNote)) {
    c.statusNote = STATUS_LABEL[c.status] ?? "要相談";
    stats.statusNote_replaced += 1;
  }
}

fs.writeFileSync(outPath, "window.CREATORS = " + JSON.stringify(creators, null, 1) + ";\n");
console.log("wrote", outPath);
console.log(JSON.stringify(stats, null, 1));
