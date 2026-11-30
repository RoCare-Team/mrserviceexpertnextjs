import db from "@/lib/db";
import { ok, handle, requireAdmin, readJson, toInt, HttpError } from "@/lib/partners/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Admin → Catalogue → Localities.
 *
 * Localities stay where the rest of the site already reads them: a city_tb row
 * (so /{locality}/{cat} pages, partner coverage and leads keep working) mapped
 * under its city in city_parent_map with kind = 'locality' — exactly what
 * scripts/import-localities.mjs writes. No new table, and no pages are created
 * here: pages still appear only when a partner picks the locality.
 *
 * GET    ?search=gur        → main cities matching (with locality counts)
 * GET    ?parentId=316      → localities of that city with usage counts
 * POST   { parent_city_id, names }            → add one or many (one per line)
 * PUT    { id, city_name, city_url, status }  → edit (URL/status only when safe)
 * DELETE ?id=               → delete (only an unused 'locality' row)
 */

const slugify = (s) =>
  String(s)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

// Everything that points at a locality's city_tb id. Pages are the first two.
const PAGE_REFS = [
  ["page_master_tb", "city_id"],
  ["master_tb_withoutbrand", "city_id"],
];
const OTHER_REFS = [
  ["partner_service_areas", "locality_id"],
  ["partner_service_areas", "city_id"],
  ["partner_location_requests", "mapped_locality_id"],
  ["partner_leads", "page_city_id"],
  ["partner_leads", "open_city_id"],
  ["partners", "address_city_id"],
];

const colCache = new Map();
async function hasCol(table, col) {
  const k = `${table}.${col}`;
  if (!colCache.has(k)) {
    const [r] = await db.query(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, [col]).catch(() => [[]]);
    colCache.set(k, r.length > 0);
  }
  return colCache.get(k);
}

const countIn = async (table, col, id) =>
  (await hasCol(table, col)) ? Number((await db.query(`SELECT COUNT(*) AS n FROM \`${table}\` WHERE \`${col}\` = ?`, [id]))[0][0].n) : 0;

/** { pages, partners, used } for one city_tb id. */
async function usage(id) {
  let pages = 0;
  let other = 0;
  for (const [t, c] of PAGE_REFS) pages += await countIn(t, c, id);
  for (const [t, c] of OTHER_REFS) other += await countIn(t, c, id);
  const partners = (await hasCol("partner_service_areas", "locality_id"))
    ? Number((await db.query("SELECT COUNT(DISTINCT partner_id) AS n FROM partner_service_areas WHERE locality_id = ?", [id]))[0][0].n)
    : 0;
  return { pages, partners, used: pages + other > 0 };
}

async function hubOf(parentId) {
  if (!parentId) throw new HttpError(422, "validation_error", "Choose a city.");
  const [[hub]] = await db.query("SELECT id, city_name, city_url, state FROM city_tb WHERE id = ?", [parentId]);
  if (!hub) throw new HttpError(404, "not_found", "City not found.");
  const [[isChild]] = await db.query("SELECT 1 AS x FROM city_parent_map WHERE city_id = ?", [parentId]);
  if (isChild) throw new HttpError(409, "conflict", "That is itself a locality. Choose a main city.");
  return hub;
}

async function localityRow(id) {
  if (!id) throw new HttpError(422, "validation_error", "Missing id.");
  const [[row]] = await db.query(
    `SELECT c.id, c.city_name, c.city_url, c.status, m.kind, m.parent_city_id
       FROM city_parent_map m JOIN city_tb c ON c.id = m.city_id
      WHERE m.city_id = ?`,
    [id]
  );
  if (!row) throw new HttpError(404, "not_found", "Locality not found.");
  return row;
}

export const GET = handle(async (req) => {
  await requireAdmin(req);
  const sp = new URL(req.url).searchParams;

  const parentId = toInt(sp.get("parentId"));
  if (parentId) {
    const hub = await hubOf(parentId);
    const [rows] = await db.query(
      `SELECT c.id, c.city_name, c.city_url, c.status, m.kind
         FROM city_parent_map m JOIN city_tb c ON c.id = m.city_id
        WHERE m.parent_city_id = ? ORDER BY c.city_name`,
      [parentId]
    );
    const list = [];
    for (const r of rows) list.push({ ...r, ...(await usage(r.id)) });
    return ok({ city: hub, localities: list });
  }

  const search = String(sp.get("search") || "").trim().slice(0, 60);
  if (search.length < 2) return ok([]);
  const [rows] = await db.query(
    `SELECT c.id, c.city_name, c.city_url, c.state,
            (SELECT COUNT(*) FROM city_parent_map x WHERE x.parent_city_id = c.id) AS locality_count
       FROM city_tb c
      WHERE c.city_name LIKE ? AND c.status = '1' AND c.city_url <> ''
        AND NOT EXISTS (SELECT 1 FROM city_parent_map m WHERE m.city_id = c.id)
      ORDER BY locality_count DESC, c.city_name LIMIT 30`,
    [`${search.replace(/[%_\\]/g, "\\$&")}%`]
  );
  return ok(rows);
});

