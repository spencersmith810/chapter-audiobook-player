'use strict';

window.chapterLibrary = (() => {
  const originalId = 'original';
  const catalogKey = 'library:catalog';
  let databasePromise;

  function openDatabase() {
    if (databasePromise) return databasePromise;

    const opening = new Promise((resolve, reject) => {
      const request = indexedDB.open('chapter-audio', 1);
      let blocked = false;
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onblocked = () => {
        blocked = true;
        reject(new Error('Audio storage is blocked.'));
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const database = request.result;
        if (blocked) {
          database.close();
          return;
        }
        database.onversionchange = () => {
          database.close();
          if (databasePromise === opening) databasePromise = undefined;
        };
        resolve(database);
      };
    });
    databasePromise = opening;
    opening.catch(() => {
      if (databasePromise === opening) databasePromise = undefined;
    });
    return opening;
  }

  function audioKey(id) {
    // Keep saved audio from the single-book app at its original key.
    return id === originalId ? 'current' : `library:audio:${id}`;
  }

  async function transact(mode, operation) {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('files', mode);
      let result;
      let failure;
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Audio storage operation was canceled.'));

      function abort(error) {
        failure = error;
        transaction.abort();
      }

      try {
        operation(transaction.objectStore('files'), (value) => { result = value; }, abort);
      } catch (error) {
        abort(error);
      }
    });
  }

  function withCatalog(mode, operation) {
    return transact(mode, (files, setResult, abort) => {
      const request = files.get(catalogKey);
      request.onsuccess = () => {
        // Schedule related writes inside this callback so the transaction stays active.
        try {
          setResult(operation(request.result ?? [], files));
        } catch (error) {
          abort(error);
        }
      };
    });
  }

  function list() {
    return withCatalog('readonly', (entries) => entries);
  }

  function add(entry, audioRecord) {
    return withCatalog('readwrite', (entries, files) => {
      if (entry.id === originalId || entries.some(({ id }) => id === entry.id)) {
        throw new Error('This book is already in the library.');
      }
      if (audioRecord) files.add(audioRecord, audioKey(entry.id));
      files.put([...entries, entry], catalogKey);
      return entry;
    });
  }

  function remove(id) {
    if (id === originalId) return Promise.reject(new Error('The original book is part of Chapter.'));
    return withCatalog('readwrite', (entries, files) => {
      files.delete(audioKey(id));
      files.put(entries.filter((entry) => entry.id !== id), catalogKey);
    });
  }

  function update(id, changes, audioRecord) {
    return withCatalog('readwrite', (entries, files) => {
      const current = entries.find((entry) => entry.id === id);
      if (!current) throw new Error('This book is no longer in the library.');
      const next = { ...current, ...changes, book: { ...current.book, ...changes.book } };
      if (audioRecord) files.put(audioRecord, audioKey(id));
      files.put(entries.map((entry) => entry.id === id ? next : entry), catalogKey);
      return next;
    });
  }

  function readAudio(id) {
    return transact('readonly', (files, setResult) => {
      const request = files.get(audioKey(id));
      request.onsuccess = () => setResult(request.result);
    });
  }

  function writeAudio(id, record) {
    function write(files) {
      if (record) files.put(record, audioKey(id));
      else files.delete(audioKey(id));
    }

    if (id === originalId || id.startsWith('preset:')) return transact('readwrite', write);
    return withCatalog('readwrite', (entries, files) => {
      if (!entries.some((entry) => entry.id === id)) throw new Error('This book is no longer in the library.');
      write(files);
    });
  }

  return { originalId, list, add, remove, update, readAudio, writeAudio };
})();
