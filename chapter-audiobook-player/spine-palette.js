'use strict';

window.chapterSpinePalette = (() => {
  const cache = new Map();
  const print = (color) => `rgb(${color.join(' ')})`;

  function luminance(color) {
    const linear = color.map((byte) => {
      const value = byte / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  }

  function contrast(first, second) {
    const a = luminance(first) + 0.05;
    const b = luminance(second) + 0.05;
    return Math.max(a, b) / Math.min(a, b);
  }

  function distance(first, second) {
    return Math.hypot(...first.map((value, index) => value - second[index]));
  }

  function readPalette(cover) {
    const canvas = document.createElement('canvas');
    canvas.width = 24;
    canvas.height = 32;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(cover, 0, 0, canvas.width, canvas.height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const colors = new Map();

    // Group nearby shades and average the pixels in each group to keep the cover's actual hues.
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 192) continue;
      const red = data[i], green = data[i + 1], blue = data[i + 2];
      const key = `${red >> 5}/${green >> 5}/${blue >> 5}`;
      const group = colors.get(key) ?? [0, 0, 0, 0];
      group[0] += red;
      group[1] += green;
      group[2] += blue;
      group[3]++;
      colors.set(key, group);
    }

    const ranked = [...colors.values()].sort((a, b) => b[3] - a[3])
      .filter((group) => group[3] >= 4)
      .map(([red, green, blue, count]) => [red, green, blue].map((total) => Math.round(total / count)));
    const [base] = ranked;
    if (!base) return null;
    const light = [255, 248, 233];
    const dark = [30, 24, 20];
    const ink = contrast(base, light) >= contrast(base, dark) ? light : dark;
    const safeInk = contrast(base, ink) >= 4.5 ? ink : (ink === light ? [255, 255, 255] : [0, 0, 0]);
    const accent = ranked.find((color) => distance(color, base) >= 76)
      ?? base.map((value, index) => Math.round(value * 0.7 + safeInk[index] * 0.3));
    return { base: print(base), ink: print(safeInk), accent: print(accent) };
  }

  function paint(spine, { base, ink, accent }) {
    spine.style.setProperty('--spine-color', base);
    spine.style.setProperty('--spine-ink', ink);
    spine.style.setProperty('--spine-stamp', ink);
    spine.style.setProperty('--spine-accent', accent);
    spine.dataset.coverPalette = '';
  }

  function apply(spine, url) {
    if (!url) return;
    if (cache.has(url)) {
      paint(spine, cache.get(url));
      return;
    }
    const cover = new Image();
    cover.alt = '';
    cover.className = 'spine-cover-sample';
    cover.loading = 'lazy';
    cover.crossOrigin = 'anonymous';
    cover.referrerPolicy = 'no-referrer';
    cover.onload = () => {
      try {
        const palette = cache.get(url) ?? readPalette(cover);
        if (palette) {
          if (cache.size >= 128) cache.delete(cache.keys().next().value);
          cache.set(url, palette);
          paint(spine, palette);
        }
      } catch {
        // If an image cannot be sampled, the shelf's default binding remains readable.
      } finally {
        cover.remove();
      }
    };
    cover.onerror = () => cover.remove();
    cover.src = url;
    spine.prepend(cover);
  }

  return { apply };
})();
