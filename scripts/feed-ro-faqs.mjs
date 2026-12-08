// Feeds the RO Water Purifier city-page FAQs from the FAQ sheet into
// master_tb_withoutbrand (faqquestion1..6 / faqanswer1..6). Needs migration 015.
//
//   node scripts/feed-ro-faqs.mjs "RO Water Purifier FAQs - City Pages.xlsx"            -> dry run (nothing written)
//   node scripts/feed-ro-faqs.mjs "RO Water Purifier FAQs - City Pages.xlsx" --commit   -> backup + write
//   node scripts/feed-ro-faqs.mjs --restore backups/ro-faqs-backup-XXXX.json --commit   -> put the old FAQs back
//
// Sheet "RO FAQs": columns RO Page URL, FAQ No., Question, Answer; 6 FAQs per URL.
// Each URL must be https://www.mrserviceexpert.com/{city}/ro-water-purifier.
// The page row is the one the site reads (lowest id for that city + category).
// A city with no row yet gets one with the category's own meta/content, which
// is exactly what that page shows today, plus the FAQs.

import mysql from "mysql2/promise";
import ExcelJS from "exceljs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const COMMIT = process.argv.includes("--commit");
const restoreIdx = process.argv.indexOf("--restore");
const RESTORE = restoreIdx !== -1 ? process.argv[restoreIdx + 1] : null;
const SHEET_FILE = RESTORE ? null : process.argv.slice(2).find((a) => !a.startsWith("--"));
const CAT = "ro-water-purifier";
const SITE = "https://www.mrserviceexpert.com/";
const N = [1, 2, 3, 4, 5, 6];
const FAQ_COLS = N.flatMap((n) => [`faqquestion${n}`, `faqanswer${n}`]);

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

