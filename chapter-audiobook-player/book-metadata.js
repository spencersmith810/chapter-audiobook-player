'use strict';

window.chapterBookMetadata = (() => {
  const catalogOrigin = 'https://openlibrary.org';
  const coverOrigin = 'https://covers.openlibrary.org';
  const searchFields = [
    'key', 'title', 'author_name', 'first_publish_year', 'cover_i',
    'editions', 'editions.key', 'editions.title', 'editions.isbn',
    'editions.publish_date', 'editions.cover_i', 'editions.format',
  ];
  const resultLimit = 8;
  const cache = new Map();
  const cacheLifetime = 15 * 60 * 1000;
  let nextRequestAt = 0;

  function cleanText(value, limit) {
    return typeof value === 'string' ? value.trim().slice(0, limit) : '';
  }

  function textList(value, limit, length) {
    const items = Array.isArray(value) ? value : [value];
    return [...new Set(items.map((item) => cleanText(item, length)).filter(Boolean))].slice(0, limit);
  }

  function normalizeIsbn(value) {
    const isbn = cleanText(value, 40).replace(/[\s-]+/g, '').toUpperCase();
    if (/^\d{9}[\dX]$/.test(isbn)) {
      const total = [...isbn].reduce((sum, digit, index) => sum + (digit === 'X' ? 10 : Number(digit)) * (10 - index), 0);
      return total % 11 === 0 ? isbn : '';
    }
    if (/^97[89]\d{10}$/.test(isbn)) {
      const total = [...isbn].reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 3 : 1), 0);
      return total % 10 === 0 ? isbn : '';
    }
    return '';
  }

  function editionIsbns(values) {
    const list = Array.isArray(values) ? values : [values];
    return list.map(normalizeIsbn).filter(Boolean);
  }

  function workId(key) {
    return cleanText(key, 40).match(/^(?:\/works\/)?(OL\d+W)$/)?.[1] ?? '';
  }

  function editionId(key) {
    return cleanText(key, 40).match(/^(?:\/books\/)?(OL\d+M)$/)?.[1] ?? '';
  }

  function coverUrl(value) {
    const ids = Array.isArray(value) ? value : [value];
    const id = ids.find((candidate) => Number.isSafeInteger(candidate) && candidate > 0);
    return id ? coverOrigin + '/b/id/' + id + '-M.jpg?default=false' : '';
  }

  function isbnCover(value) {
    const isbn = normalizeIsbn(value);
    return isbn ? coverOrigin + '/b/isbn/' + isbn + '-M.jpg?default=false' : '';
  }

  function lookupError(code, message) {
    return Object.assign(new Error(message), { code });
  }

  function checkAbort(signal) {
    if (signal?.aborted) throw signal.reason ?? new DOMException('The lookup was canceled.', 'AbortError');
  }

  async function getJson(url, signal, isValid, redirect = 'error') {
    const key = url.href;
    for (;;) {
      checkAbort(signal);
      const stored = cache.get(key);
      if (stored?.expires > Date.now()) return stored.value;

      const wait = nextRequestAt - performance.now();
      if (wait <= 0) break;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    // Open Library permits one unidentified metadata request per second.
    nextRequestAt = performance.now() + 1000;
    const controller = new AbortController();
    const abortRequest = () => controller.abort();
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      abortRequest();
    }, 8000);
    signal?.addEventListener('abort', abortRequest, { once: true });
    let response;
    let value;
    try {
      response = await fetch(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect });
      if (response.ok) value = await response.json();
    } catch (error) {
      checkAbort(signal);
      if (timedOut) throw lookupError('timeout', 'Open Library took too long to respond. Try again.');
      if (error instanceof SyntaxError) throw lookupError('invalid-response', 'Open Library returned unreadable book information. Try again.');
      throw lookupError('unavailable', 'Chapter couldn’t reach Open Library. Check your connection and try again.');
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abortRequest);
    }
    checkAbort(signal);
    if (response.status === 429) throw lookupError('rate-limit', 'Open Library is busy. Wait a moment and try again.');
    if (!response.ok) throw lookupError('unavailable', 'Open Library couldn’t complete this lookup. Try again.');
    if (!isValid(value)) throw lookupError('invalid-response', 'Open Library returned unreadable book information. Try again.');

    cache.delete(key);
    if (cache.size >= 60) cache.delete(cache.keys().next().value);
    cache.set(key, { value, expires: Date.now() + cacheLifetime });
    return value;
  }

  function normalizeResult(doc, requestedIsbn) {
    const id = workId(doc?.key);
    if (!id) return null;
    const editions = Array.isArray(doc.editions?.docs) ? doc.editions.docs : [];
    const edition = requestedIsbn
      ? editions.find((entry) => editionId(entry?.key) && editionIsbns(entry.isbn).includes(requestedIsbn))
      : editions.find((entry) => editionId(entry?.key));
    const bookEditionId = editionId(edition?.key);
    const title = cleanText(edition?.title, 200) || cleanText(doc.title, 200);
    if (!title) return null;
    const isbns = editionIsbns(edition?.isbn);
    const year = Number.isInteger(doc.first_publish_year) ? String(doc.first_publish_year) : '';

    return {
      workId: id,
      editionId: bookEditionId,
      editionFormat: textList(edition?.format, 1, 80)[0] ?? '',
      requestedIsbn,
      title,
      workTitle: cleanText(doc.title, 200),
      author: textList(doc.author_name, 8, 200).join(', ').slice(0, 200),
      coverUrl: coverUrl(edition?.cover_i) || coverUrl(doc.cover_i),
      description: '',
      categories: [],
      publicationDate: textList(edition?.publish_date, 1, 80)[0] || year,
      isbn: requestedIsbn ? (edition ? requestedIsbn : '') : isbns.find((candidate) => candidate.length === 13) || isbns[0] || '',
      sourceUrl: catalogOrigin + (bookEditionId ? '/books/' + bookEditionId : '/works/' + id),
    };
  }

  async function search({ title, author, isbn }, { signal } = {}) {
    const titleQuery = cleanText(title, 200);
    const authorQuery = cleanText(author, 200);
    const isbnQuery = normalizeIsbn(isbn);
    if (cleanText(isbn, 40) && !isbnQuery) {
      throw lookupError('invalid-input', 'Enter a valid ISBN-10 or ISBN-13, or clear the ISBN to search by title.');
    }
    if (!titleQuery && !isbnQuery) throw lookupError('invalid-input', 'Enter a book title or ISBN to search.');
    const url = new URL('/search.json', catalogOrigin);
    if (isbnQuery) {
      url.searchParams.set('q', 'isbn:' + isbnQuery);
    } else {
      url.searchParams.set('title', titleQuery);
      if (authorQuery) url.searchParams.set('author', authorQuery);
    }
    url.searchParams.set('fields', searchFields.join(','));
    url.searchParams.set('limit', String(resultLimit));

    const result = await getJson(url, signal, (data) => Array.isArray(data?.docs));
    return result.docs.slice(0, resultLimit).map((doc) => normalizeResult(doc, isbnQuery)).filter(Boolean);
  }

  async function findCover({ title, author, isbn }, { signal } = {}) {
    const compare = new Intl.Collator('en', { sensitivity: 'base', ignorePunctuation: true }).compare;
    const sameWork = (match) => (compare(match.title, title) === 0 || compare(match.workTitle, title) === 0)
      && (!author || compare(match.author, author) === 0);
    const editionIsbn = normalizeIsbn(isbn);
    if (editionIsbn) {
      const editions = await search({ isbn: editionIsbn }, { signal });
      const match = editions.find((entry) => entry.isbn === editionIsbn && entry.coverUrl && sameWork(entry));
      if (match) return match.coverUrl;
    }
    const matches = await search({ title, author }, { signal });
    const exact = matches.filter(sameWork);
    // A title alone can match multiple works. Prefer a placeholder to an ambiguous cover.
    if (!author && exact.length !== 1) return '';
    return exact.find((match) => match.coverUrl)?.coverUrl ?? '';
  }

  async function details(match, { signal } = {}) {
    const id = workId(match?.workId);
    if (!id) throw lookupError('invalid-input', 'Choose a book from the search results.');
    const work = await getJson(new URL('/works/' + id + '.json', catalogOrigin), signal, (data) => workId(data?.key) === id);
    const record = {
      ...match,
      coverUrl: match.coverUrl || coverUrl(work.covers),
      description: cleanText(work.description?.value ?? work.description, 5000),
      categories: textList(work.subjects, 10, 80),
    };
    if (!match.requestedIsbn || match.isbn) return record;

    // A work may match an ISBN even when the search preview omits its matching edition.
    const requestedIsbn = normalizeIsbn(match.requestedIsbn);
    if (!requestedIsbn) return record;
    let edition;
    try {
      edition = await getJson(new URL('/isbn/' + requestedIsbn + '.json', catalogOrigin), signal,
        (data) => Boolean(editionId(data?.key)), 'follow');
      const ids = [...editionIsbns(edition.isbn_13), ...editionIsbns(edition.isbn_10)];
      const matchesWork = Array.isArray(edition.works) && edition.works.some((item) => workId(item?.key) === id);
      if (!ids.includes(requestedIsbn) || !matchesWork) {
        throw lookupError('edition-mismatch', 'Open Library couldn’t verify this ISBN for the selected book.');
      }
    } catch (error) {
      if (signal?.aborted || error?.name === 'AbortError') throw error;
      throw Object.assign(error, { partialMetadata: record });
    }

    const bookEditionId = editionId(edition.key);
    return {
      ...record,
      editionId: bookEditionId,
      editionFormat: cleanText(edition.physical_format, 80),
      title: cleanText(edition.title, 200) || record.title,
      coverUrl: coverUrl(edition.covers) || record.coverUrl,
      publicationDate: cleanText(edition.publish_date, 80) || record.publicationDate,
      isbn: requestedIsbn,
      sourceUrl: catalogOrigin + '/books/' + bookEditionId,
    };
  }

  return { search, details, isbnCover, findCover };
})();
