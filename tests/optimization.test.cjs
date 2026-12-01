const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const fixture = {
    students: {
        1: { id: 1, name: 'Айдана <Әлім>', class: '7А', baseScore: 15, scores: { 'Білім: Үздік': 10 } },
        2: { id: 2, name: 'Бекзат', class: '8Б', baseScore: 25, scores: {} },
        3: { id: 3, name: 'Әлия', class: '7А', baseScore: 5, scores: {}, lastUpdated: 'invalid-date' },
        4: { id: 4, name: 'Нұрлан', class: '8Б', baseScore: -2, scores: {} }
    },
    classes: ['8Б', '7А'],
    starPosts: { p1: { text: 'Жаңалық', ts: 1, photo: 'https://res.cloudinary.com/dhfilz9qo/image/upload/v123/news.jpg' } },
    starStudents: { s1: { name: 'Айдана', month: 'Қыркүйек', year: '2026', photo: 'https://res.cloudinary.com/dhfilz9qo/image/upload/v123/student.jpg' } }
};

// All Firebase SDKs, reads, writes and images are intercepted. Tests never contact
// the production project (even normal startup would otherwise write presence).
function installMock({ data, failReads, storage, denyStorage, delay }) {
    const state = window.__mock = { data, failReads, delay, reads: [], writes: [], listeners: {} };
    const snap = value => ({
        val: () => value,
        exists: () => value != null,
        forEach: callback => Object.entries(value || {}).forEach(([key, child]) => callback({ key, val: () => child }))
    });
    const ref = (name = '') => ({
        once(event, callback) {
            state.reads.push(name);
            return new Promise((resolve, reject) => setTimeout(() => {
                if (state.failReads) { reject(new Error('Test network failure')); return; }
                const value = snap(structuredClone(state.data[name.replace(/^\//, '')] ?? null));
                if (callback) callback(value);
                resolve(value);
            }, state.delay));
        },
        async transaction(apply) {
            const parts = name.split('/').filter(Boolean);
            const key = parts.pop();
            const parent = parts.reduce((node, part) => node[part], state.data);
            const value = apply(structuredClone(parent[key] ?? null));
            if (value !== undefined) {
                parent[key] = value;
                state.writes.push({ name, value: structuredClone(value) });
            }
            return { committed: value !== undefined, snapshot: snap(structuredClone(parent[key])) };
        },
        on(event, callback) {
            state.listeners[name] = value => callback(snap(value));
            queueMicrotask(() => callback(snap(name === '.info/connected' ? false : {})));
        },
        push() { return ref(`${name}/test-presence`); },
        onDisconnect() { return { remove: () => Promise.resolve() }; },
        set(value) { state.writes.push({ name, value }); return Promise.resolve(); },
        update(value) { state.writes.push({ name, value }); return Promise.resolve(); },
        remove() { return Promise.resolve(); },
        get() { return Promise.resolve(snap(null)); }
    });
    const auth = {
        onAuthStateChanged(callback) { state.authChanged = callback; queueMicrotask(() => callback(null)); },
        signInWithEmailAndPassword() { state.authChanged({ uid: 'test-admin' }); return Promise.resolve(); },
        signOut() { state.authChanged(null); return Promise.resolve(); }
    };
    window.__installComponent = component => {
        if (component === 'app') {
            window.firebase = { apps: [], initializeApp() { this.apps.push({}); } };
        } else if (component === 'auth') {
            firebase.auth = () => auth;
        } else {
            firebase.database = () => ({ ref, goOnline() {} });
        }
    };
    for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value);
    if (denyStorage) {
        Storage.prototype.getItem = Storage.prototype.setItem = () => { throw new Error('Storage disabled'); };
    }
}

let browser, server, origin;
before(async () => {
    server = http.createServer(async (request, response) => {
        const pathname = new URL(request.url, 'http://local').pathname;
        if (!['/', '/index.html', '/script.js', '/style.css'].includes(pathname)) {
            response.writeHead(404).end(); return;
        }
        try {
            const file = pathname === '/' ? 'index.html' : pathname.slice(1);
            const directory = process.env.JUZ_BASELINE_DIR || root;
            const body = await readFile(path.join(directory, file));
            response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
            response.end(body);
        } catch { response.writeHead(500).end(); }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch({
        ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
        headless: true
    });
});
after(async () => {
    if (browser) await browser.close();
    if (server) await new Promise(resolve => server.close(resolve));
});

async function open(t, options = {}) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, ...options.context });
    t.after(() => context.close());
    await context.addInitScript(installMock, {
        data: options.data || fixture,
        failReads: options.failReads || false,
        storage: options.storage || {},
        denyStorage: options.denyStorage || false,
        delay: options.delay || 0
    });
    await context.route('**/*', route => {
        const url = route.request().url();
        if (url.startsWith(origin + '/')) return route.continue();
        if (process.env.DEBUG_JUZ_TESTS) console.log('EXTERNAL', url);
        const component = url.match(/firebase-(app|auth|database)-compat\.js/);
        if (component && !options.failSDK) {
            return route.fulfill({ contentType: 'text/javascript', body: `window.__installComponent('${component[1]}');` });
        }
        if (options.failTransformedPhotos && url.includes('/f_auto,')) return route.abort();
        if (/\.(jpg|png)/.test(url)) {
            return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>' });
        }
        return route.abort();
    });
    const page = await context.newPage();
    const errors = [];
    if (process.env.DEBUG_JUZ_TESTS) page.on('console', msg => console.log('CONSOLE', msg.text()));
    page.on('pageerror', error => { errors.push(error.message); if (process.env.DEBUG_JUZ_TESTS) console.log('BROWSER ERROR', error.message); });
    t.after(() => assert.deepEqual(errors, [], 'No uncaught browser errors'));
    await page.goto(origin, { waitUntil: 'load' });
    if (process.env.DEBUG_JUZ_TESTS) console.log('PAGE', await page.title(), (await page.locator('body').innerText()).slice(0, 400));
    return page;
}

async function loaded(page, count = 4) {
    await page.waitForFunction(count => document.querySelectorAll('#studentList > .card').length === count, count, { timeout: 5000 });
}

test('ranking, ties, class totals and lazy criteria work on mobile', async t => {
    const page = await open(t);
    await loaded(page);
    assert.deepEqual(await page.locator('.card-name').allTextContents(), ['Айдана <Әлім>', 'Бекзат', 'Әлия', 'Нұрлан']);
    const places = await page.locator('.card-header > div:first-child > span:first-child').allTextContents();
    assert.deepEqual(places, ['1.', '1.', '3.', '4.']);
    assert.equal(await page.locator('.score-row').count(), 0);
    await page.locator('.toggle-btn').first().click();
    assert.equal(await page.locator('.toggle-btn').first().getAttribute('aria-expanded'), 'true');
    assert.equal(await page.locator('.score-val[data-key="Білім: Үздік"]').textContent(), '10');
    assert.equal(await page.locator('.btn-plus').count(), 0);
    assert.ok(await page.locator('.score-row').count() > 30);
    await page.locator('.toggle-btn').first().click();
    assert.equal(await page.locator('.toggle-btn').first().getAttribute('aria-expanded'), 'false');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.evaluate(() => setTab('classes'));
    assert.deepEqual(await page.locator('.class-card-score').allTextContents(), ['30 балл', '23 балл']);
    assert.equal(await page.locator('#filterInput').isVisible(), false);
    await page.evaluate(() => setTab('top'));
    assert.equal(await page.locator('.card').count(), 6);
    await page.evaluate(() => setTab('7А'));
    await loaded(page, 2);
    assert.equal(await page.locator('#filterInput').isVisible(), true);
});

test('rapid search renders once, handles Kazakh and keeps the original place', async t => {
    const page = await open(t);
    await loaded(page);
    await page.evaluate(() => {
        window.__renders = 0;
        new MutationObserver(() => window.__renders++).observe(document.getElementById('studentList'), { childList: true });
        const input = document.getElementById('filterInput');
        for (const value of ['Ә', 'Әл', '  ӘЛИЯ  ']) {
            input.value = value;
            input.dispatchEvent(new Event('input', { bubbles: true }));
        }
    });
    await loaded(page, 1);
    assert.equal(await page.locator('.card-name').textContent(), 'Әлия');
    assert.equal(await page.locator('.card-header > div:first-child > span:first-child').textContent(), '3.');
    assert.equal(await page.evaluate(() => window.__renders), 1);
    await page.locator('#filterInput').fill('missing');
    await page.locator('.no-results').waitFor();
    assert.match(await page.locator('.no-results').textContent(), /табылмады/);
    await page.locator('#filterInput').fill('');
    await loaded(page);
});

test('cached data and criteria remain usable without the Firebase SDK', async t => {
    const page = await open(t, { failSDK: true, storage: {
        cache_students: JSON.stringify(Object.values(fixture.students)),
        cache_classes: JSON.stringify(fixture.classes),
        theme: 'blue'
    } });
    await loaded(page);
    await page.locator('#retryDataBtn').waitFor();
    assert.match(await page.locator('#dataStatus').textContent(), /Сақталған рейтинг/);
    assert.equal(await page.evaluate(() => window.firebase), undefined);
    await page.locator('.toggle-btn').first().click();
    assert.equal(await page.locator('#themeToggle').count(), 0);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--primary').trim()), '#7c6aff');
    assert.equal(await page.locator('.toggle-btn').first().getAttribute('aria-expanded'), 'true');
});

test('failed reads can be retried without reloading the page', async t => {
    const page = await open(t, { failReads: true });
    await page.locator('#retryDataBtn').waitFor();
    assert.match(await page.locator('#dataStatus').textContent(), /жүктеу мүмкін болмады/);
    await page.evaluate(() => { window.__mock.failReads = false; });
    await page.locator('#retryDataBtn').click();
    await loaded(page);
    assert.equal(await page.locator('#retryDataBtn').isVisible(), false);
    assert.match(await page.locator('#dataStatus').textContent(), /жаңартылды/);
});

test('missing SDK without cache shows an error and recovers on retry', async t => {
    const options = { failSDK: true };
    const page = await open(t, options);
    await page.locator('#retryDataBtn').waitFor();
    assert.equal(await page.locator('.card').count(), 0);
    options.failSDK = false;
    await page.locator('#retryDataBtn').click();
    await loaded(page);
    assert.equal(await page.locator('#retryDataBtn').isVisible(), false);
});

test('a stalled database request times out and can be retried', async t => {
    const page = await open(t, { delay: 60000 });
    await page.waitForFunction(() => window.__mock.reads.includes('/students'));
    await page.clock.install();
    await page.clock.fastForward(12050);
    await page.locator('#retryDataBtn').waitFor();
    await page.evaluate(() => { window.__mock.delay = 0; });
    await page.clock.resume();
    await page.locator('#retryDataBtn').click();
    await loaded(page);
});

test('reconnecting does not accumulate presence heartbeat timers', async t => {
    const page = await open(t);
    await loaded(page);
    await page.clock.install();
    await page.evaluate(() => {
        const connected = window.__mock.listeners['.info/connected'];
        connected(true);
        connected(false);
        connected(true);
    });
    assert.equal(await page.evaluate(() => window.__mock.writes.length), 2);
    await page.clock.fastForward(3600001);
    assert.equal(await page.evaluate(() => window.__mock.writes.length), 3);
});

test('disabled storage and malformed caches do not prevent startup', async t => {
    for (const options of [{ denyStorage: true }, { storage: { cache_students: '{broken', cache_classes: '[]' } }]) {
        const page = await open(t, options);
        await loaded(page);
        await page.locator('.toggle-btn').first().click();
        assert.equal(await page.locator('.toggle-btn').first().getAttribute('aria-expanded'), 'true');
    }
});

test('admin controls still edit scores, preserve class selection and sign out', async t => {
    const page = await open(t);
    await loaded(page);
    await page.locator('#loginBtn').click();
    await page.locator('#loginEmail').fill('admin@example.test');
    await page.locator('#loginPassword').fill('test-only');
    await page.locator('#loginSubmitBtn').click();
    await page.locator('#adminPanel').waitFor();
    await page.locator('#newClass').selectOption('8Б');
    await page.evaluate(() => setTab('7А'));
    assert.equal(await page.locator('#newClass').inputValue(), '8Б');
    await page.locator('.toggle-btn').first().click();
    await page.locator('.btn-plus').first().click();
    assert.equal(await page.locator('.score-val[data-key="Білім: Үздік"]').textContent(), '20');
    assert.equal(await page.locator('.card-score-badge').first().textContent(), '35 балл');
    const writes = await page.evaluate(() => window.__mock.writes);
    assert.equal(writes.at(-1).name, '/students/1');
    assert.equal(writes.at(-1).value['scores/Білім: Үздік'], 20);
    await page.locator('.toggle-btn').first().click();
    await page.locator('.toggle-btn').first().click();
    assert.equal(await page.locator('.score-val[data-key="Білім: Үздік"]').textContent(), '20');
    await page.locator('#logoutBtn').click();
    assert.equal(await page.locator('#adminPanel').isVisible(), false);
    assert.equal(await page.locator('.btn-plus').count(), 0);
});

test('legacy olympiad awards are ranked, migrated once, and can be removed and restored', async t => {
    const key = 'Олимпиада: Республикалық алғыс хат';
    const data = structuredClone(fixture);
    data.students[1].scores[key] = 14;
    data.students[2].scores[key] = 140;
    const page = await open(t, { data });
    await loaded(page);
    const card = page.locator('.card[data-student-id="1"]');
    assert.equal(await card.locator('.card-score-badge').textContent(), '95 балл');
    assert.equal(await page.evaluate(k => window.__mock.data.students[1].scores[k], key), 14);
    await page.evaluate(() => window.__mock.authChanged({ uid: 'admin' }));
    await card.locator('.toggle-btn').click();
    const row = card.locator('.score-row').filter({ has: page.locator(`[data-key="${key}"]`) });
    assert.equal(await row.locator('.score-val').textContent(), '70');
    assert.equal(await page.evaluate(k => window.__mock.data.students[1].scores[k], key), 70);
    await page.evaluate(() => loadData());
    await card.locator('.toggle-btn').click();
    for (const [button, expected] of [['minus', 0], ['minus', 0], ['plus', 70]]) {
        await row.locator(`.btn-${button}`).click();
        assert.equal(await row.locator('.score-val').textContent(), String(expected));
        assert.equal(await page.evaluate(k => window.__mock.data.students[1].scores[k], key), expected);
    }
    assert.equal(await page.evaluate(k => window.__mock.data.students[2].scores[k], key), 140);
    assert.equal(await card.locator('.card-score-badge').textContent(), '95 балл');
});

test('stars request only the active subtab and use appropriately sized lazy photos', async t => {
    const page = await open(t);
    await loaded(page);
    await page.evaluate(() => setTab('stars'));
    await page.locator('.post-card').waitFor();
    assert.ok((await page.evaluate(() => window.__mock.reads)).includes('/starPosts'));
    assert.ok(!(await page.evaluate(() => window.__mock.reads)).includes('/starStudents'));
    assert.match(await page.locator('.post-card-img').getAttribute('src'), /f_auto,q_auto,c_limit,w_800/);
    assert.equal(await page.locator('.post-card-img').getAttribute('loading'), 'lazy');
    await page.locator('.stars-tab-btn').nth(1).click();
    await page.locator('.star-photo').waitFor();
    assert.match(await page.locator('.star-photo').getAttribute('src'), /w_320/);
    assert.equal(await page.locator('.star-photo').getAttribute('decoding'), 'async');
    const existingTransform = 'https://res.cloudinary.com/dhfilz9qo/image/upload/c_fill,w_100/v123/a.jpg';
    assert.equal(await page.evaluate(url => optimizedPhotoUrl(url, 320), existingTransform), existingTransform);
});

test('photos fall back to originals if Cloudinary transformations fail', async t => {
    const page = await open(t, { failTransformedPhotos: true });
    await loaded(page);
    await page.evaluate(() => setTab('stars'));
    await page.waitForFunction(() => {
        const image = document.querySelector('.post-card-img');
        return image && image.src.endsWith('/upload/v123/news.jpg') && image.complete && image.naturalWidth > 0;
    });
});

test('300 students render without hidden criteria or increasing animation delays', async t => {
    const students = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [i + 1, {
        id: i + 1, name: `Оқушы ${i + 1}`, class: fixture.classes[i % 2],
        baseScore: i % 50, scores: { 'Білім: Үздік': 10 }, lastUpdated: 1700000000000
    }]));
    const page = await open(t, { data: { ...fixture, students } });
    await loaded(page, 300);
    const measurement = await page.evaluate(() => {
        const start = performance.now();
        renderStudents();
        return {
            renderMs: performance.now() - start,
            nodes: document.getElementById('studentList').querySelectorAll('*').length,
            criteriaRows: document.querySelectorAll('.score-row').length,
            lastDelay: getComputedStyle(document.querySelector('#studentList > .card:last-child')).animationDelay
        };
    });
    console.log('300-student browser measurement:', JSON.stringify(measurement));
    assert.equal(measurement.criteriaRows, 0);
    assert.ok(measurement.nodes < 10000, 'Collapsed criteria must not create a huge DOM');
    assert.equal(measurement.lastDelay, '0s');
    await page.locator('#filterInput').fill('Оқушы 300');
    await loaded(page, 1);
    assert.equal(await page.locator('.card-name').textContent(), 'Оқушы 300');
});
