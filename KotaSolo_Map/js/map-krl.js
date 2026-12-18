/**
 * Solo Explorer — KRL Jogja–Solo
 * Jadwal, keberangkatan berikutnya, isi popup stasiun, dan garis jalur.
 *
 * Data: data/krl/stations.json + data/krl/schedule.json
 * (dibuat dari CSV oleh tools/build_krl_data.py — jangan edit JSON-nya langsung).
 *
 * Modul ini sengaja tidak mengimpor modul peta lain supaya mudah diuji sendiri.
 */

import { escapeHtml } from './map-utils.js?v=20261216-1';

const TZ = 'Asia/Jakarta';
const DAY = 1440;
const UPCOMING_COUNT = 3;

let _stations = [];
let _schedule = null;
let _names = {};

const wibFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, hourCycle: 'h23', hour: '2-digit', minute: '2-digit'
});

/** Menit sejak 00.00 WIB (tidak tergantung zona waktu perangkat). */
export function wibMinutes(date = new Date()) {
  const parts = {};
  wibFormatter.formatToParts(date).forEach((p) => { parts[p.type] = p.value; });
  return (Number(parts.hour) % 24) * 60 + Number(parts.minute);
}

/** 'HH:MM' atau 'HH:MM+1' (lewat tengah malam) -> menit sejak 00.00 hari layanan. */
export function toMinutes(jam) {
  const m = /^(\d{1,2}):(\d{2})(\+1)?$/.exec(String(jam || '').trim());
  if (!m) return NaN;
  return Number(m[1]) * 60 + Number(m[2]) + (m[3] ? DAY : 0);
}

export function setKrlData({ stations, schedule }) {
  _stations = Array.isArray(stations) ? stations : [];
  _schedule = schedule && Array.isArray(schedule.arah) ? schedule : null;
  _names = {};
  _stations.forEach((s) => { _names[s.id] = s.short || s.name; });
}

export function hasKrlData() {
  return _stations.length > 0;
}

/** Titik [lat, lng] jalur, urut dari barat ke timur. */
export function krlLatLngs() {
  return _stations
    .slice()
    .sort((a, b) => a.urutan - b.urutan)
    .map((s) => [s.lat, s.lng]);
}

/**
 * Papan keberangkatan satu stasiun untuk tiap arah.
 * nowMin = menit sejak 00.00 WIB.
 */
export function getBoard(krlId, nowMin = wibMinutes()) {
  if (!_schedule) return [];

  return _schedule.arah.map((arah) => {
    const idx = arah.stasiun.indexOf(krlId);
    if (idx < 0) return null;

    const role = idx === 0 ? 'awal' : (idx === arah.stasiun.length - 1 ? 'akhir' : 'tengah');
    const entries = arah.kereta
      .map((k) => ({ ka: k.ka, jam: k.jam[idx], min: toMinutes(k.jam[idx]) }))
      .filter((e) => Number.isFinite(e.min))
      .sort((a, b) => a.min - b.min);

    const upcoming = [];
    for (const e of entries) {
      // KA yang berangkat lewat tengah malam milik hari layanan kemarin
      // tetap bisa datang beberapa menit lagi setelah pukul 00.00.
      let at = e.min;
      if (at >= DAY && at - DAY >= nowMin) at -= DAY;
      if (at >= nowMin) upcoming.push({ ...e, at, wait: at - nowMin });
    }
    upcoming.sort((a, b) => a.at - b.at);

    return {
      arahId: arah.id,
      role,
      asal: _names[arah.stasiun[0]] || arah.stasiun[0],
      tujuan: _names[arah.stasiun[arah.stasiun.length - 1]] || arah.tujuan,
      entries,
      next: upcoming.slice(0, UPCOMING_COUNT),
      firstTomorrow: upcoming.length ? null : (entries[0] || null)
    };
  }).filter(Boolean);
}

/* ---------- format ---------- */

/** '05:05' -> '05.05'; '00:30+1' -> '00.30⁺¹' (HTML). */
function jamHtml(jam) {
  const m = /^(\d{1,2}):(\d{2})(\+1)?$/.exec(String(jam || ''));
  if (!m) return escapeHtml(String(jam || '-'));
  return `${m[1].padStart(2, '0')}.${m[2]}${m[3] ? '<sup>+1</sup>' : ''}`;
}

function waitText(min) {
  if (min <= 0) return 'sekarang';
  if (min < 60) return `${min} mnt lagi`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} j ${m} mnt lagi` : `${h} j lagi`;
}

function nowLabel(nowMin) {
  const h = Math.floor(nowMin / 60) % 24;
  const m = nowMin % 60;
  return `${String(h).padStart(2, '0')}.${String(m).padStart(2, '0')} WIB`;
}

function sinceLabel(iso) {
  const bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${Number(m[3])} ${bulan[Number(m[2]) - 1]} ${m[1]}` : '';
}

function directionHtml(b) {
  const terminus = b.role === 'akhir';
  const title = terminus ? `Tiba dari ${b.asal}` : `Arah ${b.tujuan}`;
  const hint = terminus ? 'Tujuan akhir KA arah ini' : (b.role === 'awal' ? 'Pemberangkatan awal' : '');

  let nextHtml;
  if (b.next.length) {
    nextHtml = '<ul class="krl-next">' + b.next.map((e) => (
      `<li><b>${jamHtml(e.jam)}</b><span>${escapeHtml(e.ka)}</span><em>${waitText(e.wait)}</em></li>`
    )).join('') + '</ul>';
  } else if (b.firstTomorrow) {
    nextHtml = `<p class="krl-none">Tidak ada lagi hari ini. Pertama besok: <b>${jamHtml(b.firstTomorrow.jam)}</b> · ${escapeHtml(b.firstTomorrow.ka)}</p>`;
  } else {
    nextHtml = '<p class="krl-none">Belum ada jadwal.</p>';
  }

  const all = b.entries.map((e) => (
    `<li title="${escapeHtml(e.ka)}"><b>${jamHtml(e.jam)}</b><small>${escapeHtml(e.ka)}</small></li>`
  )).join('');

  return `
    <section class="krl-dir">
      <h4>${escapeHtml(title)}${hint ? `<small>${escapeHtml(hint)}</small>` : ''}</h4>
      ${nextHtml}
      <details>
        <summary>Semua jadwal (${b.entries.length} KA)</summary>
        <ul class="krl-all">${all}</ul>
      </details>
    </section>`;
}

/** HTML isi popup untuk satu stasiun (dibuat saat popup dibuka, jadi "berikutnya" selalu segar). */
export function krlPopupHtml(stop) {
  const nowMin = wibMinutes();
  const board = getBoard(stop.krlId, nowMin);
  const since = _schedule ? sinceLabel(_schedule.berlaku_sejak) : '';

  const body = board.length
    ? board.map(directionHtml).join('')
    : '<p class="krl-none">Jadwal stasiun ini belum termuat.</p>';

  return `
    <div class="krl-pop">
      <div class="krl-pop__head">
        <span class="krl-pop__badge">KRL</span>
        <strong>${escapeHtml(stop.name)}</strong>
      </div>
      <div class="krl-pop__meta">Sekarang ${nowLabel(nowMin)}${since ? ` · jadwal berlaku sejak ${escapeHtml(since)}` : ''}</div>
      ${body}
      <p class="krl-pop__foot">Periksa kembali jadwal resmi sebelum berangkat; jadwal dapat berubah.</p>
    </div>`;
}
