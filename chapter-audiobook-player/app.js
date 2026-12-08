'use strict';

const byId = (id) => document.getElementById(id);
const audio = byId('audio');
const deviceLibrary = window.chapterLibrary;
let libraryStore = deviceLibrary;
const originalId = libraryStore.originalId;
const hostedPath = location.pathname === '/' || location.pathname === '/index.html';
let libraryScope = hostedPath ? null : '';
const coverImage = document.querySelector('[data-preset-art]');
const presetCover = coverImage.getAttribute('src');
const coverUrls = new Map();
const activeBookKey = 'chapter-active-book-v1';
const listenedBookKey = 'chapter-last-listened-v1';
const audioMetadata = window.chapterAudioMetadata;
const fileMetadata = new WeakMap();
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
const bookFormats = { physical: 'Physical book', ebook: 'Ebook', audiobook: 'Audiobook' };
const shelfOrder = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const formatIcons = { ebook: 'i-file', audiobook: 'i-headphones' };
const spineFinishes = [
  { color: '#a8463d', ink: '#fff1d2', stamp: '#ffd88b', binding: 'cloth' },
  { color: '#244e72', ink: '#edf4f2', stamp: '#88c9f1', binding: 'jacket' },
  { color: '#d7a33d', ink: '#302013', stamp: '#684118', binding: 'paper' },
  { color: '#353822', ink: '#fff0ca', stamp: '#e0ba70', binding: 'leather' },
  { color: '#d9c29b', ink: '#3d2b22', stamp: '#773b23', binding: 'paper' },
  { color: '#632e59', ink: '#f9e9e2', stamp: '#eebce3', binding: 'jacket' },
  { color: '#276e56', ink: '#f3ecce', stamp: '#efdc98', binding: 'cloth' },
  { color: '#b8c58c', ink: '#293423', stamp: '#53622e', binding: 'paper' },
  { color: '#232830', ink: '#f2eadc', stamp: '#a7c5cc', binding: 'jacket' },
  { color: '#b7c9db', ink: '#252b43', stamp: '#385277', binding: 'paper' },
  { color: '#8e4260', ink: '#fff0e2', stamp: '#efcb7f', binding: 'cloth' },
  { color: '#3b302c', ink: '#ffefd9', stamp: '#d9b381', binding: 'leather' },
  { color: '#384ca0', ink: '#f9ecce', stamp: '#d4dafe', binding: 'cloth' },
  { color: '#176a74', ink: '#eeffff', stamp: '#b2e4d6', binding: 'jacket' },
  { color: '#e3ddd2', ink: '#402f28', stamp: '#8b4433', binding: 'paper' },
];
const spineLettering = ['classic', 'bold', 'stacked', 'quiet'];
const spineDetails = ['rules', 'seal', 'stripe', 'plain'];
const printSpineEditions = window.chapterSpineEditions ?? [];
const suppliedSpineArt = new Map((window.chapterSuppliedSpineArt ?? []).flatMap(([author, title, slug, width, aliases = []]) => {
  const authors = Array.isArray(author) ? author : [author];
  const reference = printSpineReference({ title, author: authors[0] });
  const art = { url: `covers/spine-art-${slug}.webp`, ratio: width / 800, heightMm: reference?.heightMm };
  return authors.flatMap((name) => [title, ...aliases].map((label) => [seriesBookKey(label, name), art]));
}));
const seriesCatalog = [
  ['Death-Cast', 'Adam Silvera', ['They Both Die at the End', 'The First to Die at the End', 'The Survivor Wants to Die at the End']],
  ['London Calling', 'Alexis Hall', ['Boyfriend Material', 'Husband Material', 'Father Material']],
  ['Fablehaven', 'Brandon Mull', ['Fablehaven', 'Rise of the Evening Star', 'Grip of the Shadow Plague', 'Secrets of the Dragon Sanctuary', 'Keys to the Demon Prison']],
  ['Dragonwatch', 'Brandon Mull', ['Dragonwatch', 'Wrath of the Dragon King', 'Master of the Phantom Isle', 'Champion of the Titan Games', 'Return of the Dragon Slayers'], 'Fablehaven'],
  ['Ready Player', 'Ernest Cline', ['Ready Player One', 'Ready Player Two']],
  ['American Royals', 'Katharine McGee', ['American Royals', 'Majesty', 'Rivals', 'Reign']],
  ['The Midnight World', 'Matt Haig', ['The Midnight Library', 'The Midnight Train']],
  ['Red Rising', 'Pierce Brown', ['Red Rising', 'Golden Son', 'Morning Star', 'Iron Gold', 'Dark Age', 'Light Bringer']],
  ['Game Changers', 'Rachel Reid', ['Game Changer', 'Heated Rivalry', 'Tough Guy', 'Common Goal', 'Role Model', 'The Long Game']],
  ['The Empyrean', 'Rebecca Yarros', ['Fourth Wing', 'Threshing Day', 'Iron Flame', 'Onyx Storm']],
  ['Percy Jackson & the Olympians', 'Rick Riordan', ['The Lightning Thief', 'The Sea of Monsters', 'The Titan’s Curse', 'The Battle of the Labyrinth', 'The Last Olympian', 'The Chalice of the Gods', 'Wrath of the Triple Goddess']],
  ['A Court of Thorns and Roses', 'Sarah J. Maas', ['A Court of Thorns and Roses', 'A Court of Mist and Fury', 'A Court of Wings and Ruin', 'A Court of Frost and Starlight', 'A Court of Silver Flames']],
  ['The Hunger Games', 'Suzanne Collins', ['The Hunger Games', 'Catching Fire', 'Mockingjay', 'The Ballad of Songbirds and Snakes', 'Sunrise on the Reaping']],
  ['Cerulean Chronicles', 'TJ Klune', ['The House in the Cerulean Sea', 'Somewhere Beyond the Sea']],
];
// Follow-on series can share the first series' shelf position and sort after it.
const seriesBooks = new Map(seriesCatalog.flatMap(([name, author, titles, shelfTitle = titles[0]], seriesOrder) =>
  titles.map((title, position) => [seriesBookKey(title, author), { name, position, shelfTitle, seriesOrder }])));
const readingShelves = {
  'want-to-read': 'wantToReadShelf',
  'currently-reading': 'currentlyReadingShelf',
  completed: 'completedShelf',
};
const bookDialog = byId('addBookDialog');
const bookSearchForm = byId('bookSearchForm');
const bookEditor = byId('addBookForm');
const bookSearchStatus = byId('bookSearchStatus');
const bookSearchResults = byId('bookSearchResults');
const bookEditorStatus = byId('addBookMessage');
const bookType = byId('newBookType');
const reviewDialog = byId('bookReviewDialog');
const reviewForm = byId('bookReviewForm');
const ratingControls = [...reviewForm.querySelectorAll('input[name="rating"]')];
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
let editingEntry = null;
let chosenMetadata = null;
let incompleteMatch = null;
let lookup = null;
let dialogReturnFocus = null;
let dialogAnnouncement = '';
let reviewEntry = null;
let reviewTrigger = null;
let reviewCoverLookup = null;
let savingReview = false;
let book, position, bookmark, fileKey, audioGuide;
let lastListenedId;
let previewPosition = null;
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
  if (libraryScope) return `${storageKey}:${libraryScope}:${id}`;
  return legacyProgressKey(id);
}

function legacyProgressKey(id) {
  return id === originalId ? storageKey : `${storageKey}:${id}`;
}

function readProgress(entry) {
  if (libraryScope === null) return {};
  try {
    return JSON.parse(localStorage.getItem(progressKey(entry.id))) ?? {};
  } catch {
    return {};
  }
}

