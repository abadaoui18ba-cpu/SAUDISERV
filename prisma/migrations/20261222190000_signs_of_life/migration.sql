-- When the parts of Khayt that nobody sees last showed that they work (decision 371): the job
-- worker each minute, a backup once it is made, and the last time someone outside asked.
CREATE TABLE "system_beats" (
    "name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "system_beats_pkey" PRIMARY KEY ("name")
);

-- Counted from now on: what hasn't shown itself yet isn't late at once.
INSERT INTO "system_beats" ("name", "at") VALUES ('counting', now());
