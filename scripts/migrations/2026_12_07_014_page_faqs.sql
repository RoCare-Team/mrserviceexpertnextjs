-- =====================================================================
-- FAQs per service page, managed from /admin/page_faqs.
--
-- page_url is the bare path like page_reviews: "delhi/ac", "delhi/samsung/ac".
-- A page with active rows here shows exactly these FAQs (and its FAQPage
-- schema is built from them); a page with none keeps its current FAQs.
-- New table only — nothing old is altered.
-- =====================================================================

CREATE TABLE IF NOT EXISTS page_faqs (
  id          INT(11)      NOT NULL AUTO_INCREMENT,
  page_url    VARCHAR(255) NOT NULL,
  question    VARCHAR(500) NOT NULL,
  answer      TEXT         NOT NULL,
  sort_order  INT(11)      NOT NULL DEFAULT 0,
  status      ENUM('0','1') NOT NULL DEFAULT '1',
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_page_faqs_page (page_url, status, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
