-- Rollback for 2026_12_07_014_page_faqs.sql (deletes all admin FAQs; pages fall back to their default FAQs).
DROP TABLE IF EXISTS page_faqs;
