import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from './worker.mjs';
import manifest from '../../src/utils/pastExamHwpManifest.json' with { type: 'json' };

const hwpName = 'LEET-2021-verbal-odd.hwp';
const hwpPath = '/original-hwp/v1/' + hwpName;

test('HWP 요청은 항상 첨부로 응답하며 원본 바이트와 파일명을 제공한다', async () => {
  const body = new Uint8Array(manifest[hwpName].bytes);
  body[0] = 208;
  const response = await fetchPdf(request(hwpPath + '?download=0', { headers: { Range: 'bytes=0-3' } }), {
    get(key) {
      assert.equal(key, hwpPath.slice(1));
      return { size: body.length, body: new Response(body).body };
    },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Disposition'), `attachment; filename="${hwpName}"`);
  assert.equal(response.headers.get('Content-Length'), String(body.length));
  assert.equal(response.headers.get('Content-Type'), 'application/octet-stream');
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=300, must-revalidate');
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), body);
});

test('HWP HEAD와 잘못된 객체 또는 메서드를 검사한다', async () => {
  const head = await fetchPdf(request(hwpPath, { method: 'HEAD' }), {
    head: () => ({ size: manifest[hwpName].bytes }),
  });
  assert.equal(head.status, 200);
  assert.equal(head.body, null);
  assert.equal((await fetchPdf(request(hwpPath), { get: () => null })).status, 404);
  assert.equal((await fetchPdf(request(hwpPath), { get: () => ({ size: 1 }) })).status, 503);
  assert.equal((await fetchPdf(request(hwpPath, { method: 'POST' }), {})).status, 405);
  assert.equal((await fetchPdf(request('/original-hwp/v1/LEET-2017-verbal-even.hwp'), {})).status, 404);
});

const path = '/watermarked/v1/LEET-2027-reasoning-single.pdf';
const metadata = {
  size: 10,
  httpEtag: '"test-etag"',
  uploaded: new Date('2026-12-12T00:00:00Z'),
};

function request(pathname = path, init) {
  return new Request(`https://pdf-test.example${pathname}`, init);
}

function fetchPdf(req, bucket) {
  return worker.fetch(req, { PAST_EXAM_PDFS: bucket }, { waitUntil() {} });
}

test('streams a full PDF and sets disposition based on the query', async () => {
  const bucket = {
    get(key) {
      assert.equal(key, path.slice(1));
      return { ...metadata, body: new Response('%PDF-1.7\n!').body };
    },
  };
  for (const [query, disposition] of [['', 'inline'], ['?download=1', 'attachment']]) {
    const response = await fetchPdf(request(path + query), bucket);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), 'application/pdf');
    assert.equal(response.headers.get('Content-Disposition'), `${disposition}; filename="LEET-2027-reasoning-single.pdf"`);
    assert.equal(response.headers.get('Content-Length'), '10');
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');
    assert.equal(await response.text(), '%PDF-1.7\n!');
  }
});

test('HEAD reads object metadata only', async () => {
  const response = await fetchPdf(request(path, { method: 'HEAD' }), { head: () => metadata });
  assert.equal(response.status, 200);
  assert.equal(response.body, null);
  assert.equal(response.headers.get('Content-Length'), '10');
});

test('streams a supported byte range with the correct content range', async () => {
  const response = await fetchPdf(request(path, { headers: { Range: 'bytes=0-3' } }), {
    get(_, { range }) {
      assert.equal(range.get('Range'), 'bytes=0-3');
      return { ...metadata, range: { offset: 0, length: 4 }, body: new Response('%PDF').body };
    },
  });
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('Content-Range'), 'bytes 0-3/10');
  assert.equal(response.headers.get('Content-Length'), '4');
  assert.equal(await response.text(), '%PDF');
});

test('an unsatisfiable range returns 416 and does not cache the error', async () => {
  const response = await fetchPdf(request(path, { headers: { Range: 'bytes=100-' } }), {
    get() { throw new Error('Requested range not satisfiable (10039)'); },
    head: () => metadata,
  });
  assert.equal(response.status, 416);
  assert.equal(response.headers.get('Content-Range'), 'bytes */10');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});

test('rejects unknown objects and write requests before calling R2', async () => {
  assert.equal((await fetchPdf(request('/watermarked/v1/private.pdf'), {})).status, 404);
  assert.equal((await fetchPdf(request(path.replace('/v1/', '/v2/')), {})).status, 404);
  const response = await fetchPdf(request(path, { method: 'PUT' }), {});
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('Allow'), 'GET, HEAD');
});

test('preview and download share one cached object and keep distinct dispositions', async (t) => {
  let cached;
  const originalCaches = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  t.after(() => {
    if (originalCaches) Object.defineProperty(globalThis, 'caches', originalCaches);
    else delete globalThis.caches;
  });
  globalThis.caches = {
    default: {
      async match(key) {
        assert.equal(new URL(key.url).search, '');
        return cached && new Response(cached.body, { headers: cached.headers });
      },
      async put(key, response) {
        assert.equal(new URL(key.url).search, '');
        assert.equal(response.headers.has('Content-Disposition'), false);
        cached = { body: await response.arrayBuffer(), headers: response.headers };
      },
    },
  };
  let reads = 0;
  const env = {
    PAST_EXAM_PDFS: {
      get() {
        reads += 1;
        return { ...metadata, body: new Response('%PDF-1.7\n!').body };
      },
    },
  };
  const tasks = [];
  const context = { waitUntil: (task) => tasks.push(task) };
  const download = await worker.fetch(request(path + '?download=1'), env, context);
  assert.match(download.headers.get('Content-Disposition'), /^attachment/);
  assert.equal(await download.text(), '%PDF-1.7\n!');
  await Promise.all(tasks);
  const preview = await worker.fetch(request(), env, context);
  assert.match(preview.headers.get('Content-Disposition'), /^inline/);
  assert.equal(await preview.text(), '%PDF-1.7\n!');
  assert.equal(reads, 1);
});
