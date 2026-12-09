import { liveOrigin } from './config.js';

const $ = id => document.getElementById(id);
const dates = ['7', '8', '9', '10', '11'];
const data = new Map();

let selected = 'all';
let busy = false;

function node(tag, text = '', className = '') {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function norm(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[๐-๙]/g, digit => String(digit.charCodeAt(0) - 3664))
    .replace(/(\d)[.:](?=\d)/g, '$1:')
    .replace(/\u200b/g, '');
}

for (const day of ['all', ...dates]) {
  const button = node('button', day === 'all' ? 'ทุกวัน' : day + ' ธ.ค.');
  button.dataset.day = day;
  button.onclick = () => {
    selected = day;
    render();
  };
  $('days').append(button);
}

function topicParagraph(row) {
  const paragraph = node('p', '', 'topic');
  if (Array.isArray(row.topicRuns) && row.topicRuns.length) {
    for (const run of row.topicRuns) {
      paragraph.append(run.bold ? node('strong', run.text) : document.createTextNode(run.text));
    }
  } else {
    paragraph.textContent = row.topic || 'รอบันทึกประเด็น';
  }
  return paragraph;
}

function card(row) {
  const article = node('article');
  const who = node('div', '', 'who');
  const info = node('div');
  const detail = node('div');

  const initial = Array.from(row.name || '—')[0];
  const fallback = node('span', initial, 'face');

  if (row.image) {
    const img = node('img', '', 'face');
    img.alt = 'ภาพประกอบจากต้นฉบับ';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => img.replaceWith(fallback);
    img.src = row.image;
    who.append(img);
  } else {
    who.append(fallback);
  }

  info.append(
    node('b', row.name || 'รอระบุชื่อ'),
    node('span', row.party || 'รอระบุพรรค', 'party')
  );
  who.append(info);

  detail.append(
    node('span', row.time || 'รอระบุเวลา', 'meta'),
    topicParagraph(row)
  );

  article.append(who, detail);
  return article;
}

function render() {
  const terms = norm($('query').value).trim().split(/\s+/).filter(Boolean);
  const result = $('result');
  result.replaceChildren();

  for (const button of $('days').children) {
    button.setAttribute('aria-pressed', String(button.dataset.day === selected));
  }

  let count = 0;

  for (const day of dates) {
    if (selected !== 'all' && selected !== day) continue;

    const state = data.get(day);
    const rows = (state?.rows || []).filter(row => {
      const text = norm([
        day + ' ธันวาคม 2569', day + ' ธ.ค. 69',
        row.name, row.party, row.time, row.topic
      ].join(' '));
      return terms.every(term => text.includes(term));
    });

    if (terms.length && !rows.length && state && !state.error) continue;

    const group = node('div', '', 'group');
    group.append(node('h3', day + ' ธันวาคม 2569'));
    result.append(group);

    if (state?.error) result.append(node('p', state.error, 'empty'));

    if (rows.length) {
      count += rows.length;
      for (const row of rows) result.append(card(row));
    } else if (!state?.error) {
      result.append(node(
        'div',
        state ? 'ยังไม่มีรายการอภิปราย' : 'กำลังอ่านข้อมูล…',
        'empty'
      ));
    }
  }

  if (!result.children.length) {
    result.append(node('p', 'ไม่พบรายการที่ตรงกับคำค้น', 'empty'));
  }

  $('heading').textContent = 'รายการอภิปราย · ' + count;
  const visible = selected === 'all' ? dates : [selected];
  $('status').textContent = visible.map(day => {
    const state = data.get(day);
    const prefix = day + ' ธ.ค. ';
    if (!state) return prefix + 'กำลังอ่าน';
    if (!state.updated) return prefix + 'ยังอ่านไม่ได้';
    const time = new Date(state.updated).toLocaleTimeString('th-TH', {
      timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit'
    });
    const label = state.error ? (state.mode === 'สำเนา' ? 'สำเนา' : 'ข้อมูลรอบก่อน') : state.mode;
    return prefix + label + ' ณ ' + time + ' น.';
  }).join(' · ');
}

async function readDay(day) {
  const base = liveOrigin.replace(/\/$/, '');

  try {
    const url = base ? base + '/api/' + day : new URL('./api/' + day, location.href);
    const response = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) throw Error('อ่านข้อมูลสดไม่ได้');

    const value = await response.json();
    if (!Array.isArray(value.rows)) throw Error('ข้อมูลสดไม่ครบ');

    // ใช้ข้อความสด และจับคู่รูปที่ GitHub เก็บไว้ตามชื่อ พรรค และเวลาในวันเดียวกัน
    try {
      const saved = await fetch('./data/' + day + '.json', {
        cache: 'no-store',
        signal: AbortSignal.timeout(3000)
      });

      if (saved.ok) {
        const snapshot = await saved.json();
        const key = row => JSON.stringify(
          [row.name, row.party, row.time].map(field => norm(field).replace(/\s+/gu, ' ').trim())
        );
        const photos = new Map();

        for (const row of snapshot.rows) {
          const id = key(row);
          photos.set(id, photos.has(id) ? null : row.image);
        }

        for (const row of value.rows) {
          const path = photos.get(key(row));
          if (row.name && path && /^data\/\d+-\d+\.webp$/.test(path)) {
            row.image = path + '?v=' + encodeURIComponent(snapshot.updated);
          }
        }
      }
    } catch {
      // หากสำเนาภาพยังไม่พร้อม ให้แสดงรายการสดต่อ
    }

    data.set(day, { ...value, mode: 'สด' });
    return;
  } catch {
    // เมื่ออ่านสดไม่ได้ ให้อ่านสำเนาล่าสุดของวันนั้น
  }

  try {
    const response = await fetch('./data/' + day + '.json', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw Error('อ่านสำเนาไม่ได้');

    const snapshot = await response.json();
    if (!Array.isArray(snapshot.rows)) throw Error('ข้อมูลสำเนาไม่ครบ');

    const previous = data.get(day);
    if (Date.parse(previous?.updated) > Date.parse(snapshot.updated)) {
      data.set(day, { ...previous, error: 'เชื่อมต่อสดไม่ได้ กำลังแสดงข้อมูลรอบก่อน' });
      return;
    }
    data.set(day, {
      ...snapshot,
      mode: 'สำเนา',
      error: base ? 'เชื่อมต่อสดไม่ได้ กำลังแสดงสำเนาล่าสุด' : null
    });
  } catch {
    const old = data.get(day);
    data.set(day, {
      ...old,
      error: old?.rows
        ? 'อัปเดตไม่ได้ กำลังแสดงข้อมูลรอบก่อน'
        : 'ยังอ่านเอกสารไม่ได้ กรุณาลองอัปเดตอีกครั้ง'
    });
  }
}

async function refresh() {
  if (busy) return;
  busy = true;
  $('reload').disabled = true;

  try {
    await Promise.all(dates.map(async day => {
      await readDay(day);
      render();
    }));

  } finally {
    busy = false;
    $('reload').disabled = false;
  }
}

$('query').addEventListener('input', render);
$('reload').onclick = refresh;

render();
refresh();
setInterval(() => {
  if (!document.hidden) refresh();
}, 30000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh();
});

// เมื่อเปิดเว็บ ให้เลือกวันอภิปรายปัจจุบันตามเวลาไทย
const thaiDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
}).format(new Date());

const [today, month, year] = thaiDate.split('/');
const debateDay = String(Number(today));

selected = year === '2026' && month === '12' && dates.includes(debateDay)
  ? debateDay
  : 'all';

render();
