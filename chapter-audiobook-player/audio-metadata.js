'use strict';

window.chapterAudioMetadata = (() => {
  const metadataLimit = 16 * 1024 * 1024;
  const chapterLimit = 1000;
  const utf8 = new TextDecoder();

  async function readBytes(file, offset, length) {
    return new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());
  }

  const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = (bytes, offset) => view(bytes).getUint32(offset);
  const u64 = (bytes, offset) => u32(bytes, offset) * 2 ** 32 + u32(bytes, offset + 4);
  const code = (bytes, offset) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  const clean = (value) => value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 200);

  function syncSafe(bytes, offset) {
    const size = bytes.subarray(offset, offset + 4);
    if (size.length !== 4 || size.some((byte) => byte > 127)) throw new Error('Invalid ID3 size');
    return size.reduce((total, byte) => total * 128 + byte, 0);
  }

  function undoUnsync(bytes) {
    return bytes.filter((byte, index) => !(byte === 0 && bytes[index - 1] === 255));
  }

  function id3Text(bytes) {
    if (!bytes?.length) return '';
    const encodings = ['windows-1252', 'utf-16le', 'utf-16be', 'utf-8'];
    let encoding = encodings[bytes[0]];
    if (!encoding) return '';
    if (bytes[0] === 1 && bytes[1] === 0xfe && bytes[2] === 0xff) encoding = 'utf-16be';
    return clean(new TextDecoder(encoding).decode(bytes.subarray(1, 2049)).split('\0', 1)[0]);
  }

  function* frames(bytes, version, tagUnsync = false) {
    for (let start = 0; start + 10 <= bytes.length;) {
      const id = code(bytes, start);
      if (!/^[A-Z0-9]{4}$/.test(id)) break;
      const size = version === 4 ? syncSafe(bytes, start + 4) : u32(bytes, start + 4);
      const end = start + 10 + size;
      if (end > bytes.length) break;
      const flags = bytes[start + 9];
      const unsupported = version === 4 ? flags & 0x4c : flags & 0xe0;
      if (!unsupported) {
        let data = bytes.subarray(start + 10, end);
        if (version === 4 && (tagUnsync || (flags & 2))) data = undoUnsync(data);
        if (version === 4 && (flags & 1)) data = data.subarray(4);
        yield { id, data };
      }
      start = end;
    }
  }

  async function readId3(file, header) {
    const version = header[3];
    if (version !== 3 && version !== 4) return null;
    const size = syncSafe(header, 6);
    if (size > metadataLimit || size + 10 > file.size) return null;
    let bytes = await readBytes(file, 10, size);
    const unsync = Boolean(header[5] & 0x80);
    if (version === 3 && unsync) bytes = undoUnsync(bytes);
    if (header[5] & 0x40) {
      const skip = version === 4 ? syncSafe(bytes, 0) : u32(bytes, 0) + 4;
      bytes = bytes.subarray(skip);
    }
    const tags = new Map();
    const chapters = [];
    // CHAP contains a millisecond start followed by optional nested title frames.
    for (const { id, data } of frames(bytes, version, unsync)) {
      if (['TALB', 'TIT2', 'TPE1', 'TPE2', 'TCOM'].includes(id) && !tags.has(id)) tags.set(id, id3Text(data));
      if (id !== 'CHAP' || chapters.length >= chapterLimit) continue;
      const start = data.indexOf(0) + 1;
      if (!start || start + 16 > data.length) continue;
      const nested = frames(data.subarray(start + 16), version);
      let name = '';
      for (const frame of nested) {
        if (frame.id === 'TIT2') { name = id3Text(frame.data); break; }
      }
      chapters.push({ at: u32(data, start) / 1000, name });
    }
    return {
      title: tags.get('TALB') || tags.get('TIT2'),
      author: tags.get('TCOM') || tags.get('TPE2') || tags.get('TPE1'),
      chapters,
    };
  }

  function boxHeader(bytes, start, end) {
    if (bytes.length < 8) return null;
    const shortSize = u32(bytes, 0);
    const headerSize = shortSize === 1 ? 16 : 8;
    if (bytes.length < headerSize) return null;
    const size = shortSize === 1 ? u64(bytes, 8) : shortSize || end - start;
    if (!Number.isSafeInteger(size) || size < headerSize || size > end - start) return null;
    return { type: code(bytes, 4), start: start + headerSize, end: start + size };
  }

  function* boxes(bytes, start = 0) {
    for (let offset = start; offset + 8 <= bytes.length;) {
      const box = boxHeader(bytes.subarray(offset, offset + 16), offset, bytes.length);
      if (!box) break;
      yield { type: box.type, data: bytes.subarray(box.start, box.end) };
      offset = box.end;
    }
  }

  function child(bytes, type, start = 0) {
    if (!bytes) return undefined;
    for (const box of boxes(bytes, start)) if (box.type === type) return box.data;
  }

  function mp4Text(tags, oneTag) {
    const data = child(child(tags, oneTag), 'data');
    if (!data || data.length < 8) return '';
    const kind = u32(data, 0);
    if (kind !== 1 && kind !== 2) return '';
    const decoder = kind === 1 ? utf8 : new TextDecoder('utf-16be');
    return clean(decoder.decode(data.subarray(8, 8 + 2048)));
  }

  function neroChapters(data) {
    if (!data) return [];
    const countOffset = data[0] === 0 ? 4 : 8;
    let offset = countOffset + 1;
    const chapters = [];
    for (let index = 0; index < data[countOffset]; index++) {
      if (offset + 9 > data.length) return [];
      const length = data[offset + 8];
      const end = offset + 9 + length;
      if (end > data.length) return [];
      const at = u64(data, offset) / 10_000_000;
      chapters.push({ at, name: clean(utf8.decode(data.subarray(offset + 9, end))) });
      offset = end;
    }
    return chapters;
  }

  function tableCount(data, offset, rowSize) {
    if (!data || data.length < offset + 4) return 0;
    const count = u32(data, offset);
    return count <= chapterLimit && offset + 4 + count * rowSize <= data.length ? count : 0;
  }

  function chapterTimes(stts, count, timescale) {
    const starts = [];
    let time = 0;
    const rows = tableCount(stts, 4, 8);
    for (let row = 0; row < rows; row++) {
      const repeats = u32(stts, 8 + row * 8);
      const delta = u32(stts, 12 + row * 8);
      if (starts.length + repeats > count) return [];
      for (let index = 0; index < repeats; index++) {
        starts.push(time / timescale);
        time += delta;
      }
    }
    return starts;
  }

  async function quickTimeTrack(file, track) {
    const media = child(track, 'mdia');
    const header = child(media, 'mdhd');
    const table = child(child(media, 'minf'), 'stbl');
    const descriptions = child(table, 'stsd');
    if (!header || header.length < 24 || !descriptions || descriptions.length < 16
      || !['text', 'tx3g'].includes(code(descriptions, 12))) return [];
    const scaleOffset = header[0] === 1 ? 20 : 12;
    const timescale = u32(header, scaleOffset);
    if (!timescale || child(table, 'ctts')) return [];

    // A normal chapter track starts at zero. Ignore edited timelines we cannot map exactly.
    const edits = child(child(track, 'edts'), 'elst');
    if (edits) {
      const long = edits[0] === 1;
      const mediaTime = long ? 16 : 12;
      const rate = long ? 24 : 16;
      if (tableCount(edits, 4, long ? 20 : 12) !== 1
        || u32(edits, mediaTime) !== 0 || (long && u32(edits, mediaTime + 4) !== 0)
        || u32(edits, rate) !== 0x10000) return [];
    }

    const sizes = child(table, 'stsz');
    const fixedSize = sizes?.length >= 12 ? u32(sizes, 4) : 0;
    const count = tableCount(sizes, 8, fixedSize ? 0 : 4);
    const starts = chapterTimes(child(table, 'stts'), count, timescale);
    if (!count || starts.length !== count) return [];

    const wideOffsets = child(table, 'co64');
    const offsets = wideOffsets ?? child(table, 'stco');
    const offsetWidth = wideOffsets ? 8 : 4;
    const chunks = tableCount(offsets, 4, offsetWidth);
    const mapping = child(table, 'stsc');
    const mappings = tableCount(mapping, 4, 12);
    if (!chunks || !mappings || u32(mapping, 8) !== 1) return [];

    const chapters = [];
    let row = 0;
    // Map each chapter text sample to its byte range without reading the audio data.
    for (let chunk = 1; chunk <= chunks; chunk++) {
      if (row + 1 < mappings && u32(mapping, 8 + (row + 1) * 12) === chunk) row++;
      const samples = u32(mapping, 12 + row * 12);
      if (!samples || u32(mapping, 16 + row * 12) !== 1 || chapters.length + samples > count) return [];
      const location = 8 + (chunk - 1) * offsetWidth;
      let offset = wideOffsets ? u64(offsets, location) : u32(offsets, location);
      for (let sample = 0; sample < samples; sample++) {
        const size = fixedSize || u32(sizes, 12 + chapters.length * 4);
        if (size < 2 || size > 65536 || offset < 8 || offset + size > file.size) return [];
        const text = await readBytes(file, offset, Math.min(size, 2050));
        const length = view(text).getUint16(0);
        if (length + 2 > size) return [];
        const raw = text.subarray(2, 2 + length);
        const decoder = raw[0] === 0xfe && raw[1] === 0xff ? new TextDecoder('utf-16be') : utf8;
        chapters.push({ at: starts[chapters.length], name: clean(decoder.decode(raw)) });
        offset += size;
      }
    }
    return chapters.length === count ? chapters : [];
  }

  async function readMp4(file) {
    // Audiobook metadata can be after a multi-gigabyte media box. Skip by size.
    for (let offset = 0, read = 0; offset + 8 <= file.size && read < 512; read++) {
      const box = boxHeader(await readBytes(file, offset, 16), offset, file.size);
      if (!box) return null;
      offset = box.end;
      if (box.type !== 'moov') continue;
      if (box.end - box.start > metadataLimit) return null;
      const movie = await readBytes(file, box.start, box.end - box.start);
      const user = child(movie, 'udta');
      const tags = child(child(user, 'meta') ?? child(movie, 'meta'), 'ilst', 4);
      const result = {
        title: mp4Text(tags, '©nam') || mp4Text(tags, '©alb'),
        author: mp4Text(tags, '©wrt') || mp4Text(tags, '©ART') || mp4Text(tags, 'aART'),
        chapters: neroChapters(child(user, 'chpl')),
      };
      if (result.chapters.length) return result;
      const tracks = [...boxes(movie)].filter(({ type }) => type === 'trak');
      for (const { data } of tracks) {
        const reference = child(child(data, 'tref'), 'chap');
        if (!reference || reference.length < 4) continue;
        const chapterTrack = tracks.find(({ data: candidate }) => {
          const header = child(candidate, 'tkhd');
          const idOffset = header?.[0] === 1 ? 20 : 12;
          return header?.length >= idOffset + 4 && u32(header, idOffset) === u32(reference, 0);
        });
        if (chapterTrack) result.chapters = await quickTimeTrack(file, chapterTrack.data);
        if (result.chapters.length) break;
      }
      return result;
    }
    return null;
  }

  async function read(file) {
    try {
      const header = await readBytes(file, 0, 16);
      if (header.length < 10) return null;
      if (code(header, 0).slice(0, 3) === 'ID3') return await readId3(file, header);
      if (code(header, 4) === 'ftyp' || /\.(?:m4[abp]|mp4|mov)$/i.test(file.name)) return await readMp4(file);
    } catch {
      // Tags are optional. A malformed or unsupported tag must not block playback.
    }
    return null;
  }

  function guide(metadata, duration) {
    const starts = new Map();
    for (const chapter of Array.isArray(metadata?.chapters) ? metadata.chapters : []) {
      const { at, name } = chapter ?? {};
      if (!Number.isFinite(at) || at < 0 || at >= duration) continue;
      const second = Math.floor(at);
      if (!starts.has(second)) starts.set(second, typeof name === 'string' ? clean(name) : '');
    }
    return [...starts.entries()].sort(([first], [second]) => first - second).slice(0, chapterLimit)
      .map(([at, name], index) => ({ at, name: name || `Chapter ${index + 1}` }));
  }

  return { read, guide };
})();
