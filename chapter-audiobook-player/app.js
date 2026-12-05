'use strict';

const byId = (id) => document.getElementById(id);
const audio = byId('audio');
const libraryStore = window.chapterLibrary;
const originalId = libraryStore.originalId;
const coverImage = document.querySelector('[data-preset-art]');
const presetCover = coverImage.getAttribute('src');
const coverUrls = new Map();
const activeBookKey = 'chapter-active-book-v1';
const speed = byId('speed');
const sleep = byId('sleep');
const scrubber = byId('seek');
const fileInput = byId('file');
const chapterList = byId('chapterList');
const phoneLayout = matchMedia('(max-width: 770px), (max-width: 1000px) and (pointer: coarse)');
const phoneNavButtons = [...byId('phoneNav').querySelectorAll('[data-phone-target]')];
const phoneViewHeadings = {
  library: byId('libraryHeading'),
  listen: byId('title'),
  chapters: byId('chaptersHeading'),
  settings: byId('settings').querySelector('summary'),
};
const storageKey = 'chapter-player-v1';
const presetPosition = 10204;
const initialNotice = byId('notice').textContent.trim();
const initialSourceName = byId('sourceName').textContent.trim();
const importButtons = ['import', 'importTop'].map((id) => {
  const button = byId(id);
  const label = button.querySelector('[data-import-label]');
  return { button, label, initialLabel: label?.textContent.trim() || 'Import audio' };
});
const preset = {
  title: 'Common Goal',
  author: 'Rachel Reid',
  duration: 36957,
  chapters: parseChapters(`0:16 Chapter 1
11:24 Chapter 2
37:04 Chapter 3
51:47 Chapter 4
1:28:00 Chapter 5
1:45:48 Chapter 6
2:03:07 Chapter 7
2:29:12 Chapter 8
2:50:04 Chapter 9
3:10:32 Chapter 10
3:52:55 Chapter 11
4:20:41 Chapter 12
4:41:17 Chapter 13
5:33:08 Chapter 14
6:22:42 Chapter 15
6:49:58 Chapter 16
7:00:56 Chapter 17
7:41:47 Chapter 18
7:54:35 Chapter 19
8:06:01 Chapter 20
8:34:41 Chapter 21
8:56:07 Chapter 22
9:13:27 Chapter 23
9:42:59 Epilogue`),
};

const originalEntry = { id: originalId, book: preset, cover: null };
let addedBooks = [];
let hostedBooks = [];
let presetBooks = [];
let activeEntry = originalEntry;
let libraryReady = false;
let openingBook = false;
let addingBook = false;
let removingBook = false;
let book, position, bookmark, fileKey;
let activeIndex = -2;
let chapterRows = [];
let source = null;
let operation = 0;
let cancelProbe = null;
let removingAudio = false;
let timer = null;
let timerWakeup;
let storageWarning = '';
let lastSaveTime = 0;

loadProgress(originalEntry);

function parseTime(text) {
  if (!/^\d+(?::[0-5]\d){1,2}$/.test(text)) return NaN;
  const result = text.split(':').reduce((total, part) => total * 60 + Number(part), 0);
  return Number.isSafeInteger(result) ? result : NaN;
}

function parseChapters(text) {
  const chapters = [];
  text.split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return;
    const match = line.trim().match(/^(\S+)\s+(.+)$/);
    const at = match ? parseTime(match[1]) : NaN;
    if (!Number.isFinite(at)) {
      throw new Error(`Line ${index + 1} needs a timestamp and name, like 1:24 Chapter 1.`);
    }
    if (chapters.length && at <= chapters.at(-1).at) {
      throw new Error(`Line ${index + 1} needs a later timestamp than the previous chapter.`);
    }
    chapters.push({ at, name: match[2] });
  });
  if (!chapters.length) throw new Error('Enter at least one chapter.');
  return chapters;
}

function isValidBook(value) {
  return typeof value?.title === 'string' && value.title.trim() && typeof value.author === 'string'
    && Number.isSafeInteger(value.duration) && value.duration > 0
    && Array.isArray(value.chapters) && value.chapters.length > 0
    && value.chapters.every((chapter, index) => (
      Number.isSafeInteger(chapter?.at) && chapter.at >= 0 && chapter.at < value.duration
      && typeof chapter.name === 'string' && chapter.name.trim()
      && (index === 0 || chapter.at > value.chapters[index - 1].at)
    ));
}

function progressKey(id) {
  return id === originalId ? storageKey : `${storageKey}:${id}`;
}

function readProgress(entry) {
  try {
    return JSON.parse(localStorage.getItem(progressKey(entry.id))) ?? {};
  } catch {
    return {};
  }
}

function loadProgress(entry) {
  const saved = readProgress(entry);
  const placeholder = saved.book?.chapters?.length === 1 && saved.book.chapters[0]?.name === 'Full audiobook';
  book = isValidBook(saved.book) && !(placeholder && entry.book.chapters.length > 1) ? saved.book : entry.book;
  position = Number.isFinite(saved.position) ? Math.max(0, saved.position)
    : entry.id === originalId && sameBook(book, preset) ? presetPosition : 0;
  bookmark = Number.isFinite(saved.bookmark) && saved.bookmark >= 0 ? saved.bookmark : null;
  fileKey = typeof saved.fileKey === 'string' ? saved.fileKey : '';
  speed.value = [...speed.options].find((option) => Number(option.value) === Number(saved.speed))?.value ?? '1';
  audio.playbackRate = Number(speed.value);
}

