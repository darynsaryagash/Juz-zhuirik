const firebaseConfig = {
  apiKey: "AIzaSyDjgsWQSosY9WxM3Fgmp0Ay-mLQKQc-s-I",
  authDomain: "juz-zhuirik.firebaseapp.com",
  databaseURL: "https://juz-zhuirik-default-rtdb.firebaseio.com",
  projectId: "juz-zhuirik",
  storageBucket: "juz-zhuirik.firebasestorage.app",
  messagingSenderId: "985309043409",
  appId: "1:985309043409:web:5236aa1ae8a71a92dec3f0"
};

// ── Cloudinary конфигурациясы ──
const CLOUDINARY_CLOUD = 'dhfilz9qo';
const CLOUDINARY_PRESET = 'juz_zhuirik';

function optimizedPhotoUrl(value, width) {
    try {
        const url = new URL(value);
        const prefix = `/${CLOUDINARY_CLOUD}/image/upload/`;
        if (url.protocol === 'https:' && url.hostname === 'res.cloudinary.com' && url.pathname.startsWith(prefix)) {
            const resource = url.pathname.slice(prefix.length);
            // Preserve signed URLs and existing transformations.
            if (!url.search && /^v\d+\//.test(resource)) {
                url.pathname = `${prefix}f_auto,q_auto,c_limit,w_${width}/${resource}`;
                return url.href;
            }
        }
    } catch (e) {}
    return value;
}