function playbackBook(entry, saved = readProgress(entry)) {
  const placeholder = saved.book?.chapters?.length === 1 && saved.book.chapters[0]?.name === 'Full audiobook';
  // For typed books, explicit library edits take precedence over device-local playback data.
  let details = entry.book;
  if (!entry.format && isValidBook(saved.book) && !(placeholder && hasChapterGuide(entry.book))) details = saved.book;
  if (!hasChapterGuide(details) && saved.audioGuide) {
    const detected = { ...details, duration: saved.audioGuide.duration, chapters: saved.audioGuide.chapters };
    if (isValidBook(detected)) return detected;
  }
  return details;
}

function loadProgress(entry) {
  const saved = readProgress(entry);
  book = playbackBook(entry, saved);
  audioGuide = book.chapters === saved.audioGuide?.chapters ? saved.audioGuide : null;
  position = Number.isFinite(saved.position) ? Math.max(0, saved.position)
    : entry.id === originalId && sameBook(book, preset) ? presetPosition : 0;
  bookmark = Number.isFinite(saved.bookmark) && saved.bookmark >= 0 ? saved.bookmark : null;
  fileKey = typeof saved.fileKey === 'string' ? saved.fileKey : '';
  speed.value = [...speed.options].find((option) => Number(option.value) === Number(saved.speed))?.value ?? '1';
  audio.playbackRate = Number(speed.value);
}

