// Feeds city + category page FAQs from an FAQ workbook into
// master_tb_withoutbrand (faqquestion1..6 / faqanswer1..6). Needs migration 015.
//
//   node scripts/feed-city-faqs.mjs "<workbook>.xlsx"            -> dry run (nothing written)
//   node scripts/feed-city-faqs.mjs "<workbook>.xlsx" --commit   -> backup + write (one transaction)
//   node scripts/feed-city-faqs.mjs --restore backups/city-faqs-backup-XXXX.json --commit   -> undo
//
// Every sheet that has the columns "Page URL" (or "RO Page URL"), "FAQ No.",
// "Question" and "Answer" is read; other sheets (schema, notes) are skipped.
// Each URL must be https://www.mrserviceexpert.com/{city}/{category} and have FAQs 1-6.
// The page row updated is the one the site reads (lowest id for city + category).
// A main city with no row yet gets one with the category's own meta/content (what
// that page shows today) plus the FAQs. A locality with no row is skipped: a row
// would make its page live.

import mysql from "mysql2/promise";
import ExcelJS from "exceljs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const COMMIT = process.argv.includes("--commit");
const restoreIdx = process.argv.indexOf("--restore");
const RESTORE = restoreIdx !== -1 ? process.argv[restoreIdx + 1] : null;
const BOOK = RESTORE ? null : process.argv.slice(2).find((a) => !a.startsWith("--"));
const N = [1, 2, 3, 4, 5, 6];
const FAQ_COLS = N.flatMap((n) => [`faqquestion${n}`, `faqanswer${n}`]);
const SET_FAQS = FAQ_COLS.map((c) => `${c} = ?`).join(", ");

function loadEnv() {
  const file = path.join(ROOT, ".env.local");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq === -1) continue;
    const k = t.slice(0, eq).trim();
    if (!(k in process.env)) process.env[k] = t.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
  }
}

const die = (msg) => {
  console.error("ERROR: " + msg);
  process.exit(1);
};

const cellText = (v) => {
  if (v == null) return "";
  if (typeof v === "object") {
    if (v.richText) return v.richText.map((r) => r.text).join("");
    if ("result" in v) return String(v.result ?? "");
    if (v.text) return String(v.text);
    if (v.hyperlink) return String(v.hyperlink);
  }
  return String(v);
};

/** Map "cat|city" -> { cat, city, faqs: {1..6: {q, a}} } */
async function readBook(file) {
  if (!file || !fs.existsSync(file)) die(`Workbook not found: ${file || "(none given)"}`);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const pages = new Map();
  const problems = [];
  const perSheet = [];
  for (const ws of wb.worksheets) {
    const head = (ws.getRow(1).values || []).map((v) => cellText(v).trim().toLowerCase());
    const cUrl = head.indexOf("page url") !== -1 ? head.indexOf("page url") : head.indexOf("ro page url");
    const cNo = head.indexOf("faq no."), cQ = head.indexOf("question"), cA = head.indexOf("answer");
    if ([cUrl, cNo, cQ, cA].includes(-1)) continue;
    let count = 0;
    ws.eachRow((row, r) => {
      if (r === 1) return;
      const url = cellText(row.getCell(cUrl).value).trim();
      if (!url) return;
      const m = url.match(/^https:\/\/www\.mrserviceexpert\.com\/([a-z0-9-]+)\/([a-z0-9-]+)\/?$/i);
      if (!m) return problems.push(`${ws.name} row ${r}: unexpected URL ${url}`);
      const no = Number(cellText(row.getCell(cNo).value));
      const q = cellText(row.getCell(cQ).value).trim();
      const a = cellText(row.getCell(cA).value).trim();
      if (!N.includes(no)) problems.push(`${ws.name} row ${r}: FAQ No. ${no} not 1-6`);
      if (!q || !a) problems.push(`${ws.name} row ${r}: empty question/answer`);
      const city = m[1].toLowerCase(), cat = m[2].toLowerCase();
      const key = `${cat}|${city}`;
      if (!pages.has(key)) pages.set(key, { cat, city, faqs: {} });
      if (pages.get(key).faqs[no]) problems.push(`${ws.name} row ${r}: duplicate FAQ ${no} for ${city}/${cat}`);
      pages.get(key).faqs[no] = { q, a };
      count++;
    });
    perSheet.push(`${ws.name}: ${count} FAQs`);
  }
  for (const p of pages.values()) if (N.some((n) => !p.faqs[n])) problems.push(`${p.city}/${p.cat}: does not have all 6 FAQs`);
  if (!pages.size) die("No FAQ sheets found (need columns Page URL, FAQ No., Question, Answer).");
  if (problems.length) die(`Workbook problems (${problems.length}):\n  ` + problems.slice(0, 30).join("\n  "));
  console.log(perSheet.join("\n"));
  return pages;
}

loadEnv();
const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  charset: "utf8mb4",
});