function saveProgress() {
  try {
    localStorage.setItem(progressKey(activeEntry.id), JSON.stringify({
      book, position, speed: Number(speed.value), fileKey, bookmark,
    }));
  } catch {
    if (!storageWarning) {
      storageWarning = 'This browser could not save your listening position.';
      updateNotice();
    }
  }
  lastSaveTime = Date.now();
}

function formatTime(seconds) {
  const time = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(time / 3600);
  const minutes = Math.floor(time % 3600 / 60);
  const remainder = time % 60;
  const clock = `${minutes}:${String(remainder).padStart(2, '0')}`;
  return hours ? `${hours}:${clock.padStart(5, '0')}` : clock;
}

function formatRemaining(seconds) {
  if (seconds < 60) return `${Math.floor(seconds)}s`;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function duration() {
  return source?.ready ? audio.duration : book.duration;
}

function chapterIndexAt(time) {
  return book.chapters.findLastIndex((chapter) => chapter.at <= time);
}

function chapterEnd(index) {
  return Math.min(duration(), book.chapters[index + 1]?.at ?? duration());
}

function isPresetBook() {
  return sameBook(book, preset) && book.duration === preset.duration
    && book.chapters.length === preset.chapters.length
    && book.chapters.every((chapter, index) => chapter.at === preset.chapters[index].at
      && chapter.name === preset.chapters[index].name);
}

function sameBook(first, second) {
  return first.title.toLowerCase() === second.title.toLowerCase()
    && first.author.toLowerCase() === second.author.toLowerCase();
}

function updateProgress() {
  const total = duration();
  const elapsed = Math.min(position, total);
  const index = chapterIndexAt(elapsed);
  const bookPercent = elapsed / total * 100;

  scrubber.max = total;
  scrubber.value = elapsed;
  scrubber.style.setProperty('--seek-fill', `${bookPercent}%`);
  byId('elapsed').textContent = formatTime(elapsed);
  byId('total').textContent = formatTime(total);
  scrubber.setAttribute('aria-valuetext', `${formatTime(elapsed)} of ${formatTime(total)}`);
  const remaining = (total - elapsed) / Number(speed.value);
  byId('remaining').textContent = `${formatRemaining(remaining)} left`;
  if (document.documentElement.dataset.view === 'library' && source?.ready) {
    const resumeLabel = `Resume at ${formatTime(elapsed)}`;
    const continuePosition = byId('continueBookPosition');
    if (continuePosition.textContent !== resumeLabel) continuePosition.textContent = resumeLabel;
  }
  byId('prev').disabled = elapsed <= 0;
  byId('back').disabled = elapsed <= 0;
  byId('next').disabled = elapsed >= total;
  byId('forward').disabled = elapsed >= total;

  if (index !== activeIndex) updateActiveChapter(index, total);
}

function updateActiveChapter(index, total) {
  const previous = chapterRows[activeIndex];
  previous?.classList.remove('active');
  previous?.removeAttribute('aria-current');
  activeIndex = index;
  const current = chapterRows[index];
  current?.classList.add('active');
  current?.setAttribute('aria-current', 'true');
  byId('currentChapter').textContent = book.chapters[index]?.name ?? 'Opening';
  byId('currentChapterNumber').hidden = index < 0;
  byId('currentChapterNumber').textContent = index < 0
    ? ''
    : `${String(index + 1).padStart(2, '0')} / ${book.chapters.length}`;
  byId('activeChapterJump').hidden = !current || current.disabled;
  const following = book.chapters[index + 1];
  byId('nextChapter').hidden = !following || following.at >= total;
  byId('nextChapter').textContent = following ? `Next · ${following.name}` : '';
  updateMediaMetadata();
}

function span(className, content) {
  const element = document.createElement('span');
  element.className = className;
  element.textContent = content;
  return element;
}

function renderChapters() {
  const items = document.createDocumentFragment();
  const total = duration();
  chapterRows = book.chapters.map((chapter, index) => {
    const item = document.createElement('li');
    item.className = 'chapter-item';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chapter';
    button.disabled = chapter.at >= total;
    const number = span('chapter-number', String(index + 1).padStart(2, '0'));
    number.setAttribute('aria-hidden', 'true');
    const startTime = formatTime(chapter.at);
    const start = span('chapter-time', startTime);
    const length = chapterEnd(index) - chapter.at;
    const lengthLabel = length > 0 ? formatTime(length) : '—';
    const lengthDescription = length > 0 ? `duration ${lengthLabel}` : 'unavailable in this audio file';
    button.setAttribute('aria-label', `${chapter.name}, starts at ${startTime}, ${lengthDescription}`);
    const meta = span('chapter-meta', '');
    meta.append(start, span('chapter-duration', lengthLabel));
    button.append(number, span('chapter-name', chapter.name), meta);
    button.addEventListener('click', () => seek(chapter.at));
    item.append(button);
    items.append(item);
    return button;
  });
  chapterList.replaceChildren(items);
  byId('chapterCount').textContent = `${book.chapters.length} ${book.chapters.length === 1 ? 'section' : 'sections'}`;
  activeIndex = -2;
  updateProgress();
}

function centerCurrentChapter() {
  requestAnimationFrame(() => {
    if (activeIndex < 0) return;
    const contextRow = chapterRows[Math.max(0, activeIndex - 2)];
    chapterList.scrollTop += contextRow.getBoundingClientRect().top - chapterList.getBoundingClientRect().top;
  });
}

function bookArt(entry, details = entry.book) {
  if (entry.coverUrl) return entry.coverUrl;
  if (!entry.cover) return sameBook(details, preset) ? presetCover : '';
  if (!coverUrls.has(entry.id)) coverUrls.set(entry.id, URL.createObjectURL(entry.cover));
  return coverUrls.get(entry.id);
}

function renderBook() {
  const artwork = bookArt(activeEntry, book);
  byId('player').classList.toggle('no-cover', !artwork);
  if (artwork) coverImage.setAttribute('src', artwork);
  else coverImage.removeAttribute('src');
  byId('title').textContent = book.title;
  byId('author').textContent = book.author;
  byId('author').hidden = !book.author;
  document.title = `${book.title} — Chapter`;
  byId('editTitle').value = book.title;
  byId('editAuthor').value = book.author;
  byId('editDuration').value = formatTime(book.duration);
  byId('editChapters').value = book.chapters.map((chapter) => `${formatTime(chapter.at)} ${chapter.name}`).join('\n');
  renderChapters();
  renderBookmark();
  updateNotice();
  updatePresetButton();
}

function updatePresetButton() {
  const button = byId('resume');
  button.hidden = activeEntry.id !== originalId || !isPresetBook() || duration() <= presetPosition;
  byId('resetBook').hidden = activeEntry.id !== originalId;
  byId('removeBook').hidden = activeEntry.id === originalId || Boolean(activeEntry.streamUrl) || activeEntry.id.startsWith('preset:');
}

function updateNotice() {
  const durationMismatch = Math.abs(duration() - book.duration) > 30 || book.chapters.at(-1).at >= duration();
  const mismatch = source?.ready && durationMismatch
    ? 'This file runs a different length from the chapter guide. Edit the timestamps in Book settings if they don’t line up.'
    : '';
  byId('notice').textContent = [mismatch, storageWarning].filter(Boolean).join(' ') || initialNotice;
  byId('notice').hidden = !byId('notice').textContent;
}

function renderBookmark() {
  const hasBookmark = bookmark !== null;
  byId('bookmarkJump').hidden = !hasBookmark;
  byId('bookmarkRemove').hidden = !hasBookmark;
  byId('bookmarkJump').disabled = hasBookmark && bookmark > duration();
  byId('bookmarkText').textContent = hasBookmark
    ? `${book.chapters[chapterIndexAt(bookmark)]?.name ?? 'Opening'} · ${formatTime(bookmark)}`
    : 'Save a spot to revisit later.';
  byId('bookmarkSave').setAttribute('aria-label', hasBookmark ? 'Update bookmark to current position' : 'Save current position as bookmark');
  const label = byId('bookmarkSave').querySelector('[data-bookmark-label]');
  if (label) label.textContent = hasBookmark ? 'Update spot' : 'Save spot';
}

function seek(value) {
  if (!Number.isFinite(Number(value))) return;
  position = Math.max(0, Math.min(Number(value), duration()));
  checkSeekAgainstTimer(position);
  if (source?.ready) audio.currentTime = position;
  updateProgress();
  updateMediaPosition();
  saveProgress();
}

function previousChapter() {
  const index = chapterIndexAt(position);
  const start = book.chapters[index]?.at ?? 0;
  seek(position - start > 3 ? start : book.chapters[index - 1]?.at ?? 0);
}

function nextChapter() {
  seek(book.chapters[chapterIndexAt(position) + 1]?.at ?? duration());
}

function setStatus(message) {
  byId('status').textContent = message;
}

function updateSourceControls() {
  const hasSource = Boolean(source);
  byId('sourceName').textContent = source?.record.name ?? initialSourceName;
  byId('clearAudio').disabled = removingAudio || (!hasSource && !fileKey);
  byId('clearAudio').hidden = Boolean(activeEntry.streamUrl);
  for (const { button, label, initialLabel } of importButtons) {
    const text = hasSource ? 'Replace audio' : initialLabel;
    button.disabled = removingAudio;
    button.hidden = Boolean(activeEntry.streamUrl);
    if (label) label.textContent = text;
    else button.setAttribute('aria-label', text);
  }
}

function checkAudio(url, cancelOnSwitch = true) {
  return new Promise((resolve, reject) => {
    const probe = document.createElement('audio');
    probe.preload = 'metadata';
    function finish(error, duration) {
      clearTimeout(timeout);
      if (cancelOnSwitch) cancelProbe = null;
      probe.onloadedmetadata = null;
      probe.onerror = null;
      probe.removeAttribute('src');
      probe.load();
      if (error) reject(error);
      else resolve(duration);
    }
    const timeout = setTimeout(() => finish(new Error('Audio metadata took too long to load.')), 20000);
    if (cancelOnSwitch) cancelProbe = () => finish(new Error('Audio import was canceled.'));
    probe.onloadedmetadata = () => {
      if (Number.isFinite(probe.duration) && probe.duration > 0) finish(null, probe.duration);
      else finish(new Error('This file has no playable duration.'));
    };
    probe.onerror = () => finish(new Error('The browser could not read this audio file.'));
    probe.src = url;
    probe.load();
  });
}

function audioRecord(file) {
  return { blob: file, name: file.name, key: `${file.name}|${file.size}|${file.lastModified}` };
}

async function importAudio(file) {
  if (!file || removingAudio || removingBook) return;
  const record = audioRecord(file);
  const { key } = record;
  if (fileKey && fileKey !== key && !window.confirm('Replace the audio file and keep this book’s chapter list and listening position?')) return;

  const id = ++operation;
  cancelProbe?.();
  setStatus(`Checking ${file.name}…`);
  const url = URL.createObjectURL(file);
  try {
    await checkAudio(url);
  } catch {
    URL.revokeObjectURL(url);
    if (id === operation) {
      setStatus(source?.ready
        ? 'Couldn’t open that audio file. Your current audio is still available.'
        : 'Couldn’t open that audio file. Choose a supported audio file and try again.');
    }
    return;
  }
  if (id !== operation) {
    URL.revokeObjectURL(url);
    return;
  }
  attachAudio(record, url, id, true);
}

function attachAudio(record, url, id, persist, message) {
  audio.pause();
  const fallback = source?.ready ? source : source?.fallback;
  if (source && source !== fallback) URL.revokeObjectURL(source.url);
  source = { bookId: activeEntry.id, record, url, id, persist, message, fallback, ready: false };
  if (timer) clearTimer('Sleep timer canceled when audio changed.');
  setStatus(`Opening ${record.name}…`);
  audio.src = url;
  audio.load();
  updateSourceControls();
  updatePlaybackButton();
}

async function onAudioReady() {
  const track = source;
  if (!track || track.ready || audio.currentSrc !== track.url) return;
  if (!(Number.isFinite(audio.duration) && audio.duration > 0)) {
    handleAudioError();
    return;
  }

  track.ready = true;
  if (track.fallback) {
    URL.revokeObjectURL(track.fallback.url);
    track.fallback = null;
  }
  fileKey = track.record.key;
  audio.playbackRate = Number(speed.value);
  seek(position);
  renderChapters();
  if (!track.persist) centerCurrentChapter();
  renderBookmark();
  updateNotice();
  updateSourceControls();
  updatePresetButton();
  updateMediaMetadata();
  updateMediaPosition();

  if (!track.persist || removingAudio) {
    if (track.id === operation) setStatus(track.message ?? 'Saved audio is ready to play.');
    if (document.documentElement.dataset.view === 'library') renderContinueBook();
    return;
  }

  if (track.id === operation) setStatus('Audio ready. Saving a copy on this device…');
  try {
    await libraryStore.writeAudio(track.bookId, track.record);
    requestPersistentStorage();
    if (track.id === operation && source === track) setStatus('Audio saved on this device for offline listening.');
  } catch {
    if (track.id === operation && source === track) {
      setStatus('Audio ready. This browser couldn’t save a local copy. Reimport the file next time to resume.');
    }
  }
}

function handleAudioError() {
  const failed = source;
  if (!failed || (audio.currentSrc && audio.currentSrc !== failed.url)) return;
  const wasReady = failed.ready;
  const fallback = failed.fallback;
  dropAudio();
  if (fallback) {
    attachAudio(fallback.record, fallback.url, failed.id, false,
      'Couldn’t open the replacement. Your previous audio is ready.');
  } else if (failed.id === operation) {
    setStatus(activeEntry.streamUrl ? 'Streaming stopped. Check your connection and sign in to Chapter again if needed.' : wasReady
      ? 'Playback stopped because the audio couldn’t be read. Try selecting the file again.'
      : 'Couldn’t open this audio. Try selecting the file again.');
  }
}

function detachAudio() {
  audio.pause();
  const oldSource = source;
  source = null;
  audio.removeAttribute('src');
  audio.load();
  if (oldSource) URL.revokeObjectURL(oldSource.url);
  if (timer) clearTimer('Sleep timer canceled when audio changed.');
  return oldSource?.fallback;
}

function dropAudio() {
  detachAudio();
  renderChapters();
  renderBookmark();
  updateSourceControls();
  updatePresetButton();
  updatePlaybackButton();
  updateNotice();
  updateMediaMetadata();
  updateMediaPosition();
}

async function restoreAudio() {
  const id = operation;
  if (activeEntry.streamUrl) {
    const record = { name: activeEntry.book.title, key: activeEntry.id };
    attachAudio(record, activeEntry.streamUrl, id, false, 'Streaming from the hosted library.');
    return;
  }
  try {
    const record = await libraryStore.readAudio(activeEntry.id);
    if (id !== operation) return;
    if (!record || (fileKey && record.key !== fileKey)) {
      if (fileKey) setStatus('Choose your audio file again to resume from your saved position.');
      return;
    }
    if (!(record.blob instanceof Blob) || typeof record.name !== 'string' || typeof record.key !== 'string') {
      setStatus('Choose your audio file again to resume from your saved position.');
      return;
    }
    attachAudio(record, URL.createObjectURL(record.blob), id, false);
  } catch {
    if (id === operation) setStatus('Choose your audio file to begin. Offline audio storage may be unavailable.');
  }
}

async function removeAudio() {
  if (!window.confirm('Remove the local audio copy? Your chapter list and listening position will stay.')) return;
  const id = ++operation;
  cancelProbe?.();
  removingAudio = true;
  updateSourceControls();
  try {
    await libraryStore.writeAudio(activeEntry.id, null);
    if (id !== operation) return;
    const fallback = source?.fallback;
    dropAudio();
    if (fallback) URL.revokeObjectURL(fallback.url);
    fileKey = '';
    saveProgress();
    setStatus('Saved audio removed. Your listening position is still saved.');
  } catch {
    if (id === operation) setStatus('Couldn’t remove the local copy. Try again.');
  } finally {
    removingAudio = false;
    updateSourceControls();
  }
}

async function playAudio() {
  const track = source;
  if (!track?.ready) return;
  if (audio.ended || position >= duration()) seek(0);
  try {
    await audio.play();
  } catch {
    if (source === track && track.id === operation) {
      setStatus('Playback couldn’t start. Try Play again or select the audio file again.');
    }
  }
}

function updatePlaybackButton() {
  const playing = Boolean(source?.ready && !audio.paused && !audio.ended);
  byId('player').classList.toggle('is-playing', playing);
  byId('play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = source?.ready ? (playing ? 'playing' : 'paused') : 'none';
  }
}

function updateFromAudio(forceSave = false) {
  if (source?.ready && !audio.seeking) {
    position = Math.min(audio.currentTime, duration());
    checkTimer();
    updateProgress();
    if (forceSave || Date.now() - lastSaveTime > 1500) saveProgress();
  } else if (forceSave) {
    saveProgress();
  }
}

function setTimer() {
  const selected = sleep.value;
  clearTimer();
  if (selected === '0') return;
  sleep.value = selected;
  if (selected === 'chapter') {
    const index = chapterIndexAt(position);
    const end = chapterEnd(index);
    if (position >= end) {
      clearTimer('Move to a chapter to set this timer.');
      return;
    }
    timer = { chapter: index, end, start: book.chapters[index]?.at ?? 0 };
    const message = 'Pauses at the end of this chapter.';
    byId('timerText').textContent = message;
    byId('timerAnnouncement').textContent = message;
  } else {
    const minutes = Number(selected);
    timer = { deadline: Date.now() + minutes * 60000 };
    byId('timerAnnouncement').textContent = `Sleep timer set for ${minutes} minutes.`;
  }
  checkTimer();
}

function clearTimer(message = '') {
  timer = null;
  clearTimeout(timerWakeup);
  sleep.value = '0';
  byId('timerText').textContent = message;
  byId('timerAnnouncement').textContent = message;
}

function checkSeekAgainstTimer(time) {
  if (timer?.chapter !== undefined && (time < timer.start || time >= timer.end)) {
    clearTimer('Chapter sleep timer canceled.');
  }
}

function checkTimer() {
  clearTimeout(timerWakeup);
  if (!timer) return;
  if (timer.deadline) {
    const left = timer.deadline - Date.now();
    if (left <= 0) {
      clearTimer('Sleep timer finished.');
      audio.pause();
      return;
    }
    byId('timerText').textContent = `Pauses in ${formatTime(Math.ceil(left / 1000))}`;
    timerWakeup = setTimeout(checkTimer, Math.min(left, 1000));
  } else if (source?.ready && !audio.seeking && audio.currentTime >= timer.end) {
    const end = timer.end;
    clearTimer('Chapter sleep timer finished.');
    audio.pause();
    seek(end);
  } else if (source?.ready && !audio.paused && !audio.seeking) {
    const left = (timer.end - audio.currentTime) * 1000 / audio.playbackRate;
    timerWakeup = setTimeout(checkTimer, Math.max(30, Math.min(left, 1000)));
  }
}

function updateMediaMetadata() {
  if (!('mediaSession' in navigator && 'MediaMetadata' in window)) return;
  try {
    navigator.mediaSession.metadata = source?.ready ? new MediaMetadata({
      title: book.title,
      artist: book.author,
      album: book.chapters[chapterIndexAt(position)]?.name ?? 'Opening',
      artwork: [
        { src: new URL('icon-192.png', location.href).href, sizes: '192x192', type: 'image/png' },
        { src: new URL('icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' },
      ],
    }) : null;
  } catch {
    // Playback still works when metadata is unsupported by the platform media controls.
  }
}

function updateMediaPosition() {
  if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
  try {
    if (source?.ready) {
      const total = duration();
      navigator.mediaSession.setPositionState({
        duration: total,
        position: Math.min(position, total),
        playbackRate: audio.playbackRate,
      });
    } else {
      navigator.mediaSession.setPositionState();
    }
  } catch {
    // The native media controls can continue updating from the audio element itself.
  }
}

function saveBookDetails() {
  const titleInput = byId('editTitle');
  const durationInput = byId('editDuration');
  const chaptersInput = byId('editChapters');
  const title = titleInput.value.trim();
  let errorField = titleInput;

  try {
    if (!title) throw new Error('Enter a book title.');
    errorField = chaptersInput;
    const chapters = parseChapters(chaptersInput.value);
    errorField = durationInput;
    const total = parseTime(durationInput.value.trim());
    if (!Number.isFinite(total) || total <= chapters.at(-1).at) {
      throw new Error('Enter a duration later than the final chapter, like 10:15:57.');
    }
    const nextBook = { title, author: byId('editAuthor').value.trim(), duration: total, chapters };
    book = nextBook;
    if (timer?.chapter !== undefined) clearTimer('Chapter sleep timer canceled.');
    seek(position);
    renderBook();
    byId('formMessage').textContent = 'Book details saved.';
    if (!activeEntry.streamUrl) void libraryStore.updateBook(activeEntry.id, book).catch(() => {});
  } catch (error) {
    byId('formMessage').textContent = error.message;
    errorField.focus();
  }
}

function requestPersistentStorage() {
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if (installed) void navigator.storage?.persist?.().catch(() => {});
}

function renderShelf() {
  const books = [originalEntry, ...addedBooks, ...presetBooks, ...hostedBooks];
  const colors = ['#3d596b', '#84482e', '#5c5330', '#663e52', '#405846', '#765d33'];
  const shelf = byId('bookshelf');
  const items = books.map((entry, index) => {
    const saved = readProgress(entry);
    const details = entry.id === activeEntry.id ? book : isValidBook(saved.book) ? saved.book : entry.book;
    const spine = document.createElement('button');
    spine.type = 'button';
    spine.className = 'shelf-book';
    spine.dataset.bookId = entry.id;
    spine.disabled = !libraryReady;
    spine.setAttribute('aria-label', details.author ? `Open ${details.title} by ${details.author}` : `Open ${details.title}`);
    if (entry.id === activeEntry.id) spine.setAttribute('aria-current', 'true');
    spine.style.setProperty('--spine-color', colors[index % colors.length]);
    spine.style.setProperty('--spine-height', `${136 + (index * 11 % 20)}px`);

    const artwork = bookArt(entry, details);
    if (artwork) {
      const image = document.createElement('img');
      image.className = 'spine-art';
      image.src = artwork;
      image.alt = '';
      spine.append(image);
    }
    spine.append(span('spine-title', details.title));
    if (details.author) spine.append(span('spine-author', details.author));
    spine.append(span('spine-cap', ''));
    spine.addEventListener('click', () => void openFromShelf(entry, spine));
    return spine;
  });
  shelf.replaceChildren(...items);
  byId('libraryCount').textContent = `${books.length} ${books.length === 1 ? 'book' : 'books'}`;
  byId('addBook').disabled = !libraryReady;
  renderContinueBook();
}

function renderContinueBook() {
  byId('continueBook').hidden = !libraryReady || (!fileKey && !source?.ready);
  const continueCover = byId('continueBookCover');
  const artwork = bookArt(activeEntry, book);
  continueCover.hidden = !artwork;
  if (artwork) continueCover.src = artwork;
  else continueCover.removeAttribute('src');
  byId('continueBookTitle').textContent = book.title;
  byId('continueBookPosition').textContent = `Resume at ${formatTime(position)}`;
}

function rememberActiveBook(id) {
  try {
    localStorage.setItem(activeBookKey, id);
  } catch {
    // Per-book playback can continue when the last selection cannot be saved.
  }
}

function activateBook(entry) {
  if (entry.id === activeEntry.id) return;

  updateFromAudio(true);
  ++operation;
  cancelProbe?.();
  const oldFallback = detachAudio();
  if (oldFallback) URL.revokeObjectURL(oldFallback.url);

  activeEntry = entry;
  loadProgress(entry);
  setStatus('');
  byId('formMessage').textContent = '';
  renderBook();
  updateSourceControls();
  updatePlaybackButton();
  updateMediaPosition();
  saveProgress();
  void restoreAudio();
}

async function openFromShelf(entry, spine) {
  if (!libraryReady || openingBook || removingAudio || removingBook) return;

  openingBook = true;
  const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (spine && animate) {
    spine.classList.add('is-opening');
    await new Promise((resolve) => setTimeout(resolve, 300));
    spine.classList.remove('is-opening');
  }
  if (removingAudio || removingBook || document.documentElement.dataset.view !== 'library') {
    openingBook = false;
    return;
  }
  activateBook(entry);
  rememberActiveBook(entry.id);
  showPhoneView('listen');
  const cover = coverImage.parentElement;
  if (animate) {
    cover.classList.add('is-opening');
    setTimeout(() => cover.classList.remove('is-opening'), 450);
  }
  openingBook = false;
}

async function readBookCatalog(url, options) {
  try {
    const reply = await fetch(url, options);
    if (!reply.ok) return [];
    const entries = await reply.json();
    if (!Array.isArray(entries)) return [];
    return entries.filter((entry) =>
      typeof entry?.id === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(entry.id) && isValidBook(entry));
  } catch {
    return [];
  }
}

function editionEntry(entry, namespace) {
  const { id, title, author, duration, chapters, cover } = entry;
  const coverUrl = /^(?:cover\.webp|covers\/[a-z0-9-]+\.webp)$/.test(cover ?? '')
    ? new URL(cover, location.href).href : '';
  return { id: `${namespace}:${id}`, book: { title, author, duration, chapters }, coverUrl };
}

async function initializeLibrary() {
  const hostedPath = location.pathname === '/' || location.pathname === '/index.html';
  const editions = readBookCatalog('books.json');
  const streams = hostedPath ? readBookCatalog('/api/books', { cache: 'no-store', redirect: 'error' }) : [];
  let lastId;
  try {
    lastId = localStorage.getItem(activeBookKey);
    addedBooks = (await libraryStore.list()).filter((entry) => entry.id !== originalId && isValidBook(entry.book));
  } catch {
    byId('libraryStatus').textContent = 'Chapter couldn’t open saved storage. You can still play audio in this session.';
  }
  const [published, hosted] = await Promise.all([editions, streams]);
  const streamedIds = new Set(hosted.map(({ id }) => id));
  presetBooks = published.filter(({ id }) => id !== 'common-goal' && !streamedIds.has(id))
    .map((entry) => editionEntry(entry, 'preset'));
  hostedBooks = hosted.map((entry) => ({
    ...editionEntry(entry, 'hosted'),
    streamUrl: new URL(`/api/audio/${entry.id}`, location.origin).href,
  }));
  const selected = [...addedBooks, ...presetBooks, ...hostedBooks].find((entry) => entry.id === lastId);
  if (selected) activateBook(selected);
  else void restoreAudio();
  libraryReady = true;
  renderShelf();
}

async function prepareCover(file) {
  if (!file) return null;
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 640 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#2b241f';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const cover = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', .87));
    if (!cover) throw new Error('Cover conversion failed.');
    return cover;
  } catch {
    throw new Error('Chapter couldn’t open this cover. Choose a JPEG, PNG, or WebP image.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function addBookToShelf(event) {
  event.preventDefault();
  if (addingBook || !libraryReady) return;
  const form = event.currentTarget;
  const file = byId('newBookAudio').files[0];
  if (!file) return;

  const message = byId('addBookMessage');
  const dialog = byId('addBookDialog');
  const title = byId('newBookTitle').value.trim() || file.name.replace(/\.[^.]+$/, '').trim().slice(0, 200) || 'Untitled audiobook';
  const author = byId('newBookAuthor').value.trim();
  const record = audioRecord(file);
  const url = URL.createObjectURL(file);
  addingBook = true;
  byId('confirmAddBook').disabled = true;
  byId('cancelAddBook').disabled = true;
  message.textContent = 'Checking your audiobook…';

  let entry;
  try {
    const duration = Math.ceil(await checkAudio(url, false));
    const cover = await prepareCover(byId('newBookCover').files[0]);
    const id = crypto.randomUUID?.() ?? `book-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const details = { title, author, duration, chapters: [{ at: 0, name: 'Full audiobook' }] };
    entry = { id, book: details, cover };
    message.textContent = 'Saving a copy on this device…';
    await libraryStore.add(entry, record);
  } catch (error) {
    message.textContent = error?.name === 'QuotaExceededError'
      ? 'There isn’t enough app storage for this audiobook. Keep the original file in Files.'
      : error?.message || 'Chapter couldn’t save this audiobook on this device.';
    return;
  } finally {
    URL.revokeObjectURL(url);
    addingBook = false;
    byId('confirmAddBook').disabled = false;
    byId('cancelAddBook').disabled = false;
  }

  addedBooks.push(entry);
  requestPersistentStorage();
  form.reset();
  dialog.close();
  byId('libraryStatus').textContent = `${title} saved on this device.`;
  renderShelf();
  const spine = byId('bookshelf').querySelector(`[data-book-id="${entry.id}"]`);
  spine?.focus({ preventScroll: true });
}

async function removeFromShelf() {
  const { id } = activeEntry;
  if (id === originalId || removingBook || removingAudio) return;
  if (!window.confirm(`Remove “${book.title}” from this device’s Chapter library, including its saved position and bookmark?`)) return;

  removingBook = true;
  byId('removeBook').disabled = true;
  try {
    await libraryStore.remove(id);
    activateBook(originalEntry);
    rememberActiveBook(originalId);
    addedBooks = addedBooks.filter((entry) => entry.id !== id);
    if (coverUrls.has(id)) {
      URL.revokeObjectURL(coverUrls.get(id));
      coverUrls.delete(id);
    }
    try {
      localStorage.removeItem(progressKey(id));
    } catch {
      // The book and its media have already been removed from the library.
    }
    byId('libraryStatus').textContent = 'Book removed from this device’s Chapter library.';
    showPhoneView('library');
  } catch {
    byId('formMessage').textContent = 'Chapter couldn’t remove this book. Try again.';
  } finally {
    removingBook = false;
    byId('removeBook').disabled = false;
  }
}

fileInput.addEventListener('change', () => {
  const [file] = fileInput.files;
  fileInput.value = '';
  void importAudio(file);
});

function showPhoneView(view, moveFocus = true) {
  byId('main').dataset.phoneView = view;
  document.documentElement.dataset.view = view;
  if (view === 'library') renderShelf();
  for (const button of phoneNavButtons) {
    if (button.dataset.phoneTarget === view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  if (view === 'settings') byId('settings').open = true;
  if (view === 'chapters') centerCurrentChapter();
  window.scrollTo(0, 0);
  if (moveFocus) phoneViewHeadings[view].focus({ preventScroll: true });
}

for (const button of phoneNavButtons) {
  button.addEventListener('click', () => showPhoneView(button.dataset.phoneTarget));
}

byId('returnToLibrary').addEventListener('click', () => showPhoneView('library'));
byId('continueBook').addEventListener('click', () => void openFromShelf(activeEntry));
byId('addBook').addEventListener('click', () => {
  byId('addBookForm').reset();
  byId('addBookMessage').textContent = '';
  byId('addBookDialog').showModal();
});
byId('addBookForm').addEventListener('submit', (event) => void addBookToShelf(event));
byId('cancelAddBook').addEventListener('click', () => byId('addBookDialog').close());
byId('addBookDialog').addEventListener('cancel', (event) => {
  if (addingBook) event.preventDefault();
});
byId('removeBook').addEventListener('click', removeFromShelf);

byId('import').addEventListener('click', () => fileInput.click());
byId('importTop').addEventListener('click', () => {
  if (phoneLayout.matches) showPhoneView('listen', false);
  fileInput.click();
});

byId('play').addEventListener('click', () => {
  if (!source && activeEntry.streamUrl) void restoreAudio();
  else if (!source && !removingAudio) fileInput.click();
  else if (!source) return;
  else if (!source.ready) setStatus('The audio is still opening.');
  else if (audio.paused) void playAudio();
  else audio.pause();
});

scrubber.addEventListener('input', () => seek(scrubber.value));
byId('prev').addEventListener('click', previousChapter);
byId('next').addEventListener('click', nextChapter);
byId('back').addEventListener('click', () => seek(position - 15));
byId('forward').addEventListener('click', () => seek(position + 30));
byId('resume')?.addEventListener('click', () => seek(presetPosition));
speed.addEventListener('change', () => {
  audio.playbackRate = Number(speed.value);
  updateProgress();
  saveProgress();
});
sleep.addEventListener('change', setTimer);

byId('activeChapterJump').addEventListener('click', () => {
  const row = chapterRows[activeIndex];
  row?.focus({ preventScroll: true });
  row?.scrollIntoView({ block: 'nearest' });
});

byId('bookmarkSave').addEventListener('click', () => {
  bookmark = Math.min(position, duration());
  renderBookmark();
  saveProgress();
});
byId('bookmarkJump').addEventListener('click', () => {
  if (bookmark !== null) seek(bookmark);
});
byId('bookmarkRemove').addEventListener('click', () => {
  bookmark = null;
  renderBookmark();
  saveProgress();
  byId('bookmarkSave').focus();
});

byId('saveBook').addEventListener('click', saveBookDetails);
byId('resetBook').addEventListener('click', () => {
  if (!window.confirm('Restore Common Goal, its chapter guide and its starting position?')) return;
  if (!sameBook(book, preset)) bookmark = null;
  if (timer?.chapter !== undefined) clearTimer('Chapter sleep timer canceled.');
  book = preset;
  seek(presetPosition);
  renderBook();
  byId('formMessage').textContent = 'Common Goal details restored.';
});
byId('clearAudio').addEventListener('click', removeAudio);

audio.addEventListener('loadedmetadata', onAudioReady);
audio.addEventListener('error', handleAudioError);
audio.addEventListener('timeupdate', () => updateFromAudio());
audio.addEventListener('seeking', () => {
  if (source?.ready) checkSeekAgainstTimer(audio.currentTime);
});
audio.addEventListener('seeked', () => {
  updateFromAudio(true);
  updateMediaPosition();
});
for (const event of ['play', 'pause', 'ended']) {
  audio.addEventListener(event, () => {
    updatePlaybackButton();
    updateFromAudio(true);
    updateMediaPosition();
  });
}
audio.addEventListener('ratechange', () => {
  checkTimer();
  updateMediaPosition();
});

if ('mediaSession' in navigator) {
  const handlers = {
    play: playAudio,
    pause: () => audio.pause(),
    seekbackward: (details) => seek(position - (details.seekOffset ?? 15)),
    seekforward: (details) => seek(position + (details.seekOffset ?? 30)),
    seekto: (details) => seek(details.seekTime),
    previoustrack: previousChapter,
    nexttrack: nextChapter,
  };
  for (const [action, handler] of Object.entries(handlers)) {
    try {
      navigator.mediaSession.setActionHandler(action, handler);
    } catch {
      // Individual media actions may be unavailable even when Media Session is supported.
    }
  }
}

window.addEventListener('pagehide', () => updateFromAudio(true));
document.addEventListener('visibilitychange', () => updateFromAudio(true));
document.documentElement.classList.add('has-phone-nav');
updateSourceControls();
renderBook();
showPhoneView('library', false);
void initializeLibrary();
if ('serviceWorker' in navigator && window.isSecureContext && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
