const libraryPath = '/api/library';
const formats = ['physical', 'ebook', 'audiobook'];
const statuses = ['want-to-read', 'currently-reading', 'completed'];
const bookIdPattern = /^(?!original$)[a-z0-9][a-z0-9-]{0,79}$/i;
const maxBody = 1_000_000;

export const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

function json(data, status = 200) {
  return Response.json(data, { status, headers: privateHeaders });
}

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function text(value, max) {
  if (value == null) return '';
  if (typeof value !== 'string' || value.length > max) fail(400, 'A book field is invalid or too long.');
  return value.trim();
}

async function readJson(request) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') {
    fail(415, 'Send the library data as JSON.');
  }
  if (!request.body) fail(400, 'Library data is missing.');
  if (Number(request.headers.get('Content-Length')) > maxBody) fail(413, 'The import file is too large.');
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let length = 0;
  let body = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBody) {
        await reader.cancel();
        fail(413, 'The import file is too large.');
      }
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return JSON.parse(body + decoder.decode());
  } catch {
    fail(400, 'Chapter couldn’t read this JSON file.');
  }
}

function normalizeBook(input, id) {
  const details = input?.book ?? input;
  const title = text(details?.title, 200);
  const author = text(details?.author, 200);
  if (!title || !bookIdPattern.test(id)) fail(400, 'Each book must have a title and a valid ID.');
  const format = input.format ?? null;
  if (format !== null && !formats.includes(format)) fail(400, 'A book has an invalid format.');
  const readingStatus = input.readingStatus ?? null;
  if (readingStatus !== null && !statuses.includes(readingStatus)) fail(400, 'A book has an invalid reading status.');

  const book = { title, author };
  if (details.duration !== undefined || details.chapters !== undefined) {
    const { duration, chapters } = details;
    if (!Number.isSafeInteger(duration) || duration <= 0 || !Array.isArray(chapters)
      || !chapters.length || chapters.length > 1000) fail(400, 'The audiobook needs a valid duration and chapters.');
    book.duration = duration;
    book.chapters = chapters.map((chapter, index) => {
      const name = text(chapter?.name, 300);
      const at = chapter?.at;
      if (!name || !Number.isSafeInteger(at) || at < 0 || at >= duration
        || (index && at <= chapters[index - 1].at)) fail(400, 'Chapter timestamps must be in playback order.');
      return { at, name };
    });
  }

  const goodreadsBookId = text(input.goodreadsBookId, 20);
  if (goodreadsBookId && !/^\d{1,20}$/.test(goodreadsBookId)) fail(400, 'A Goodreads book ID is invalid.');
  const coverUrl = text(input.coverUrl, 500);
  const sourceUrl = text(input.sourceUrl, 500);
  const categories = input.categories ?? [];
  if (!Array.isArray(categories) || categories.length > 100) fail(400, 'A book has invalid categories.');
  const { rating } = input;
  if (rating !== undefined && rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
    fail(400, 'Choose a rating from 1 to 5 stars, or leave it blank.');
  }
  const covers = /^https:\/\/covers\.openlibrary\.org\/b\/id\/\d+-[SML]\.jpg(?:\?default=false)?$/;
  const sources = /^https:\/\/(?:openlibrary\.org\/(?:works\/OL\d+W|books\/OL\d+M)|www\.goodreads\.com\/book\/show\/\d+(?:[.-][^?#\s]*)?)$/;
  return {
    id, book, format, readingStatus, goodreadsBookId,
    coverUrl: covers.test(coverUrl) ? coverUrl : '',
    sourceUrl: sources.test(sourceUrl) ? sourceUrl : '',
    description: text(input.description, 5000),
    publicationDate: text(input.publicationDate, 80),
    isbn: text(input.isbn, 32),
    categories: categories.map((name) => text(name, 300)).filter(Boolean),
    ...(rating === undefined ? {} : { rating }),
    ...(input.review === undefined ? {} : { review: text(input.review, 5000) }),
  };
}

function fingerprint({ book }) {
  return [book.title, book.author].map((value) => value.normalize('NFKC').toLowerCase()
    .replace(/’/g, "'").replace(/\s+/g, ' ')).join('\u001f');
}

async function getAccount(db, { iss, sub }) {
  const find = db.prepare('SELECT id FROM accounts WHERE issuer = ? AND subject = ?').bind(iss, sub);
  let account = await find.first();
  if (account) return account.id;
  await db.prepare('INSERT INTO accounts (id, issuer, subject) VALUES (?, ?, ?) ON CONFLICT (issuer, subject) DO NOTHING')
    .bind(crypto.randomUUID(), iss, sub).run();
  account = await find.first();
  return account.id;
}

async function importBooks(db, accountId, payload) {
  if (!Array.isArray(payload?.books) || !payload.books.length || payload.books.length > 200) {
    fail(400, 'Choose a Chapter import file with 1 to 200 books.');
  }
  const unique = new Map();
  for (const input of payload.books) {
    const entry = normalizeBook(input, input?.id ?? crypto.randomUUID());
    const key = fingerprint(entry);
    if (!unique.has(key)) unique.set(key, [entry.id, key, entry.goodreadsBookId || null, JSON.stringify(entry)]);
  }
  const result = await db.prepare(`
    WITH incoming AS (SELECT json_extract(value,'$[0]') AS id, json_extract(value,'$[1]') AS fingerprint,
      json_extract(value,'$[2]') AS goodreads_id, json_extract(value,'$[3]') AS record FROM json_each(?1))
    INSERT INTO library_books (account_id, id, fingerprint, goodreads_id, record)
    SELECT ?2, id, fingerprint, goodreads_id, record FROM incoming
    WHERE NOT EXISTS (SELECT 1 FROM library_books WHERE account_id = ?2 AND fingerprint = incoming.fingerprint)
    ON CONFLICT DO NOTHING
  `).bind(JSON.stringify([...unique.values()]), accountId).run();
  return json({ added: result.meta.changes, skipped: payload.books.length - result.meta.changes });
}

export async function accountLibrary(request, db, identity) {
  if (!db) return json({ error: 'Account libraries haven’t been configured.' }, 503);
  const { pathname, origin } = new URL(request.url);
  const method = request.method;
  const expected = request.headers.get('X-Chapter-Account');
  try {
    if (method !== 'GET' && (request.headers.get('Origin') !== origin || !expected)) {
      return json({ error: 'Open your Chapter library before changing books.' }, 403);
    }
    const id = pathname.slice(libraryPath.length + 1);
    const accountId = await getAccount(db, identity);
    if (expected && expected !== accountId) return json({ error: 'Your signed-in account changed. Reopen Chapter.' }, 403);

    if (pathname === `${libraryPath}/session` && method === 'GET') return json({ accountId });

    if (pathname === libraryPath && method === 'GET') {
      const { results } = await db.prepare('SELECT record FROM library_books WHERE account_id = ? ORDER BY rowid')
        .bind(accountId).all();
      return json({ accountId, email: identity.email, books: results.map(({ record }) => JSON.parse(record)) });
    }
    if (pathname === `${libraryPath}/import` && method === 'POST') {
      return await importBooks(db, accountId, await readJson(request));
    }
    if (!bookIdPattern.test(id) || pathname !== `${libraryPath}/${id}`) return json({ error: 'Unknown library action.' }, 404);

    const select = db.prepare('SELECT record, revision FROM library_books WHERE account_id = ? AND id = ?').bind(accountId, id);
    if (method === 'PUT') {
      const entry = normalizeBook(await readJson(request), id);
      const saved = await db.prepare(`INSERT INTO library_books (account_id, id, fingerprint, goodreads_id, record)
        VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`).bind(accountId, id, fingerprint(entry),
        entry.goodreadsBookId || null, JSON.stringify(entry)).run();
      if (saved.meta.changes) return json(entry, 201);
      const existing = await select.first();
      if (existing?.record === JSON.stringify(entry)) return json(entry);
      return json({ error: 'This book is already in your library.' }, 409);
    }
    if (method === 'DELETE') {
      await db.prepare('DELETE FROM library_books WHERE account_id = ? AND id = ?').bind(accountId, id).run();
      return json({ removed: true });
    }
    if (method !== 'PATCH') return json({ error: 'Unsupported library action.' }, 405);

    const row = await select.first();
    if (!row) return json({ error: 'This book is no longer in your library.' }, 404);
    const old = JSON.parse(row.record);
    const changes = await readJson(request);
    const entry = normalizeBook({ ...old, ...changes, goodreadsBookId: old.goodreadsBookId,
      book: { ...old.book, ...changes?.book } }, id);
    const updated = await db.prepare(`UPDATE library_books SET fingerprint = ?, record = ?, revision = revision + 1
      WHERE account_id = ? AND id = ? AND revision = ?`)
      .bind(fingerprint(entry), JSON.stringify(entry), accountId, id, row.revision).run();
    return updated.meta.changes ? json(entry) : json({ error: 'This book changed on another device. Reload and try again.' }, 409);
  } catch (error) {
    if (error.status) return json({ error: error.message }, error.status);
    console.error('Chapter account library failed', { name: error.name });
    return json({ error: 'Your account library is temporarily unavailable.' }, 503);
  }
}
