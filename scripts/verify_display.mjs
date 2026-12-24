#!/usr/bin/env node
// 表示の照合 (verify_display): 生成側とは独立に、原簿から「表示されるべきクレジット」を
// 再計算し、生成済み entrance2-data.json と双方向に突き合わせる。
//   - ゲート合格のクレジットは必ず1回だけ表示される (消失・重複の検出。けっふぃー型)
//   - 表示されているクレジットは必ず合格行に辿れる (出典なし表示の検出)
//   - 原簿に未知のステータス語彙が現れたら警告する (新しい確認語彙の取りこぼし検出)
//   - 固定サンプル (難所) を毎回 assert する
// 使い方:
//   node verify_display.mjs --famous <json> --indie <json> --datajs <data.js> \
//     --entrance2 <entrance2-data.json> --samples <samples.json> \
//     [--mid 名前=<input.json> ...] [--exceptions <json>]
import fs from "node:fs";
import vm from "node:vm";

const args = process.argv.slice(2);
function opt(name) {
  const i = args.indexOf("--" + name);
  return i >= 0 ? args[i + 1] : null;
}
function optAll(name) {
  const out = [];
  args.forEach((a, i) => { if (a === "--" + name) out.push(args[i + 1]); });
  return out;
}

// --- 照合側の規則 (SPEC §4/§5 から独立に保持する。生成側と食い違ったら、それが検出対象)
// 2026-12-24: 「X確認済み」は確認済み語彙 (けっふぃー行の消失事故を受けて明記)
const CONFIRMED = new Set([
  "X確認済み",
  "Sonnet確認済み",
  "決着済み（Web出典で本人確定）",
  "決着済み（判定採用）",
  "決着済み（役割分担で確定）",
]);
// 確認済みでないことが分かっている語彙。これ以外が原簿に現れたら未知語彙として警告する
const KNOWN_UNCONFIRMED = new Set([
  "候補・要X確認",
  "候補",
  "未確認",
  "不採用確定",
  "決着済み（非公開・未検出）",
  "決着済み（名前のみ・@ID未確認）",
  "決着済み（出典競合・不採用確定）",
  "決着済み（未検出）",
  "決着済み（非公開・名前のみ・@ID未確認）",
  "決着済み（既製素材・個人クリエイターなし）",
  "決着済み（非公開）",
]);
// 表示に出さないことが決着済みのクリエイター (生成側 SETTLED_ABSENT と一致を保つ)
const SETTLED_ABSENT = new Set([
  "ashitaba_s", "towawa_towatowa", "u3n17", "sano_zi", "zenseikun", "ectoplusma", "id未確認",
]);

const datajsPath = opt("datajs");
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(datajsPath, "utf8"), sandbox);
const ledgerIds = new Set(sandbox.window.CREATORS.map((c) => c.id.toLowerCase()));

const cleanRole = (raw) =>
  String(raw ?? "")
    .replace(/※.*$/, "")
    .replace(/（[^）]*(出典|注記|補強|bio記載)[^）]*）/g, "")
    .trim();
const cleanMidRole = (raw) =>
  cleanRole(raw).replace(/（[^）]*(補足|再掲|表記|父母欄|\d+歳)[^）]*）/g, "").trim();
const relationOf = (c) => {
  const r = c.relation_type || (/キャラクターデザイン/.test(c.role_raw ?? c.role ?? "") ? "イラスト" : "");
  return r === "キャラクターデザイン" ? "イラスト" : r;
};
// 中堅・新人層の種類は役割の文言から決める (SPEC §4.2。生成側 midRelationOf と独立に保持する)
const creatorById = new Map(sandbox.window.CREATORS.map((c) => [c.id.toLowerCase(), c]));
function midRelationOf(c, role) {
  if (c.relation_type) return relationOf(c);
  if (/ロゴ/.test(role)) return "ロゴ";
  if (/Live2D|rigger/i.test(role)) return "Live2D";
  if (/3D/i.test(role)) return "3D";
  if (/2D|パパ|ぱぱ|父|モデラー|モデリング|^モデル/.test(role) && !/キャラクターデザイン/.test(role)) {
    const tags = (creatorById.get(String(c.creatorId).toLowerCase())?.tags ?? []).join(" ");
    const l2d = /Live2D/.test(tags), d3 = /3D/.test(tags);
    return l2d && !d3 ? "Live2D" : d3 && !l2d ? "3D" : "その他";
  }
  if (/キャラクターデザイン|ママ|まま|母|イラスト|原画|^絵$|^デザイン$/.test(role)) return "イラスト";
  return "その他";
}
const isRoleUnknown = (c) => /役割未詳/.test(c.role_raw ?? c.role ?? "");