async function uploadToCloudinary(file) {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', CLOUDINARY_PRESET);
    const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD}/image/upload`, {
        method: 'POST',
        body: formData
    });
    const data = await res.json();
    if (!data.secure_url) throw new Error('Сурет жүктелмеді');
    return data.secure_url;
}

let db = null;
let auth = null;
let newsRef = null;
let onlineCount = 0;

function startPresence() {
    // ── Онлайн қатысушылар саны ──
    const presenceRef = db.ref('/presence');
    const connectedRef = db.ref('.info/connected');
    let myPresenceRef = null;
    let heartbeat = null;

    connectedRef.on('value', snap => {
        clearInterval(heartbeat);
        if (snap.val() === true) {
            myPresenceRef = presenceRef.push();
            myPresenceRef.onDisconnect().remove();
            myPresenceRef.set({ ts: Date.now() });

            // Жүректің соғуы — әр 1 сағат сайын уақытты жаңарту
            heartbeat = setInterval(() => {
                if (myPresenceRef) myPresenceRef.set({ ts: Date.now() });
            }, 3600000);
        }
    });

    // 2 сағаттан ескі жазбаларды өшіру
    setInterval(() => {
        presenceRef.get().then(snap => {
            if (!snap.exists()) return;
            const now = Date.now();
            snap.forEach(child => {
                const data = child.val();
                if (data && data.ts && (now - data.ts) > 7200000) {
                    child.ref.remove();
                }
            });
        });
    }, 3600000);

    presenceRef.on('value', snap => {
        const now = Date.now();
        let count = 0;
        snap.forEach(child => {
            const data = child.val();
            if (data && data.ts && (now - data.ts) < 7200000) count++;
        });
        onlineCount = count;
        const el = document.getElementById('onlineCount');
        if (el) el.textContent = onlineCount;
    });
}

const SECTIONS = [
    { title: "І бөлім: Білім сапасы (әр тоқсан + жылдық)", criteria: [
        { key: "Білім: Үздік", score: 10 },
        { key: "Білім: Бір төрті бар", score: 7 },
        { key: "Білім: Екпінді", score: 5 },
        { key: "Білім: Бір үші бар", score: 3 },
        { key: "Білім: Қанағаттанарлық", score: 1 },
    ]},
    { title: "ІІ бөлім: Үйірмеге қатысуы", criteria: [
        { key: "Үйірме: Екі немесе одан да көп үйірмеге қатысса", score: 10 },
        { key: "Үйірме: Бір үйірмеге қатысса", score: 5 },
    ]},
    { title: "ІІІ бөлім: Олимпиада, ғылыми жобаға қатысуы", criteria: [
        { key: "Олимпиада: Халықаралық 1-орын", score: 150, previousScore: 20 },
        { key: "Олимпиада: Халықаралық 2-орын", score: 140, previousScore: 19 },
        { key: "Олимпиада: Халықаралық 3-орын", score: 130, previousScore: 18 },
        { key: "Олимпиада: Халықаралық алғыс хат", score: 120, previousScore: 17 },
        { key: "Олимпиада: Халықаралыққа барып орын алмаса", score: 110, previousScore: 15 },
        { key: "Олимпиада: Республикалық 1-орын", score: 100, previousScore: 17 },
        { key: "Олимпиада: Республикалық 2-орын", score: 90, previousScore: 16 },
        { key: "Олимпиада: Республикалық 3-орын", score: 80, previousScore: 15 },
        { key: "Олимпиада: Республикалық алғыс хат", score: 70, previousScore: 14 },
        { key: "Олимпиада: Республикалыққа барып орын алмаса", score: 60, previousScore: 10 },
        { key: "Олимпиада: Облыстық 1-орын", score: 50, previousScore: 14 },
        { key: "Олимпиада: Облыстық 2-орын", score: 40, previousScore: 13 },
        { key: "Олимпиада: Облыстық 3-орын", score: 30, previousScore: 12 },
        { key: "Олимпиада: Облыстық алғыс хат", score: 20, previousScore: 11 },
        { key: "Олимпиада: Облысқа барып орын алмаса", score: 10, previousScore: 5 },
    ]},
    { title: "ІV бөлім: Мектеп өміріндегі белсенділігі", criteria: [
        { key: "Белсенділік: Көшбасшы, ұйымдастырушы", score: 10 },
        { key: "Белсенділік: Белсенді қатысушы (әр қатысқанына)", score: 5 },
        { key: "Белсенділік: Мектепішілік акцияға белсене қатысқаны үшін", score: 3 },
    ]},
    { title: "V бөлім: Сабаққа қатысуы, тәртібі (әр күнге)", criteria: [
        { key: "Тәртіп: Әнұранға кешіксе", score: -1 },
        { key: "Тәртіп: Себепсіз қалу", score: -1 },
        { key: "Тәртіп: Мектепішілік есепте болса", label: "Мектепішілік есепте болса (1 рет)", score: -10 },
    ]},
    { title: "VІ бөлім: Мектеп ережесін сақтауы (әр тәртіп бұзғаны үшін)", criteria: [
        { key: "Ереже: Мұғалімен ескерту алса", score: -1 },
        { key: "Ереже: Тәртіп бұзғаны үшін", score: -3 },
    ]},
    { title: "VІІ бөлім: Ата-анасының мектеп өмірімен байланысы", criteria: [
        { key: "Ата-ана: Белсенділік танытып іс-шараларға қатысса", score: 10 },
        { key: "Ата-ана: Жиналысқа үздіксіз қатысып отырса", score: 5 },
        { key: "Ата-ана: Жиналысқа қатыспаса", score: -5 },
        { key: "Ата-ана: Онлайн сайыстарға қатысса", score: 5 },
    ]},
    { title: "VІІІ бөлім: Түрлі конкурстардан жүлдегер атанса (әр қатысқаны үшін)", criteria: [
        { key: "Конкурс: Халықаралық 1-орын", score: 15 },
        { key: "Конкурс: Халықаралық 2-орын", score: 14 },
        { key: "Конкурс: Халықаралық 3-орын", score: 13 },
        { key: "Конкурс: Халықаралық алғыс хат", score: 12 },
        { key: "Конкурс: Республикалық байқау 1-орын", score: 12 },
        { key: "Конкурс: Республикалық байқау 2-орын", score: 11 },
        { key: "Конкурс: Республикалық байқау 3-орын", score: 10 },
        { key: "Конкурс: Республикалық байқау алғыс хат", score: 9 },
        { key: "Конкурс: Облыстық 1-орын", score: 9 },
        { key: "Конкурс: Облыстық 2-орын", score: 8 },
        { key: "Конкурс: Облыстық 3-орын", score: 7 },
        { key: "Конкурс: Облыстық алғыс хат", score: 6 },
        { key: "Конкурс: Аудандық 1-орын", score: 6 },
        { key: "Конкурс: Аудандық 2-орын", score: 5 },
        { key: "Конкурс: Аудандық 3-орын", score: 4 },
        { key: "Конкурс: Аудандық алғыс хат", score: 3 },
        { key: "Конкурс: Мектепішілік орын алса", score: 3 },
    ]},
    { title: "ІХ бөлім: Түрлі конкурстарға онлайн қатысып, жүлдегер атанса (әр қатысқаны үшін)", criteria: [
        { key: "Онлайн конкурс: Халықаралық 1-орын", score: 5 },
        { key: "Онлайн конкурс: Халықаралық 2-орын", score: 4 },
        { key: "Онлайн конкурс: Халықаралық 3-орын", score: 3 },
        { key: "Онлайн конкурс: Республикалық 1-орын", score: 4 },
        { key: "Онлайн конкурс: Республикалық 2-орын", score: 3 },
        { key: "Онлайн конкурс: Республикалық 3-орын", score: 2 },
        { key: "Онлайн конкурс: Облыстық 1-орын", score: 3 },
        { key: "Онлайн конкурс: Облыстық 2-орын", score: 2 },
        { key: "Онлайн конкурс: Облыстық 3-орын", score: 1 },
    ]},
    { title: "Х бөлім: Спорттағы жетістік (әр жетістігі үшін)", criteria: [
        { key: "Спорт: Жүлдегер атанса", score: 5 },
        { key: "Спорт: Жарыста финалға шықса немесе белсенді қатысса", score: 4 },
        { key: "Спорт: Жарысқа қатысса", score: 3 },
        { key: "Спорт: Секцияға (жаттығуға) тұрақты қатысса", score: 2 },
        { key: "Спорт: Спорттық іс-шараға бір рет қатысса", score: 1 },
    ]},
    { title: "ХІ бөлім: Мектеп формасы (әр күнге)", criteria: [
        { key: "Форма: Мектеп формасын сақтамаса", score: -1 },
    ]},
    { title: "ХІІ бөлім: Өзін-өзі дамыту және soft skills", criteria: [
        { key: "Soft skills: Өзін-өзі жетілдіру үшін түрлі сайыстарға, курстарға (ҰБТ-дан бөлек) қатысса", score: 5 },
        { key: "Soft skills 3: Өзін-өзі жетілдіру үшін түрлі сайыстарға, курстарға (ҰБТ-дан бөлек) қатысса", score: 3 },
        { key: "Soft skills 1: Өзін-өзі жетілдіру үшін түрлі сайыстарға, курстарға (ҰБТ-дан бөлек) қатысса", score: 1 },
    ]},
];

const CRITERIA = {};
SECTIONS.forEach(s => s.criteria.forEach(c => { CRITERIA[c.key] = c.score; }));

const olympiadCriteria = new Map(SECTIONS.flatMap(section => section.criteria)
    .filter(c => c.previousScore).map(c => [c.key, c]));

// Each observed legacy balance represents one award, possibly adjusted since by new-score steps.
function olympiadBalance(value, criterion) {
    if (typeof value !== 'number') return value;
    const adjustment = value - criterion.previousScore;
    if (adjustment % criterion.score === 0) return Math.max(0, criterion.score + adjustment);
    return Math.max(0, value);
}

const pendingOlympiadScores = new Map();
function normalizeOlympiadScores(student, fromServer) {
    for (const [key, value] of Object.entries(student.scores)) {
        const criterion = olympiadCriteria.get(key);
        if (!criterion) continue;
        const balance = olympiadBalance(value, criterion);
        if (balance === value) continue;
        student.scores[key] = balance;
        if (fromServer) pendingOlympiadScores.set(`/students/${student.id}/scores/${key}`, criterion);
    }
}

function persistOlympiadScores() {
    if (!isAdmin) return;
    for (const [path, criterion] of pendingOlympiadScores) {
        pendingOlympiadScores.delete(path);
        db.ref(path).transaction(value => {
            // Firebase can initially supply null before retrying against the server.
            if (value === null) return null;
            const balance = olympiadBalance(value, criterion);
            return balance === value ? undefined : balance;
        }, undefined, false).catch(() => {
            pendingOlympiadScores.set(path, criterion);
            setDataStatus('Олимпиада балдарын сақтау мүмкін болмады.', true);
        });
    }
}

// ── Пайдаланушы енгізген мәтінді HTML-ге қауіпсіз кірістіру ──
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str).replace(/[&<>"']/g, ch => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
}

// Орын медальдары — эмодзидің орнына Font Awesome иконкалары
const MEDAL_ICONS = [
    '<i class="fa-solid fa-medal" style="color:#FFD700"></i>',
    '<i class="fa-solid fa-medal" style="color:#C0C0C0"></i>',
    '<i class="fa-solid fa-medal" style="color:#CD7F32"></i>'
];

// ── Firebase кілттерінде "/" болмауы керек: ол жол (path) деп түсініледі де, мән вложенный объект болып қалады ──
const SLASH_REPLACEMENT = " немесе ";
let pendingFixes = {}; // { studentId: { "scores/кілт": мән } } — Firebase-те түзетуді күтіп тұрғандар

// Бұрын "/" салдарынан бүлінген (вложенный) баллдарды қалыпты күйге келтіреді
function normalizeScores(s) {
    if (!s.scores || typeof s.scores !== 'object') { s.scores = {}; return null; }
    const isBad = v => typeof v !== 'number';
    if (!Object.values(s.scores).some(isBad)) return null;

    const flat = {}, updates = {}, changed = new Set();
    const walk = (val, path, topKey) => {
        if (val && typeof val === 'object') {
            Object.entries(val).forEach(([k, v]) => walk(v, path + "/" + k, topKey));
        } else {
            const key = path.replace(/\//g, SLASH_REPLACEMENT);
            flat[key] = (flat[key] || 0) + (Number(val) || 0);
            changed.add(key);
        }
    };
    Object.entries(s.scores).forEach(([k, v]) => {
        if (typeof v === 'number') { flat[k] = (flat[k] || 0) + v; return; }
        if (v && typeof v === 'object') updates[`scores/${k}`] = null; // ескі вложенный түйінді өшіру
        walk(v, k, k);
    });
    changed.forEach(k => { updates[`scores/${k}`] = flat[k]; });
    s.scores = flat;
    return updates;
}
function persistPendingFixes() {
    if (!isAdmin) return;
    Object.entries(pendingFixes).forEach(([id, updates]) => {
        db.ref(`/students/${id}`).update(updates).then(() => { delete pendingFixes[id]; }).catch(() => {});
    });
}

let isAdmin = false, students = [], classes = [], nextId = 1, activeTab = "school";
let dataLoaded = false;
let dataLoadFailed = false;
let dataRequest = null;
let firebaseConnection = null;

function setDataStatus(message, retry = false) {
    document.getElementById('dataStatusText').textContent = message;
    document.getElementById('retryDataBtn').hidden = !retry;
}

function withTimeout(promise, milliseconds = 12000) {
    let timer;
    return Promise.race([
        promise,
        new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('Connection timeout')), milliseconds);
        })
    ]).finally(() => clearTimeout(timer));
}

function restoreCachedData() {
    try {
        const cachedStudents = JSON.parse(localStorage.getItem('cache_students'));
        const cachedClasses = JSON.parse(localStorage.getItem('cache_classes'));
        if (!Array.isArray(cachedStudents) || !Array.isArray(cachedClasses) ||
            !cachedStudents.every(s => s && s.id != null && typeof s.name === 'string' && typeof s.class === 'string') ||
            !cachedClasses.every(c => typeof c === 'string')) return;
        students = cachedStudents;
        students.forEach(st => { normalizeScores(st); normalizeOlympiadScores(st, false); });
        classes = cachedClasses.sort(classSortCompare);
        dataLoaded = true;
        setDataStatus('Сақталған рейтинг көрсетілуде. Деректер жаңартылуда…');
    } catch (e) { /* Storage can be unavailable or contain an outdated cache. */ }
}

function loadFirebaseScript(component) {
    if (window.firebase && (component === 'app' || typeof firebase[component] === 'function')) {
        return Promise.resolve();
    }
    const script = document.createElement('script');
    script.src = `https://www.gstatic.com/firebasejs/9.23.0/firebase-${component}-compat.js`;
    script.async = true;
    return withTimeout(new Promise((resolve, reject) => {
        script.onload = resolve;
        script.onerror = () => reject(new Error('Firebase SDK unavailable'));
        document.head.appendChild(script);
    })).catch(error => {
        script.remove();
        throw error;
    });
}