export const POST = handle(async (req) => {
  await requireAdmin(req);
  const body = await readJson(req);
  const hub = await hubOf(toInt(body.parent_city_id));
  const names = [
    ...new Set(
      String(body.names || "")
        .split(/\r?\n|,/)
        .map((s) => s.trim().replace(/\s+/g, " "))
        .filter(Boolean)
    ),
  ].slice(0, 300);
  if (!names.length) throw new HttpError(422, "validation_error", "Enter at least one locality name.");

  const added = [];
  const skipped = [];
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    for (const name of names) {
      const base = slugify(name);
      if (!base || name.length > 100) {
        skipped.push(`${name} (invalid name)`);
        continue;
      }
      const slug = `${base}-${String(hub.city_url).toLowerCase()}`;
      const [[clash]] = await conn.query("SELECT id FROM city_tb WHERE LOWER(city_url) = ? LIMIT 1", [slug]);
      if (clash) {
        skipped.push(`${name} (/${slug} already exists)`);
        continue;
      }
      const [res] = await conn.query(
        "INSERT INTO city_tb (city_name, city_url, city_content, state, status) VALUES (?, ?, '', ?, '1')",
        [name, slug, hub.state]
      );
      await conn.query("INSERT INTO city_parent_map (city_id, parent_city_id, kind) VALUES (?, ?, 'locality')", [res.insertId, hub.id]);
      added.push({ id: res.insertId, name, slug });
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  return ok({ added, skipped });
});

export const PUT = handle(async (req) => {
  await requireAdmin(req);
  const body = await readJson(req);
  const row = await localityRow(toInt(body.id));
  const use = await usage(row.id);

  const name = String(body.city_name ?? row.city_name).trim().replace(/\s+/g, " ");
  if (!name || name.length > 100) throw new HttpError(422, "validation_error", "Enter a valid name.", { city_name: "Required." });

  let slug = String(row.city_url);
  const wanted = String(body.city_url ?? row.city_url).trim().toLowerCase();
  if (wanted !== slug.toLowerCase()) {
    if (use.pages) throw new HttpError(409, "conflict", "This locality already has live pages, so its URL cannot change (the pages would break). You can still rename it.");
    slug = slugify(wanted);
    if (!slug) throw new HttpError(422, "validation_error", "Enter a valid URL slug.", { city_url: "Invalid." });
    const [[clash]] = await db.query("SELECT id FROM city_tb WHERE LOWER(city_url) = ? AND id <> ? LIMIT 1", [slug, row.id]);
    if (clash) throw new HttpError(409, "conflict", `/${slug} is already used by another city or locality.`, { city_url: "Taken." });
  }

  const status = body.status === undefined ? String(row.status) : String(body.status) === "0" ? "0" : "1";
  if (status === "0" && String(row.status) !== "0" && use.used) {
    throw new HttpError(409, "conflict", "Partners, leads or pages use this locality, so it cannot be hidden.");
  }

  await db.query("UPDATE city_tb SET city_name = ?, city_url = ?, status = ? WHERE id = ?", [name, slug, status, row.id]);
  return ok({ id: row.id, city_name: name, city_url: slug, status });
});

export const DELETE = handle(async (req) => {
  await requireAdmin(req);
  const row = await localityRow(toInt(new URL(req.url).searchParams.get("id")));
  if (row.kind !== "locality") {
    throw new HttpError(409, "conflict", "This is an older city page placed under a city, not a locality. Remove it from Partners → Partner Localities instead.");
  }
  if ((await usage(row.id)).used) throw new HttpError(409, "conflict", "Partners, leads or pages use this locality, so it cannot be deleted.");
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query("DELETE FROM city_parent_map WHERE city_id = ?", [row.id]);
    await conn.query("DELETE FROM city_tb WHERE id = ?", [row.id]);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  return ok(null);
});
