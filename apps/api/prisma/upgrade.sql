-- One-time data upgrades that `prisma db push` can't do safely by itself.
-- Runs before every `db push`, so each step must be safe to run again.

-- Scores moved from 0-100 (integer) to 1-5 (one decimal). 70 -> 3.8, 85 -> 4.4, 100 -> 5.0.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'Job' AND column_name = 'score' AND data_type = 'integer'
  ) THEN
    ALTER TABLE "Job" ALTER COLUMN "score" TYPE DOUBLE PRECISION
      -- GREATEST and LEAST skip NULLs, so unscored jobs must be kept NULL on purpose.
      USING CASE WHEN "score" IS NULL THEN NULL
        ELSE ROUND((1 + LEAST(GREATEST("score", 0), 100) * 0.04)::numeric, 1)::double precision END;
  END IF;
END $$;
