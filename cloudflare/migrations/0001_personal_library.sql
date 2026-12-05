CREATE TABLE accounts (
  id TEXT PRIMARY KEY NOT NULL,
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  UNIQUE (issuer, subject)
);

CREATE TABLE library_books (
  account_id TEXT NOT NULL REFERENCES accounts(id),
  id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  goodreads_id TEXT,
  record TEXT NOT NULL CHECK (json_valid(record)),
  revision INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (account_id, id),
  UNIQUE (account_id, goodreads_id)
);

CREATE INDEX library_books_fingerprint ON library_books(account_id, fingerprint);
