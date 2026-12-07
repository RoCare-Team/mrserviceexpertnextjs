// Admin-managed FAQs (table page_faqs, migration 014). Used for the home page
// (page_url "home", /admin/page_faqs); service pages keep the FAQs from their content.

import db from "@/lib/db";
import { normalizePageUrl } from "@/lib/pageReviews";

export { normalizePageUrl };

/** Active admin FAQs for one page as [{ q, a }]. [] if none or before migration 014. */
export async function getPageFaqs(path) {
  const url = normalizePageUrl(path);
  if (!url) return [];
  try {
    const [rows] = await db.query(
      `SELECT question, answer FROM page_faqs
        WHERE page_url = ? AND status = '1'
        ORDER BY sort_order ASC, id ASC
        LIMIT 50`,
      [url]
    );
    return rows.map((r) => ({ q: r.question, a: r.answer }));
  } catch (err) {
    if (err?.code === "ER_NO_SUCH_TABLE") return [];
    console.error("[page-faqs]", err?.message);
    return [];
  }
}
