-- Separate from the Lyric Lab shelf. Only a Cloudflare operator can read it.
CREATE TABLE IF NOT EXISTS arcb_requests (
  id TEXT PRIMARY KEY NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  kind TEXT NOT NULL CHECK (kind IN ('retake', 'lyric')),
  song_id TEXT NOT NULL CHECK (song_id IN
    ('under-the-moon', 'human-fly', 'sister', 'hey', 'i-got-a-feeling')),
  part TEXT,
  place TEXT,
  line_no INTEGER,
  at_ms INTEGER,
  body TEXT NOT NULL CHECK (length(body) <= 240),
  CHECK (
    (kind = 'retake' AND part IS NOT NULL AND part IN ('voice', 'guitar', 'bass', 'drums')
      AND place IS NOT NULL AND length(place) BETWEEN 1 AND 40
      AND line_no IS NULL AND at_ms IS NULL AND length(body) <= 120)
    OR
    (kind = 'lyric' AND part IS NULL AND place IS NULL
      AND line_no IS NOT NULL AND line_no BETWEEN 1 AND 58
      AND at_ms IS NOT NULL AND at_ms >= 0 AND length(trim(body)) > 0)
  )
);

CREATE INDEX IF NOT EXISTS idx_arcb_requests_created
  ON arcb_requests(created_at DESC);