function startFirebase() {
    if (firebaseConnection) return firebaseConnection;
    dataLoadFailed = false;
    setDataStatus(dataLoaded ? 'Сақталған рейтинг көрсетілуде. Деректер жаңартылуда…' : 'Рейтинг жүктелуде…');
    firebaseConnection = (async () => {
        if (!db) {
            await loadFirebaseScript('app');
            await Promise.all([loadFirebaseScript('auth'), loadFirebaseScript('database')]);
            if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
            db = firebase.database();
            auth = firebase.auth();
            newsRef = db.ref('/news');
            auth.onAuthStateChanged(user => {
                const adminChanged = isAdmin !== !!user;
                isAdmin = !!user;
                document.getElementById('adminPanel').classList.toggle('hidden', !isAdmin);
                document.getElementById('loginBtn').classList.toggle('hidden', isAdmin);
                document.getElementById('logoutBtn').classList.toggle('hidden', !isAdmin);
                persistPendingFixes();
                persistOlympiadScores();
                if (adminChanged) { renderTabs(); renderStudents(); }
            });
            startPresence();
        } else {
            db.goOnline();
        }
        await loadData();
    })().catch(error => {
        console.warn('Ranking could not be loaded:', error);
        dataLoadFailed = true;
        setDataStatus(dataLoaded
            ? 'Деректер жаңартылмады. Сақталған рейтинг көрсетілуде — деректер ескі болуы мүмкін.'
            : 'Рейтингті жүктеу мүмкін болмады. Интернет байланысын тексеріңіз.', true);
    }).finally(() => { firebaseConnection = null; });
    return firebaseConnection;
}

function loadData() {
    if (dataRequest) return dataRequest;
    dataRequest = withTimeout(Promise.all([
        db.ref('/students').once('value'),
        db.ref('/classes').once('value')
    ])).then(([studentSnapshot, classSnapshot]) => {
        students = Object.values(studentSnapshot.val() || {});
        students.forEach(st => {
            const fix = normalizeScores(st);
            if (fix) pendingFixes[st.id] = fix;
            normalizeOlympiadScores(st, true);
        });
        persistPendingFixes();
        persistOlympiadScores();
        classes = (classSnapshot.val() || []).slice().sort(classSortCompare);
        dataLoaded = true;
        try {
            localStorage.setItem('cache_students', JSON.stringify(students));
            localStorage.setItem('cache_classes', JSON.stringify(classes));
        } catch (e) {}
        setDataStatus(`Деректер жаңартылды · ${new Date().toLocaleTimeString('kk-KZ', { hour: '2-digit', minute: '2-digit' })}`);
        renderTabs();
        renderStudents();
    }).finally(() => { dataRequest = null; });
    return dataRequest;
}

function adminLogin() {
    if (!auth) { startFirebase(); return; }
    document.getElementById("loginModal").classList.remove("hidden");
    setTimeout(() => document.getElementById("loginEmail").focus(), 100);
}
function closeLoginModal() {
    document.getElementById("loginModal").classList.add("hidden");
    document.getElementById("loginEmail").value = "";
    document.getElementById("loginPassword").value = "";
    document.getElementById("loginError").textContent = "";
}

function openNewsModal() {
    document.getElementById("newsModal").classList.remove("hidden");
    loadNews();
}
function closeNewsModal() {
    document.getElementById("newsModal").classList.add("hidden");
}

// ── Жаңалықтар жүйесі (Firebase) ──


function renderNewsList(items) {
    const container = document.getElementById("newsChangelogList");
    if (!container) return;
    if (!items || items.length === 0) {
        container.innerHTML = `<div class="news-loading">Жаңалықтар жоқ</div>`;
        return;
    }
    container.innerHTML = items.map((item, idx) => {
        const lines = item.text.split('\n').filter(l => l.trim());
        const isLatest = idx === 0;
        return `
        <div class="news-version" data-id="${item.id}">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                <div class="news-version-badge">${escapeHtml(item.version)}${isLatest ? ' — Соңғы' : ''}</div>
                <span style="font-size:11px;color:var(--text2);opacity:0.6">${escapeHtml(item.date || '')}</span>
                ${isAdmin ? `<button onclick="deleteNews('${item.id}')" style="background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.25);color:#ef4444;border-radius:8px;padding:3px 10px;font-size:11px;cursor:pointer;flex-shrink:0">Өшіру</button>` : ''}
            </div>
            <ul class="news-list" style="margin-top:8px">
                ${lines.map(l => `<li>${escapeHtml(l)}</li>`).join('')}
            </ul>
        </div>`;
    }).join('');
}

function loadNews() {
    const container = document.getElementById("newsChangelogList");
    if (container) container.innerHTML = `<div class="news-loading">Жүктелуде...</div>`;
    try {
        newsRef.once('value').then(snap => {
            const items = [];
            snap.forEach(child => {
                items.unshift({ id: child.key, ...child.val() });
            });
            renderNewsList(items);
        }).catch(err => {
            const c = document.getElementById("newsChangelogList");
            if (c) c.innerHTML = `<div class="news-loading" style="color:#ef4444;opacity:1;line-height:1.8">
                <i class="fa-solid fa-triangle-exclamation"></i> Қате: <b>${err.code || err.message}</b>
            </div>`;
        });
    } catch(e) {
        const c = document.getElementById("newsChangelogList");
        if (c) c.innerHTML = `<div class="news-loading" style="color:#ef4444;opacity:1"><i class="fa-solid fa-triangle-exclamation"></i> JS қатесі: ${e.message}</div>`;
    }
}

function addNews() {
    if (!isAdmin) { alert("Алдымен кіріңіз! (Кіру батырмасын басыңыз)"); return; }
    const version = document.getElementById("newsVersion").value.trim();
    const text = document.getElementById("newsText").value.trim();
    if (!version || !text) { alert("Версия мен мәтінді толтырыңыз!"); return; }
    const now = new Date();
    const date = now.toLocaleDateString('kk-KZ', { year: 'numeric', month: 'long', day: 'numeric' });
    newsRef.push({ version, text, date, ts: Date.now() }, err => {
        if (err) { alert("Қате: " + err.message); return; }
        document.getElementById("newsVersion").value = "";
        document.getElementById("newsText").value = "";
        alert("Жаңалық жарияланды!");
        loadNews();
    });
}

function deleteNews(id) {
    if (!isAdmin) return;
    if (!confirm("Жаңалықты өшіресіз бе?")) return;
    newsRef.child(id).remove().then(loadNews);
}
async function submitLogin() {
    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;
    const btn = document.getElementById("loginSubmitBtn");
    const err = document.getElementById("loginError");
    if (!email || !password) { err.textContent = "Email мен паролді толтырыңыз!"; return; }
    btn.disabled = true; btn.textContent = "Кіруде..."; err.textContent = "";
    try {
        await auth.signInWithEmailAndPassword(email, password);
        closeLoginModal();
    } catch(e) {
        err.innerHTML = 'Қате email немесе пароль! <i class="fa-solid fa-circle-xmark"></i>';
        btn.disabled = false; btn.textContent = "Кіру";
    }
}
function adminLogout() { auth.signOut(); }