async function readSheet(file) {
  if (!file || !fs.existsSync(file)) die(`Sheet not found: ${file || "(none given)"}`);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.getWorksheet("RO FAQs") || wb.worksheets[0];
  const head = ws.getRow(1).values.map((v) => cellText(v).trim().toLowerCase());
  const col = (name) => {
    const i = head.indexOf(name);
    if (i === -1) die(`Column "${name}" missing in sheet ${ws.name}`);
    return i;
  };
  const cUrl = col("ro page url"), cNo = col("faq no."), cQ = col("question"), cA = col("answer");
  const pages = new Map();
  const problems = [];
  ws.eachRow((row, r) => {
    if (r === 1) return;
    const url = cellText(row.getCell(cUrl).value).trim();
    if (!url) return;
    const m = url.match(/^https:\/\/www\.mrserviceexpert\.com\/([a-z0-9-]+)\/ro-water-purifier\/?$/i);
    if (!m) return problems.push(`row ${r}: unexpected URL ${url}`);
    const no = Number(cellText(row.getCell(cNo).value));
    const q = cellText(row.getCell(cQ).value).trim();
    const a = cellText(row.getCell(cA).value).trim();
    if (!N.includes(no)) problems.push(`row ${r}: FAQ No. ${no} not 1-6`);
    if (!q || !a) problems.push(`row ${r}: empty question/answer`);
    const slug = m[1].toLowerCase();
    if (!pages.has(slug)) pages.set(slug, {});
    if (pages.get(slug)[no]) problems.push(`row ${r}: duplicate FAQ ${no} for ${slug}`);
    pages.get(slug)[no] = { q, a };
  });
  for (const [slug, f] of pages) if (N.some((n) => !f[n])) problems.push(`${slug}: does not have all 6 FAQs`);
  if (problems.length) die("Sheet problems:\n  " + problems.slice(0, 30).join("\n  "));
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
      for (const row of backup.updated) {
        await db.query(`UPDATE master_tb_withoutbrand SET ${FAQ_COLS.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`, [...FAQ_COLS.map((c) => row[c] ?? null), row.id]);
      }
      for (const id of backup.inserted) await db.query("DELETE FROM master_tb_withoutbrand WHERE id = ? AND category_id = ?", [id, backup.category_id]);
      await db.commit();
      console.log("Restored.");
    }
    process.exit(0);
  }

  // ---------- feed ----------
  const pages = await readSheet(SHEET_FILE);
  const [[cat]] = await db.query("SELECT id, meta_title, meta_description, meta_keywords, category_content FROM category_tb WHERE category_url = ? LIMIT 1", [CAT]);
  if (!cat) die(`Category ${CAT} not found`);
  const slugs = [...pages.keys()];
  const [cities] = await db.query("SELECT id, city_url FROM city_tb WHERE LOWER(city_url) IN (?)", [slugs]);
  const cityBySlug = new Map(cities.map((c) => [c.city_url.toLowerCase(), c.id]));
  const missing = slugs.filter((s) => !cityBySlug.has(s));
  if (missing.length) die("Cities not in city_tb: " + missing.join(", "));

  const [rows] = await db.query(
    `SELECT m.* FROM master_tb_withoutbrand m
      JOIN (SELECT city_id, MIN(id) id FROM master_tb_withoutbrand WHERE category_id = ? AND city_id IN (?) GROUP BY city_id) f ON f.id = m.id`,
    [cat.id, [...cityBySlug.values()]]
  );
  const rowByCity = new Map(rows.map((r) => [r.city_id, r]));
  const toUpdate = slugs.filter((s) => rowByCity.has(cityBySlug.get(s)));
  const toInsert = slugs.filter((s) => !rowByCity.has(cityBySlug.get(s)));

  console.log(`Sheet: ${pages.size} pages x 6 FAQs`);
  console.log(`Update existing page rows: ${toUpdate.length}`);
  console.log(`Insert new page rows (no row today): ${toInsert.length}${toInsert.length ? " -> " + toInsert.join(", ") : ""}`);
  const sample = slugs[0];
  console.log(`Sample ${SITE}${sample}/${CAT}: Q1 = ${pages.get(sample)[1].q}`);

  if (!COMMIT) {
    console.log("\nDry run - nothing written. Re-run with --commit to apply.");
    process.exit(0);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = path.join(ROOT, "backups");
  fs.mkdirSync(dir, { recursive: true });
  const backupFile = path.join(dir, `ro-faqs-backup-${stamp}.json`);
  const backup = { category_id: cat.id, updated: toUpdate.map((s) => {
    const r = rowByCity.get(cityBySlug.get(s));
    return Object.fromEntries([["id", r.id], ["city_url", s], ...FAQ_COLS.map((c) => [c, r[c] ?? null])]);
  }), inserted: [] };
  fs.writeFileSync(backupFile, JSON.stringify(backup, null, 1));
  console.log(`Backup of current FAQs: ${backupFile}`);

  await db.beginTransaction();
  try {
    for (const s of toUpdate) {
      const f = pages.get(s);
      const vals = N.flatMap((n) => [f[n].q, f[n].a]);
      await db.query(`UPDATE master_tb_withoutbrand SET ${FAQ_COLS.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`, [...vals, rowByCity.get(cityBySlug.get(s)).id]);
    }
    for (const s of toInsert) {
      const f = pages.get(s);
      const [res] = await db.query(
        `INSERT INTO master_tb_withoutbrand
           (city_id, category_id, service_type_id, page_title, page_url, page_content, status, meta_title, meta_keywords, meta_description, robots, ${FAQ_COLS.join(", ")})
         VALUES (?, ?, 1, '', '', ?, '1', ?, ?, ?, '', ${FAQ_COLS.map(() => "?").join(", ")})`,
        [cityBySlug.get(s), cat.id, cat.category_content, cat.meta_title, cat.meta_keywords, cat.meta_description, ...N.flatMap((n) => [f[n].q, f[n].a])]
      );
      backup.inserted.push(res.insertId);
    }
    await db.commit();
  } catch (e) {
    await db.rollback();
    die("Rolled back, nothing changed: " + e.message);
  }
  fs.writeFileSync(backupFile, JSON.stringify(backup, null, 1));
  console.log(`Done: ${toUpdate.length} updated, ${toInsert.length} inserted. Undo: node scripts/feed-ro-faqs.mjs --restore "${backupFile}" --commit`);
} finally {
  await db.end();
}
