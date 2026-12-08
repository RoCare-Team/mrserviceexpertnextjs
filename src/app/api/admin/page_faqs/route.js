// api/admin/page_faqs — the home page FAQs (table page_faqs, page_url 'home').
// Service pages keep the FAQs from their own content.
//
//   GET                         -> saved FAQs + the defaults the home page shows without them
//   PUT { items: [{ q, a }] }   -> replace them (order = array order)
//   DELETE                      -> remove them (home goes back to the default FAQs)

import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import db from "@/lib/db";
import { getSession } from "@/lib/session";
import { HOME_FAQS } from "@/lib/homeFaqs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const URL_KEY = "home";

const bad = (message, status = 400) => NextResponse.json({ success: false, message }, { status });

async function guard(request) {
  const session = await getSession(request);
  return session ? null : bad("Not authenticated.", 401);
}

const dbError = (error) =>
  error?.code === "ER_NO_SUCH_TABLE"
    ? bad("FAQs table is missing. Run: node scripts/run-migrations.mjs --commit", 503)
    : bad(error.message, 500);

const refreshHome = () => {
  try {
    revalidatePath("/");
  } catch {}
};

export async function GET(request) {
  const denied = await guard(request);
  if (denied) return denied;
  let faqs = [];
  let tableMissing = false;
  try {
    [faqs] = await db.query(
      `SELECT id, question, answer, sort_order, status FROM page_faqs WHERE page_url = ? ORDER BY sort_order ASC, id ASC`,
      [URL_KEY]
    );
  } catch (err) {
    if (err?.code !== "ER_NO_SUCH_TABLE") return dbError(err);
    tableMissing = true; // still show the defaults; saving says to run the migration
  }
  return NextResponse.json({ success: true, faqs, tableMissing, current: HOME_FAQS.map(([q, a]) => ({ q, a })) });
}

export async function PUT(request) {
  const denied = await guard(request);
  if (denied) return denied;
  let conn;
  try {
    const body = await request.json();
    const items = (Array.isArray(body.items) ? body.items : [])
      .map((f) => ({ q: String(f?.q || "").trim().slice(0, 500), a: String(f?.a || "").trim().slice(0, 5000) }))
      .filter((f) => f.q || f.a);
    if (!items.length) return bad("Add at least one question, or use “Remove all” to go back to the default FAQs.", 422);
    if (items.length > 50) return bad("At most 50 FAQs.", 422);
    const incomplete = items.findIndex((f) => !f.q || !f.a);
    if (incomplete !== -1) return bad(`FAQ #${incomplete + 1} needs both a question and an answer.`, 422);

    conn = await db.getConnection();
    await conn.beginTransaction();
    await conn.query("DELETE FROM page_faqs WHERE page_url = ?", [URL_KEY]);
    for (let i = 0; i < items.length; i++) {
      await conn.query("INSERT INTO page_faqs (page_url, question, answer, sort_order, status) VALUES (?, ?, ?, ?, '1')", [URL_KEY, items[i].q, items[i].a, i + 1]);
    }
    await conn.commit();
    refreshHome();
    return NextResponse.json({ success: true, message: `${items.length} FAQ(s) saved for the home page.` });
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
    const [res] = await db.query("DELETE FROM page_faqs WHERE page_url = ?", [URL_KEY]);
    refreshHome();
    return NextResponse.json({ success: true, message: res.affectedRows ? "Removed — the home page shows its default FAQs again." : "Nothing to remove." });
  } catch (error) {
    return dbError(error);
  }
}