try {
  const [cols] = await db.query("SHOW COLUMNS FROM master_tb_withoutbrand LIKE 'faq%6'");
  if (cols.length < 2) {
    if (COMMIT || RESTORE) die("faqquestion6/faqanswer6 missing. Run first: node scripts/run-migrations.mjs --commit");
    console.log("NOTE: migration 015 not applied yet (faqquestion6/faqanswer6 missing) - run it before --commit.\n");
  }

  // ---------- restore ----------
  if (RESTORE) {
    const backup = JSON.parse(fs.readFileSync(RESTORE, "utf8"));
    console.log(`Restore ${backup.updated.length} rows and delete ${backup.inserted.length} inserted rows from ${RESTORE}`);
    if (!COMMIT) {
      console.log("Dry run. Re-run with --commit to restore.");
    } else {
      await db.beginTransaction();
      for (const row of backup.updated) await db.query(`UPDATE master_tb_withoutbrand SET ${SET_FAQS} WHERE id = ?`, [...FAQ_COLS.map((c) => row[c] ?? null), row.id]);
      for (const id of backup.inserted) await db.query("DELETE FROM master_tb_withoutbrand WHERE id = ?", [id]);
      await db.commit();
      console.log("Restored.");
    }
    process.exit(0);
  }

  // ---------- feed ----------
  const pages = await readBook(BOOK);
  const list = [...pages.values()];
  const catSlugs = [...new Set(list.map((p) => p.cat))];
  const citySlugs = [...new Set(list.map((p) => p.city))];

  const [cats] = await db.query(
    "SELECT id, category_url, meta_title, meta_description, meta_keywords, category_content FROM category_tb WHERE LOWER(category_url) IN (?)",
    [catSlugs]
  );
  const catBySlug = new Map(cats.map((c) => [c.category_url.toLowerCase(), c]));
  const [cities] = await db.query(
    `SELECT c.id, c.city_url, EXISTS(SELECT 1 FROM city_parent_map m WHERE m.city_id = c.id AND m.kind = 'locality') AS is_locality
       FROM city_tb c WHERE LOWER(c.city_url) IN (?)`,
    [citySlugs]
  ).catch(async () => {
    // Before migration 012 (no kind column) there are no localities.
    const [r] = await db.query("SELECT id, city_url, 0 AS is_locality FROM city_tb WHERE LOWER(city_url) IN (?)", [citySlugs]);
    return [r];
  });
  const cityBySlug = new Map(cities.map((c) => [c.city_url.toLowerCase(), c]));
  const missingCats = catSlugs.filter((s) => !catBySlug.has(s));
  const missingCities = citySlugs.filter((s) => !cityBySlug.has(s));
  if (missingCats.length) die("Categories not in category_tb: " + missingCats.join(", "));
  if (missingCities.length) die("Cities not in city_tb: " + missingCities.join(", "));

  const [rows] = await db.query(
    `SELECT m.* FROM master_tb_withoutbrand m
      JOIN (SELECT city_id, category_id, MIN(id) id FROM master_tb_withoutbrand
             WHERE category_id IN (?) AND city_id IN (?) GROUP BY city_id, category_id) f ON f.id = m.id`,
    [cats.map((c) => c.id), cities.map((c) => c.id)]
  );
  const rowFor = new Map(rows.map((r) => [`${r.category_id}|${r.city_id}`, r]));

  const toUpdate = [], toInsert = [], skipped = [];
  for (const p of list) {
    const cat = catBySlug.get(p.cat), city = cityBySlug.get(p.city);
    const row = rowFor.get(`${cat.id}|${city.id}`);
    if (row) toUpdate.push({ p, row });
    else if (Number(city.is_locality)) skipped.push(`${p.city}/${p.cat}`);
    else toInsert.push({ p, cat, city });
  }

  console.log(`\nWorkbook: ${pages.size} pages x 6 FAQs (${catSlugs.length} categories, ${citySlugs.length} cities)`);
  for (const s of catSlugs) {
    const u = toUpdate.filter((x) => x.p.cat === s).length, i = toInsert.filter((x) => x.p.cat === s).length;
    console.log(`  ${s.padEnd(24)} update ${u}  insert ${i}`);
  }
  if (toInsert.length) console.log(`New page rows (main cities with no row today): ${toInsert.map((x) => `${x.p.city}/${x.p.cat}`).join(", ")}`);
  if (skipped.length) console.log(`SKIPPED (locality, page not live; a row would make it live): ${skipped.join(", ")}`);

  if (!COMMIT) {
    console.log("\nDry run - nothing written. Re-run with --commit to apply.");
    process.exit(0);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = path.join(ROOT, "backups");
  fs.mkdirSync(dir, { recursive: true });
  const backupFile = path.join(dir, `city-faqs-backup-${stamp}.json`);
  const backup = {
    updated: toUpdate.map(({ p, row }) => Object.fromEntries([["id", row.id], ["page", `${p.city}/${p.cat}`], ...FAQ_COLS.map((c) => [c, row[c] ?? null])])),
    inserted: [],
  };
  fs.writeFileSync(backupFile, JSON.stringify(backup));
  console.log(`Backup of current FAQs: ${backupFile}`);

  const vals = (p) => N.flatMap((n) => [p.faqs[n].q, p.faqs[n].a]);
  await db.beginTransaction();
  try {
    for (const { p, row } of toUpdate) await db.query(`UPDATE master_tb_withoutbrand SET ${SET_FAQS} WHERE id = ?`, [...vals(p), row.id]);
    for (const { p, cat, city } of toInsert) {
      const [res] = await db.query(
        `INSERT INTO master_tb_withoutbrand
           (city_id, category_id, service_type_id, page_title, page_url, page_content, status, meta_title, meta_keywords, meta_description, robots, ${FAQ_COLS.join(", ")})
         VALUES (?, ?, 1, '', '', ?, '1', ?, ?, ?, '', ${FAQ_COLS.map(() => "?").join(", ")})`,
        [city.id, cat.id, cat.category_content, cat.meta_title, cat.meta_keywords, cat.meta_description, ...vals(p)]
      );
      backup.inserted.push(res.insertId);
    }
    await db.commit();
  } catch (e) {
    await db.rollback();
    die("Rolled back, nothing changed: " + e.message);
  }
  fs.writeFileSync(backupFile, JSON.stringify(backup));
  console.log(`Done: ${toUpdate.length} updated, ${toInsert.length} inserted. Undo: node scripts/feed-city-faqs.mjs --restore "${backupFile}" --commit`);
} finally {
  await db.end();
}