function classSortCompare(a, b) {
    const ma = a.match(/^(\d+)/);
    const mb = b.match(/^(\d+)/);
    const na = ma ? parseInt(ma[1]) : Infinity;
    const nb = mb ? parseInt(mb[1]) : Infinity;
    if (na !== nb) return na - nb;
    return a.localeCompare(b, 'kk');
}
function addClass() {
    if (!isAdmin) return;
    const inp = document.getElementById("newClassName");
    const name = inp.value.trim().toUpperCase();
    if (!name) return alert("Сынып атын жазыңыз!");
    if (/[<>"'&]/.test(name)) return alert("Сынып атында арнайы таңбалар (<, >, \", ', &) болмауы керек!");
    if (classes.includes(name)) return alert("Бұл сынып бар!");
    classes = [...classes, name].sort(classSortCompare);
    db.ref("/classes").set(classes);
    renderTabs(); renderStudents();
    inp.value = "";
}
function deleteClass(cls) {
    if (!isAdmin) return;
    const studentsInClass = students.filter(s => s.class === cls);
    if (studentsInClass.length > 0) {
        if (!confirm(`"${cls}" сыныбында ${studentsInClass.length} оқушы бар!\n\nСыныпты өшірсеңіз, осы оқушылардың БАРЛЫҒЫ да толығымен өшіріледі. Жалғастырасыз ба?`)) return;
        if (!confirm(`Соңғы рет сұраймыз: "${cls}" сыныбын және ондағы ${studentsInClass.length} оқушыны өшіресіз бе? Бұл әрекетті қайтара алмайсыз!`)) return;
    } else {
        if (!confirm(`"${cls}" сыныбын өшіресіз бе?`)) return;
    }

    const updates = { [`/classes`]: classes.filter(c => c !== cls) };
    studentsInClass.forEach(s => { updates[`/students/${s.id}`] = null; });

    db.ref().update(updates).then(() => {
        classes = classes.filter(c => c !== cls);
        students = students.filter(s => s.class !== cls);
        if (activeTab === cls) activeTab = "school";
        renderTabs(); renderStudents();
    }).catch(e => alert("Қате: " + e.message));
}
async function addStudent() {
    if (!isAdmin) return;
    const nameInp = document.getElementById("newName");
    const baseInp = document.getElementById("newBaseScore");
    const classInp = document.getElementById("newClass");
    const name = nameInp.value.trim();
    const cls = classInp.value;
    const baseScore = parseInt(baseInp.value) || 0;
    if (!name) return alert("Оқушы атын жазыңыз!");
    if (!cls) return alert("Сынып таңдаңыз!");

    try {
        // Транзакция арқылы ID алу — екі админ бір мезгілде қосса да қайталанбайды
        const result = await db.ref("/nextId").transaction(current => (current || 1) + 1);
        const newNextId = result.snapshot.val();
        const id = newNextId - 1;
        const newStudent = { id, name, class: cls, baseScore, scores: {} };
        await db.ref(`/students/${id}`).set(newStudent);
        students.push(newStudent);
        nextId = newNextId;
        renderTabs(); renderStudents();
        nameInp.value = ""; baseInp.value = "";
    } catch(e) {
        alert("Қате: " + e.message);
    }
}
function deleteStudent(id) {
    if (!isAdmin) return;
    if (!confirm("Оқушыны өшіресіз бе?")) return;
    students = students.filter(s => s.id !== id);
    db.ref(`/students/${id}`).remove();
    renderTabs(); renderStudents();
}
async function promoteAllClasses() {
    if (!isAdmin) return;
    if (!confirm("Барлық сынып бір жылға көтеріледі (мыс. 8А → 9А). 11-сынып оқушылары тізімнен МҮЛДЕМ өшіріледі (бітірген болып саналады). Бұл әрекетті қайтара алмайсыз! Жалғастырасыз ба?")) return;
    if (!confirm("Соңғы рет сұраймыз: сенімдісіз бе? 11-сынып оқушылары қайтарылмастай өшіріледі.")) return;

    const classRegex = /^(\d+)(.*)$/;
    const classMap = {}; // ескі сынып -> жаңа сынып (немесе null — бітірді)
    const newClassesList = [];

    classes.forEach(cls => {
        const m = cls.match(classRegex);
        if (!m) {
            // сан таппаса, өзгеріссіз қалдырамыз
            classMap[cls] = cls;
            if (!newClassesList.includes(cls)) newClassesList.push(cls);
            return;
        }
        const num = parseInt(m[1]);
        const rest = m[2];
        if (num >= 11) {
            classMap[cls] = null; // бітіруші сынып
        } else {
            const newCls = (num + 1) + rest;
            classMap[cls] = newCls;
            if (!newClassesList.includes(newCls)) newClassesList.push(newCls);
        }
    });

    const updates = {};
    let graduatedCount = 0;
    students.forEach(s => {
        const mapped = classMap.hasOwnProperty(s.class) ? classMap[s.class] : s.class;
        if (mapped === null) {
            updates[`/students/${s.id}`] = null;
            graduatedCount++;
        } else if (mapped !== s.class) {
            updates[`/students/${s.id}/class`] = mapped;
        }
    });

    try {
        await db.ref().update(updates);
        newClassesList.sort(classSortCompare);
        await db.ref("/classes").set(newClassesList);

        students = students
            .filter(s => (classMap.hasOwnProperty(s.class) ? classMap[s.class] : s.class) !== null)
            .map(s => {
                const mapped = classMap.hasOwnProperty(s.class) ? classMap[s.class] : s.class;
                return { ...s, class: mapped };
            });
        classes = newClassesList;

        try {
            localStorage.setItem('cache_students', JSON.stringify(students));
            localStorage.setItem('cache_classes', JSON.stringify(classes));
        } catch(e) {}

        if (!classes.includes(activeTab) && !["school","top","classes","stars"].includes(activeTab)) {
            activeTab = "school";
        }

        renderTabs(); renderStudents();
        alert(`Барлық сынып бір жылға көтерілді!${graduatedCount ? ` ${graduatedCount} бітіруші (11-сынып) тізімнен өшірілді.` : ''}`);
    } catch(e) {
        alert("Қате: " + e.message);
    }
}

async function resetAllScores() {
    if (!isAdmin) return;
    if (!confirm("БАРЛЫҚ оқушылардың балдары (баллдар + бастапқы балл) нөлге түсіріледі. Бұл әрекетті ЕШТЕҢЕмен қайтара алмайсыз! Жалғастырасыз ба?")) return;
    if (!confirm("Соңғы рет сұраймыз: расымен барлық баллды өшіресіз бе? Фотолар мен «Айдың үздіктері» тізіміне тиіспейді.")) return;

    const updates = {};
    students.forEach(s => {
        updates[`/students/${s.id}/scores`] = {};
        updates[`/students/${s.id}/baseScore`] = 0;
    });

    try {
        await db.ref().update(updates);
        students.forEach(s => { s.scores = {}; s.baseScore = 0; s.lastUpdated = Date.now(); });
        try {
            localStorage.setItem('cache_students', JSON.stringify(students));
        } catch(e) {}
        renderStudents();
        alert("Барлық оқушының баллы өшірілді! Фотолар мен үздіктер сақталды.");
    } catch(e) {
        alert("Қате: " + e.message);
    }
}
function editBaseScore(id) {
    if (!isAdmin) return;
    const s = students.find(s => s.id === id);
    if (!s) return;
    const val = prompt(`${s.name} үшін бастапқы балл:`, s.baseScore || 0);
    if (val === null) return;
    const num = parseInt(val);
    if (isNaN(num)) return alert("Сан жазыңыз!");

    s.baseScore = num;
    s.lastUpdated = Date.now();
    renderStudents();

    db.ref(`/students/${id}`).update({ baseScore: num, lastUpdated: Date.now() });
}
async function updateScore(id, key, increment) {
    if (!isAdmin) return;
    const student = students.find(s => s.id === id);
    if (!student) return;
    const current = student.scores?.[key] || 0;
    const delta = CRITERIA[key] || 0;
    let newVal = increment ? current + delta : current - delta;
    const criterion = olympiadCriteria.get(key);
    if (criterion) {
        try {
            const result = await db.ref(`/students/${id}`).transaction(record => {
                if (!record) return null;
                const balance = olympiadBalance(record.scores?.[key] || 0, criterion);
                record.scores ||= {};
                record.scores[key] = increment ? balance + delta : Math.max(0, balance - delta);
                record.lastUpdated = Date.now();
                return record;
            }, undefined, false);
            const saved = result.snapshot.val();
            if (!saved) return;
            newVal = saved.scores[key];
        } catch (error) {
            setDataStatus('Балл сақталмады. Қайталап көріңіз.', true);
            return;
        }
    }

    student.scores = student.scores || {};
    student.scores[key] = newVal;
    student.lastUpdated = Date.now();

    // Тек осы оқушының элементін жаңартамыз — барлық 297 оқушыны емес (баяулықтың басты себебі осы еді)
    document.querySelectorAll(`.score-val[data-sid="${id}"]`).forEach(el => {
        if (el.getAttribute('data-key') !== key) return;
        el.textContent = newVal;
        el.className = 'score-val' + (newVal > 0 ? ' pos' : newVal < 0 ? ' neg' : '');
    });
    const badge = document.querySelector(`.card-score-badge[data-sid="${id}"]`);
    if (badge) {
        const score = totalScore(student);
        badge.textContent = `${score} балл`;
        badge.className = 'card-score-badge' + (score > 0 ? ' pos' : score < 0 ? ' neg' : '');
    }

    // Firebase-ке фонда жазамыз, экранды күттірмейміз
    if (!criterion) db.ref(`/students/${id}`).update({ [`scores/${key}`]: newVal, lastUpdated: Date.now() });
}

function totalScore(s) {
    const base = s.baseScore || 0;
    const sc = s.scores ? Object.values(s.scores).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0) : 0;
    return (Number(base) || 0) + sc;
}
function classTotal(cls) {
    return students.filter(s => s.class === cls).reduce((sum, s) => sum + totalScore(s), 0);
}

function renderTabs() {
    const tabs = document.getElementById("tabs");
    if (!tabs) return;
    let html = `
        <button class="tab-btn ${activeTab==='school'?'active':''}" onclick="setTab('school')"><i class="fa-solid fa-school"></i> Мектеп</button>
        <button class="tab-btn ${activeTab==='top'?'active':''}" onclick="setTab('top')"><i class="fa-solid fa-trophy"></i> Топ</button>
        <button class="tab-btn ${activeTab==='classes'?'active':''}" onclick="setTab('classes')"><i class="fa-solid fa-chart-column"></i> Сыныптар</button>
        <button class="tab-btn ${activeTab==='stars'?'active':''}" onclick="setTab('stars')"><i class="fa-solid fa-star"></i> Үздіктер</button>
    `;
    classes.forEach(cls => {
        const safeCls = escapeHtml(cls);
        html += `<button class="tab-btn ${activeTab===cls?'active':''}" onclick="setTab('${safeCls}')">${safeCls}</button>`;
    });
    tabs.innerHTML = html;
    const sel = document.getElementById("newClass");
    if (sel) {
        const selectedClass = sel.value;
        sel.innerHTML = `<option value="">— Сынып —</option>` + classes.map(c =>
            `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
        sel.value = classes.includes(selectedClass) ? selectedClass : '';
    }
    const delBtn = document.getElementById("deleteClassBtn");
    if (delBtn) {
        if (classes.includes(activeTab)) {
            delBtn.classList.remove("hidden");
            delBtn.innerHTML = `<i class="fa-solid fa-trash"></i> "${escapeHtml(activeTab)}" сыныбын өшіру`;
        } else {
            delBtn.classList.add("hidden");
        }
    }
}
let searchTimer;
function scheduleSearch(event) {
    clearTimeout(searchTimer);
    if (event && event.isComposing) return;
    searchTimer = setTimeout(renderStudents, 180);
}

function setTab(tab) {
    clearTimeout(searchTimer);
    activeTab = tab;
    const search = document.getElementById('filterInput');
    search.closest('.search-wrap').hidden = ['top', 'classes', 'stars'].includes(tab);
    renderTabs();
    renderStudents();
}

const updatedTimeFormat = new Intl.DateTimeFormat('kk-KZ', { hour: '2-digit', minute: '2-digit' });
const updatedDateFormat = new Intl.DateTimeFormat('kk-KZ', { day: 'numeric', month: 'long' });

function renderStudents() {
    if (activeTab === "top") { renderTopPage(); return; }
    if (activeTab === "classes") { renderClassRating(); return; }
    if (activeTab === "stars") {
        renderStarsPage();
        if (db) {
            if (starsSubTab === 'posts') loadStarPosts();
            else loadStarStudents();
        }
        return;
    }

    const container = document.getElementById("studentList");
    const top3box = document.getElementById("top3");
    const filterVal = (document.getElementById("filterInput")?.value || "").trim().toLocaleLowerCase('kk-KZ');

    const pool = activeTab === "school" ? students : students.filter(s => s.class === activeTab);
    // Compute totals once, then share the ordering between search, places and podium.
    const scores = new Map(pool.map(s => [s.id, totalScore(s)]));
    const sortedPool = [...pool].sort((a, b) => scores.get(b.id) - scores.get(a.id));
    const sortedFiltered = sortedPool.filter(s =>
        s.name.toLocaleLowerCase('kk-KZ').includes(filterVal) || s.class.toLocaleLowerCase('kk-KZ').includes(filterVal)
    );

    const titleEl = document.getElementById("sectionTitle");
    if (activeTab === "school") {
        titleEl.innerHTML = `<i class="fa-solid fa-chart-column"></i> Мектеп рейтингі <span style="font-size:14px;font-weight:500;margin-left:12px;vertical-align:middle;"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#22c55e;box-shadow:0 0 6px #22c55e;margin-right:5px;animation:pulse 1.5s infinite;vertical-align:middle"></span><span id="onlineCount">${onlineCount}</span> онлайн</span>`;
    } else {
        titleEl.innerHTML = `<i class="fa-solid fa-chart-column"></i> ${escapeHtml(activeTab)} сынып рейтингі`;
    }

    if (sortedFiltered.length === 0) {
        container.innerHTML = `<div class="no-results">${!dataLoaded ? 'Рейтинг деректері күтілуде…' : filterVal ? 'Оқушылар табылмады' : 'Оқушылар жоқ'}</div>`;
        top3box.innerHTML = ""; return;
    }

    // ── ОРЫН ЕСЕПТЕУ: 6,6,7 (6,6,8 емес) ──
    const rankMap = {};
    sortedPool.forEach((s, idx) => {
        if (idx > 0 && scores.get(s.id) === scores.get(sortedPool[idx - 1].id)) {
            rankMap[s.id] = rankMap[sortedPool[idx - 1].id];
        } else {
            rankMap[s.id] = idx + 1;
        }
    });

    const today = new Date().toDateString();
    const fragment = document.createDocumentFragment();
    sortedFiltered.forEach((s, idx) => {
        const card = document.createElement("div");
        card.className = "card";
        // Only the first few cards animate; the last student never waits seconds.
        card.style.animation = idx < 6 ? `fadeUp 0.25s ease ${idx * 0.025}s both` : 'none';
        card.dataset.studentId = s.id;
        const score = scores.get(s.id);
        const scoreClass = score > 0 ? 'pos' : score < 0 ? 'neg' : '';
        const place = rankMap[s.id];

        let placeStyle = 'color:var(--text2);';
        if (place === 1) placeStyle = 'color:#FFD700;';
        else if (place === 2) placeStyle = 'color:#C0C0C0;';
        else if (place === 3) placeStyle = 'color:#CD7F32;';

        const lastUpdated = s.lastUpdated ? (() => {
            const d = new Date(s.lastUpdated);
            if (Number.isNaN(d.getTime())) return null;
            const isToday = d.toDateString() === today;
            const time = updatedTimeFormat.format(d);
            const date = updatedDateFormat.format(d);
            return isToday ? `Бүгін ${time}` : `${date} ${time}`;
        })() : null;

        card.innerHTML = `
            <div class="card-header">
                <div style="display:flex;align-items:center;gap:14px">
                    <span style="font-family:'Unbounded',cursive;font-size:22px;font-weight:800;min-width:40px;${placeStyle}">${place}.</span>
                    <div><span class="card-name">${escapeHtml(s.name)}</span><span class="card-class">${escapeHtml(s.class)}</span>${lastUpdated ? `<span style="font-size:11px;color:var(--text2);display:block;margin-top:2px"><i class="fa-regular fa-clock"></i> ${lastUpdated}</span>` : ''}</div>
                </div>
                <div style="display:flex;align-items:center;gap:10px">
                    ${s.baseScore ? `<span style="font-size:12px;color:var(--text2);background:rgba(255,255,255,0.06);padding:4px 10px;border-radius:20px;"><i class="fa-solid fa-bullseye"></i> Бастапқы: ${s.baseScore}</span>` : ''}
                    <div class="card-score-badge ${scoreClass}" data-sid="${s.id}">${score} балл</div>
                </div>
            </div>
            <button class="toggle-btn" onclick="toggleCriteria(this)" aria-expanded="false" aria-controls="criteria-${s.id}"><i class="fa-solid fa-clipboard-list"></i> Критерийлер</button>
            <div class="criteria-body" id="criteria-${s.id}" style="display:none"></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px">${isAdmin ? `<button class="btn-delete" onclick="deleteStudent(${s.id})"><i class="fa-solid fa-trash"></i> Өшіру</button><button class="btn-delete" style="color:var(--blue3);border-color:rgba(37,99,235,0.3);background:rgba(37,99,235,0.1)" onclick="editBaseScore(${s.id})"><i class="fa-solid fa-pen"></i> Бастапқы балл</button>` : ''}</div>
        `;
        fragment.appendChild(card);
    });
    container.replaceChildren(fragment);

    const withScore = sortedPool.filter(s => scores.get(s.id) > 0);
    const allEqual = sortedPool.length > 0 && scores.get(sortedPool[0].id) === scores.get(sortedPool[sortedPool.length - 1].id);
    renderTop3(withScore.slice(0, 3), allEqual);
}

function renderTopPage() {
    document.getElementById("sectionTitle").innerHTML = '<i class="fa-solid fa-trophy"></i> Топ оқушылар';
    document.getElementById("top3").innerHTML = "";
    const container = document.getElementById("studentList");
    if (students.length === 0) { container.innerHTML = `<div class="no-results">Оқушылар жоқ</div>`; return; }
    const sortedDesc = [...students].sort((a, b) => totalScore(b) - totalScore(a));
    const sortedAsc = [...students].sort((a, b) => totalScore(a) - totalScore(b));
    const highest = sortedDesc.filter(s => totalScore(s) > 0).slice(0, 3);
    const lowest = sortedAsc.slice(0, 3);
    let html = `<div class="top-header gold">${MEDAL_ICONS[0]} Ең жоғары балл алғандар</div>`;
    if (highest.length === 0) {
        html += `<div class="no-results" style="padding:20px">Балл алған оқушы жоқ</div>`;
    } else {
        highest.forEach((s, i) => {
            const medals = MEDAL_ICONS;
            const prev = i > 0 ? totalScore(highest[i-1]) : null;
            const medal = (i === 0 || totalScore(s) !== prev) ? medals[i] : '';
            html += `<div class="card" style="animation-delay:${i*0.07}s">
                <div class="card-header">
                    <div><span style="font-size:22px">${medal}</span> <span class="card-name">${escapeHtml(s.name)}</span><span class="card-class">${escapeHtml(s.class)}</span></div>
                    <div class="card-score-badge pos">${totalScore(s)} балл</div>
                </div>
            </div>`;
        });
    }
    html += `<div class="top-header red" style="margin-top:30px"><i class="fa-solid fa-triangle-exclamation"></i> Ең төмен балл</div>`;
    lowest.forEach((s, i) => {
        html += `<div class="card" style="border-left:3px solid var(--red);animation-delay:${i*0.07}s">
            <div class="card-header">
                <div><span class="card-name">${escapeHtml(s.name)}</span><span class="card-class">${escapeHtml(s.class)}</span></div>
                <div class="card-score-badge" style="background:linear-gradient(135deg,var(--red),#ff6b6b);-webkit-background-clip:text;-webkit-text-fill-color:transparent">${totalScore(s)} балл</div>
            </div>
        </div>`;
    });
    container.innerHTML = html;
}

function renderClassRating() {
    document.getElementById("sectionTitle").innerHTML = '<i class="fa-solid fa-chart-column"></i> Сыныптар рейтингі';
    document.getElementById("top3").innerHTML = "";
    const container = document.getElementById("studentList");
    if (classes.length === 0) { container.innerHTML = `<div class="no-results">Сыныптар жоқ</div>`; return; }
    const totals = new Map(classes.map(cls => [cls, { score: 0, count: 0 }]));
    students.forEach(s => {
        const entry = totals.get(s.class);
        if (entry) { entry.score += totalScore(s); entry.count++; }
    });
    const sorted = [...classes].sort((a, b) => totals.get(b).score - totals.get(a).score);
    const medals = MEDAL_ICONS;
    const borders = ["#FFD700","#C0C0C0","#CD7F32"];
    let html = '';
    sorted.forEach((cls, i) => {
        const score = totals.get(cls).score;
        const medal = i < 3 ? medals[i] : '';
        const border = i < 3 ? borders[i] : 'var(--border)';
        const cnt = totals.get(cls).count;
        html += `<div class="class-card" style="border-left:4px solid ${border};animation-delay:${i*0.07}s">
            <div class="class-card-header">
                <div class="class-card-name">${medal} ${escapeHtml(cls)} сыныбы</div>
                <div class="class-card-score">${score} балл</div>
            </div>
            <div class="class-card-meta">${cnt} оқушы</div>
        </div>`;
    });
    container.innerHTML = html;
}

function renderTop3(top, allEqual) {
    const box = document.getElementById("top3");
    if (!top || top.length === 0 || allEqual) { box.innerHTML = ""; return; }
    const medals = MEDAL_ICONS;
    let html = `<div class="top3-wrap">`;
    top.forEach((s, i) => {
        const prev = i > 0 ? totalScore(top[i-1]) : null;
        const medal = (i === 0 || totalScore(s) !== prev) ? medals[i] : '—';
        html += `<div class="top3-card" style="animation-delay:${i*0.1}s">
            <div class="top3-medal">${medal}</div>
            <div class="top3-name">${escapeHtml(s.name)}</div>
            <div class="top3-class">${escapeHtml(s.class)}</div>
            <div class="top3-score">${totalScore(s)} балл</div>
        </div>`;
    });
    html += `</div>`;
    box.innerHTML = html;
}

function renderCriteria(s) {
    let criteriaHtml = '';
    SECTIONS.forEach(sec => {
        criteriaHtml += `<div class="section-label">${sec.title}</div>`;
        sec.criteria.forEach(c => {
            const val = s.scores?.[c.key] || 0;
            const hint = c.score > 0 ? `+${c.score}` : `${c.score}`;
            const valClass = val > 0 ? 'pos' : val < 0 ? 'neg' : '';
            criteriaHtml += `
            <div class="score-row">
                <span class="score-row-name">${c.label || c.key.split(': ')[1]} <span class="score-hint">(${hint})</span></span>
                <div class="score-controls">
                    <span class="score-val ${valClass}" data-sid="${s.id}" data-key="${c.key}">${val}</span>
                    ${isAdmin ? `
                    <button class="btn-plus" onclick="updateScore(${s.id},'${c.key}',true)">+</button>
                    <button class="btn-minus" onclick="updateScore(${s.id},'${c.key}',false)">−</button>
                    ` : ''}
                </div>
            </div>`;
        });
    });

    return criteriaHtml;
}

function toggleCriteria(btn) {
    const body = btn.nextElementSibling;
    const isOpen = body.style.display !== 'none';
    if (!isOpen) {
        const student = students.find(s => String(s.id) === btn.closest('.card').dataset.studentId);
        if (!student) return;
        body.innerHTML = renderCriteria(student);
    }
    btn.setAttribute('aria-expanded', String(!isOpen));
    body.style.display = isOpen ? 'none' : 'block';
    btn.innerHTML = isOpen ? '<i class="fa-solid fa-clipboard-list"></i> Критерийлер' : '<i class="fa-solid fa-chevron-up"></i> Жабу';
    btn.classList.toggle('open', !isOpen);
}

// ── Үздіктер ──
const KK_MONTHS = [
    "Қыркүйек","Қазан","Қараша","Желтоқсан",
    "Қаңтар","Ақпан","Наурыз","Сәуір",
    "Мамыр","Маусым","Шілде","Тамыз"
];
// Күнтізбе ретімен (getMonth() үшін)
const KK_CAL_MONTHS = [
    "Қаңтар","Ақпан","Наурыз","Сәуір","Мамыр","Маусым",
    "Шілде","Тамыз","Қыркүйек","Қазан","Қараша","Желтоқсан"
];
const DEFAULT_AWARDS = ["Ай үздігі","Үздік көшбасшы","Үздік спортшы","Үздік белсенді"];

let starStudents = [];
let starsSelectedMonth = KK_MONTHS[0];
let starsSubTab = "posts"; // "posts" немесе "students"

// Посттар — lazy load
let starPosts = [];
let starPostsLoaded = false;
function loadStarPosts() {
    if (starPostsLoaded) return;
    starPostsLoaded = true;
    withTimeout(db.ref('/starPosts').once('value')).then(snap => {
        starPosts = snap.val() ? Object.entries(snap.val()).map(([id, v]) => ({ id, ...v })) : [];
        if (activeTab === 'stars' && starsSubTab === 'posts') renderStarsPage();
    }).catch(() => {
        starPostsLoaded = false;
        setDataStatus('Жаңалықтарды жүктеу мүмкін болмады.', true);
    });
}

// Қатырылған мәндер
let lockedMonth = null;
let lockedYear  = null;
let lockedAward = null;

function toggleLock(field) {
    if (field === 'Month') {
        const v = document.getElementById('starMonth').value;
        lockedMonth = lockedMonth ? null : v;
    } else if (field === 'Year') {
        const v = document.getElementById('starYear').value.trim();
        if (!v) return alert("Алдымен оқу жылын жазыңыз!");
        lockedYear = lockedYear ? null : v;
    } else if (field === 'Award') {
        const sel = document.getElementById('starAward');
        const v = sel.value === '__custom__'
            ? document.getElementById('starAwardCustom').value.trim()
            : sel.value;
        if (!v) return alert("Алдымен марапат таңдаңыз!");
        lockedAward = lockedAward ? null : v;
    }
    renderStarsPage();
}

let starStudentsLoaded = false;
function loadStarStudents() {
    if (starStudentsLoaded) return;
    starStudentsLoaded = true;
    withTimeout(db.ref('/starStudents').once('value')).then(snap => {
        starStudents = snap.val() ? Object.entries(snap.val()).map(([id, v]) => ({ id, ...v })) : [];
        if (activeTab === 'stars' && starsSubTab === 'students') renderStarsPage();
    }).catch(() => {
        starStudentsLoaded = false;
        setDataStatus('Үздіктерді жүктеу мүмкін болмады.', true);
    });
}

function renderStarsPage() {
    document.getElementById("top3").innerHTML = "";
    document.getElementById("sectionTitle").innerHTML = '<i class="fa-solid fa-star"></i> Үздік оқушылар';
    const container = document.getElementById("studentList");

    // Екі вкладка: Жаңалықтар / Ай үздіктері
    const tabsHtml = `
    <div class="stars-tabs">
        <button class="stars-tab-btn ${starsSubTab==='posts'?'active':''}" onclick="starsSubTab='posts';renderStudents()"><i class="fa-solid fa-newspaper"></i> Жаңалықтар</button>
        <button class="stars-tab-btn ${starsSubTab==='students'?'active':''}" onclick="starsSubTab='students';renderStudents()"><i class="fa-solid fa-trophy"></i> Ай үздіктері</button>
    </div>`;

    if (starsSubTab === 'posts') {
        renderPostsTab(container, tabsHtml);
    } else {
        renderStudentsTab(container, tabsHtml);
    }
}

function renderPostsTab(container, tabsHtml) {
    let adminHtml = "";
    if (isAdmin) {
        adminHtml = `
        <div class="stars-add-form">
            <div class="admin-card-icon"><i class="fa-solid fa-newspaper"></i></div>
            <h3 style="font-family:'Unbounded',cursive;font-size:13px;color:var(--text2);margin-bottom:14px;">Жаңалық қосу</h3>
            <div class="input-group">
                <label class="star-photo-label">
                    <span><i class="fa-solid fa-image"></i> Сурет таңдау</span>
                    <input type="file" id="postPhoto" accept="image/*" onchange="previewPostPhoto(this)" style="display:none">
                </label>
                <img id="postPhotoPreview" style="display:none;width:100%;max-height:200px;object-fit:cover;border-radius:12px;margin:4px 0;border:2px solid var(--blue)">
                <textarea id="postText" placeholder="Мәтін жазыңыз..." class="inp" style="min-height:80px;resize:vertical;font-family:'Inter',sans-serif"></textarea>
                <div style="display:flex;gap:8px;align-items:center">
                    <input type="date" id="postDate" class="inp" style="flex:1" value="${new Date().toISOString().split('T')[0]}">
                    <button onclick="document.getElementById('postDate').value=new Date().toISOString().split('T')[0]" style="padding:9px 13px;border-radius:10px;border:none;background:rgba(255,255,255,0.08);color:var(--text2);cursor:pointer;font-size:13px;white-space:nowrap"><i class="fa-solid fa-calendar-day"></i> Бүгін</button>
                </div>
                <button class="btn-add" onclick="addStarPost()"><i class="fa-solid fa-plus"></i> Қосу</button>
            </div>
        </div>`;
    }

    let postsHtml = "";
    if (starPosts.length === 0) {
        postsHtml = `<div class="no-results">Жаңалықтар әлі қосылмаған <i class="fa-solid fa-newspaper"></i></div>`;
    } else {
        // Жаңасы бірінші
        const sorted = [...starPosts].sort((a, b) => (b.ts || 0) - (a.ts || 0));
        postsHtml = `<div class="posts-grid">`;
        sorted.forEach(p => {
            const date = p.ts ? (() => {
                const d = new Date(p.ts);
                return `${d.getDate()} ${KK_CAL_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
            })() : '';
            postsHtml += `
            <div class="post-card">
                ${p.photo
                    ? `<img src="${escapeHtml(optimizedPhotoUrl(p.photo, 800))}" data-original-src="${escapeHtml(p.photo)}" class="post-card-img" alt="" loading="lazy" decoding="async" width="800" height="600">`
                    : (p.text ? '' : `<div class="post-card-img-placeholder"><i class="fa-solid fa-camera"></i></div>`)}
                <div class="post-card-body">
                    ${p.text ? `<div class="post-card-text">${escapeHtml(p.text).replace(/\n/g, '<br>')}</div>` : ''}
                    ${date ? `<div class="post-card-date"><span style="display:inline-block;margin-right:4px"><i class="fa-solid fa-calendar-day"></i></span>${date}</div>` : ''}
                    ${isAdmin ? `<button class="btn-delete" style="margin-top:10px;width:100%;font-size:12px" onclick="deleteStarPost('${p.id}')"><i class="fa-solid fa-trash"></i> Өшіру</button>` : ''}
                </div>
            </div>`;
        });
        postsHtml += `</div>`;
    }

    container.innerHTML = tabsHtml + adminHtml + postsHtml;
}

function renderStudentsTab(container, tabsHtml) {
    let adminHtml = "";
    if (isAdmin) {
        const curMonth = lockedMonth || starsSelectedMonth;
        const monthOptions = KK_MONTHS.map(m =>
            `<option value="${m}" ${m === curMonth ? 'selected' : ''}>${m}</option>`
        ).join('');
        const awardOptions = DEFAULT_AWARDS.map(a =>
            `<option value="${a}">${a}</option>`
        ).join('');

        const lockStyle = (locked) =>
            `padding:9px 13px;border-radius:10px;border:none;cursor:pointer;font-size:15px;flex-shrink:0;` +
            `background:${locked ? 'var(--blue3)' : 'rgba(255,255,255,0.08)'};` +
            `color:${locked ? 'white' : 'var(--text2)'};transition:all 0.2s;`;

        adminHtml = `
        <div class="stars-add-form">
            <div class="admin-card-icon"><i class="fa-solid fa-star"></i></div>
            <h3 style="font-family:'Unbounded',cursive;font-size:13px;color:var(--text2);margin-bottom:14px;">Үздік оқушы қосу</h3>
            <div class="input-group">

                <div style="display:flex;gap:8px;align-items:center">
                    <select id="starMonth" class="inp" style="flex:1" onchange="starsSelectedMonth=this.value" ${lockedMonth ? 'disabled' : ''}>${monthOptions}</select>
                    <button onclick="toggleLock('Month')" style="${lockStyle(lockedMonth)}">${lockedMonth ? '<i class="fa-solid fa-lock"></i>' : '<i class="fa-solid fa-lock-open"></i>'}</button>
                </div>

                <div style="display:flex;gap:8px;align-items:center">
                    <input type="text" id="starYear" placeholder="Оқу жылы (мыс: 2025-2026)" class="inp" style="flex:1" value="${lockedYear || ''}" ${lockedYear ? 'readonly' : ''}>
                    <button onclick="toggleLock('Year')" style="${lockStyle(lockedYear)}">${lockedYear ? '<i class="fa-solid fa-lock"></i>' : '<i class="fa-solid fa-lock-open"></i>'}</button>
                </div>

                <input type="text" id="starName" placeholder="Аты-жөні" class="inp">

                <div style="display:flex;gap:8px;align-items:center">
                    <select id="starAward" class="inp" style="flex:1" ${lockedAward ? 'disabled' : ''}>
                        ${awardOptions}
                        <option value="__custom__">Өз атауым...</option>
                    </select>
                    <button onclick="toggleLock('Award')" style="${lockStyle(lockedAward)}">${lockedAward ? '<i class="fa-solid fa-lock"></i>' : '<i class="fa-solid fa-lock-open"></i>'}</button>
                </div>
                <input type="text" id="starAwardCustom" placeholder="Марапат атауы..." class="inp" style="display:none">

                ${lockedMonth || lockedYear || lockedAward ? `
                <div style="font-size:12px;color:var(--blue3);background:rgba(37,99,235,0.1);border:1px solid rgba(37,99,235,0.2);border-radius:10px;padding:8px 12px;">
                    <i class="fa-solid fa-lock"></i> Қатырылған: ${[lockedMonth, lockedYear, lockedAward].filter(Boolean).join(' · ')}
                </div>` : ''}

                <label class="star-photo-label">
                    <span><i class="fa-solid fa-camera"></i> Фото таңдау</span>
                    <input type="file" id="starPhoto" accept="image/*" onchange="previewStarPhoto(this)" style="display:none">
                </label>
                <img id="starPhotoPreview" style="display:none;width:100px;height:100px;object-fit:cover;border-radius:10px;margin:8px auto;border:2px solid var(--blue3)">
                <button class="btn-add" onclick="addStarStudent()"><i class="fa-solid fa-plus"></i> Қосу</button>
            </div>
        </div>`;
    }

    const grouped = {};
    starStudents.forEach(s => {
        const key = `${s.year || ''}__${s.month || ''}`;
        if (!grouped[key]) grouped[key] = { month: s.month, year: s.year, items: [] };
        grouped[key].items.push(s);
    });
    const groupKeys = Object.keys(grouped).sort((a, b) => {
        const ya = grouped[a].year || '', yb = grouped[b].year || '';
        if (ya !== yb) return yb.localeCompare(ya);
        return KK_MONTHS.indexOf(grouped[b].month) - KK_MONTHS.indexOf(grouped[a].month);
    });

    let groupsHtml = "";
    if (groupKeys.length === 0) {
        groupsHtml = isAdmin ? "" : `<div class="no-results">Үздік оқушылар әлі қосылмаған <i class="fa-solid fa-star"></i></div>`;
    } else {
        groupKeys.forEach(key => {
            const g = grouped[key];
            let cardsHtml = `<div class="stars-grid">`;
            g.items.forEach(s => {
                cardsHtml += `
                <div class="star-card">
                    <div class="star-photo-wrap">
                        ${s.photo ? `<img src="${escapeHtml(optimizedPhotoUrl(s.photo, 320))}" data-original-src="${escapeHtml(s.photo)}" class="star-photo" alt="${escapeHtml(s.name)}" loading="lazy" decoding="async" width="115" height="145">` : `<div class="star-photo-placeholder"><i class="fa-solid fa-user"></i></div>`}
                    </div>
                    <div class="star-award-badge">${escapeHtml(s.award || '')}</div>
                    <div class="star-name">${escapeHtml(s.name)}</div>
                    ${isAdmin ? `
                        ${!s.photo ? `
                        <label style="display:flex;align-items:center;justify-content:center;gap:6px;margin-top:10px;padding:7px;border-radius:8px;background:rgba(37,99,235,0.12);color:var(--blue3);border:1px dashed rgba(37,99,235,0.4);cursor:pointer;font-size:12px;font-weight:600;">
                            <span class="label-text"><i class="fa-solid fa-camera"></i> Фото қос</span>
                            <input type="file" accept="image/*" style="display:none" onchange="uploadStarPhoto(this,'${s.id}')">
                        </label>` : `
                        <label style="display:flex;align-items:center;justify-content:center;gap:6px;margin-top:10px;padding:7px;border-radius:10px;background:rgba(37,99,235,0.08);color:var(--text2);border:1px dashed var(--border);cursor:pointer;font-size:12px;">
                            <span class="label-text"><i class="fa-solid fa-arrows-rotate"></i> Ауыстыру</span>
                            <input type="file" accept="image/*" style="display:none" onchange="uploadStarPhoto(this,'${s.id}')">
                        </label>`}
                        <button class="btn-delete" style="margin-top:6px;width:100%;font-size:12px" onclick="deleteStarStudent('${s.id}')"><i class="fa-solid fa-trash"></i> Өшіру</button>
                    ` : ''}
                </div>`;
            });
            cardsHtml += `</div>`;
            groupsHtml += `
            <div class="stars-month-group">
                <div class="stars-month-title">
                    <span class="stars-month-name">${escapeHtml(g.month || '')}</span>
                    ${g.year ? `<span class="stars-month-year">${escapeHtml(g.year)}</span>` : ''}
                </div>
                ${cardsHtml}
            </div>`;
        });
    }

    container.innerHTML = tabsHtml + adminHtml + groupsHtml;

    const awardSel = document.getElementById("starAward");
    if (awardSel) {
        awardSel.addEventListener("change", () => {
            const customInp = document.getElementById("starAwardCustom");
            if (customInp) customInp.style.display = awardSel.value === "__custom__" ? "block" : "none";
        });
    }
}

function previewStarPhoto(input) {
    const file = input.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
        const preview = document.getElementById("starPhotoPreview");
        preview.src = e.target.result; preview.style.display = "block";
        const label = document.querySelector(".star-photo-label span");
        if (label) label.innerHTML = '<i class="fa-solid fa-circle-check"></i> ' + escapeHtml(file.name);
    };
    reader.readAsDataURL(file);
}

function previewPostPhoto(input) {
    const file = input.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
        const preview = document.getElementById("postPhotoPreview");
        preview.src = e.target.result; preview.style.display = "block";
        const label = document.querySelector("#postPhoto").closest('label').querySelector('span');
        if (label) label.innerHTML = '<i class="fa-solid fa-circle-check"></i> ' + escapeHtml(file.name);
    };
    reader.readAsDataURL(file);
}

async function addStarPost() {
    if (!isAdmin) return;
    const text = document.getElementById("postText").value.trim();
    const photoInput = document.getElementById("postPhoto");
    if (!text && !photoInput.files[0]) return alert("Мәтін немесе сурет қосыңыз!");

    let photo = "";
    if (photoInput.files[0]) {
        try {
            photo = await uploadToCloudinary(photoInput.files[0]);
        } catch(e) {
            return alert('Сурет жүктелмеді: ' + e.message);
        }
    }

    const dateVal = document.getElementById("postDate").value;
    const ts = dateVal ? new Date(dateVal).getTime() : Date.now();
    const postRef = db.ref("/starPosts").push();
    await postRef.set({ text, photo, ts });

    // Жаңа постты локальды тізімге қосып, бетті қайта сызамыз
    starPosts.push({ id: postRef.key, text, photo, ts });
    document.getElementById("postText").value = "";
    document.getElementById("postPhoto").value = "";
    document.getElementById("postPhotoPreview").style.display = "none";
    if (activeTab === "stars") renderStarsPage();
}

function deleteStarPost(id) {
    if (!isAdmin) return;
    if (!confirm("Өшіресіз бе?")) return;
    db.ref(`/starPosts/${id}`).remove().then(() => {
        starPosts = starPosts.filter(p => p.id !== id);
        if (activeTab === "stars") renderStarsPage();
    }).catch(e => alert("Қате: " + e.message));
}

async function addStarStudent() {
    if (!isAdmin) return;
    const name  = document.getElementById("starName").value.trim();
    const month = lockedMonth || document.getElementById("starMonth").value;
    const year  = lockedYear  || document.getElementById("starYear").value.trim();
    const awardSel = document.getElementById("starAward").value;
    const awardCustom = document.getElementById("starAwardCustom")?.value.trim() || "";
    const award = lockedAward || (awardSel === "__custom__" ? awardCustom : awardSel);
    const photoInput = document.getElementById("starPhoto");

    if (!name)  return alert("Атын жазыңыз!");
    if (!award) return alert("Марапат таңдаңыз!");

    let photo = "";
    if (photoInput.files[0]) {
        try {
            photo = await uploadToCloudinary(photoInput.files[0]);
        } catch(e) {
            return alert('Сурет жүктелмеді: ' + e.message);
        }
    }

    const starRef = db.ref("/starStudents").push();
    await starRef.set({ name, year, month, award, photo });

    // Жаңа оқушыны локальды тізімге қосып, бетті қайта сызамыз
    starStudents.push({ id: starRef.key, name, year, month, award, photo });

    // Тек аты мен фотоны тазалаймыз — қатырылған мәндер қалады
    document.getElementById("starName").value = "";
    document.getElementById("starPhoto").value = "";
    document.getElementById("starPhotoPreview").style.display = "none";
    if (activeTab === "stars") renderStarsPage();
}

function deleteStarStudent(id) {
    if (!isAdmin) return;
    if (!confirm("Өшіресіз бе?")) return;
    db.ref(`/starStudents/${id}`).remove().then(() => {
        starStudents = starStudents.filter(s => s.id !== id);
        if (activeTab === "stars") renderStarsPage();
    }).catch(e => alert("Қате: " + e.message));
}

async function uploadStarPhoto(input, id) {
    const file = input.files[0];
    if (!file) return;
    const label = input.closest('label');
    const textEl = label.querySelector('.label-text');
    const origHtml = textEl.innerHTML;
    textEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Жүктелуде...';
    try {
        const url = await uploadToCloudinary(file);
        await db.ref(`/starStudents/${id}/photo`).set(url);
        const s = starStudents.find(s => s.id === id);
        if (s) s.photo = url;
        if (activeTab === "stars") renderStarsPage();
    } catch(e) {
        alert('Қате: ' + e.message);
        textEl.innerHTML = origHtml;
    }
}

// Preserve photos when an account disallows an on-the-fly transformation.
document.addEventListener('error', event => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.dataset.originalSrc) return;
    const original = image.dataset.originalSrc;
    delete image.dataset.originalSrc;
    if (image.src !== new URL(original, document.baseURI).href) image.src = original;
}, true);

// Render from local cache before downloading the Firebase SDK.
restoreCachedData();
renderTabs();
renderStudents();
startFirebase();
window.addEventListener('online', () => { if (dataLoadFailed) startFirebase(); });
