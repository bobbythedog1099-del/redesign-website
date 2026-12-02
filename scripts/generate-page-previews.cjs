// Run with Node.js 20 or newer: node scripts/generate-page-previews.cjs
// Set CHROME_PATH to a Chrome or Chromium executable if needed.
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'assets', 'page-previews');
const viewport = {width: 390, height: 585, deviceScaleFactor: 2, mobile: true};
const routes = {
  index: 'index.html',
  home: 'HTML/home.html',
  'book-session': 'HTML/book-session.html',
  'book-event': 'HTML/book-event.html',
  'productpage-xlstrip': 'HTML/productpage-xlstrip.html',
  'productpage-minitote': 'HTML/productpage-minitote.html',
  'productpage-4r': 'HTML/productpage-4r.html',
};

async function prepareViewport() {
  await document.fonts.ready;
  const visibleImages = [...document.images].filter(image => {
    const box = image.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && box.bottom > 0 &&
      box.right > 0 && box.left < innerWidth && box.top < innerHeight;
  });
  await Promise.all(visibleImages.map(async image => {
    image.loading = 'eager';
    await image.decode();
  }));
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const hero = document.querySelector('.home-tablet-anchor');
  if (hero?.hidden) throw new Error('The homepage video poster is still hidden.');
  return [innerWidth, innerHeight];
}

async function generate() {
  const executable = process.env.CHROME_PATH ?? (process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : 'chromium');
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'marvin-page-previews-'));
  const chrome = spawn(executable, [
    '--headless', '--disable-background-networking', '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${profile}`, '--remote-debugging-pipe', 'about:blank',
  ], {stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe']});
  const requests = new Map();
  const events = new Map();
  let sequence = 0;
  let buffer = '';
  let browserError;

  function fail(error) {
    browserError = error;
    for (const request of [...requests.values(), ...events.values()]) request.reject(error);
  }
  chrome.on('error', fail);
  chrome.on('close', () => fail(new Error('Chrome closed before capture.')));
  chrome.stdio[3].on('error', fail);
  chrome.stdio[4].setEncoding('utf8').on('data', chunk => {
    buffer += chunk;
    const messages = buffer.split('\0');
    buffer = messages.pop();
    for (const message of messages) {
      const {id, method, sessionId, result, error} = JSON.parse(message);
      const key = `${sessionId}:${method}`;
      const request = id ? requests.get(id) : events.get(key);
      if (!request) continue;
      if (id) requests.delete(id);
      else events.delete(key);
      if (error) request.reject(new Error(error.message));
      else request.resolve(result);
    }
  });

  function send(method, params = {}, sessionId) {
    if (browserError) return Promise.reject(browserError);
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      requests.set(id, {resolve, reject});
      chrome.stdio[3].write(`${JSON.stringify({id, method, params, sessionId})}\0`);
    });
  }

  const timeout = setTimeout(() => fail(new Error('Page preview generation timed out.')), 120000);
  try {
    const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
    const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
    await send('Page.enable', {}, sessionId);
    await send('Emulation.setDeviceMetricsOverride', viewport, sessionId);
    await send('Emulation.setTouchEmulationEnabled', {enabled: true}, sessionId);
    await send('Emulation.setEmulatedMedia', {
      features: [{name: 'prefers-reduced-motion', value: 'reduce'}],
    }, sessionId);

    const previews = new Map();
    for (const [name, route] of Object.entries(routes)) {
      const loaded = new Promise((resolve, reject) => {
        events.set(`${sessionId}:Page.loadEventFired`, {resolve, reject});
      });
      await Promise.all([
        send('Page.navigate', {url: pathToFileURL(path.join(root, route)).href}, sessionId)
          .then(({errorText}) => {
            if (errorText) throw new Error(`${route}: ${errorText}`);
          }),
        loaded,
      ]);
      const {result, exceptionDetails} = await send('Runtime.evaluate', {
        expression: `(${prepareViewport.toString()})()`, awaitPromise: true, returnByValue: true,
      }, sessionId);
      if (exceptionDetails) throw new Error(`${route}: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
      if (result.value[0] !== viewport.width || result.value[1] !== viewport.height) {
        throw new Error(`${route}: unexpected viewport ${result.value.join(' × ')}`);
      }
      const {data} = await send('Page.captureScreenshot', {format: 'webp', quality: 87}, sessionId);
      previews.set(name, Buffer.from(data, 'base64'));
    }

    await fs.mkdir(output, {recursive: true});
    for (const [name, image] of previews) {
      await fs.writeFile(path.join(output, `${name}.webp`), image);
      process.stdout.write(`${name}.webp (${Math.round(image.length / 1024)} KiB)\n`);
    }
  } finally {
    clearTimeout(timeout);
    if (chrome.exitCode === null && chrome.signalCode === null && chrome.pid) {
      const closed = once(chrome, 'close');
      chrome.kill();
      await closed;
    }
    await fs.rm(profile, {recursive: true, force: true, maxRetries: 5});
  }
}

generate().catch(error => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
