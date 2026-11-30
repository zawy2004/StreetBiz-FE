-- Applied after StreetBiz-BE's db/StreetBiz_SQL_Server.sql and db/StreetBiz_Demo_Seed.sql, on the
-- throwaway E2E database only (never the shared StreetBizDB or production).
--
-- Storefront 1 ("Bánh mì & Xôi Cô Lan", vendor 0905000101) opens 05:00-11:00 in the seed, so the
-- order journey would pass in the morning and fail in the afternoon. Without published hours a
-- storefront is governed by its open switch alone (StorefrontHours.IsOpen), which the seed has ON.
SET NOCOUNT ON;
DELETE FROM StorefrontBusinessHours WHERE storefront_id = 1;
