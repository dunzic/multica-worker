-- This migration repairs schemas that applied an earlier 585 revision; it
-- cannot tell whether the column and guards were created by 585 here or by this
-- compatibility migration. Dropping them would break fresh databases restored
-- from a schema that 585 owns, so the repair is intentionally one-way.
SELECT 1;
