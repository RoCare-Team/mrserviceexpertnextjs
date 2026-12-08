-- =====================================================================
-- A 6th FAQ slot on city + category pages (master_tb_withoutbrand).
--
-- Fed for the RO Water Purifier city pages from the FAQ sheet
-- (scripts/feed-ro-faqs.mjs). A page whose faqquestion6 + faqanswer6 are
-- filled shows only its own six FAQs (and its FAQPage schema is built from
-- them); every other page keeps its current FAQs. Two new NULL columns
-- only - nothing existing is changed.
-- =====================================================================

ALTER TABLE master_tb_withoutbrand
  ADD COLUMN IF NOT EXISTS faqquestion6 LONGTEXT NULL AFTER faqanswer5,
  ADD COLUMN IF NOT EXISTS faqanswer6   LONGTEXT NULL AFTER faqquestion6;
