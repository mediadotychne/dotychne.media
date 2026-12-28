// Адмінка навчання. Вхід окремий від /team: пошта, пароль і код із листа.
(() => {
  const $ = (id) => document.getElementById(id);
  const E = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const STATES = { inv: 'Запрошення надіслано', new: 'Заповнює дані', go: 'Навчається', back: 'Доопрацьовує роботу', review: 'Чекає на людину', cert: 'Має сертифікат' };
  const NAV = [['spravy', 'Справи'], ['uchasnyky', 'Учасники'], ['hromady', 'Громади'], ['kurs', 'Курс'], ['sertyfikaty', 'Сертифікати і звіт']];
  const LIMIT_DAYS = 7;

  let D = { ok: false };
  let step = 'login'; // login, reset або code
  let creds = null;   // пошта й пароль живуть лише в пам'яті сторінки, до підтвердження коду
  let C = null;       // чернетка курсу в редакторі
  let dirty = false;
  let query = '';
  let tryout = null;
  let timer;
  // Який курс відкрито в адмінці, пам'ятає ця вкладка
  const course = (id) => { try { if (id) sessionStorage.setItem('osvita.admin', id); return sessionStorage.getItem('osvita.admin') || ''; } catch (e) { return id || D.id || ''; } };

  const toast = (m) => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(timer); timer = setTimeout(() => t.classList.remove('on'), 6000); };
  const date = (ms) => new Date(ms).toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  async function api(action, body = {}) {
    let res;
    try { res = await fetch(`/osvita/admin/api/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ course: course(), ...body }) }); } catch (e) { throw new Error("Немає зв'язку. Перевір інтернет і спробуй ще раз."); }
    const data = await res.json().catch(() => ({ error: 'Щось пішло не так. Спробуй ще раз за хвилину.' }));
    if (!res.ok) { if (res.status === 401) { if (dirty) throw new Error('Вхід застарів. Завантаж курс файлом, щоб не втратити зміни, і онови сторінку.'); D = { ok: false }; step = 'login'; draw(); } throw new Error(data.error); }
    return data;
  }
  function take(d) {
    if (d.message) toast(d.message);
    D = d;
    if (D.id) course(D.id);
    if (D.ok && !dirty) C = structuredClone(D.draft);
  }

  // Запитання у вигляді тексту: перший рядок саме запитання, «+» правильна відповідь, «-» решта, «=» пояснення
  const toText = (list) => list.map((q) => [q.q, ...q.o.map((o, i) => `${i === q.a ? '+' : '-'} ${o}`), ...(q.why ? [`= ${q.why}`] : [])].join('\n')).join('\n\n');
  const toList = (text) => text.split(/\n\s*\n/).map((b) => b.split('\n').map((l) => l.trim()).filter(Boolean)).filter((b) => b.length).map((rows) => {
    const q = { q: '', o: [], a: -1 };
    for (const r of rows) {
      if (/^[+\-–—]\s/.test(r)) { if (r[0] === '+') { if (q.a >= 0) throw new Error(`У запитанні «${q.q}» дві правильні відповіді, а має бути одна`); q.a = q.o.length; } q.o.push(r.slice(1).trim()); } else if (r[0] === '=') q.why = r.slice(1).trim(); else q.q = `${q.q} ${r}`.trim();
    }
    if (q.a < 0) throw new Error(`Познач плюсом правильну відповідь у запитанні «${q.q}»`);
    return q;
  });

  const marks = (list) => `<ul class="ch">${list.map(([t, ok]) => `<li class="${ok ? 'good' : 'no'}">${ok ? 'Є' : 'Бракує'}: ${E(t.charAt(0).toLowerCase() + t.slice(1))}</li>`).join('')}</ul>`;
  const field = (label, path, value, attr = '', hint = '') => `<label class="f">${label}<input data-c="${path}" value="${E(value)}" ${attr}>${hint ? `<span class="small mute">${hint}</span>` : ''}</label>`;
  const area = (label, path, value, hint = '', h = 120) => `<label class="f">${label}<textarea data-c="${path}" style="min-height:${h}px">${E(value)}</textarea>${hint ? `<span class="small mute">${hint}</span>` : ''}</label>`;
  const tasks = () => D.people.filter((p) => p.state === 'review').length + D.people.reduce((n, p) => n + p.asks.length, 0);

  const V = {
    gate: () => (step === 'code' ? `<div class="gate gap"><h1>Перевір пошту</h1><p>Ми надіслали код на ${E(creds.email)}, він діє 10 хвилин. Якщо листа немає, зазирни у спам.</p><form data-form="verify" class="gap"><label class="f">Код із листа<input name="code" inputmode="numeric" autocomplete="one-time-code" required maxlength="10"></label><button class="btn">Увійти</button></form><button class="link" data-act="relogin">Почати спочатку</button></div>`
      : `<div class="gate gap"><h1>${step === 'reset' ? 'Новий пароль' : 'Адмінка навчання'}</h1><p>${step === 'reset' ? 'Впиши пошту й пароль, який хочеш мати. Він запрацює, щойно ти введеш код із листа.' : 'Якщо заходиш уперше, впиши пароль, який хочеш мати, і він збережеться. Щоразу після пароля ми надсилаємо на пошту ще й код.'}</p><form data-form="login" class="gap"><label class="f">Пошта<input name="email" type="email" required autocomplete="username" value="${E(creds?.email)}"></label><label class="f">Пароль<input name="password" type="password" required minlength="5" maxlength="200" autocomplete="${step === 'reset' ? 'new-password' : 'current-password'}"></label><button class="btn">Продовжити</button></form><button class="link" data-act="${step === 'reset' ? 'relogin' : 'reset'}">${step === 'reset' ? 'Повернутися до входу' : 'Не пам\'ятаю пароль'}</button></div>`),

    spravy() {
      const works = D.people.filter((p) => p.state === 'review').map((p) => `<div class="task"><div><h3>${E(p.name)} чекає, щоб роботу прочитала людина</h3><span class="mute">${E(p.role)}, ${E(p.group)}</span></div><a class="btn" href="#robota-${p.id}">Відкрити</a></div>`);
      const asks = D.people.flatMap((p) => p.asks.map((a) => `<div class="task"><div><h3>${E(p.name)} просить ще одну спробу</h3><span class="mute">Тест модуля ${a.n}</span></div><button class="btn" data-act="give" data-id="${p.id}" data-v="${E(a.module)}">Дати спробу</button></div>`));
      const rows = works.concat(asks);
      const other = D.courses.filter((c) => c.id !== D.id && c.tasks).map((c) => `<div class="task"><div><h3>На курсі «${E(c.title)}» теж є справи</h3><span class="mute">Усього: ${c.tasks}</span></div><button class="btn o" data-act="switch" data-v="${c.id}">Перейти</button></div>`);
      return `<h1>${rows.length || other.length ? 'Справи на сьогодні' : 'Усе зроблено'}</h1><div class="mt">${rows.concat(other).join('') || `<p>Нових робіт і запитань немає.${D.published ? '' : ' Курс ще не опубліковано, зроби це на сторінці <a href="#kurs">«Курс»</a>.'}</p>`}</div><details class="box mt"><summary>Що робили в адмінці</summary><table class="stack"><thead><tr><th>Коли</th><th>Хто</th><th>Що</th></tr></thead><tbody>${D.log.map((l) => `<tr><td data-l="Коли">${date(l.at)}</td><td data-l="Хто">${E(l.who)}</td><td data-l="Що">${E(l.what)}</td></tr>`).join('')}</tbody></table></details>`;
    },

    work(p) {
      return `<a class="link" href="#uchasnyky">До учасників</a><div class="gap"><h1>${E(p.name || p.email)}</h1><p class="mute">${E([p.role, p.group, p.email].filter(Boolean).join(', '))}</p><p>${STATES[p.state]}. Пройдено модулів: ${p.passed} з ${D.total}.${p.seen ? ` Востаннє тут: ${date(p.seen)}.` : ''}${p.consent ? ` Згоду на обробку даних дано: ${date(p.consent)}.` : ''}${p.others.length ? ` Інші курси: ${E(p.others.join(', '))}.` : ''}</p>
        ${p.work ? `<h2>Фінальна робота</h2><div class="work">${E(p.work)}</div>${p.marks ? `<div><h3>Що побачив ШІ</h3>${marks(p.marks)}</div>` : p.state === 'review' ? '<p>ШІ цю роботу не прочитав, тому вона одразу прийшла до людини.</p>' : ''}` : ''}
        ${p.state === 'review' ? `<form data-form="back" data-id="${p.id}" class="gap"><label class="f">Коментар, якщо повертаєш<textarea name="note" id="note" maxlength="2000" style="min-height:100px"></textarea></label><div class="row"><button type="button" class="btn" data-act="pass" data-id="${p.id}">Зарахувати й видати сертифікат</button><button class="btn o">Повернути з коментарем</button></div></form>` : ''}
        ${p.name ? `<details class="box"><summary>Виправити ім'я</summary><form data-form="rename" data-id="${p.id}" class="gap gate"><label class="f">Ім'я та прізвище<input name="name" required maxlength="80" value="${E(p.name)}"></label><button class="btn">Зберегти</button></form></details>` : ''}
        <details class="box"><summary>Видалити дані людини</summary><p>Зникнуть пошта, результати тестів і роботи з усіх курсів, і повернути їх не вийде. Якщо сертифікат уже видано, запис про нього лишиться в реєстрі.</p><form data-form="remove" data-id="${p.id}" class="gap mt"><label class="opt"><input type="checkbox" required><span>Так, видалити назавжди</span></label><div><button class="btn">Видалити</button></div></form></details></div>`;
    },

    uchasnyky: () => `<h1>Учасники</h1><form data-form="add" class="gap mt narrow"><label class="f">Додати за поштою<textarea name="emails" required style="min-height:90px" placeholder="Одна адреса або цілий список"></textarea></label><div class="row"><button class="btn">Надіслати запрошення</button>${D.settings.codeOn ? `<span class="small mute">Або дай код курсу: <b>${E(D.settings.code)}</b></span>` : ''}</div></form><label class="f mt narrow">Знайти<input id="query" type="search" placeholder="Ім'я, пошта або громада" value="${E(query)}"></label><div id="people" class="mt">${people()}</div>`,

    hromady() {
      const names = [...new Set(D.people.map((p) => p.group).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'uk'));
      return `<h1>Громади</h1><p class="mt text">Люди вписують громаду самі, тож одна назва може бути записана по-різному. Виправ її тут, і однакові назви складуться в один рядок.</p>${names.length ? `<table class="stack mt"><thead><tr><th>Громада</th><th>Учасників</th><th>Мають сертифікат</th><th>Поступ</th></tr></thead><tbody>${names.map((g) => {
        const l = D.people.filter((p) => p.group === g);
        const pr = Math.round(l.reduce((n, p) => n + (p.state === 'cert' ? 1 : p.passed / ((D.total || 1) + 1)), 0) / l.length * 100);
        return `<tr><td data-l="Громада"><input data-group="${E(g)}" aria-label="Назва громади" maxlength="80" value="${E(g)}" style="max-width:280px"></td><td data-l="Учасників">${l.length}</td><td data-l="Сертифікат">${l.filter((p) => p.state === 'cert').length}</td><td data-l="Поступ"><div class="bar" role="img" aria-label="${pr}%"><i style="width:${pr}%"></i></div></td></tr>`;
      }).join('')}</tbody></table>` : '<p class="mt">Громади з\'являться тут, щойно перші учасники заповнять дані.</p>'}`;
    },

    kurs() {
      const s = D.settings;
      return `<h1>Курс</h1><details class="box mt"><summary>Створити ще один курс</summary><form data-form="create" class="gap narrow"><p>Новий курс матиме свій код, своїх учасників, модулі й сертифікати. Люди побачать його тільки тоді, коли ти його опублікуєш і даси їм код або запрошення.</p><label class="f">Назва курсу<input name="title" required maxlength="120"></label><div><button class="btn">Створити</button></div></form></details><div class="two mt" style="align-items:start"><form data-form="settings" class="gap"><h2>Код курсу</h2><p>Код спільний для всіх, і кожен, хто його має, може зайти на курс. Якщо змінити код, старий перестане діяти.</p><label class="f">Код<input name="code" required minlength="5" maxlength="24" value="${E(s.code)}" placeholder="Наприклад, PRAVO27"></label><label class="f">Скільки місць на курсі<input name="limit" type="number" min="1" max="5000" required value="${s.limit}"></label><label class="opt"><input type="checkbox" name="codeOn" ${s.codeOn ? 'checked' : ''}><span>Код діє</span></label><div><button class="btn">Зберегти код</button></div></form>
        <div class="gap"><h2>Публікація</h2><p>Учасники бачать опубліковану версію. Поки ти щось дописуєш, для них нічого не міняється.</p><p><b>${D.published ? `Версія ${D.published.version}, ${date(D.published.at)}` : 'Курс ще не опубліковано'}</b>${D.published && D.changed ? '<br>У чернетці є зміни, яких учасники ще не бачать.' : ''}</p><p id="dirty" class="no" ${dirty ? '' : 'hidden'}>Є незбережені зміни.</p><div class="row"><button class="btn" data-act="save">Зберегти чернетку</button><button class="btn o" data-act="publish">Опублікувати</button></div><div class="row"><button class="link" data-act="export">Завантажити курс файлом</button><button class="link" data-act="pick">Відкрити курс із файлу</button><input id="file" type="file" accept=".json,application/json" hidden></div></div></div>
        <h2 class="mt">Зміст</h2><div class="mt">
        <details class="box"><summary>Про курс і сертифікат</summary><div class="gap">${field('Назва', 'title', C.title)}${field('Обсяг', 'hours', C.hours, 'placeholder="Наприклад, 6 годин (0,2 кредиту ЄКТС)"')}${area('Текст у сертифікаті', 'certText', C.certText, '', 90)}${field('Підпис у сертифікаті', 'signer', C.signer, 'placeholder="Ім\'я та прізвище, посада"')}<label class="opt"><input type="checkbox" data-c="fund" ${C.fund ? 'checked' : ''}><span>Курс фінансує Європейський Союз через Центр громадянських свобод. Тоді на сертифікаті стоять їхні логотипи й пояснення про кошти</span></label><div class="two">${field('Прохідний бал, %', 'pass', C.pass, 'type="number" min="1" max="100"')}${field('Спроб на тест', 'tries', C.tries, 'type="number" min="1" max="20"')}</div></div></details>
        ${C.modules.map((m, i) => `<details class="box" data-key="m${i}"><summary>Модуль ${i + 1}. ${E(m.title)}${m.ready ? '' : ' (незабаром)'}</summary><div class="gap">${field('Назва', `modules.${i}.title`, m.title)}${field('Про що він, одним реченням', `modules.${i}.about`, m.about)}<label class="opt"><input type="checkbox" data-c="modules.${i}.ready" ${m.ready ? 'checked' : ''}><span>Модуль готовий. Без цієї позначки учасники бачитимуть «Незабаром»</span></label>
          ${m.lessons.map((l, k) => `<details class="sub" data-key="m${i}l${k}"><summary class="link">Урок ${k + 1}. ${E(l.title)}</summary><div class="gap">${field('Назва', `modules.${i}.lessons.${k}.title`, l.title)}${field('Посилання на відео з YouTube', `modules.${i}.lessons.${k}.video`, l.video, 'type="url"', 'Поки поле порожнє, учасники бачитимуть, що відео ще готується')}${area('Текст уроку', `modules.${i}.lessons.${k}.text`, l.text, 'Порожній рядок починає новий абзац. «## » на початку рядка робить заголовок, «- » робить список, **зірочки** виділяють жирним', 320)}${area('Картка для дорослих', `modules.${i}.lessons.${k}.adult`, l.adult, 'Підлітки цього тексту не бачать', 160)}${area('Перевір себе', `modules.${i}.lessons.${k}.self`, toText(l.self), 'Запитання з нового рядка, «+ » правильна відповідь, «- » решта, «= » пояснення. Між запитаннями лиши порожній рядок', 160)}<div><button class="link" data-act="cut" data-v="modules.${i}.lessons.${k}">Прибрати урок</button></div></div></details>`).join('')}
          <div><button class="btn o" data-act="lesson" data-v="${i}">Додати урок</button></div>${area('Тест модуля', `modules.${i}.test`, toText(m.test), 'Так само: запитання, «+ » правильна відповідь, «- » решта', 320)}<div><button class="link" data-act="cut" data-v="modules.${i}">Прибрати модуль</button></div></div></details>`).join('')}
        <div class="box"><button class="btn o" data-act="module">Додати модуль</button></div>
        <details class="box"><summary>Фінальна робота</summary><div class="gap">${area('Завдання для дорослих', 'taskAdult', C.taskAdult)}${area('Що ШІ шукає в роботах дорослих', 'rubAdult', C.rubAdult.join('\n'), 'Кожна ознака з нового рядка. Роботу зараховано, коли є всі')}${area('Завдання для підлітків', 'taskTeen', C.taskTeen)}${area('Що ШІ шукає в роботах підлітків', 'rubTeen', C.rubTeen.join('\n'), 'Кожна ознака з нового рядка')}</div></details>
        <details class="box" data-key="try"><summary>Перевірити ШІ на пробній роботі</summary><form data-form="tryai" class="gap"><p>Встав будь-який текст і подивися, як ШІ його оцінить за збереженою чернеткою. Нікому нічого не зарахується.</p><label class="f">Текст роботи<textarea name="work" required maxlength="8000">${E(tryout?.work)}</textarea></label><label class="opt"><input type="checkbox" name="teen" ${tryout?.teen ? 'checked' : ''}><span>Це робота підлітка</span></label><div><button class="btn">Перевірити</button></div><div id="tryout" role="status">${tryout ? marks(tryout.marks) : ''}</div></form></details></div>`;
    },

    sertyfikaty() {
      const l = D.people;
      return `<h1>Сертифікати і звіт</h1><div class="stats mt"><div><b>${l.length}</b>додано</div><div><b>${l.filter((p) => !['inv', 'new'].includes(p.state)).length}</b>почали курс</div><div><b>${l.filter((p) => D.total && p.passed === D.total).length}</b>пройшли всі модулі</div><div><b>${D.certs.filter((c) => c.status === 'дійсний').length}</b>мають сертифікат</div></div><div class="mt row"><button class="btn" data-act="csv">Завантажити таблицю для звіту</button><span class="small mute">У таблиці немає імен і пошт</span></div>${D.certs.length ? `<table class="stack mt"><thead><tr><th>Номер</th><th>Кому</th><th>Дата</th><th>Зараховано</th><th>Стан</th><th></th></tr></thead><tbody>${D.certs.map((c) => `<tr><td data-l="Номер"><a href="${E(c.url)}" target="_blank" rel="noopener">${E(c.no)}</a></td><td data-l="Кому">${c.person ? `<a href="#robota-${c.person}">${E(c.name)}</a>` : E(c.name)}</td><td data-l="Дата">${E(c.date)}</td><td data-l="Зараховано">${c.by === 'ШІ' ? 'ШІ' : 'Людина'}</td><td data-l="Стан">${E(c.status)}</td><td data-l=""><button class="link" data-act="cert" data-v="${E(c.no)}">${c.status === 'дійсний' ? 'Анулювати' : 'Поновити'}</button></td></tr>`).join('')}</tbody></table>` : '<p class="mt">Сертифікатів поки немає.</p>'}`;
    },
  };

  function people() {
    const q = query.toLowerCase();
    const l = D.people.filter((p) => `${p.name} ${p.email} ${p.group}`.toLowerCase().includes(q));
    if (!l.length) return `<p>${D.people.length ? 'Нікого не знайшли.' : 'Поки що тут нікого немає.'}</p>`;
    return `<table class="stack"><thead><tr><th>Учасник</th><th>Громада</th><th>Модулі</th><th>Стан</th></tr></thead><tbody>${l.map((p) => {
      const idle = ['go', 'back'].includes(p.state) && p.seen ? Math.floor((Date.now() - p.seen) / 86400000) : 0;
      return `<tr><td data-l="Учасник"><span><a href="#robota-${p.id}"><b>${E(p.name || p.email)}</b></a>${p.name ? `<br><span class="small mute">${E(p.email)}</span>` : ''}</span></td><td data-l="Громада">${E(p.group || 'Ще не вказано')}</td><td data-l="Модулі">${p.passed} з ${D.total}</td><td data-l="Стан">${STATES[p.state]}${idle >= LIMIT_DAYS ? `<br><span class="small mute">Днів без входу: ${idle}</span>` : ''}</td></tr>`;
    }).join('')}</tbody></table>`;
  }

  function draw(top = true) {
    const [, kind, id] = location.hash.match(/^#([a-z]+)(?:-(\d+))?$/) || [];
    const person = kind === 'robota' && D.ok ? D.people.find((p) => p.id === Number(id)) : null;
    const page = NAV.some(([k]) => k === kind) ? kind : 'spravy';
    $('head').innerHTML = D.ok ? `<nav aria-label="Адмінка">${NAV.map(([k, t]) => `<a href="#${k}" ${!person && page === k ? 'aria-current="page"' : ''}>${t}${k === 'spravy' && tasks() ? `<span class="n">${tasks()}</span>` : ''}</a>`).join('')}<button data-act="logout">Вийти</button></nav>` : '';
    const open = [...document.querySelectorAll('details[data-key][open]')].map((d) => d.dataset.key);
    const pick = D.ok && D.courses.length > 1 ? `<label class="f pick">Курс<select id="course">${D.courses.map((c) => `<option value="${c.id}" ${c.id === D.id ? 'selected' : ''}>${E(c.title)}${c.tasks ? `, справ: ${c.tasks}` : ''}</option>`).join('')}</select></label>` : '';
    $('main').innerHTML = !D.ok ? V.gate() : pick + (person ? V.work(person) : V[page]());
    if (top) { scrollTo(0, 0); $('main').focus({ preventScroll: true }); } else document.querySelectorAll('details[data-key]').forEach((d) => { d.open = open.includes(d.dataset.key); });
  }

  // Шлях виду modules.0.lessons.1.title веде до поля чернетки
  const reach = (path) => { const keys = path.split('.'); const last = keys.pop(); return [keys.reduce((o, k) => o[k], C), last]; };
  function mark() { dirty = true; if ($('dirty')) $('dirty').hidden = false; }
  // Поля з кількома рядками розбираємо перед збереженням, щоб помилка не заважала писати
  function collect() {
    document.querySelectorAll('[data-c]').forEach((el) => {
      const [o, k] = reach(el.dataset.c);
      if (el.type === 'checkbox') o[k] = el.checked;
      else if (k === 'self' || k === 'test') { try { o[k] = toList(el.value); } catch (e) { for (let d = el.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; el.focus(); throw e; } } else if (k.startsWith('rub')) o[k] = el.value.split('\n').map((x) => x.trim()).filter(Boolean);
      else o[k] = el.value;
    });
  }
  async function save() { collect(); const d = await api('draft', { content: C }); dirty = false; take(d); }
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  const forms = {
    async login(f) { creds = { email: f.get('email').trim(), password: f.get('password'), reset: step === 'reset' }; await api('login', creds); step = 'code'; draw(); },
    async verify(f) { const d = await api('verify', { ...creds, code: f.get('code') }); creds = null; step = 'login'; take(d); draw(); },
    async add(f) { take(await api('add', { emails: f.get('emails') })); draw(false); },
    async settings(f) { if (dirty) collect(); take(await api('settings', { code: f.get('code'), limit: Number(f.get('limit')), codeOn: f.has('codeOn') })); toast('Збережено'); draw(false); },
    async create(f) { if (dirty && !leave()) return; dirty = false; take(await api('create', { title: f.get('title') })); tryout = null; draw(); },
    async back(f, id) { const note = f.get('note').trim(); if (!note) { $('note').focus(); throw new Error('Напиши, що доопрацювати'); } take(await api('back', { id, note })); location.hash = '#spravy'; },
    async rename(f, id) { take(await api('rename', { id, name: f.get('name') })); draw(); },
    async remove(f, id) { take(await api('remove', { id })); location.hash = '#uchasnyky'; },
    async tryai(f) {
      if (dirty) throw new Error('Спершу збережи чернетку, бо ШІ читає саме її');
      const work = f.get('work');
      const teen = f.has('teen');
      $('tryout').textContent = 'Читаю…';
      try { tryout = { work, teen, marks: (await api('tryai', { work, teen })).marks }; $('tryout').innerHTML = marks(tryout.marks); } catch (e) { $('tryout').textContent = ''; throw e; }
    },
  };
  // Інший курс: незбережена чернетка питає, чи справді йти
  async function change(id) {
    if (dirty && !leave()) { if ($('course')) $('course').value = D.id; return; }
    dirty = false; tryout = null; query = '';
    take(await api('me', { course: id }));
    if (location.hash.startsWith('#robota')) location.hash = '#uchasnyky'; else draw();
  }
  const acts = {
    async switch(b) { await change(b.dataset.v); },
    reset() { step = 'reset'; draw(); },
    relogin() { step = 'login'; creds = creds && { email: creds.email }; draw(); },
    async logout() { if (dirty && !leave()) return; dirty = false; D = await api('logout'); step = 'login'; draw(); },
    async give(b) { take(await api('give', { id: b.dataset.id, module: b.dataset.v })); draw(false); },
    async pass(b) { take(await api('pass', { id: b.dataset.id })); location.hash = '#spravy'; },
    async cert(b) { take(await api('cert', { no: b.dataset.v })); draw(false); },
    async save() { await save(); toast('Чернетку збережено'); draw(false); },
    async publish() { await save(); try { take(await api('publish')); toast('Опубліковано, учасники вже бачать нову версію'); } finally { draw(false); } },
    lesson(b) { collect(); C.modules[b.dataset.v].lessons.push({ title: 'Новий урок', video: '', text: '', adult: '', self: [] }); draw(false); mark(); },
    module() { collect(); C.modules.push({ title: 'Новий модуль', about: '', ready: false, lessons: [], test: [] }); draw(false); mark(); },
    cut(b) {
      // Перше натискання питає, друге прибирає
      if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Точно прибрати? Натисни ще раз'; return; }
      collect(); const [list, i] = reach(b.dataset.v); list.splice(Number(i), 1); draw(false); mark();
    },
    export() { collect(); download(`kurs-${D.id}.json`, JSON.stringify(C, null, 2), 'application/json'); },
    pick() { $('file').click(); },
    csv() {
      const cell = (v) => { const t = String(v ?? ''); return `"${(/^[=+\-@\t]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; };
      const rows = [['№', 'Роль', 'Громада', 'Пройдено модулів', 'Стан', 'Сертифікат'], ...D.people.map((p, i) => [i + 1, p.role, p.group, `${p.passed} з ${D.total}`, STATES[p.state], D.certs.find((c) => c.person === p.id)?.no || ''])];
      download(`zvit-kurs-${D.id}.csv`, `\ufeff${rows.map((r) => r.map(cell).join(';')).join('\r\n')}`, 'text/csv;charset=utf-8');
    },
  };
  let leaving = 0;
  function leave() { if (Date.now() - leaving < 8000) return true; leaving = Date.now(); toast('Є незбережені зміни курсу. Збережи їх або натисни ще раз, щоб піти без них.'); return false; }

  async function run(button, fn) {
    if (button) button.disabled = true;
    try { await fn(); } catch (err) { toast(err.message); } finally { if (button) button.disabled = false; }
  }
  document.addEventListener('submit', (e) => { const name = e.target.dataset.form; if (!name) return; e.preventDefault(); run(e.target.querySelector('.btn:not([type=button])'), () => forms[name](new FormData(e.target), e.target.dataset.id)); });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b) return run(b, () => acts[b.dataset.act](b));
    // Перехід на іншу сторінку адмінки не губить чернетку: поля спершу збираються
    const a = e.target.closest('a[href^="#"]');
    if (a && document.querySelector('[data-c]') && dirty) { try { collect(); } catch (err) { e.preventDefault(); toast(err.message); } }
  });
  document.addEventListener('input', (e) => {
    if (e.target.dataset.c) mark();
    if (e.target.id === 'query') { query = e.target.value; $('people').innerHTML = people(); }
  });
  document.addEventListener('change', (e) => {
    if (e.target.dataset.group !== undefined && e.target.value.trim()) run(e.target, async () => { take(await api('group', { from: e.target.dataset.group, to: e.target.value })); draw(false); });
    if (e.target.id === 'course') run(null, () => change(e.target.value));
    if (e.target.id === 'file' && e.target.files[0]) run(null, async () => {
      let c;
      try { c = JSON.parse(await e.target.files[0].text()); } catch (err) { throw new Error('Це не файл курсу'); }
      if (!c || !Array.isArray(c.modules)) throw new Error('Це не файл курсу');
      const d = await api('draft', { content: c });
      dirty = false; take(d); draw(false); toast('Курс відкрито й збережено як чернетку. Переглянь його й натисни «Опублікувати»');
    });
  });
  addEventListener('hashchange', () => draw());
  addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });

  api('me').then((d) => { take(d); draw(); }, (err) => { $('main').textContent = err.message; });
})();