const unknownVocab = new Map();
function noteStatus(st) {
  if (st == null) return;
  if (!CONFIRMED.has(st) && !KNOWN_UNCONFIRMED.has(st)) {
    unknownVocab.set(st, (unknownVocab.get(st) ?? 0) + 1);
  }
}

// 期待される表示クレジットのキー集合: vtuber_key|creator|relation|role
const expected = new Map();
function expect(key) { expected.set(key, (expected.get(key) ?? 0) + 1); }

function vtuberKeyOf(v) {
  const xid = v.x_id ? String(v.x_id).replace(/^@/, "") : null;
  if (xid && /^[A-Za-z0-9_]+$/.test(xid)) return "id:" + xid.toLowerCase();
  return "name:" + String(v.name ?? "").replace(/（[^）]*出典表記[^）]*）/g, "").trim();
}

for (const p of [opt("famous"), opt("indie")].filter(Boolean)) {
  const ledger = JSON.parse(fs.readFileSync(p, "utf8"));
  for (const v of ledger.vtubers) {
    const name = String(v.name ?? "").replace(/（[^）]*出典表記[^）]*）/g, "").trim();
    if (!name || name === "（なし）") continue;
    const vk = vtuberKeyOf(v);
    const roleKnown = new Set(
      (v.credits ?? [])
        .filter((c) => CONFIRMED.has(c.status) && !isRoleUnknown(c) && !String(c.role_raw ?? c.role ?? "").startsWith("本人@ID"))
        .map((c) => (c.creator_x_id ? String(c.creator_x_id).replace(/^@/, "").toLowerCase() : null))
        .filter(Boolean)
    );
    const seen = new Set();
    for (const c of v.credits ?? []) {
      noteStatus(c.status);
      if (!CONFIRMED.has(c.status)) continue;
      if (String(c.role_raw ?? c.role ?? "").startsWith("本人@ID")) continue;
      const xid = c.creator_x_id ? String(c.creator_x_id).replace(/^@/, "") : null;
      if (!xid) continue;
      if (SETTLED_ABSENT.has(xid.toLowerCase())) continue;
      if (isRoleUnknown(c) && roleKnown.has(xid.toLowerCase())) continue;
      const key = [vk, xid.toLowerCase(), relationOf(c), cleanRole(c.role_raw ?? c.role)].join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      expect(key);
    }
  }
}

for (const spec of optAll("mid")) {
  const input = JSON.parse(fs.readFileSync(spec.slice(spec.indexOf("=") + 1), "utf8"));
  const byVtuber = new Map();
  for (const c of input.credits) {
    const k = String(c.vtuberId).toLowerCase();
    if (!byVtuber.has(k)) byVtuber.set(k, []);
    byVtuber.get(k).push(c);
  }
  for (const v of input.vtubers) {
    const vk = "id:" + String(v.id).toLowerCase();
    const rows = byVtuber.get(String(v.id).toLowerCase()) ?? [];
    const roleKnown = new Set(
      rows.filter((c) => !isRoleUnknown(c) && !/^参考のみ/.test(c.role)).map((c) => String(c.creatorId).toLowerCase())
    );
    const seen = new Set();
    for (const c of rows) {
      if (c.status) {
        noteStatus(c.status);
        if (!CONFIRMED.has(c.status)) continue;
      }
      if (!ledgerIds.has(String(c.creatorId).toLowerCase())) continue;
      if (/^参考のみ/.test(c.role)) continue;
      if (/候補/.test(c.role)) continue;
      if (isRoleUnknown(c) && roleKnown.has(String(c.creatorId).toLowerCase())) continue;
      const key = [vk, String(c.creatorId).toLowerCase(), midRelationOf(c, cleanMidRole(c.role)), cleanMidRole(c.role)].join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      expect(key);
    }
  }
}

// --- 実際の表示
const e2 = JSON.parse(fs.readFileSync(opt("entrance2"), "utf8"));
const actual = new Map();
for (const v of e2.vtubers) {
  const vk = v.x_id ? "id:" + v.x_id.toLowerCase() : "name:" + v.name;
  for (const c of v.credits) {
    const key = [vk, String(c.creator_x_id).toLowerCase(), c.relation_type, c.role].join("|");
    actual.set(key, (actual.get(key) ?? 0) + 1);
  }
}

