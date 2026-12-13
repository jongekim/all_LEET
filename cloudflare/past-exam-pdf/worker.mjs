import hwpManifest from '../../src/utils/pastExamHwpManifest.json' with { type: 'json' };

const pdfPath = /^\/watermarked\/v1\/(LEET-(?:(?:2009(?:-preliminary)?|201[0-9]|202[0-6])-(?:reasoning|verbal)-(?:even|odd)|2027-(?:reasoning|verbal)-single)\.pdf)$/;
const hwpPath = /^\/original-hwp\/v1\/(LEET-[\w-]+\.hwp)$/;
const assetCacheControl = 'public, max-age=31536000, immutable';

function errorResponse(status, headers = {}) {
  return new Response(null, {
    status,
    headers: { 'Cache-Control': 'no-store', ...headers },
  });
}

function setDisposition(headers, filename, download) {
  headers.set('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${filename}"`);
}

function streamBody(body, length, context) {
  const FixedLengthStream = globalThis.FixedLengthStream;
  if (!body || !FixedLengthStream) return body;

  const { readable, writable } = new FixedLengthStream(length);
  context.waitUntil(body.pipeTo(writable).catch(error => {
    if (error?.name !== 'AbortError') console.error('R2 exam file stream interrupted', error);
  }));
  return readable;
}

async function readPdf(request, bucket, key, context) {
  const headOnly = request.method === 'HEAD';
  const range = !headOnly && request.headers.has('Range') && !request.headers.has('If-Range')
    ? request.headers
    : undefined;
  let object;
  try {
    object = headOnly ? await bucket.head(key) : await bucket.get(key, { range });
  } catch (error) {
    if (!(range && error instanceof Error && error.message.endsWith('(10039)'))) {
      throw error;
    }
    const metadata = await bucket.head(key);
    if (!metadata) return errorResponse(404);
    return errorResponse(416, { 'Content-Range': `bytes */${metadata.size}` });
  }
  if (!object) return errorResponse(404);

  const headers = new Headers({
    'Accept-Ranges': 'bytes',
    'Cache-Control': assetCacheControl,
    'Content-Type': 'application/pdf',
    'ETag': object.httpEtag,
    'Last-Modified': object.uploaded.toUTCString(),
    'X-Content-Type-Options': 'nosniff',
  });
  const { offset, length } = object.range ?? {};
  if (range && typeof offset === 'number' && typeof length === 'number' && length < object.size) {
    headers.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${object.size}`);
    headers.set('Content-Length', String(length));
    return new Response(streamBody(object.body, length, context), { status: 206, headers });
  }
  headers.set('Content-Length', String(object.size));
  return new Response(streamBody(object.body ?? null, object.size, context), { headers });
}

async function readHwp(request, bucket, key, fileName, context) {
  try {
    const object = request.method === 'HEAD' ? await bucket.head(key) : await bucket.get(key);
    if (!object) return errorResponse(404);
    if (object.size !== hwpManifest[fileName].bytes) return errorResponse(503, { 'Retry-After': '60' });

    return new Response(streamBody(object.body ?? null, object.size, context), {
      headers: {
        'Cache-Control': 'public, max-age=300, must-revalidate',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Content-Length': String(object.size),
        'Content-Type': 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('R2 HWP read failed', error);
    return errorResponse(503, { 'Retry-After': '60' });
  }
}

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    const hwpFileName = hwpPath.exec(url.pathname)?.[1];
    if (hwpFileName) {
      if (!Object.hasOwn(hwpManifest, hwpFileName)) return errorResponse(404);
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return errorResponse(405, { Allow: 'GET, HEAD' });
      }
      return readHwp(request, env.PAST_EXAM_PDFS, url.pathname.slice(1), hwpFileName, context);
    }
    const match = pdfPath.exec(url.pathname);
    if (!match) return errorResponse(404);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return errorResponse(405, { Allow: 'GET, HEAD' });
    }

    const filename = match[1];
    const download = url.searchParams.get('download') === '1';
    url.search = '';
    const cache = globalThis.caches?.default;
    const cacheKey = new Request(url);
    try {
      // The stored response is shared by preview and download; disposition is added on return.
      const canUseCache = cache && request.method === 'GET' && !request.headers.has('Range');
      if (canUseCache) {
        const hit = await cache.match(cacheKey).catch(() => undefined);
        if (hit) {
          const response = new Response(hit.body, hit);
          setDisposition(response.headers, filename, download);
          return response;
        }
      }

      const response = await readPdf(request, env.PAST_EXAM_PDFS, url.pathname.slice(1), context);
      if (response.status !== 200 && response.status !== 206) return response;
      if (canUseCache && response.status === 200) {
        context.waitUntil(cache.put(cacheKey, response.clone()).catch(() => {}));
      }
      setDisposition(response.headers, filename, download);
      return response;
    } catch (error) {
      console.error('R2 PDF read failed', error);
      return errorResponse(503, { 'Retry-After': '60' });
    }
  },
};
