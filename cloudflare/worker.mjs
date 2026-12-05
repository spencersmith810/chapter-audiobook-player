import { accountLibrary, privateHeaders } from './account-library.mjs';

// Only the books named in the private catalog can be streamed.
const catalogKey = 'catalog.json';
const audioTypes = { mp3: 'audio/mpeg', m4a: 'audio/mp4', m4b: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', aac: 'audio/aac' };
const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };

function decode(segment) {
  return Uint8Array.from(atob(segment.replaceAll('-', '+').replaceAll('_', '/')), (byte) => byte.charCodeAt(0));
}

async function accessIdentity(request, env) {
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  const team = env.CHAPTER_ACCESS_TEAM;
  if (!token || token.length > 8192 || !/^[a-z0-9][a-z0-9-]*$/.test(team ?? '') || !env.CHAPTER_ACCESS_AUD) return false;
  const [encodedHeader, encodedClaims, signature, ...extra] = token.split('.');
  if (!encodedHeader || !encodedClaims || !signature || extra.length) return false;
  const issuer = `https://${team}.cloudflareaccess.com`;
  try {
    const decoder = new TextDecoder();
    const header = JSON.parse(decoder.decode(decode(encodedHeader)));
    const claims = JSON.parse(decoder.decode(decode(encodedClaims)));
    const now = Date.now() / 1000;
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || claims.iss !== issuer
      || !Array.isArray(claims.aud) || !claims.aud.includes(env.CHAPTER_ACCESS_AUD)
      || !Number.isFinite(claims.exp) || claims.exp <= now || (claims.nbf !== undefined
      && (!Number.isFinite(claims.nbf) || claims.nbf > now)) || claims.type !== 'app'
      || typeof claims.email !== 'string' || !claims.email
      || typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255) return false;

    // This Worker's compatibility date supports manual redirects. The status check rejects any redirect.
    const keysResponse = await fetch(`${issuer}/cdn-cgi/access/certs`, { redirect: 'manual' });
    if (!keysResponse.ok) return false;
    const { keys } = await keysResponse.json();
    const jwk = keys.find((key) => key.kid === header.kid && key.kty === 'RSA');
    if (!jwk) return false;
    const key = await crypto.subtle.importKey('jwk', jwk, algorithm, false, ['verify']);
    const verified = await crypto.subtle.verify(algorithm, key, decode(signature), new TextEncoder().encode(`${encodedHeader}.${encodedClaims}`));
    return verified ? claims : false;
  } catch {
    return false;
  }
}

function response(body, status, extra = {}) {
  return new Response(body, { status, headers: { ...privateHeaders, ...extra } });
}

async function readCatalog(bucket) {
  const object = await bucket.get(catalogKey);
  if (!object) return [];
  if (object.size > 256_000) throw new Error('Catalog too large');
  const entries = await object.json();
  if (!Array.isArray(entries)) throw new Error('Invalid catalog');
  return entries;
}

async function streamAudio(request, bucket, entry) {
  const key = entry.audio;
  const extension = typeof key === 'string' ? key.split('.').at(-1).toLowerCase() : '';
  if (!Object.hasOwn(audioTypes, extension) || !key.startsWith('audio/')) return response(null, 404);
  const isHead = request.method === 'HEAD';
  const range = request.headers.get('Range');
  const useRange = !isHead && range && !request.headers.has('If-Range') && /^bytes=(?:\d+-\d*|-\d+)$/.test(range);
  let object;
  try {
    object = isHead ? await bucket.head(key) : await bucket.get(key, useRange ? { range: request.headers } : undefined);
  } catch (error) {
    if (!useRange || !String(error.message).endsWith('(10039)')) throw error;
    const info = await bucket.head(key);
    return info ? response(null, 416, { 'Content-Range': `bytes */${info.size}` }) : response(null, 404);
  }
  if (!object) return response(null, 404);

  const headers = { 'Content-Type': audioTypes[extension], 'Accept-Ranges': 'bytes', 'Content-Length': String(object.size) };
  if (useRange && object.range) {
    const { offset, length } = object.range;
    headers['Content-Range'] = `bytes ${offset}-${offset + length - 1}/${object.size}`;
    headers['Content-Length'] = String(length);
    return response(object.body, 206, headers);
  }
  return response(isHead ? null : object.body, 200, headers);
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (!path.startsWith('/api/')) return env.ASSETS?.fetch(request) ?? response(null, 404);
    const identity = await accessIdentity(request, env);
    if (!identity) return response('Sign in to Chapter to open the hosted library.', 403);
    if (path === '/api/library' || path.startsWith('/api/library/')) return accountLibrary(request, env.LIBRARY_DB, identity);
    if (request.method !== 'GET' && request.method !== 'HEAD') return response(null, 405, { Allow: 'GET, HEAD' });

    // Inviting readers to use their libraries does not grant access to the existing audio catalog.
    if (env.LIBRARY_DB) {
      const allowed = (env.CHAPTER_AUDIO_EMAILS ?? '').split(',').map((email) => email.trim().toLowerCase());
      if (!allowed.includes(identity.email.toLowerCase())) return response(null, 403);
    }

    try {
      const entries = await readCatalog(env.AUDIOBOOKS);
      if (path === '/api/books' && request.method === 'GET') {
        const books = entries.map(({ id, title, author, duration, chapters, cover }) => ({ id, title, author, duration, chapters, cover }));
        return Response.json(books, { headers: privateHeaders });
      }
      const match = path.match(/^\/api\/audio\/([a-z0-9][a-z0-9-]{0,63})$/);
      const entry = match && entries.find(({ id }) => id === match[1]);
      return entry ? await streamAudio(request, env.AUDIOBOOKS, entry) : response(null, 404);
    } catch (error) {
      console.error('Chapter library request failed', { name: error.name });
      return response('Hosted library temporarily unavailable.', 503);
    }
  },
};
