'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writable } = require('node:stream');
const { handleRequest, resolveSafePath } = require('../server.js');

const ROOT = path.resolve(__dirname, '..');

function dispatchRequest(method, url) {
  return new Promise((resolve) => {
    const chunks = [];
    let statusCode = 200;
    let headers = {};

    const res = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(Buffer.from(chunk));
        callback();
      }
    });
    res.headersSent = false;
    res.writeHead = (code, hdrs = {}) => {
      statusCode = code;
      headers = hdrs;
      res.headersSent = true;
    };
    res.on('finish', () => {
      resolve({ statusCode, headers, body: Buffer.concat(chunks).toString('utf8') });
    });

    handleRequest({ method, url }, res);
  });
}

test('every DOM id referenced in app.js exists in index.html', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'src', 'app.js'), 'utf8');

  const ids = [...appJs.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]);
  assert.ok(ids.length >= 10, 'Expected app.js to reference DOM IDs');

  const missing = ids.filter((id) => !html.includes(`id="${id}"`));
  assert.deepEqual(missing, [], `Missing DOM IDs in index.html: ${missing.join(', ')}`);
});

test('index.html only references scripts and styles that exist', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((m) => m[1]);
  assert.ok(refs.length >= 3);
  for (const ref of refs) {
    assert.ok(fs.existsSync(path.join(ROOT, ref)), `Missing asset: ${ref}`);
  }
});

test('resolveSafePath blocks path traversal attempts', () => {
  assert.equal(resolveSafePath('/../secret.txt'), null);
  assert.equal(resolveSafePath('/src/../../Windows/win.ini'), null);
  assert.ok(resolveSafePath('/index.html').endsWith('index.html'));
});

test('server handleRequest serves HTML, CSS, JS and enforces 403/404/405', async () => {
  const routes = [
    { path: '/', contentType: 'text/html', snippet: 'Калькулятор рейтинга' },
    { path: '/src/styles.css', contentType: 'text/css', snippet: '--accent' },
    { path: '/src/calculator.js', contentType: 'application/javascript', snippet: 'calculateRating' },
    { path: '/src/app.js', contentType: 'application/javascript', snippet: 'DOMContentLoaded' }
  ];

  for (const route of routes) {
    const res = await dispatchRequest('GET', route.path);
    assert.equal(res.statusCode, 200, `Expected 200 for ${route.path}`);
    assert.ok(res.headers['Content-Type'].includes(route.contentType));
    assert.ok(res.body.includes(route.snippet));
  }

  assert.equal((await dispatchRequest('GET', '/does-not-exist.js')).statusCode, 404);
  assert.equal((await dispatchRequest('GET', '/../package.json')).statusCode, 403);
  assert.equal((await dispatchRequest('POST', '/')).statusCode, 405);
});
