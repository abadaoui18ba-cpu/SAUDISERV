-- A page's time on screen and how far it was scrolled are unknown until its browser first reports them
-- (src/server/tracking.ts). A page whose report never came, because the browser closed before it could
-- send it, keeps none, rather than a time of 0 that the leads screens would count as a real one.

-- AlterTable
ALTER TABLE "page_views" ALTER COLUMN "seconds" DROP NOT NULL,
ALTER COLUMN "seconds" DROP DEFAULT,
ALTER COLUMN "scrolled" DROP NOT NULL,
ALTER COLUMN "scrolled" DROP DEFAULT;