// --- 例外 (レビュー済みの既知差分。キー前方一致で指定し、理由を併記する)
const exceptions = opt("exceptions") ? JSON.parse(fs.readFileSync(opt("exceptions"), "utf8")) : [];
const isExcepted = (key) => exceptions.some((e) => key.startsWith(e.key_prefix));

// --- 双方向突合
const missing = [], extra = [], dup = [];
for (const [key, n] of expected) {
  const a = actual.get(key) ?? 0;
  if (a === 0 && !isExcepted(key)) missing.push(key);
  else if (a > n) dup.push(key + ` (expected ${n}, actual ${a})`);
}
for (const [key, n] of actual) {
  if (!expected.has(key) && !isExcepted(key)) extra.push(key + (n > 1 ? ` x${n}` : ""));
}

// --- 固定サンプル
const sampleFails = [];
if (opt("samples")) {
  const samples = JSON.parse(fs.readFileSync(opt("samples"), "utf8"));
  const byId = new Map(), byName = new Map();
  for (const v of e2.vtubers) {
    if (v.x_id) byId.set(v.x_id.toLowerCase(), v);
    byName.set(v.name, v);
  }
  const findV = (s) => (s.vtuber_x_id ? byId.get(s.vtuber_x_id.toLowerCase()) : byName.get(s.vtuber_name));
  for (const s of samples) {
    if (s.type === "credits_count") {
      const v = findV(s);
      const n = v ? v.credits.filter((c) => c.creator_x_id.toLowerCase() === s.creator_x_id.toLowerCase() && (!s.relation || c.relation_type === s.relation)).length : 0;
      if (n !== s.count) sampleFails.push(`${s.label}: expected ${s.count}, got ${n}`);
    } else if (s.type === "absent_id") {
      const hit = e2.vtubers.some((v) => (v.x_id ?? "").toLowerCase() === s.id.toLowerCase() || v.credits.some((c) => c.creator_x_id.toLowerCase() === s.id.toLowerCase()));
      if (hit) sampleFails.push(`${s.label}: id ${s.id} is present`);
    } else if (s.type === "all_status") {
      const hits = e2.vtubers.flatMap((v) => v.credits).filter((c) => c.creator_x_id.toLowerCase() === s.creator_x_id.toLowerCase());
      if (hits.length === 0 || hits.some((c) => c.display_status !== s.display_status)) sampleFails.push(`${s.label}: not all ${s.display_status}`);
    } else if (s.type === "role_is") {
      const v = findV(s);
      const c = v?.credits.find((x) => x.creator_x_id.toLowerCase() === s.creator_x_id.toLowerCase());
      if (!c || c.role !== s.role) sampleFails.push(`${s.label}: role is ${c ? c.role : "(none)"}`);
    } else if (s.type === "creator_total_credits") {
      const n = e2.vtubers.flatMap((v) => v.credits).filter((c) => c.creator_x_id.toLowerCase() === s.creator_x_id.toLowerCase()).length;
      if (n < s.min) sampleFails.push(`${s.label}: total credits ${n} < ${s.min}`);
    } else if (s.type === "vtuber_min_credits") {
      const v = findV(s);
      if (!v || v.credits.length < s.min) sampleFails.push(`${s.label}: credits ${v ? v.credits.length : "(absent)"} < ${s.min}`);
    }
  }
}

console.log(`expected credits: ${[...expected.values()].reduce((a, b) => a + b, 0)} | actual credits: ${[...actual.values()].reduce((a, b) => a + b, 0)}`);
console.log(`missing (合格なのに未表示): ${missing.length}`);
missing.slice(0, 20).forEach((k) => console.log("  MISSING " + k));
console.log(`extra (表示なのに原簿に合格行なし): ${extra.length}`);
extra.slice(0, 20).forEach((k) => console.log("  EXTRA " + k));
console.log(`duplicated: ${dup.length}`);
dup.slice(0, 20).forEach((k) => console.log("  DUP " + k));
console.log(`unknown status vocabulary: ${unknownVocab.size}`);
for (const [st, n] of unknownVocab) console.log(`  VOCAB "${st}" x${n}`);
console.log(`sample failures: ${sampleFails.length}`);
sampleFails.forEach((f) => console.log("  SAMPLE " + f));
const pass = missing.length === 0 && extra.length === 0 && dup.length === 0 && unknownVocab.size === 0 && sampleFails.length === 0;
console.log(pass ? "RESULT: PASS" : "RESULT: FAIL");
process.exit(pass ? 0 : 1);
