CREATE TABLE IF NOT EXISTS daily_usage (
  day TEXT NOT NULL,
  event TEXT NOT NULL CHECK (event IN ('open', 'first_movement', 'return')),
  total INTEGER NOT NULL,
  PRIMARY KEY (day, event)
);