function saveProgress() {
  if (libraryScope === null) return;
  try {
    localStorage.setItem(progressKey(activeEntry.id), JSON.stringify({
      book, position, speed: Number(speed.value), fileKey, bookmark, audioGuide,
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
  const total = duration();
  return book.chapters.findLastIndex((chapter) => chapter.at <= time && chapter.at < total);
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

function renderScrubber(elapsed, total) {
  scrubber.max = Math.ceil(total);
  scrubber.value = elapsed;
  scrubber.style.setProperty('--seek-fill', `${elapsed / total * 100}%`);
  byId('elapsed').textContent = formatTime(elapsed);
  scrubber.setAttribute('aria-valuetext', `${formatTime(elapsed)} of ${formatTime(total)}`);
}

function updateProgress() {
  const total = duration();
  const elapsed = Math.min(position, total);
  const index = chapterIndexAt(elapsed);
  if (previewPosition === null) renderScrubber(elapsed, total);
  byId('total').textContent = formatTime(total);
  const remaining = (total - elapsed) / Number(speed.value);
  byId('remaining').textContent = `${formatRemaining(remaining)} left`;
  if (document.documentElement.dataset.view === 'library' && source?.ready) {
    if (byId('continueBook').dataset.bookId === activeEntry.id) renderContinuePosition(activeEntry);
  }
  renderPlayControl(elapsed, total);
  byId('prev').disabled = elapsed <= 0;
  byId('back').disabled = elapsed <= 0;
  byId('next').disabled = (book.chapters[index + 1]?.at ?? total) >= total;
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
  const name = book.chapters[index]?.name ?? 'Opening';
  byId('currentChapter').textContent = name;
  byId('miniChapter').textContent = name;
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

function displayCover(image, artwork, onMissing) {
  function showPlaceholder() {
    image.hidden = true;
    image.removeAttribute('src');
    onMissing?.();
  }

  image.onload = () => image.classList.remove('cover-pending');
  image.onerror = showPlaceholder;
  if (artwork) {
    image.referrerPolicy = 'no-referrer';
    image.hidden = false;
    if (image.getAttribute('src') !== artwork) {
      image.classList.add('cover-pending');
      image.src = artwork;
    }
  } else {
    showPlaceholder();
  }
}

function renderBook() {
  const artwork = bookArt(activeEntry, book);
  byId('player').classList.remove('no-cover');
  displayCover(coverImage, artwork, () => byId('player').classList.add('no-cover'));
  byId('title').textContent = book.title;
  byId('miniTitle').textContent = book.title;
  byId('author').textContent = book.author;
  byId('author').hidden = !book.author;
  if (document.documentElement.dataset.view !== 'library') document.title = `${book.title} — Chapter`;
  byId('editTitle').value = book.title;
  byId('editAuthor').value = book.author;
  byId('editDuration').value = formatTime(book.duration);
  byId('editChapters').value = formatChapterGuide(book.chapters);
  renderChapters();
  renderBookmark();
  updateNotice();
  updatePresetButton();
  const alternative = alternateCommonGoalSource();
  const sourceSwitch = byId('switchAudioSource');
  sourceSwitch.hidden = !alternative;
  sourceSwitch.textContent = alternative?.streamUrl ? 'Stream audio' : 'Use local audio';
}

function formatChapterGuide(chapters) {
  return chapters.map(({ at, name }) => `${formatTime(at)} ${name}`).join('\n');
}

function updatePresetButton() {
  const button = byId('resume');
  button.hidden = activeEntry.id !== originalId || !isPresetBook() || duration() <= presetPosition;
  byId('resetBook').hidden = activeEntry.id !== originalId;
  const personal = isPersonalBook(activeEntry);
  byId('removeBook').hidden = !personal;
  byId('editLibraryBook').hidden = !personal;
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
  const next = book.chapters[chapterIndexAt(position) + 1];
  if (next && next.at < duration()) seek(next.at);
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

function readFileMetadata(file) {
  if (!fileMetadata.has(file)) fileMetadata.set(file, audioMetadata.read(file));
  return fileMetadata.get(file);
}

function hasChapterGuide(details) {
  return details.chapters?.length > 1 || Boolean(details.chapters?.[0] && details.chapters[0].name !== 'Full audiobook');
}

function applyAudioGuide(track) {
  const measured = audio.duration;
  track.chapters = audioMetadata.guide(track.record.metadata, measured);
  const canFillGuide = !hasChapterGuide(book);
  track.usedEmbeddedChapters = canFillGuide && track.chapters.length > 0;
  byId('useEmbeddedChapters').hidden = !track.chapters.length || canFillGuide
    || (track.chapters.length === book.chapters.length && track.chapters.every((chapter, index) =>
      chapter.at === book.chapters[index].at && chapter.name === book.chapters[index].name));
  if (!canFillGuide) return;
  audioGuide = {
    duration: Math.ceil(measured),
    chapters: track.chapters.length ? track.chapters : [{ at: 0, name: 'Full audiobook' }],
  };
  const durationField = byId('editDuration');
  const chapterField = byId('editChapters');
  if (durationField.value === formatTime(book.duration)) durationField.value = formatTime(audioGuide.duration);
  if (chapterField.value === formatChapterGuide(book.chapters)) chapterField.value = formatChapterGuide(audioGuide.chapters);
  book = { ...book, ...audioGuide };
}

async function importAudio(file) {
  if (!file || libraryScope === null || removingAudio || removingBook) return;
  const record = audioRecord(file);
  const { key } = record;
  if (fileKey && fileKey !== key && !window.confirm('Replace the audio file and keep this book’s chapter list and listening position?')) return;

  const id = ++operation;
  cancelProbe?.();
  setStatus(`Checking ${file.name}…`);
  const url = URL.createObjectURL(file);
  const metadata = readFileMetadata(file);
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
  record.metadata = await metadata;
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
  previewPosition = null;
  byId('useEmbeddedChapters').hidden = true;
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
  applyAudioGuide(track);
  seek(position);
  renderChapters();
  if (!track.persist) centerCurrentChapter();
  renderBookmark();
  updateNotice();
  updateSourceControls();
  updatePresetButton();
  updateMediaMetadata();
  updateMediaPosition();
  updatePlaybackButton();
  if (track.record.blob && track.record.metadata === undefined) {
    // Older saved files can use embedded tags without reimporting the audio.
    void readFileMetadata(track.record.blob).then((metadata) => {
      if (source !== track || !metadata) return;
      track.record.metadata = metadata;
      applyAudioGuide(track);
      renderChapters();
      updateNotice();
      saveProgress();
    });
  }

  if (!track.persist || removingAudio) {
    if (track.id === operation) setStatus(track.message ?? 'Saved audio is ready to play.');
    if (document.documentElement.dataset.view === 'library') renderContinueBook();
    return;
  }

  if (track.id === operation) setStatus('Audio ready. Saving a copy on this device…');
  try {
    await libraryStore.writeAudio(track.bookId, track.record);
    requestPersistentStorage();
    if (track.id === operation && source === track) {
      const chapters = track.usedEmbeddedChapters ? ` Imported ${track.chapters.length} embedded chapter markers.` : '';
      setStatus(`Audio saved on this device for offline listening.${chapters}`);
    }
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
  previewPosition = null;
  byId('useEmbeddedChapters').hidden = true;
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
  if (libraryScope === null) return;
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
  if (libraryScope === null) return;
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
  } catch (error) {
    if (error.name === 'AbortError') return; // Pausing or switching sources can cancel a pending play().
    if (source === track && track.id === operation) {
      setStatus('Playback couldn’t start. Try Play again or select the audio file again.');
    }
  }
}

function updatePlaybackButton() {
  const playing = Boolean(source?.ready && !audio.paused && !audio.ended);
  byId('player').classList.toggle('is-playing', playing);
  byId('miniPlayer').hidden = !source?.ready;
  byId('miniPlayer').classList.toggle('is-playing', playing);
  renderPlayControl(Math.min(position, duration()), duration());
  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = source?.ready ? (playing ? 'playing' : 'paused') : 'none';
  }
}

function renderPlayControl(elapsed, total) {
  const playing = source?.ready && !audio.paused && !audio.ended;
  let label = 'Choose audio to listen';
  if (playing) label = 'Pause';
  else if (source && !source.ready) label = 'Opening audio…';
  else if (source?.ready) {
    if (elapsed >= total) label = 'Play from beginning';
    else if (elapsed >= 1) label = `Resume at ${formatTime(elapsed)}`;
    else label = 'Play';
  } else if (activeEntry.streamUrl) label = 'Reconnect audio';
  for (const id of ['play', 'miniPlay']) {
    const button = byId(id);
    if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
  }
  const caption = byId('playAction');
  if (caption.textContent !== label) caption.textContent = label;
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

async function saveBookDetails() {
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
    const entry = activeEntry;
    if (isPersonalBook(entry)) {
      errorField = byId('saveBook');
      const updated = await libraryStore.update(entry.id, { book: nextBook });
      replacePersonalBook(updated);
      if (entry.id !== activeEntry.id) return;
      activeEntry = updated;
    }
    book = nextBook;
    audioGuide = null;
    if (timer?.chapter !== undefined) clearTimer('Chapter sleep timer canceled.');
    seek(position);
    renderBook();
    byId('formMessage').textContent = 'Book details saved.';
  } catch (error) {
    byId('formMessage').textContent = error.message;
    errorField.focus();
  }
}

function requestPersistentStorage() {
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if (installed) void navigator.storage?.persist?.().catch(() => {});
}

function isPersonalBook(entry) {
  return addedBooks.some(({ id }) => id === entry.id);
}

function bookFormat(entry) {
  return entry.format === undefined ? 'audiobook' : entry.format;
}

function canOpenPlayer(entry) {
  return bookFormat(entry) === 'audiobook' && isValidBook(entry.book);
}

function replacePersonalBook(entry) {
  addedBooks = addedBooks.map((current) => current.id === entry.id ? entry : current);
}

function bookIcon(symbol) {
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  icon.setAttribute('class', 'icon');
  icon.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', `#${symbol}`);
  icon.append(use);
  return icon;
}

function searchResultCover(artwork) {
  const cover = span('library-cover', '');
  const placeholder = span('book-cover-placeholder', '');
  placeholder.setAttribute('aria-hidden', 'true');
  placeholder.append(bookIcon('i-book'));
  cover.append(placeholder);
  if (artwork) {
    const image = document.createElement('img');
    image.alt = '';
    image.loading = 'lazy';
    displayCover(image, artwork);
    cover.append(image);
  }
  return cover;
}

function bookSearchResult(details, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'book-search-result';
  const info = span('library-book-info', '');
  info.append(span('library-book-title', details.title));
  if (details.author) info.append(span('library-book-author', details.author));
  if (label) info.append(span('library-book-type', label));
  button.append(searchResultCover(details.coverUrl), info);
  return button;
}

function completedPrintEdition(entry) {
  if (entry.readingStatus !== 'completed' || (entry.format !== null && entry.format !== 'physical')) return;
  const isbn = entry.isbn?.replace(/[\s-]+/g, '').toUpperCase();
  // An explicitly saved ISBN takes precedence over the original Goodreads import.
  const match = printSpineEditions.find((edition) => isbn
    ? isbn === edition.isbn || isbn === edition.isbn10
    : entry.goodreadsBookId && entry.goodreadsBookId === edition.goodreadsId);
  if (isbn || match || entry.format === 'physical') return match;

  // The import often identifies the work but leaves its format unknown.
  const reference = printSpineReference(entry.book);
  return reference && { ...reference, isReference: true };
}

function printSpineReference({ title, author }) {
  const sameText = (first, second) => shelfOrder.compare(first.trim(), second) === 0;
  return printSpineEditions.find((edition) => edition.referenceTitle
    && sameText(title, edition.referenceTitle)
    && sameText(author, edition.referenceAuthor));
}

function printMeasurements(edition) {
  const kind = edition.isReference ? 'Print reference' : 'Print edition';
  return `${kind}: ${Math.round(edition.heightMm)} mm tall, ${Math.round(edition.thicknessMm)} mm thick`;
}

function seriesBookKey(title, author) {
  const normalized = (value) => value.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');
  return `${normalized(author)}:${normalized(title)}`;
}

function findSuppliedSpineArt({ title, author }, printEdition) {
  return suppliedSpineArt.get(seriesBookKey(title, author))
    ?? (printEdition?.referenceTitle && suppliedSpineArt.get(
      seriesBookKey(printEdition.referenceTitle, printEdition.referenceAuthor)));
}

function shelfSpine(entry, details, open, current = false, completed = false) {
  // A stable ID gives the book the same binding on each shelf and after edits.
  let seed = 0;
  for (const character of entry.id) seed = (Math.imul(seed, 31) + character.charCodeAt(0)) >>> 0;
  const colorIndex = (seed ^ (seed >>> 7)) >>> 0;
  const finish = spineFinishes[colorIndex % spineFinishes.length];
  const format = bookFormat(entry);
  const printEdition = completedPrintEdition(entry);
  const suppliedArt = findSuppliedSpineArt(details, printEdition);
  const referenceHeight = printEdition?.heightMm ?? suppliedArt?.heightMm;
  const author = details.author ? ` by ${details.author}` : '';
  const label = `${details.title}${author}${format ? ` · ${bookFormats[format]}` : ''}`;

  const generatedWidth = completed ? 26 + (seed % 18) : 44 + (seed % 21);
  const generatedHeight = completed ? 168 + (seed % 48) : 130 + ((Math.imul(seed, 13) >>> 0) % 57);
  const slot = document.createElement('li');
  slot.className = 'shelf-slot';
  slot.style.setProperty('--spine-color', finish.color);
  slot.style.setProperty('--spine-ink', finish.ink);
  slot.style.setProperty('--spine-stamp', finish.stamp);
  slot.style.setProperty('--spine-width', `${generatedWidth}px`);
  const spineHeight = referenceHeight
    ? `calc(${referenceHeight} * var(--spine-scale))`
    : `${generatedHeight}px`;
  slot.style.setProperty('--spine-height', spineHeight);
  if (suppliedArt && !printEdition) {
    slot.style.setProperty('--spine-art-ratio', suppliedArt.ratio);
    slot.style.setProperty('--spine-width', 'var(--spine-art-width)');
  }

  const spine = document.createElement('button');
  spine.type = 'button';
  spine.className = 'shelf-book';
  spine.dataset.bookId = entry.id;
  spine.dataset.binding = finish.binding;
  spine.dataset.lettering = spineLettering[((seed ^ (seed >>> 8)) >>> 0) % spineLettering.length];
  spine.dataset.detail = spineDetails[((seed ^ (seed >>> 4)) >>> 0) % spineDetails.length];
  if (details.title.length > 14) spine.dataset.longTitle = '';
  spine.disabled = !libraryReady;
  spine.title = label;
  spine.setAttribute('aria-label', `Open ${label}`);
  if (current) spine.setAttribute('aria-current', 'true');

  if (completed) {
    const faceWidth = printEdition ? printEdition.thicknessMm * 0.81
      : suppliedArt ? Math.max(24, generatedHeight * suppliedArt.ratio) : generatedWidth;
    const sideBySide = details.author && faceWidth >= 25;
    const authorHeight = details.author && !sideBySide ? Math.min(90, Math.max(32, details.author.length * 5.5)) : 0;
    const wrapTitle = details.title.length > 27 && faceWidth >= (sideBySide ? 39 : 19);
    spine.style.setProperty('--spine-author-height', `${authorHeight}px`);
    spine.style.setProperty('--spine-title-chars', Math.max(1, details.title.length * (wrapTitle ? 0.34 : 0.57)));
    spine.style.setProperty('--spine-author-chars', Math.max(1, details.author.length * 0.58));
    if (sideBySide) spine.dataset.sideBySide = '';
    if (wrapTitle) spine.dataset.wrapTitle = '';
  }

  if (printEdition) {
    const { thicknessMm } = printEdition;
    spine.dataset.measured = '';
    slot.style.setProperty('--spine-face-width', `calc(${thicknessMm} * var(--spine-scale))`);
    slot.style.setProperty('--spine-width', 'var(--spine-face-width)');
    const measurements = printMeasurements(printEdition);
    spine.title = `${label}\n${measurements}`;
    spine.setAttribute('aria-description', measurements);
  }

  const spineUrl = suppliedArt?.url ?? printEdition?.spineUrl;
  const artwork = bookArt(entry, details);
  if (spineUrl) {
    const image = document.createElement('img');
    image.alt = '';
    image.className = 'spine-art';
    if (suppliedArt) image.classList.add('supplied-spine-art');
    image.loading = 'lazy';
    displayCover(image, spineUrl, () => window.chapterSpinePalette.apply(spine, artwork));
    spine.append(image);
  } else {
    window.chapterSpinePalette.apply(spine, artwork);
  }
  spine.append(span('spine-title', details.title));
  if (details.author) spine.append(span('spine-author', details.author));
  const cap = span('spine-cap', '');
  cap.setAttribute('aria-hidden', 'true');
  if (format === 'audiobook' || format === 'ebook') cap.append(bookIcon(formatIcons[format]));
  spine.append(cap);
  spine.addEventListener('click', () => open(spine));
  slot.append(spine);
  return slot;
}

function compareShelfBooks(first, second) {
  // A missing author belongs after named authors. Compare titles within each author.
  const firstAuthor = first.author.trim();
  const secondAuthor = second.author.trim();
  return Number(!firstAuthor) - Number(!secondAuthor)
    || shelfOrder.compare(firstAuthor, secondAuthor)
    || shelfOrder.compare(first.title, second.title);
}

function completedShelfItems(entries, makeSpine) {
  const groups = new Map();
  for (const entry of entries) {
    const series = seriesBooks.get(seriesBookKey(entry.book.title, entry.book.author));
    const key = series?.name ?? entry;
    if (!groups.has(key)) {
      groups.set(key, {
        series,
        sortBook: { author: entry.book.author, title: series?.shelfTitle ?? entry.book.title },
        books: [],
      });
    }
    groups.get(key).books.push({ entry, position: series?.position ?? 0 });
  }

  const sorted = [...groups.values()].sort((first, second) => compareShelfBooks(first.sortBook, second.sortBook)
    || (first.series?.seriesOrder ?? -1) - (second.series?.seriesOrder ?? -1));
  return sorted.map(({ series, books }) => {
    if (books.length === 1) return makeSpine(books[0].entry);

    const item = document.createElement('li');
    item.className = 'shelf-series';
    const volumes = document.createElement('ul');
    volumes.className = 'series-books';
    volumes.setAttribute('role', 'list');
    volumes.setAttribute('aria-label', series.name);
    volumes.append(...books.sort((first, second) => first.position - second.position)
      .map(({ entry }) => makeSpine(entry)));
    item.append(volumes);
    return item;
  });
}

function renderReadingShelf(status, shelfId) {
  const shelf = byId(shelfId);
  const entries = addedBooks.filter((entry) => entry.readingStatus === status);
  const open = status === 'completed' ? openBookReview : openBookEditor;
  const makeSpine = (entry) => shelfSpine(entry, entry.book, (spine) => open(entry, spine),
    false, status === 'completed');
  const items = status === 'completed' ? completedShelfItems(entries, makeSpine)
    : entries.sort((first, second) => compareShelfBooks(first.book, second.book)).map(makeSpine);
  if (!items.length) {
    const item = document.createElement('li');
    item.className = 'shelf-empty';
    item.textContent = 'No books on this shelf yet.';
    items.push(item);
  }
  shelf.replaceChildren(...items);
}

function commonGoalStream() {
  const localBook = activeEntry.id === originalId ? book : playbackBook(originalEntry);
  return hostedBooks.find((entry) => entry.id === 'hosted:common-goal' && sameBook(localBook, entry.book));
}

function alternateCommonGoalSource() {
  const stream = commonGoalStream();
  if (!stream) return;
  if (activeEntry.id === originalId) return stream;
  if (activeEntry.id === stream.id) return originalEntry;
}

function renderShelf() {
  const localAudiobooks = addedBooks.filter((entry) => bookFormat(entry) === 'audiobook');
  let audiobooks = [originalEntry, ...localAudiobooks, ...presetBooks, ...hostedBooks];
  const stream = commonGoalStream();
  if (stream) {
    const inLocalPlayer = activeEntry.id === originalId;
    const localAudio = inLocalPlayer ? fileKey || source?.ready : readProgress(originalEntry).fileKey;
    // Keep each source's saved position and bookmark. Only the shelf entry is shared.
    const preferLocal = localAudio && (inLocalPlayer || (activeEntry.id !== stream.id && lastListenedId !== stream.id));
    const hiddenId = preferLocal ? stream.id : originalId;
    audiobooks = audiobooks.filter(({ id }) => id !== hiddenId);
  }
  const sorted = audiobooks.map((entry) => {
    const current = entry.id === activeEntry.id;
    return { entry, current, details: current ? book : playbackBook(entry) };
  }).sort((first, second) => compareShelfBooks(first.details, second.details));
  const items = sorted.map(({ entry, current, details }) => {
    return shelfSpine(entry, details, (spine) => {
      if (canOpenPlayer(entry)) void openFromShelf(entry, spine);
      else openBookEditor(entry, spine);
    }, current);
  });
  byId('bookshelf').replaceChildren(...items);
  for (const [status, id] of Object.entries(readingShelves)) renderReadingShelf(status, id);
  const count = audiobooks.length + addedBooks.length - localAudiobooks.length;
  byId('libraryCount').textContent = `${count} ${count === 1 ? 'book' : 'books'}`;
  byId('addBook').disabled = !libraryReady;
  renderContinueBook();
}

function renderContinueBook() {
  const button = byId('continueBook');
  const last = [originalEntry, ...addedBooks, ...presetBooks, ...hostedBooks].find(({ id }) => id === lastListenedId);
  const entry = last && canOpenPlayer(last) ? last : activeEntry;
  const current = entry.id === activeEntry.id;
  const saved = readProgress(entry);
  const hasAudio = current ? fileKey || source?.ready : saved.fileKey || entry.streamUrl;
  button.hidden = !libraryReady || (!hasAudio && entry.id !== lastListenedId);
  button.dataset.bookId = entry.id;
  if (button.hidden) return;
  const details = current ? book : playbackBook(entry, saved);
  displayCover(byId('continueBookCover'), bookArt(entry, details));
  byId('continueBookTitle').textContent = details.title;
  renderContinuePosition(entry, saved);
}

function renderContinuePosition(entry, saved) {
  const current = entry.id === activeEntry.id;
  const state = saved ?? (current ? {} : readProgress(entry));
  const details = current ? book : playbackBook(entry, state);
  const total = current ? duration() : details.duration;
  const savedPosition = Number.isFinite(state.position) ? state.position : 0;
  const elapsed = Math.max(0, Math.min(current ? position : savedPosition, total));
  const chapter = details.chapters.findLast(({ at }) => at <= elapsed && at < total);
  const hasAudio = (current ? fileKey || source?.ready : state.fileKey) || entry.streamUrl;
  let label = elapsed >= total ? 'Finished · Play again' : formatTime(elapsed);
  if (elapsed < total && chapter && chapter.name !== 'Full audiobook') label = `${chapter.name} · ${label}`;
  if (!hasAudio) label += ' · Reattach audio';
  const display = byId('continueBookPosition');
  if (display.textContent !== label) display.textContent = label;
}

function bookSelectionKey(key) {
  return libraryScope ? `${key}:${libraryScope}` : key;
}

function rememberActiveBook(id) {
  try {
    if (libraryScope !== null) localStorage.setItem(bookSelectionKey(activeBookKey), id);
  } catch {
    // Per-book playback can continue when the last selection cannot be saved.
  }
}

function rememberListening(id) {
  if (lastListenedId === id) return;
  lastListenedId = id;
  try {
    if (libraryScope !== null) localStorage.setItem(bookSelectionKey(listenedBookKey), lastListenedId);
  } catch {
    // Keep the current session's Continue card even if browser storage is unavailable.
  }
  if (document.documentElement.dataset.view === 'library') renderContinueBook();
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
  const editions = readBookCatalog('books.json');
  const streams = hostedPath ? readBookCatalog('/api/books', { cache: 'no-store', redirect: 'error' }) : [];
  let lastId;
  try {
    const account = hostedPath ? await deviceLibrary.connectAccount() : null;
    if (account) libraryStore = account;
    libraryScope = account?.accountId ?? '';
    try {
      lastId = localStorage.getItem(bookSelectionKey(activeBookKey));
      lastListenedId = localStorage.getItem(bookSelectionKey(listenedBookKey));
    } catch { /* The account library still works. */ }
    addedBooks = (account?.books ?? await deviceLibrary.list()).filter((entry) =>
      typeof entry?.id === 'string' && entry.id !== originalId
      && typeof entry.book?.title === 'string' && entry.book.title.trim() && typeof entry.book.author === 'string');
    byId('libraryTools').hidden = false;
    byId('importLibrary').hidden = !account;
    byId('importDeviceLibrary').hidden = !account;
    byId('signOutChapter').hidden = !account;
    byId('chapterAccount').hidden = !account;
    if (account) byId('chapterAccount').textContent = `Signed in as ${account.email}`;
    libraryReady = true;
  } catch {
    const status = byId('libraryStatus');
    status.textContent = libraryScope === null ? 'Sign in or reconnect to open your account library.'
      : 'Chapter couldn’t open saved storage. You can still play audio in this session.';
  }
  const [published, hosted] = await Promise.all([editions, streams]);
  const streamedIds = new Set(hosted.map(({ id }) => id));
  presetBooks = published.filter(({ id }) => id !== 'common-goal' && !streamedIds.has(id))
    .map((entry) => editionEntry(entry, 'preset'));
  hostedBooks = hosted.map((entry) => ({
    ...editionEntry(entry, 'hosted'),
    streamUrl: new URL(`/api/audio/${entry.id}`, location.origin).href,
  }));
  const selected = [...addedBooks, ...presetBooks, ...hostedBooks].find((entry) => entry.id === lastId && canOpenPlayer(entry));
  if (libraryScope !== null) {
    loadProgress(originalEntry);
    renderBook();
    if (selected) activateBook(selected);
    else void restoreAudio();
  }
  const previous = selected ?? originalEntry;
  if (!lastListenedId && readProgress(previous).fileKey) rememberListening(previous.id);
  renderShelf();
}

function portableBook({ cover, audioSaveFailed, ...entry }) {
  return { ...entry, format: entry.format ?? (isValidBook(entry.book) ? 'audiobook' : null) };
}

async function importIntoAccount(getBooks, onImported) {
  if (!libraryStore.accountId || byId('libraryTools').getAttribute('aria-busy') === 'true') return;
  const tools = byId('libraryTools');
  const status = byId('libraryStatus');
  tools.setAttribute('aria-busy', 'true');
  status.textContent = 'Reading your import…';
  let added = 0;
  let skipped = 0;
  try {
    const books = await getBooks();
    if (!Array.isArray(books) || !books.length) throw new Error('This file or browser has no books to import.');
    if (books.some((entry) => !entry || typeof (entry.book ?? entry).title !== 'string')) {
      throw new Error('Choose a Chapter JSON file containing books with titles.');
    }
    for (let offset = 0; offset < books.length; offset += 100) {
      const result = await libraryStore.importBooks(books.slice(offset, offset + 100));
      added += result.added;
      skipped += result.skipped;
    }
    addedBooks = await libraryStore.list();
    const notice = onImported ? await onImported(books) : '';
    status.textContent = `Imported ${added} ${added === 1 ? 'book' : 'books'}. Skipped ${skipped} already in your library or repeated in the import.${notice}`;
  } catch (error) {
    if (added) {
      addedBooks = await libraryStore.list().catch(() => addedBooks);
      status.textContent = `Imported ${added} books before the import stopped. You can retry without creating duplicates. ${error.message}`;
    } else status.textContent = error.message || 'Chapter couldn’t import this library.';
  } finally {
    tools.setAttribute('aria-busy', 'false');
    renderShelf();
  }
}

async function importDeviceBooks() {
  return importIntoAccount(async () => {
    const entries = await deviceLibrary.list();
    return entries.map(portableBook);
  }, async (entries) => {
    const ids = new Set(addedBooks.map(({ id }) => id));
    let incomplete = false;
    for (const { id } of entries) {
      if (!ids.has(id)) continue;
      try {
        const audioRecord = await deviceLibrary.readAudio(id);
        if (audioRecord && !await libraryStore.readAudio(id)) await libraryStore.writeAudio(id, audioRecord);
        const prior = localStorage.getItem(legacyProgressKey(id));
        if (prior && !localStorage.getItem(progressKey(id))) localStorage.setItem(progressKey(id), prior);
      } catch {
        incomplete = true;
      }
    }
    return incomplete ? ' Some audio or progress couldn’t be copied from this browser.' : '';
  });
}

async function exportLibrary() {
  const status = byId('libraryStatus');
  try {
    const entries = await libraryStore.list();
    const file = new Blob([JSON.stringify({ books: entries.map(portableBook) }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(file);
    const download = document.createElement('a');
    download.href = url;
    download.download = 'chapter-library.json';
    download.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = 'Downloaded your library as JSON.';
  } catch {
    status.textContent = 'Chapter couldn’t export your library. Try again.';
  }
}

function stopBookLookup() {
  if (lookup && bookSearchStatus.textContent === 'Searching Open Library…') bookSearchStatus.textContent = '';
  lookup?.abort();
  lookup = null;
  byId('searchBooks').removeAttribute('aria-disabled');
  byId('retryBookDetails').removeAttribute('aria-disabled');
  byId('confirmAddBook').disabled = false;
}

function showBookSearch() {
  stopBookLookup();
  bookSearchForm.hidden = false;
  bookEditor.hidden = true;
  byId('searchBookTitle').focus();
}

function bookSearchValues() {
  return {
    title: byId('searchBookTitle').value.trim(),
    author: byId('searchBookAuthor').value.trim(),
    isbn: byId('searchBookIsbn').value.trim(),
  };
}

function metadataFields(details = {}) {
  return {
    newBookTitle: details.title ?? '',
    newBookAuthor: details.author ?? '',
    newBookDescription: details.description ?? '',
    newBookCategories: (details.categories ?? []).join('\n'),
    newBookPublicationDate: details.publicationDate ?? '',
    newBookIsbn: details.isbn ?? '',
  };
}

function renderEditorCover() {
  const image = byId('newBookCoverPreview');
  displayCover(image, chosenMetadata?.coverUrl);

  const source = byId('newBookSource');
  source.hidden = !chosenMetadata?.sourceUrl;
  if (chosenMetadata?.sourceUrl) source.href = chosenMetadata.sourceUrl;
  else source.removeAttribute('href');

  const edition = editingEntry && completedPrintEdition(editingEntry);
  const editionInfo = byId('newBookPrintEdition');
  editionInfo.hidden = !edition;
  if (edition) {
    const suppliedArt = findSuppliedSpineArt(editingEntry.book, edition);
    byId('newBookPrintMeasurements').textContent = `${printMeasurements(edition)} · ISBN ${edition.isbn}${suppliedArt ? ' · Supplied spine art' : ''}`;
    byId('newBookPrintSource').href = edition.dimensionSource;
    const spineSource = byId('newBookSpineSource');
    spineSource.hidden = suppliedArt || !edition.artSource;
    if (!spineSource.hidden) spineSource.href = edition.artSource;
    else spineSource.removeAttribute('href');
  }
}

function renderEditorAudio() {
  const hasPlaybackDetails = editingEntry && isValidBook(editingEntry.book);
  byId('newBookAudioField').hidden = bookType.value !== 'audiobook' || hasPlaybackDetails;
  byId('openLibraryBookAudio').hidden = bookType.value !== 'audiobook' || !editingEntry || !canOpenPlayer(editingEntry);
}

function showBookDetails(metadata) {
  stopBookLookup();
  chosenMetadata = metadata;
  incompleteMatch = null;
  bookEditor.reset();
  byId('optionalBookDetails').open = false;
  for (const [id, value] of Object.entries(metadataFields(metadata))) byId(id).value = value;
  bookType.value = editingEntry ? bookFormat(editingEntry) ?? '' : '';
  bookType.required = !editingEntry || bookFormat(editingEntry) !== null;
  byId('newBookStatus').value = editingEntry?.readingStatus ?? '';
  bookEditorStatus.textContent = '';
  byId('backToBookSearch').hidden = Boolean(editingEntry);
  byId('deleteLibraryBook').hidden = !editingEntry;
  byId('retryBookDetails').hidden = true;
  byId('confirmAddBook').textContent = editingEntry ? 'Save changes' : 'Add to library';
  renderEditorCover();
  renderEditorAudio();
  bookSearchForm.hidden = true;
  bookEditor.hidden = false;
  byId('newBookTitle').focus();
}

function openBookEditor(entry, trigger) {
  if (bookDialog.open || addingBook || removingBook) return;
  editingEntry = entry;
  dialogReturnFocus = trigger;
  dialogAnnouncement = '';
  byId('libraryStatus').textContent = '';
  byId('addBookHeading').textContent = entry ? 'Edit book' : 'Add a book';
  if (entry) {
    const details = entry.id === activeEntry.id ? book : playbackBook(entry);
    showBookDetails({ ...entry, ...details, coverUrl: bookArt(entry, details) });
  } else {
    bookSearchForm.reset();
    bookSearchResults.replaceChildren();
    bookSearchStatus.textContent = '';
    showBookSearch();
  }
  bookDialog.showModal();
  byId(entry ? 'newBookTitle' : 'searchBookTitle').focus();
}

function renderReviewCover(entry) {
  const controller = new AbortController();
  reviewCoverLookup = controller;
  const { signal } = controller;
  const image = byId('reviewBookCover');
  image.alt = `Front cover of ${entry.book.title}`;
  const bundled = [...presetBooks, ...hostedBooks].find(({ book }) => sameBook(book, entry.book));
  const metadata = window.chapterBookMetadata;
  const isbnCover = metadata.isbnCover(entry.isbn || completedPrintEdition(entry)?.isbn);
  const candidates = [...new Set([bookArt(entry), bundled?.coverUrl, isbnCover].filter(Boolean))];

  function tryNextCover() {
    if (signal.aborted) return;
    const next = candidates.shift();
    if (next) {
      displayCover(image, next, tryNextCover);
    } else {
      void metadata.findCover(entry.book, { signal }).then((cover) => {
        if (cover && !signal.aborted) displayCover(image, cover);
      }).catch(() => {
        // A missing or unavailable cover must not get in the way of reading or saving a review.
      });
    }
  }

  displayCover(image, '');
  tryNextCover();
}

function openBookReview(entry, trigger) {
  if (reviewDialog.open || bookDialog.open || !libraryReady) return;
  reviewEntry = addedBooks.find(({ id }) => id === entry.id);
  if (!reviewEntry) return;
  reviewTrigger = trigger;
  const { book, rating, review } = reviewEntry;
  byId('reviewBookTitle').textContent = book.title;
  byId('reviewBookAuthor').textContent = book.author;
  byId('reviewBookAuthor').hidden = !book.author;
  byId('bookReviewText').value = typeof review === 'string' ? review : '';
  byId('bookReviewStatus').textContent = '';
  for (const radio of ratingControls) radio.checked = Number(radio.value) === rating;
  updateReviewControls();
  reviewDialog.showModal();
  reviewDialog.scrollTop = 0;
  byId('reviewBookTitle').focus({ preventScroll: true });
  renderReviewCover(reviewEntry);
}

function updateReviewControls() {
  for (const radio of ratingControls) radio.disabled = savingReview;
  byId('clearBookRating').disabled = savingReview || !ratingControls.some((radio) => radio.checked);
  byId('bookReviewText').readOnly = savingReview;
  for (const id of ['closeBookReview', 'editReviewedBook', 'saveBookReview']) byId(id).disabled = savingReview;
}

async function saveBookReview(event) {
  event.preventDefault();
  if (!reviewEntry || savingReview) return;
  const { id } = reviewEntry;
  const selected = ratingControls.find((radio) => radio.checked);
  const rating = selected ? Number(selected.value) : null;
  const review = byId('bookReviewText').value.trim();
  const status = byId('bookReviewStatus');
  savingReview = true;
  updateReviewControls();
  status.textContent = 'Saving review…';
  try {
    reviewEntry = await libraryStore.update(id, { rating, review });
    replacePersonalBook(reviewEntry);
    if (activeEntry.id === id) activeEntry = reviewEntry;
    status.textContent = 'Review saved.';
  } catch (error) {
    status.textContent = error?.message || 'Chapter couldn’t save your review. Try again.';
  } finally {
    savingReview = false;
    updateReviewControls();
  }
}

async function searchForBooks(event) {
  event.preventDefault();
  if (lookup) return;
  const controller = new AbortController();
  lookup = controller;
  bookSearchResults.replaceChildren();
  bookSearchStatus.textContent = 'Searching Open Library…';
  byId('searchBooks').setAttribute('aria-disabled', 'true');
  try {
    const results = await window.chapterBookMetadata.search(bookSearchValues(), { signal: controller.signal });
    if (lookup !== controller) return;
    for (const result of results) {
      const label = [result.publicationDate, result.editionFormat].filter(Boolean).join(' · ');
      const button = bookSearchResult(result, label);
      const item = document.createElement('li');
      item.append(button);
      bookSearchResults.append(item);
      button.addEventListener('click', () => {
        showBookDetails(result);
        void fetchBookDetails(result);
      });
    }
    bookSearchStatus.textContent = results.length
      ? `${results.length} ${results.length === 1 ? 'match' : 'matches'}. Choose your book.`
      : 'No matches found. Try another title, author, or ISBN, or enter the book manually.';
  } catch (error) {
    if (lookup === controller) bookSearchStatus.textContent = error?.message || 'Search failed. Try again or enter the book manually.';
  } finally {
    if (lookup === controller) stopBookLookup();
  }
}

function applyBookDetails(details) {
  const previous = metadataFields(chosenMetadata);
  for (const [id, value] of Object.entries(metadataFields(details))) {
    const field = byId(id);
    if (field.value === previous[id]) field.value = value;
  }
  chosenMetadata = details;
  renderEditorCover();
}

async function fetchBookDetails(match) {
  if (lookup) return;
  const controller = new AbortController();
  lookup = controller;
  byId('confirmAddBook').disabled = true;
  byId('retryBookDetails').setAttribute('aria-disabled', 'true');
  bookEditorStatus.textContent = 'Fetching book details…';
  try {
    const details = await window.chapterBookMetadata.details(match, { signal: controller.signal });
    if (lookup !== controller) return;
    applyBookDetails(details);
    incompleteMatch = null;
    byId('retryBookDetails').hidden = true;
    bookEditorStatus.textContent = '';
  } catch (error) {
    if (lookup !== controller) return;
    if (error?.partialMetadata) applyBookDetails(error.partialMetadata);
    incompleteMatch = match;
    byId('retryBookDetails').hidden = false;
    bookEditorStatus.textContent = 'Some details couldn’t be loaded. Retry or fill them in yourself.';
  } finally {
    if (lookup === controller) stopBookLookup();
  }
}

function setEditorBusy(busy) {
  for (const id of ['confirmAddBook', 'cancelAddBook', 'deleteLibraryBook', 'openLibraryBookAudio',
    'backToBookSearch', 'retryBookDetails']) byId(id).disabled = busy;
}

function finishEditor(entry, message) {
  renderShelf();
  if (document.documentElement.dataset.view === 'library') {
    const shelf = byId(readingShelves[entry.readingStatus]);
    dialogReturnFocus = [...shelf.querySelectorAll('[data-book-id]')]
      .find((button) => button.dataset.bookId === entry.id) ?? byId('addBook');
  }
  dialogAnnouncement = message;
  bookDialog.close();
}

async function findCoverForNewBook(book, isbn) {
  if (!navigator.onLine) return '';
  const controller = new AbortController();
  // Cover lookup is optional, so an unavailable catalog should only briefly delay saving.
  const timeout = setTimeout(() => controller.abort(), 2500);
  try {
    return await window.chapterBookMetadata.findCover({ ...book, isbn }, { signal: controller.signal });
  } catch {
    return '';
  } finally {
    clearTimeout(timeout);
  }
}

async function saveLibraryBook(event) {
  event.preventDefault();
  if (addingBook || removingBook || lookup || !libraryReady) return;
  const title = byId('newBookTitle').value.trim();
  const author = byId('newBookAuthor').value.trim();
  const format = bookType.value || null;
  const readingStatus = byId('newBookStatus').value;
  const validFormat = Object.hasOwn(bookFormats, format) || (format === null && editingEntry?.format === null);
  if (!title || !validFormat || !Object.hasOwn(readingShelves, readingStatus)) {
    bookEditorStatus.textContent = 'Enter a title and choose a book type and reading status.';
    if (!title) byId('newBookTitle').focus();
    return;
  }

  const previous = editingEntry;
  const details = previous && !previous.format ? playbackBook(previous) : undefined;
  const changes = {
    book: { ...details, title, author },
    format,
    readingStatus,
    description: byId('newBookDescription').value.trim(),
    categories: [...new Set(byId('newBookCategories').value.split('\n').map((name) => name.trim()).filter(Boolean))],
    publicationDate: byId('newBookPublicationDate').value.trim(),
    isbn: byId('newBookIsbn').value.trim(),
    coverUrl: previous ? previous.coverUrl ?? '' : chosenMetadata?.coverUrl ?? '',
    sourceUrl: chosenMetadata?.sourceUrl ?? '',
  };
  const file = byId('newBookAudioField').hidden ? null : byId('newBookAudio').files[0];
  const record = file ? audioRecord(file) : undefined;
  const url = file ? URL.createObjectURL(file) : null;
  addingBook = true;
  setEditorBusy(true);
  try {
    if (url) {
      bookEditorStatus.textContent = 'Checking your audiobook…';
      const [measured, metadata] = await Promise.all([checkAudio(url, false), readFileMetadata(file)]);
      record.metadata = metadata;
      changes.book.duration = Math.ceil(measured);
      const chapters = audioMetadata.guide(metadata, measured);
      changes.book.chapters = chapters.length ? chapters : [{ at: 0, name: 'Full audiobook' }];
    }
    if (!previous && !changes.coverUrl && navigator.onLine) {
      bookEditorStatus.textContent = 'Looking for the book cover…';
      changes.coverUrl = await findCoverForNewBook(changes.book, changes.isbn);
    }
    bookEditorStatus.textContent = 'Saving to your library…';
    let entry;
    if (previous) {
      entry = await libraryStore.update(previous.id, changes, record);
      replacePersonalBook(entry);
      if (activeEntry.id === entry.id && canOpenPlayer(entry)) {
        activeEntry = entry;
        book = { ...book, title: entry.book.title, author: entry.book.author };
        saveProgress();
        renderBook();
        updateMediaMetadata();
      } else if (activeEntry.id === entry.id) {
        activateBook(originalEntry);
        rememberActiveBook(originalId);
        showPhoneView('library', false);
      }
    } else {
      const id = crypto.randomUUID?.() ?? `book-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      entry = await libraryStore.add({ id, ...changes }, record);
      addedBooks.push(entry);
    }
    requestPersistentStorage();
    const destination = libraryStore.accountId ? 'to your account' : 'on this device';
    const audioWarning = entry.audioSaveFailed ? ' The audio couldn’t be saved. Attach it again from the player.' : '';
    finishEditor(entry, `${title} saved ${destination}.${audioWarning}`);
  } catch (error) {
    bookEditorStatus.textContent = error?.name === 'QuotaExceededError'
      ? 'There isn’t enough app storage. Try saving the book without an audio file.'
      : error?.message || 'Chapter couldn’t save this book on this device.';
  } finally {
    if (url) URL.revokeObjectURL(url);
    addingBook = false;
    setEditorBusy(false);
  }
}

async function removeFromShelf(entry, fromEditor = false) {
  if (!entry || !isPersonalBook(entry) || addingBook || removingBook || removingAudio) return;
  const { id } = entry;
  const details = id === activeEntry.id ? book : playbackBook(entry);
  const warning = isValidBook(details) ? ' Its saved audio, position, and bookmark will also be removed.' : '';
  const destination = libraryStore.accountId ? 'your Chapter account' : 'this device’s Chapter library';
  if (!window.confirm(`Remove “${details.title}” from ${destination}?${warning}`)) return;

  removingBook = true;
  byId('removeBook').disabled = true;
  if (fromEditor) setEditorBusy(true);
  try {
    await libraryStore.remove(id);
    addedBooks = addedBooks.filter((entry) => entry.id !== id);
    if (activeEntry.id === id) {
      activateBook(originalEntry);
      rememberActiveBook(originalId);
    }
    if (coverUrls.has(id)) {
      URL.revokeObjectURL(coverUrls.get(id));
      coverUrls.delete(id);
    }
    try {
      localStorage.removeItem(progressKey(id));
      if (lastListenedId === id) {
        lastListenedId = null;
        localStorage.removeItem(bookSelectionKey(listenedBookKey));
      }
    } catch {
      // The book and its media have already been removed from the library.
    }
    const message = `Book removed from ${destination}.`;
    showPhoneView('library', !fromEditor);
    if (fromEditor) {
      dialogReturnFocus = byId('addBook');
      dialogAnnouncement = message;
      bookDialog.close();
    } else byId('libraryStatus').textContent = message;
  } catch {
    const message = fromEditor ? bookEditorStatus : byId('formMessage');
    message.textContent = 'Chapter couldn’t remove this book. Try again.';
  } finally {
    removingBook = false;
    byId('removeBook').disabled = false;
    if (fromEditor) setEditorBusy(false);
  }
}

fileInput.addEventListener('change', () => {
  const [file] = fileInput.files;
  fileInput.value = '';
  void importAudio(file);
});

byId('exportLibrary').addEventListener('click', () => void exportLibrary());
byId('importLibrary').addEventListener('click', () => byId('libraryImportFile').click());
byId('libraryImportFile').addEventListener('change', (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (file) void importIntoAccount(async () => {
    if (file.size > 10_000_000) throw new Error('This import file is larger than 10 MB.');
    try { return JSON.parse(await file.text())?.books; }
    catch { throw new Error('Choose a valid Chapter JSON file.'); }
  });
});
byId('importDeviceLibrary').addEventListener('click', () => {
  if (window.confirm('Copy the books saved in this browser into your signed-in Chapter account?')) void importDeviceBooks();
});

async function checkAccountSession() {
  if (!libraryStore.accountId || document.visibilityState === 'hidden') return;
  try { await libraryStore.checkSession(); }
  catch (error) {
    if (error.status === 401 || error.status === 403 || error.status === 404) location.reload();
  }
}

window.addEventListener('pageshow', (event) => { if (event.persisted) void checkAccountSession(); });
document.addEventListener('visibilitychange', () => void checkAccountSession());

function showPhoneView(view, moveFocus = true) {
  byId('main').dataset.phoneView = view;
  document.documentElement.dataset.view = view;
  document.title = view === 'library' ? 'Chapter · Personal library' : `${book.title} — Chapter`;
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
byId('continueBook').addEventListener('click', (event) => {
  const { bookId } = event.currentTarget.dataset;
  const entry = [originalEntry, ...addedBooks, ...presetBooks, ...hostedBooks].find(({ id }) => id === bookId);
  if (entry) void openFromShelf(entry);
});
byId('addBook').addEventListener('click', (event) => openBookEditor(null, event.currentTarget));
reviewForm.addEventListener('submit', saveBookReview);
reviewForm.addEventListener('input', () => {
  byId('bookReviewStatus').textContent = '';
  updateReviewControls();
});
byId('clearBookRating').addEventListener('click', () => {
  for (const radio of ratingControls) radio.checked = false;
  byId('bookReviewStatus').textContent = '';
  ratingControls[0].focus();
  updateReviewControls();
});
byId('closeBookReview').addEventListener('click', () => reviewDialog.close());
byId('editReviewedBook').addEventListener('click', () => {
  const entry = reviewEntry;
  const trigger = reviewTrigger;
  reviewDialog.close();
  if (entry) openBookEditor(entry, trigger);
});
reviewDialog.addEventListener('cancel', (event) => { if (savingReview) event.preventDefault(); });
reviewDialog.addEventListener('close', () => {
  if (reviewDialog.open) return;
  reviewCoverLookup?.abort();
  reviewCoverLookup = null;
  displayCover(byId('reviewBookCover'), '');
  if (!bookDialog.open) reviewTrigger?.focus();
  reviewEntry = null;
  reviewTrigger = null;
});
byId('editLibraryBook').addEventListener('click', (event) => openBookEditor(activeEntry, event.currentTarget));
bookSearchForm.addEventListener('submit', (event) => void searchForBooks(event));
byId('enterBookManually').addEventListener('click', () => showBookDetails(bookSearchValues()));
byId('backToBookSearch').addEventListener('click', showBookSearch);
byId('retryBookDetails').addEventListener('click', () => {
  if (incompleteMatch) void fetchBookDetails(incompleteMatch);
});
bookType.addEventListener('change', renderEditorAudio);
byId('newBookAudio').addEventListener('change', async (event) => {
  const input = event.currentTarget;
  const [file] = input.files;
  if (!file) return;
  const metadata = await readFileMetadata(file);
  if (!metadata || !bookDialog.open || input.files[0] !== file || byId('newBookAudioField').hidden) return;
  for (const [field, value] of [['newBookTitle', metadata.title], ['newBookAuthor', metadata.author]]) {
    const control = byId(field);
    if (!control.value.trim() && value) control.value = value;
  }
});
bookEditor.addEventListener('submit', (event) => void saveLibraryBook(event));
byId('cancelAddBook').addEventListener('click', () => bookDialog.close());
bookDialog.addEventListener('cancel', (event) => {
  if (addingBook || removingBook) event.preventDefault();
});
bookDialog.addEventListener('close', () => {
  if (bookDialog.open) return;
  stopBookLookup();
  dialogReturnFocus?.focus();
  dialogReturnFocus = null;
  if (dialogAnnouncement) {
    const messageId = document.documentElement.dataset.view === 'library' ? 'libraryStatus' : 'formMessage';
    byId(messageId).textContent = dialogAnnouncement;
    dialogAnnouncement = '';
  }
});
byId('openLibraryBookAudio').addEventListener('click', () => {
  if (!editingEntry || !canOpenPlayer(editingEntry)) return;
  dialogReturnFocus = null;
  bookDialog.close();
  if (document.documentElement.dataset.view !== 'library') showPhoneView('library', false);
  void openFromShelf(editingEntry);
});
byId('deleteLibraryBook').addEventListener('click', () => void removeFromShelf(editingEntry, true));
byId('removeBook').addEventListener('click', () => void removeFromShelf(activeEntry));

byId('import').addEventListener('click', () => fileInput.click());
byId('switchAudioSource').addEventListener('click', () => {
  if (removingAudio || removingBook) return;
  const alternative = alternateCommonGoalSource();
  if (!alternative) return;
  activateBook(alternative);
  rememberActiveBook(alternative.id);
});
byId('importTop').addEventListener('click', () => {
  if (phoneLayout.matches) showPhoneView('listen', false);
  fileInput.click();
});

function togglePlayback() {
  if (!source && activeEntry.streamUrl) void restoreAudio();
  else if (!source && !removingAudio) fileInput.click();
  else if (!source) return;
  else if (!source.ready) setStatus('The audio is still opening.');
  else if (audio.paused) void playAudio();
  else audio.pause();
}

byId('play').addEventListener('click', togglePlayback);
byId('miniPlay').addEventListener('click', togglePlayback);
byId('miniListen').addEventListener('click', () => showPhoneView('listen'));

scrubber.addEventListener('input', () => {
  previewPosition = Math.min(Number(scrubber.value), duration());
  renderScrubber(previewPosition, duration());
});
scrubber.addEventListener('change', () => {
  const value = scrubber.value;
  previewPosition = null;
  seek(value);
});
scrubber.addEventListener('pointercancel', () => {
  previewPosition = null;
  updateProgress();
});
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
byId('useEmbeddedChapters').addEventListener('click', () => {
  if (!source?.ready || !source.chapters?.length) return;
  byId('editDuration').value = formatTime(Math.ceil(duration()));
  const field = byId('editChapters');
  field.value = formatChapterGuide(source.chapters);
  byId('formMessage').textContent = 'Embedded chapters loaded. Save book details to apply them.';
  field.focus();
});
byId('resetBook').addEventListener('click', () => {
  if (!window.confirm('Restore Common Goal, its chapter guide and its starting position?')) return;
  if (!sameBook(book, preset)) bookmark = null;
  if (timer?.chapter !== undefined) clearTimer('Chapter sleep timer canceled.');
  book = preset;
  audioGuide = null;
  seek(presetPosition);
  renderBook();
  byId('formMessage').textContent = 'Common Goal details restored.';
});
byId('clearAudio').addEventListener('click', removeAudio);

audio.addEventListener('loadedmetadata', onAudioReady);
audio.addEventListener('playing', () => {
  if (source?.ready) rememberListening(activeEntry.id);
});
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
