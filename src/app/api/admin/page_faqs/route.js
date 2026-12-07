// api/admin/page_faqs — FAQs per service page URL.
//
//   GET                -> pages that have admin FAQs (with counts)
//   GET ?url=delhi/ac  -> that page's admin FAQs + the FAQs it shows today
//   PUT { url, items: [{ q, a }] } -> replace the page's FAQs (order = array order)
//   DELETE ?url=       -> remove them (the page goes back to its default FAQs)

import { NextResponse } from "next/server";
import db from "@/lib/db";
import { getSession } from "@/lib/session";
import { normalizePageUrl } from "@/lib/pageReviews";
import { getCityCategoryPageData } from "@/lib/cityCategoryPageData";
import { getBrandPageData } from "@/lib/brandPageData";
import { faqItemsFor } from "@/app/components/pages/Services/serviceSchemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bad = (message, status = 400, extra = {}) => NextResponse.json({ success: false, message, ...extra }, { status });

async function guard(request) {
  const session = await getSession(request);
  return session ? null : bad("Not authenticated.", 401);
}

const dbError = (error) =>
  error?.code === "ER_NO_SUCH_TABLE"
    ? bad("FAQs table is missing. Run: node scripts/run-migrations.mjs --commit", 503)
    : bad(error.message, 500);

/** "delhi/ac" | "delhi/samsung/ac" → normalised url, or null with a message. */
function serviceUrl(raw) {
  const url = normalizePageUrl(raw);
  const parts = url ? url.split("/").length : 0;
  if (parts < 2 || parts > 3) return { error: "Use a service page URL: /city/category (e.g. /delhi/ac) or /city/brand/category (e.g. /delhi/samsung/ac)." };
  return { url };
}

/** The FAQs the page renders today without admin FAQs, or null if the page doesn't exist. */
async function currentFaqs(url) {
  const parts = url.split("/");
  try {
    if (parts.length === 2) {
      const [city, cat] = parts;
      const data = await getCityCategoryPageData(city, cat);
      if (!data || (data.is_locality && !data.page_id)) return null;
      return faqItemsFor({ content: data.content, city: data.city_name || city, cat });
    }
    const [city, brand, cat] = parts;
    const data = await getBrandPageData(city, brand, cat);
    if (!data) return null;
    return faqItemsFor({ content: data.content, city: data.cityname || data.city_name || city, cat });
  } catch (err) {
    console.error("[page-faqs] current:", err?.message);
    return null;
  }
}

export async function GET(request) {
  const denied = await guard(request);
  if (denied) return denied;
  try {
    const raw = new URL(request.url).searchParams.get("url");
    if (!raw) {
      const [pages] = await db.query(
        `SELECT page_url, COUNT(*) AS total, MAX(updated_at) AS updated_at
           FROM page_faqs GROUP BY page_url ORDER BY MAX(updated_at) DESC LIMIT 1000`
      );
      return NextResponse.json({ success: true, pages });
    }
    const { url, error } = serviceUrl(raw);
    if (error) return bad(error, 422, { errors: { url: error } });
    let faqs = [];
    let tableMissing = false;
    try {
      [faqs] = await db.query(
        `SELECT id, question, answer, sort_order, status FROM page_faqs WHERE page_url = ? ORDER BY sort_order ASC, id ASC`,
        [url]
      );
    } catch (err) {
      if (err?.code !== "ER_NO_SUCH_TABLE") throw err;
      tableMissing = true; // still show what the page has today; saving says to run the migration
    }
    const current = await currentFaqs(url);
    return NextResponse.json({ success: true, url, faqs, tableMissing, exists: current !== null, current: current || [] });
  } catch (error) {
    return dbError(error);
  }
}

export async function PUT(request) {
  const denied = await guard(request);
  if (denied) return denied;
  let conn;
  try {
    const body = await request.json();
    const { url, error } = serviceUrl(body.url);
    if (error) return bad(error, 422, { errors: { url: error } });

    const items = (Array.isArray(body.items) ? body.items : [])
      .map((f) => ({ q: String(f?.q || "").trim().slice(0, 500), a: String(f?.a || "").trim().slice(0, 5000) }))
      .filter((f) => f.q || f.a);
    if (!items.length) return bad("Add at least one question, or use “Remove all” to go back to the default FAQs.", 422);
    if (items.length > 50) return bad("At most 50 FAQs per page.", 422);
    const incomplete = items.findIndex((f) => !f.q || !f.a);
    if (incomplete !== -1) return bad(`FAQ #${incomplete + 1} needs both a question and an answer.`, 422);

    conn = await db.getConnection();
    await conn.beginTransaction();
    await conn.query("DELETE FROM page_faqs WHERE page_url = ?", [url]);
    for (let i = 0; i < items.length; i++) {
      await conn.query("INSERT INTO page_faqs (page_url, question, answer, sort_order, status) VALUES (?, ?, ?, ?, '1')", [url, items[i].q, items[i].a, i + 1]);
    }
    await conn.commit();
    return NextResponse.json({ success: true, message: `${items.length} FAQ(s) saved for /${url}.` });
  } catch (error) {
    if (conn) await conn.rollback().catch(() => {});
    return dbError(error);
  } finally {
    if (conn) conn.release();
  }
}

export async function DELETE(request) {
  const denied = await guard(request);
  if (denied) return denied;
  try {
    const { url, error } = serviceUrl(new URL(request.url).searchParams.get("url"));
    if (error) return bad(error, 422);
    const [res] = await db.query("DELETE FROM page_faqs WHERE page_url = ?", [url]);
    return NextResponse.json({ success: true, message: res.affectedRows ? `Removed — /${url} shows its default FAQs again.` : "Nothing to remove." });
  } catch (error) {
    return dbError(error);
  }
}
