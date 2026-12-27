-- Khayt's guide (decision 509): the id of its film on YouTube, whose address Khayt's admin types in
-- the console. Empty until then, and nothing of the guide shows.
ALTER TABLE "subscription_settings" ADD COLUMN "guide_video" TEXT;

ALTER TABLE "subscription_settings" ADD CONSTRAINT "subscription_settings_guide_video_check" CHECK ("guide_video" IS NULL OR "guide_video" ~ '^[A-Za-z0-9_-]{11}$');
