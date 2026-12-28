// Сторінка учасника. Дані приходять з /osvita/api/*, правильних відповідей до тестів у браузері немає.
(() => {
  const $ = (id) => document.getElementById(id);
  const E = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const LOGO = '<path d="M86.6 65.3C132 65.3 168.6 101.4 168.6 145.7C168.6 190.1 132 226.2 86.6 226.2C41.2 226.2 4.5 190.1 4.5 145.7C4.5 101.4 41.2 65.3 86.6 65.3Z"/><path d="M90.8 2.6L226.5 196.3"/>';
  const logo = (w, attr = '') => `<svg ${attr} viewBox="0 0 233 231" fill="none" stroke="currentColor" stroke-width="${w}" aria-hidden="true">${LOGO}</svg>`;
  const ring = (p) => `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="18" cy="18" r="15" stroke-width="2" opacity=".25"/>${p ? `<circle cx="18" cy="18" r="15" stroke-width="5" stroke-dasharray="${p * 0.942} 95" transform="rotate(-90 18 18)"/>` : ''}</svg>`;
  const ROLES = ['Учитель або вчителька', 'Викладач або викладачка', 'Бібліотекар або бібліотекарка', 'Молодіжний працівник або працівниця', 'Підліток', 'Інше'];

  let D = { auth: false };
  let email = '';
  let step = 'login';
  let answers = {};
  let self = {};
  let result = null;
  let timer;

  // Адреса сторінки: #kabinet, #курс, #курс/urok-1-2, #курс/test-1, #курс/robota, #курс/sertyfikat
  const place = () => {
    const [, id = 'kabinet', kind = '', a, b] = location.hash.match(/^#([a-z0-9]+)(?:\/([a-z]+)(?:-(\d+))?(?:-(\d+))?)?$/) || [];
    return { id, kind, i: a - 1, k: b - 1 };
  };
  const at = (page = '') => `#${place().id}${page && `/${page}`}`;
  const certOf = (id) => (D.certs || []).find((c) => c.id === id);

  const toast = (m) => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(timer); timer = setTimeout(() => t.classList.remove('on'), 5000); };
  // Незавершений тест і останній відкритий урок лишаються в браузері, щоб їх не загубити
  const keep = {
    get: (k) => { try { return JSON.parse(localStorage.getItem(`osvita.${k}`)) || {}; } catch (e) { return {}; } },
    set: (k, v) => { try { localStorage.setItem(`osvita.${k}`, JSON.stringify(v)); } catch (e) {} },
    clear: () => { try { Object.keys(localStorage).filter((k) => /^osvita\.(test|last)/.test(k)).forEach((k) => localStorage.removeItem(k)); Object.keys(sessionStorage).filter((k) => k.startsWith('work')).forEach((k) => sessionStorage.removeItem(k)); } catch (e) {} },
  };
  const loadAnswers = () => { const p = place(); const k = keep.get(`test.${p.id}`); return p.kind === 'test' && k.module === p.i ? k.list || {} : {}; };
  const store = { get: () => { try { return sessionStorage.getItem(`work.${place().id}`) || ''; } catch (e) { return ''; } }, set: (v) => { try { sessionStorage.setItem(`work.${place().id}`, v); } catch (e) {} } };

  async function api(action, body = {}) {
    let res;
    try { res = await fetch(`/osvita/api/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ course: place().id, ...body }) }); } catch (e) { throw new Error("Немає зв'язку. Перевір інтернет і спробуй ще раз."); }
    const data = await res.json().catch(() => ({ error: 'Щось пішло не так. Спробуй ще раз за хвилину.' }));
    if (res.status === 401) { D = { auth: false }; step = 'login'; draw(); }
    if (!res.ok) throw new Error(data.error);
    return data;
  }

  // Проста розмітка уроку: ## заголовок, - список, 1. список, | таблиця |, **жирний**, посилання
  const inline = (s) => E(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/https:\/\/[^\s<]+[^\s<.,;:)]/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
  const rich = (src) => String(src || '').split(/\n\s*\n/).map((block) => {
    const rows = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!rows.length) return '';
    if (rows.every((l) => l.startsWith('|'))) {
      const cells = rows.filter((l) => !/^[|\s:-]+$/.test(l)).map((l) => l.replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim())));
      return `<div class="scroll"><table><thead><tr>${cells[0].map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${cells.slice(1).map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    }
    // Рядок, повністю виділений жирним, це підзаголовок, а короткий рядок із двокрапкою підводить до списку чи таблиці
    if (rows.length === 1) {
      const t = rows[0].match(/^\*\*([^*]+)\*\*$/);
      if (t) return `<h2>${inline(t[1])}</h2>`;
      if (/^[^-•\d#|].{0,80}:$/.test(rows[0])) return `<p class="led">${inline(rows[0])}</p>`;
    }
    let out = '', list = '', para = [];
    const flush = () => { if (para.length) out += `<p>${para.join('<br>')}</p>`; para = []; };
    const close = () => { if (list) out += `</${list}>`; list = ''; };
    for (const l of rows) {
      const m = l.match(/^(?:([-•])|(\d+)[.)])\s+(.*)/);
      const h = l.match(/^#{1,3}\s+(.*)/);
      if (m) { flush(); const tag = m[1] ? 'ul' : 'ol'; if (list !== tag) { close(); out += tag === 'ol' ? `<ol start="${Number(m[2])}">` : '<ul>'; list = tag; } out += `<li>${inline(m[3])}</li>`; } else { close(); if (h) { flush(); out += `<h2>${inline(h[1])}</h2>`; } else para.push(inline(l)); }
    }
    flush(); close();
    return out;
  }).join('');

  const video = (url) => {
    const id = (String(url || '').match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/) || [])[1];
    return `<div class="video">${id ? `<iframe src="https://www.youtube-nocookie.com/embed/${id}?rel=0&cc_load_policy=1&cc_lang_pref=uk&hl=uk" title="Відео уроку" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>` : '<p>Відео ще готується.<br>Поки що можна читати урок нижче.</p>'}</div>`;
  };
  const options = (name, list, chosen) => list.map((o, i) => `<label class="opt"><input type="radio" name="${name}" value="${i}" ${chosen === i ? 'checked' : ''}><span>${E(o)}</span></label>`).join('');
  const marks = (list) => `<ul class="ch">${list.map(([t, ok]) => `<li class="${ok ? 'good' : 'no'}">${ok ? 'Є' : 'Бракує'}: ${E(t.charAt(0).toLowerCase() + t.slice(1))}</li>`).join('')}</ul>`;
  const back = (href, text) => `<p class="noprint back"><a class="btn" href="${href}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M20 12H5M12 5l-7 7 7 7"/></svg>${text}</a></p>`;

  const verdict = (q, a) => (a === undefined ? '' : `<p class="${a === q.a ? 'good' : 'no'}">${a === q.a ? 'Так, правильно.' : 'Не зовсім.'} ${E(q.why || '')}</p>`);
  function selfCheck(i, k, q, n) {
    const key = `${i}.${k}.${n}`;
    const a = self[key];
    return `<fieldset><legend>${E(q.q)}</legend><div data-self="${key}">${options(`s${n}`, q.o, a)}</div><div role="status">${verdict(q, a)}</div></fieldset>`;
  }

  function qr(url) {
    const q = window.qrcode(0, 'M');
    q.addData(url);
    q.make();
    return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  }

  const V = {
    login: () => `<div class="two"><div class="gate gap"><h1>Навчання Медіа Дотичне</h1><p>Введи свою пошту, і ми надішлемо на неї код для входу. Пароль вигадувати не потрібно.</p><form data-form="login" class="gap"><label class="f">Пошта<input name="email" type="email" required autocomplete="email" value="${E(email)}"></label><button class="btn">Надіслати код</button></form></div><div class="art">${logo(3)}</div></div>`,
    otp: () => `<div class="gate gap"><h1>Перевір пошту</h1><p>Ми надіслали код на ${E(email)}, він діє 10 хвилин. Якщо листа немає, зазирни у спам.</p><form data-form="verify" class="gap"><label class="f">Код із листа<input name="code" inputmode="numeric" autocomplete="one-time-code" required maxlength="10"></label><button class="btn">Увійти</button></form><button class="link" data-act="relogin">Змінити пошту або надіслати новий код</button></div>`,
    kabinet() {
      const p = D.person;
      const word = (c) => (c.state === 'cert' ? 'Курс пройдено' : !c.open ? 'Курс скоро відкриється, ми ще готуємо матеріали' : c.state === 'review' ? 'Фінальну роботу читає людина' : c.state === 'back' ? 'Фінальну роботу треба доповнити' : c.done === c.total ? 'Лишилася фінальна робота' : `Пройдено ${c.done} з ${c.total} модулів`);
      const started = (c) => c.begun || 'module' in keep.get(`last.${c.id}`);
      const courses = D.courses.map((c) => `<div class="mod ${c.open ? '' : 'lock'}">${ring(c.state === 'cert' ? 100 : c.total ? Math.round(c.done / (c.total + 1) * 100) : 0)}<div><h3>${E(c.title)}</h3><span class="small">${word(c)}</span></div>${c.open ? `<a class="btn ${c.state === 'cert' ? 'o' : ''}" href="#${c.id}" aria-label="${c.state === 'cert' ? 'Переглянути' : started(c) ? 'Продовжити' : 'Почати'} курс «${E(c.title)}»">${c.state === 'cert' ? 'Переглянути' : started(c) ? 'Продовжити' : 'Почати'}</a>` : ''}</div>`).join('');
      const certs = D.certs.map((c) => `<div class="mod">${logo(9)}<div><h3>${E(c.course)}</h3><span class="small">${E(c.no)}, ${E(c.date)}${c.status === 'дійсний' ? '' : ', анульовано'}</span></div><a class="btn" href="#${c.id}/sertyfikat" aria-label="Відкрити сертифікат курсу «${E(c.course)}»">Відкрити</a></div>`).join('');
      return `<h1>Мій кабінет</h1><section class="mt"><h2 class="sec">Мої курси</h2>${courses}</section>
        <section class="mt"><h2 class="sec">Мої сертифікати</h2>${certs || '<p>Коли пройдеш курс до кінця, сертифікат з\'явиться тут, і його можна буде зберегти або роздрукувати будь-коли.</p>'}</section>
        <div class="two mt" style="align-items:start"><section><h2 class="sec">Додати курс</h2><form data-form="join" class="gap"><label class="f">Код курсу<input name="code" required autocapitalize="characters" autocomplete="off" maxlength="40"></label><div><button class="btn">Додати</button></div></form></section>
        <section><h2 class="sec">Мої дані</h2><p>${E(p.name)}<br>${E(p.email)}<br>Громада: ${E(p.group)}</p><p class="small mute mt">Якщо щось написано неправильно, напиши нам на media.dotychne@gmail.com, і ми виправимо. Нове ім'я з'явиться й у сертифікатах.</p></section></div>`;
    },
    loading: () => '<p role="status">Відкриваю курс…</p>',
    join: () => `<div class="gate gap"><h1>Відкрий курс</h1><p>Введи код, який тобі дали організатори. Якщо чекаєш на запрошення від нас, перевір, чи заходиш саме з тієї пошти, яку нам давали: зараз це ${E(D.email)}.</p><form data-form="join" class="gap"><label class="f">Код курсу<input name="code" required autocapitalize="characters" autocomplete="off" maxlength="40"></label><button class="btn">Продовжити</button></form></div>`,
    who: () => `<div class="gate gap"><h1>Познайомимось</h1><form data-form="profile" class="gap"><label class="f">Ім'я та прізвище<input name="name" required maxlength="80" autocomplete="name"><span class="small mute">Саме так буде в сертифікаті</span></label><label class="f">Хто ти<select name="role" id="role" required><option value="">Вибери зі списку</option>${ROLES.map((r, i) => `<option value="${i}">${r}</option>`).join('')}</select></label><label class="f" id="other" hidden>Напиши, хто ти<input name="roleText" id="otherText" maxlength="80" placeholder="Наприклад, психологиня"></label><label class="f">Громада<input name="group" required maxlength="80" placeholder="Наприклад, Вільхівка"><span class="small mute">Напиши назву без слова «громада»</span></label><label class="opt"><input type="checkbox" name="age" required><span>Мені вже є ${D.minAge || 14} років</span></label><label class="opt"><input type="checkbox" name="consent" required><span>Я погоджуюся на збір та обробку моїх персональних даних</span></label><button type="button" class="link" data-act="policy">Прочитати політику обробки даних</button><button class="btn">Почати курс</button></form></div>`,
    wait: () => `${back('#kabinet', 'До кабінету')}<div class="gap"><h1>Курс скоро відкриється</h1><p>Ми ще готуємо матеріали. Зазирни сюди трохи згодом.</p></div>`,

    home(id) {
      const M = D.course.modules;
      const done = M.filter((m) => m.passed).length;
      const all = done === M.length;
      const st = D.person.state;
      const next = M.find((m) => !m.passed);
      const saved = keep.get(`last.${id}`);
      const cert = certOf(id);
      const last = M[saved.module]?.lessons?.[saved.lesson] ? saved : {};
      const lead = cert ? 'Курс пройдено, а сертифікат зберігається тут і в кабінеті.' : all ? 'Усі модулі вже позаду, лишилося написати фінальну роботу.' : next && !next.ready ? `Пройдено ${done} з ${M.length} модулів. Наступний ще готується, і щойно він буде готовий, він з'явиться тут.` : `Пройдено ${done} з ${M.length} модулів. Можна зробити перерву будь-коли й потім продовжити з того самого місця.`;
      return `${back('#kabinet', 'До кабінету')}<div class="gap"><h1>${E(D.course.title)}</h1><p class="mute">${lead}</p></div><div class="mt">${M.map((m, i) => `<div class="mod ${m.open || m.passed ? '' : 'lock'}">${ring(m.passed ? 100 : 0)}<div><h2>${i + 1}. ${E(m.title)}</h2><span class="small">${E(m.about)}</span></div>${m.passed ? `<a class="btn o" href="${at()}/urok-${i + 1}-1">Пройдено, переглянути</a>` : m.open ? `<a class="btn" href="${at()}/urok-${i + 1}-${last.module === i ? last.lesson + 1 : 1}">${last.module === i ? 'Продовжити' : 'Почати'}</a>` : `<span class="end small">${m.ready ? 'Відкриється після тесту' : 'Незабаром'}</span>`}</div>`).join('')}
        <div class="mod ${all ? '' : 'lock'}">${ring(st === 'cert' ? 100 : 0)}<div><h2>Фінальна робота</h2><span class="small">Останній крок перед сертифікатом</span></div>${cert ? `<a class="btn" href="${at('sertyfikat')}">Мій сертифікат</a>` : all ? `<a class="btn" href="${at('robota')}">${st === 'review' ? 'Переглянути' : st === 'back' ? 'Доопрацювати' : 'Написати'}</a>` : '<span class="end small">Після всіх модулів</span>'}</div></div>`;
    },

    lesson(i, k) {
      const m = D.course.modules[i];
      const l = m.lessons[k];
      const last = k === m.lessons.length - 1;
      const next = !last ? `<a class="btn" href="${at()}/urok-${i + 1}-${k + 2}">До наступного уроку</a>` : m.passed ? `<a class="btn" href="${at()}">До курсу</a>` : `<a class="btn" href="${at()}/test-${i + 1}">До тесту модуля</a>`;
      const side = `<aside class="gap"><nav aria-label="Уроки модуля" style="display:block"><h3>Модуль ${i + 1}. ${E(m.title)}</h3><ol class="ch">${m.lessons.map((x, n) => `<li><a href="${at()}/urok-${i + 1}-${n + 1}" ${n === k ? 'aria-current="page"' : ''}>${E(x.title)}</a></li>`).join('')}</ol></nav></aside>`;
      return `${back(at(), 'До курсу')}<div class="gap"><h1>${E(l.title)}</h1><div class="lesson"><div class="gap">${video(l.video)}<div class="text">${rich(l.text)}</div>${l.adult ? `<div class="adult text"><h2>Для тих, хто працює з дітьми</h2>${rich(l.adult)}</div>` : ''}${l.self.length ? `<section class="self"><h2>Перевір себе</h2>${l.self.map((q, n) => selfCheck(i, k, q, n)).join('')}</section>` : ''}<div class="row">${next}${k ? `<a class="btn o" href="${at()}/urok-${i + 1}-${k}">До попереднього уроку</a>` : ''}</div></div>${side}</div></div>`;
    },

    test(i) {
      const m = D.course.modules[i];
      const n = m.test.length;
      const need = Math.ceil((n * D.course.pass) / 100);
      const head = `${back(`${at()}/urok-${i + 1}-1`, 'До уроку')}<div class="gap"><h1>Тест модуля ${i + 1}</h1>`;
      if (m.passed) return `${head}<p>Цей тест уже складено, твій результат ${m.best} з ${n}.</p><div><a class="btn" href="${at()}">До курсу</a></div></div>`;
      if (!m.left) return `${head}<p>Спроби закінчилися, але ми можемо додати ще одну, якщо ти попросиш.</p>${m.ask ? '<p class="good">Запит надіслано. Коли спробу додадуть, тест відкриється на цій сторінці.</p>' : `<div><button class="btn" data-act="more" data-v="${i}">Попросити ще спробу</button></div>`}</div>`;
      return `${head}<p>Запитань у тесті ${n}, і щоб його скласти, потрібно правильно відповісти щонайменше на ${need}. Спроб лишилося: ${m.left}.</p></div><form data-form="test" data-v="${i}" class="mt">${m.test.map((q, k) => `<fieldset><legend>${k + 1}. ${E(q.q)}</legend><div data-answer="${k}">${options(`t${k}`, q.o, answers[k])}</div></fieldset>`).join('')}<button class="btn">Перевірити</button></form>`;
    },

    result(i) {
      const m = D.course.modules[i];
      const r = result;
      return `<div class="gap"><h1>${r.passed ? 'Модуль пройдено' : 'Поки не вистачило'}</h1><div class="code">${r.score} з ${r.total}</div><p>${r.passed ? 'Можна рухатися далі.' : `Передивися урок ще раз і повертайся до тесту. Спроб лишилося: ${m.left}.`}</p><div><a class="btn" href="${r.passed ? at() : `${at()}/urok-${i + 1}-1`}">${r.passed ? 'До курсу' : 'До уроку'}</a></div></div>`;
    },

    final() {
      const p = D.person;
      if (p.state === 'review') return `${back(at(), 'До курсу')}<div class="gap"><h1>Роботу дивиться людина</h1><p>Твою роботу прочитає хтось із нашої команди, і відповідь прийде тобі на пошту.</p><div class="work">${E(p.work)}</div></div>`;
      const again = p.state === 'back';
      return `${back(at(), 'До курсу')}<div class="gap"><h1>${again ? 'Ще трохи, і буде готово' : 'Фінальна робота'}</h1><div class="text">${rich(D.course.task)}</div>${again ? (p.note ? `<div class="work"><b>Коментар команди</b>\n${E(p.note)}</div>` : `${marks(p.marks || [])}<p>Допиши те, чого бракує, і надсилай роботу ще раз.</p>`) : ''}<p>Будь ласка, не пиши справжніх імен і назву закладу, щоб нікого не можна було впізнати.</p><form data-form="final" class="gap"><label class="f">Твоя робота<textarea name="work" id="work" required minlength="40" maxlength="8000" class="big">${E(store.get() || p.work)}</textarea></label><p class="small mute">Роботу прочитає штучний інтелект, і відповідь з'явиться приблизно за хвилину.</p><div class="row"><button class="btn">Надіслати</button>${again ? '<button type="button" class="link" data-act="human">Попросити, щоб роботу прочитала людина</button>' : ''}</div></form></div>`;
    },
    checking: () => '<div class="gap"><h1>Читаю твою роботу</h1><p role="status">Зачекай трохи й не закривай сторінку, зараз буде відповідь.</p></div>',

    cert(id) {
      const c = certOf(id);
      const head = `<div class="noprint">${back('#kabinet', 'До кабінету')}<h1>Є! Курс пройдено</h1></div>`;
      if (c.status !== 'дійсний') return `<div class="gap">${head}<p class="no">Цей сертифікат анульовано. Напиши нам, якщо це помилка.</p></div>`;
      // Ім'я стоїть у два рядки, а довге зменшується, щоб не торкатися кола
      const [first, ...rest] = c.name.trim().split(/\s+/);
      const lines = [first, rest.join(' ')].filter(Boolean);
      const size = Math.min(24, 185 / (Math.max(...lines.map((x) => x.length)) * 0.65)).toFixed(2);
      const [who, ...post] = (c.signer || 'Яромир Кульгавець, голова ГО «Медіа Дотичне»').split(',');
      const role = post.join(',').trim();
      return `<div class="gap">${head}<div class="cert"><div class="sheet">
        <svg class="bg" viewBox="0 0 233 231" fill="none" stroke="currentColor" stroke-width="3.8" aria-hidden="true"><circle cx="86.6" cy="145.7" r="81"/><path d="M87.1 5.2 222.8 198.9"/></svg>
        <div class="top"><div class="brand">${logo(10)}<span>Медіа<br><b>Дотичне</b></span></div>${c.fund ? '<img class="ccl" src="/images/partners/ccl-white.svg" alt="Центр громадянських свобод"><img class="eu" src="/images/partners/eu-funded-white.png" alt="Funded by the European Union">' : ''}</div>
        <h2>Сертифікат про проходження курсу «${E(c.course)}»</h2>
        <div class="who" style="--size:${size}">${lines.map(E).join('<br>')}</div>
        <div class="foot"><div class="qr" role="img" aria-label="QR-код для перевірки сертифіката">${qr(c.url)}</div><div>${E(c.no)}<br>${E(c.date)}</div><div>${E(who.trim())}${role ? `<br>${E(role.charAt(0).toUpperCase() + role.slice(1))}` : ''}</div></div>
        ${c.fund ? `<p class="fund">Цей курс фінансується Європейським Союзом у межах реалізації субгранту, наданого Центром громадянських свобод. Його зміст є відповідальністю ГО «Медіа Дотичне» і не обов'язково відображає погляди Центру громадянських свобод та Європейського Союзу.</p>` : ''}
      </div></div><div class="row noprint"><button class="btn" data-act="print">Зберегти у PDF або роздрукувати</button><a class="btn o" href="${E(c.url)}">Сторінка перевірки</a></div></div>`;
    },
  };

  function route() {
    if (!D.auth) return V[step]();
    if (!D.joined) return V.join();
    if (!D.ready) return V.who();
    if (step === 'checking') return V.checking();
    const { id, kind, i, k } = place();
    const mine = D.courses.find((c) => c.id === id);
    if (kind === 'sertyfikat' && certOf(id)) return V.cert(id);
    if (!mine) return V.kabinet();
    if (!mine.open) return V.wait();
    if (D.course?.id !== id) return V.loading();
    const m = D.course.modules[i];
    const seen = m && (m.open || m.passed);
    if (kind === 'urok' && seen && m.lessons[k]) { if (!m.passed) keep.set(`last.${id}`, { module: i, lesson: k }); return V.lesson(i, k); }
    if (kind === 'test' && seen) return result && result.module === i ? V.result(i) : V.test(i);
    if (kind === 'robota' && !certOf(id) && D.course.modules.every((x) => x.passed)) return V.final();
    return V.home(id);
  }

  // Повний зміст завантажуємо лише для того курсу, який відкрили
  async function open() {
    draw();
    const { id, kind } = place();
    if (!D.ready || D.course?.id === id || kind === 'sertyfikat' || !D.courses.find((c) => c.id === id)?.open) return;
    try {
      const d = await api('me');
      if (place().id === id) { D = d; self = {}; draw(); }
    } catch (err) { toast(err.message); if (D.auth && place().id === id) location.hash = '#kabinet'; }
  }

  function draw(top = true) {
    $('head').innerHTML = D.auth ? `<div class="row">${D.ready ? '<a class="link" href="#kabinet">Мій кабінет</a>' : `<span>${E(D.email)}</span>`}<button class="link" data-act="logout">Вийти</button></div>` : '';
    $('main').innerHTML = route();
    const h = $('main').querySelector('h1')?.textContent || 'Навчання';
    document.title = h.includes('Медіа Дотичне') ? h : `${h} · Медіа Дотичне`;
    if (top) { scrollTo(0, 0); $('main').focus({ preventScroll: true }); }
  }
  const go = (hash) => { if (location.hash === hash) open(); else location.hash = hash; };

  const forms = {
    async login(f) { const value = f.get('email').trim(); await api('login', { email: value }); email = value; step = 'otp'; draw(); },
    async verify(f) { D = await api('verify', { email, code: f.get('code') }); step = 'login'; open(); },
    async join(f) { D = await api('join', { code: f.get('code') }); if (D.ready) go(`#${D.added}`); else draw(); },
    async profile(f) { D = await api('profile', { name: f.get('name'), role: Number(f.get('role')), roleText: f.get('roleText'), group: f.get('group'), age: f.has('age'), consent: f.has('consent') }); go(D.courses.length === 1 ? `#${D.courses[0].id}` : '#kabinet'); },
    async test(f, form) {
      const i = Number(form.dataset.v);
      const n = D.course.modules[i].test.length;
      const list = Array.from({ length: n }, (_, k) => answers[k]);
      const miss = list.findIndex((x) => x === undefined);
      if (miss >= 0) { form.querySelector(`[data-answer="${miss}"] input`).focus(); throw new Error(`Дай відповідь на запитання ${miss + 1}`); }
      const res = await api('test', { module: i, answers: list });
      result = { ...res.result, module: i };
      answers = {};
      keep.set(`test.${place().id}`, {});
      D = res;
      draw();
    },
    async final(f) { await sendWork('final', f.get('work')); },
  };
  async function sendWork(action, work) {
    store.set(work);
    if (action === 'final') { step = 'checking'; draw(); }
    try { D = await api(action, { work }); store.set(''); } finally { step = 'login'; if (D.auth) { if (certOf(place().id)) go(at('sertyfikat')); else draw(); } }
  }
  const acts = {
    relogin() { step = 'login'; draw(); },
    policy() { $('pol').showModal(); $('pol').scrollTop = 0; },
    polx() { $('pol').close(); },
    async logout() { D = await api('logout'); step = 'login'; email = ''; answers = {}; self = {}; result = null; keep.clear(); history.replaceState(null, '', location.pathname); draw(); },
    async more(v) { D = await api('more', { module: Number(v) }); draw(false); },
    async human() { const work = $('work').value; if (work.trim().length < 40) throw new Error('Напиши трохи докладніше, хоча б кілька речень'); await sendWork('human', work); },
    print() { print(); },
  };

  async function run(button, fn) {
    if (button) button.disabled = true;
    try { await fn(); } catch (err) { toast(err.message); } finally { if (button) button.disabled = false; }
  }
  document.addEventListener('submit', (e) => { const name = e.target.dataset.form; if (!name) return; e.preventDefault(); run(e.target.querySelector('.btn'), () => forms[name](new FormData(e.target), e.target)); });
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-act],[data-a]'); if (b) run(b, () => acts[b.dataset.act || b.dataset.a](b.dataset.v)); });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'role') { const on = e.target.value === '5'; $('other').hidden = !on; $('otherText').required = on; if (on) $('otherText').focus(); return; }
    const t = e.target.closest('[data-answer]');
    if (t) { answers[t.dataset.answer] = Number(e.target.value); keep.set(`test.${place().id}`, { module: Number(t.closest('form').dataset.v), list: answers }); return; }
    const s = e.target.closest('[data-self]');
    if (s) {
      // Міняємо лише саму відповідь, щоб відео вище не починалося спочатку
      const [i, k, n] = s.dataset.self.split('.').map(Number);
      const q = D.course.modules[i].lessons[k].self[n];
      self[s.dataset.self] = Number(e.target.value);
      s.nextElementSibling.innerHTML = verdict(q, self[s.dataset.self]);
    }
  });
  document.addEventListener('input', (e) => { if (e.target.id === 'work') store.set(e.target.value); });
  addEventListener('hashchange', () => { answers = loadAnswers(); result = null; open(); });

  answers = loadAnswers();
  api('me').then((d) => { D = d; open(); }, (err) => { draw(); toast(err.message); });
})();
