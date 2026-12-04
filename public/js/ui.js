// Utilitários de interface: escape, formatação pt-BR, ícones, toasts, folhas modais, fotos.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const dtf = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const df = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const tf = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
export const fmtDateTime = (iso) => (iso ? dtf.format(new Date(iso)).replace(',', '') : '—');
export const fmtDate = (d) => (d ? df.format(new Date(d.length === 10 ? d + 'T12:00:00' : d)) : '—');
export const fmtTime = (iso) => (iso ? tf.format(new Date(iso)) : '—');

export function fmtMin(min) {
  if (min == null || isNaN(min)) return '—';
  min = Math.round(min);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  if (h < 24) return `${h}h${m ? String(m).padStart(2, '0') : ''}`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h`;
}
export function clock(sinceIso, baseMin = 0) {
  const s = Math.max(0, Math.floor((Date.now() - new Date(sinceIso)) / 1000) + Math.round(baseMin * 60));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return `${h ? h + ':' : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(sec).padStart(2, '0')}`;
}

// Feriados Nacionais Brasileiros (fixos e móveis)
function getEaster(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

const holidaysCache = new Map();
export function getBrazilianHolidays(year) {
  if (holidaysCache.has(year)) return holidaysCache.get(year);
  const holidays = new Set();
  const pad = (n) => String(n).padStart(2, '0');
  const add = (m, d) => holidays.add(`${year}-${pad(m)}-${pad(d)}`);

  // Feriados fixos
  add(1, 1);   // Confraternização Universal
  add(4, 21);  // Tiradentes
  add(5, 1);   // Dia do Trabalho
  add(9, 7);   // Independência do Brasil
  add(10, 12); // Nossa Senhora Aparecida
  add(11, 2);  // Finados
  add(11, 15); // Proclamação da República
  add(11, 20); // Dia Nacional de Zumbi e Consciência Negra (Lei 14.759/2023)
  add(12, 25); // Natal

  // Feriados móveis
  const easter = getEaster(year);
  const addOffset = (days) => {
    const d = new Date(easter.getTime() + days * 86400000);
    holidays.add(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`);
  };
  addOffset(-48); // Segunda de Carnaval
  addOffset(-47); // Terça de Carnaval
  addOffset(-2);  // Sexta-feira Santa
  addOffset(60);  // Corpus Christi

  holidaysCache.set(year, holidays);
  return holidays;
}

export function isHoliday(date) {
  const y = date.getFullYear();
  const pad = (n) => String(n).padStart(2, '0');
  const key = `${y}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return getBrazilianHolidays(y).has(key);
}

/**
 * Calcula os segundos reais de máquina parada considerando SOMENTE:
 * - Horas úteis disponíveis por dia da máquina (operatingHours, padrão 8h)
 * - Exclusão total de finais de semana (Sábado e Domingo)
 * - Exclusão total de feriados nacionais
 * - Janela operacional do expediente fabril (07:00 às 17:00, limitado a operatingHours)
 */
export function calcOperatingStoppedSeconds(sinceIso, { until = null, operatingHours = 8.0, shiftStart = 7, shiftEnd = 17 } = {}) {
  const start = new Date(sinceIso);
  const end = until ? new Date(until) : new Date();
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) return 0;

  const opH = Math.max(1, Math.min(24, Number(operatingHours) || 8));
  const maxDailySec = opH * 3600;
  const actualShiftStart = opH >= 24 ? 0 : shiftStart;
  const actualShiftEnd = opH >= 24 ? 24 : Math.min(24, actualShiftStart + Math.max(10, opH));
  let totalSec = 0;

  const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());

  while (cur <= last) {
    const dayOfWeek = cur.getDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6 && !isHoliday(cur)) {
      const dayStart = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate(), actualShiftStart, 0, 0, 0);
      const dayEnd = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate(), actualShiftEnd, 0, 0, 0);
      const effStart = Math.max(start.getTime(), dayStart.getTime());
      const effEnd = Math.min(end.getTime(), dayEnd.getTime());
      if (effEnd > effStart) {
        const sec = (effEnd - effStart) / 1000;
        totalSec += Math.min(maxDailySec, sec);
      }
    }
    cur.setDate(cur.getDate() + 1);
  }
  return Math.round(totalSec);
}

export function stoppedClock(sinceIso, operatingHours = 8, until = null) {
  const s = calcOperatingStoppedSeconds(sinceIso, { until, operatingHours });
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}
export function timeAgo(iso) {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  return `há ${Math.floor(s / 86400)} d`;
}
export const initials = (name = '?') => name.replace(/\(.*\)/, '').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
export const hue = (str = '') => [...str].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
export const avatar = (name, cls = '', imgUrl = null) => {
  const isNum = typeof cls === 'number' || /^\d+$/.test(cls);
  const sizeStyle = isNum ? `style="width:${cls}px;height:${cls}px;font-size:${Math.round(cls * 0.36)}px;--h:${hue(name)}"` : `style="--h:${hue(name)}"`;
  const classNames = `avatar ${isNum ? '' : cls}`.trim();
  if (imgUrl) {
    return `<span class="${classNames} has-img" ${sizeStyle} title="${esc(name)}"><img src="${esc(imgUrl)}" alt="${esc(name)}" class="avatar-photo" onerror="this.parentElement.classList.remove('has-img');this.parentElement.textContent='${esc(initials(name))}'" /></span>`;
  }
  return `<span class="${classNames}" ${sizeStyle} title="${esc(name)}">${esc(initials(name))}</span>`;
};

export const machineBadge = (m, cls = '') => {
  const icoSize = cls === 'lg' ? 38 : 22;
  if (m?.image_url) {
    return `<div class="machine-thumb ${cls}">
      <img src="${esc(m.image_url)}" alt="${esc(m.name)}" loading="lazy" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='flex';" />
      <span class="thumb-ph-ico" style="display:none">${icon('factory', icoSize)}</span>
    </div>`;
  }
  return `<div class="machine-thumb default-badge ${cls}" title="${esc(m?.name || 'Equipamento')}"><span class="thumb-ph-ico">${icon('factory', icoSize)}</span></div>`;
};

export const PRIORITY = { baixa: 'Baixa', media: 'Média', alta: 'Alta', urgente: 'Urgente' };
export const PRIO_COLOR = { urgente: 'var(--danger)', alta: 'hsl(355 70% 55%)', media: 'var(--accent)', baixa: 'var(--text-3)' };
export const ROLE = { superadmin: 'Super Admin', admin: 'Admin', manutentor: 'Manutentor', solicitante: 'Solicitante', gerente: 'Admin' };
export const statusBadge = (s) => {
  const raw = String(s || '');
  const norm = raw.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '-');
  return `<span class="badge st-${norm} st-${esc(raw)}"><span class="dot"></span>${esc(raw)}</span>`;
};
export const prioBadge = (p) => `<span class="badge pr-${esc(p)}">${esc(PRIORITY[p] || p)}</span>`;
export const roleBadge = (r) => {
  const lbl = ROLE[r] || r;
  const role = String(r || '').toLowerCase();
  let cls = 'role-tech';
  if (role === 'superadmin') cls = 'role-super';
  else if (role === 'admin') cls = 'role-admin';
  else if (role === 'gerente') cls = 'role-gerente';
  else if (role === 'manutentor') cls = 'role-manutentor';
  else if (role === 'solicitante') cls = 'role-solicitante';
  return `<span class="badge ${cls}">${esc(lbl)}</span>`;
};

// Ícones (traço)
const P = {
  wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 17h4v4h-4"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  play: '<path d="M7 4v16l13-8z"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  hand: '<path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-5.9-2.4L3.5 16a2 2 0 0 1 2.8-2.8L8 15"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  swap: '<path d="M17 3l4 4-4 4M21 7H9M7 21l-4-4 4-4M3 17h12"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  chev: '<path d="M9 18l6-6-6-6"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  cog: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  factory: '<path d="M2 20V9l6 4V9l6 4V4h4l2 16z"/><path d="M6 17h.01M10 17h.01M14 17h.01"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  userPlus: '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/>',
  logOut: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  key: '<path d="M21 2l-2 2m-1.5 1.5L14 9l-1.5-1.5L11 9l-1-1-1 1-1-1-1 1-2-2a5 5 0 1 0 7 7l6.5-6.5"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  cloud: '<path d="M17.5 19a4.5 4.5 0 1 0-1.4-8.8A6 6 0 0 0 4.5 13 3.5 3.5 0 0 0 6 19z"/>',
  print: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  truck: '<path d="M10 17h4V5H2v12h3"/><path d="M20 17h2v-3.34a4 4 0 0 0-1.17-2.83L19 9h-5v8h1"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
  fuel: '<path d="M3 22h12"/><path d="M4 9h10"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5"/>',
  route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/>',
  tire: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6M9 16h6"/>',
  barChart: '<path d="M3 3v18h18"/><path d="M8 17v-5M13 17V8M18 17v-3"/>',
  trendingUp: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  award: '<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/>',
  scale: '<path d="M12 3v18M5 7h14M3 13l2-6 2 6a2.5 2.5 0 0 1-4 0zM17 13l2-6 2 6a2.5 2.5 0 0 1-4 0z"/>',
  mapPin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
  dollar: '<path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  paperclip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  ruler: '<path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0z"/><path d="m14.5 12.5 2-2M11.5 9.5l2-2M8.5 6.5l2-2M17.5 15.5l2-2"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  smartphone: '<rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/>',
  wifi: '<path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/>',
  sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="2" y1="14" x2="6" y2="14"/><line x1="10" y1="8" x2="14" y2="8"/><line x1="18" y1="16" x2="22" y2="16"/>',
  hardHat: '<path d="M2 18a1 1 0 0 0 1 1h18a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v2z"/><path d="M10 10V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5"/><path d="M4 15v-3a6 6 0 0 1 6-6"/><path d="M14 6a6 6 0 0 1 6 6v3"/>',
  bot: '<rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" y1="16" x2="8" y2="16"/><line x1="16" y1="16" x2="16" y2="16"/>',
  info: '<circle cx="12" cy="12" r="9"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m9 12 2 2 4-4"/>',
  alertOctagon: '<polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
  externalLink: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
};
export function icon(name, size = 16, sw = 1.5) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex-shrink:0">${P[name] || ''}</svg>`;
}

// Toasts
export function toast(msg, kind = 'ok', ms = 3200) {
  const root = $('#toasts');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  const ic = kind === 'err' ? 'alert' : kind === 'warn' ? 'cloud' : kind === 'alarm' ? 'alert' : 'check';
  el.innerHTML = `<span class="ti">${icon(ic, 18)}</span><span>${msg}</span>`;
  root.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, ms);
  return el;
}

// Folha modal (bottom sheet no celular)
export function sheet(html, { onMount, dismissable = true, className = '' } = {}) {
  const root = $('#modal-root');
  const back = document.createElement('div');
  back.className = 'sheet-backdrop';
  back.innerHTML = `<div class="sheet ${className}" role="dialog" aria-modal="true"><div class="grabber"></div>${html}</div>`;
  root.appendChild(back);
  const el = back.firstElementChild;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    back.style.animation = 'fade .18s reverse forwards';
    setTimeout(() => back.remove(), 170);
    api.onClose?.();
  };
  const api = { el, close, onClose: null };
  if (dismissable) back.addEventListener('click', (e) => { if (e.target === back) close(); });
  el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  onMount?.(el, api);
  setTimeout(() => el.querySelector('[autofocus]')?.focus(), 80);
  return api;
}

// Pede motivo (com sugestões rápidas)
export function askReason({ title, subtitle = '', suggestions = [], confirm = 'Confirmar', danger = false, extra = '' }) {
  return new Promise((resolve) => {
    const s = sheet(`
      <h2>${esc(title)}</h2>
      ${subtitle ? `<p class="muted small">${esc(subtitle)}</p>` : ''}
      <div class="reason-chips">${suggestions.map((r) => `<button class="chip" data-r="${esc(r)}">${esc(r)}</button>`).join('')}</div>
      <label class="field"><span>Motivo</span><textarea class="input" id="reason-input" rows="3" placeholder="Descreva o motivo" ${suggestions.length ? '' : 'autofocus'}></textarea></label>
      ${extra}
      <div class="error-box hidden" id="reason-err">Informe o motivo</div>
      <div class="sheet-actions"><button class="btn" data-close>Voltar</button><button class="btn ${danger ? 'danger' : 'primary'}" id="reason-ok">${esc(confirm)}</button></div>
    `, {
      onMount(el, api) {
        const input = el.querySelector('#reason-input');
        el.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => {
          el.querySelectorAll('[data-r]').forEach((x) => x.classList.toggle('active', x === b));
          input.value = b.dataset.r;
        }));
        el.querySelector('#reason-ok').addEventListener('click', () => {
          const v = input.value.trim();
          if (!v) return el.querySelector('#reason-err').classList.remove('hidden');
          const extraVals = {};
          el.querySelectorAll('[data-extra]').forEach((x) => (extraVals[x.dataset.extra] = x.type === 'checkbox' ? x.checked : x.value));
          resolved = true;
          api.close();
          resolve({ reason: v, ...extraVals });
        });
        let resolved = false;
        api.onClose = () => { if (!resolved) resolve(null); };
      },
    });
  });
}

export function confirmDialog({ title, body = '', confirm = 'Confirmar', danger = false }) {
  return new Promise((resolve) => {
    let ok = false;
    sheet(`<h2>${esc(title)}</h2><div class="muted" style="margin-top:6px">${body}</div>
      <div class="sheet-actions"><button class="btn" data-close>Cancelar</button><button class="btn ${danger ? 'danger' : 'primary'}" id="cf-ok">${esc(confirm)}</button></div>`, {
      onMount(el, api) {
        el.querySelector('#cf-ok').addEventListener('click', () => { ok = true; api.close(); });
        api.onClose = () => resolve(ok);
      },
    });
  });
}

// Compressão de foto no aparelho (reduz dados para envio em rede instável)
export function compressImage(file, maxSide = 1280, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Imagem inválida')); };
    img.src = url;
  });
}

export const localInputValue = (d = new Date()) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 16);
};

// Popup Lightbox de imagem com zoom interativo, arrastar (pan), rotação e galeria
export function openImageLightbox(images, startIndex = 0) {
  const list = (Array.isArray(images) ? images : [images])
    .map((item) => (typeof item === 'string' ? { url: item, caption: '' } : item))
    .filter((item) => item && item.url);
  if (!list.length) return;

  let idx = Math.max(0, Math.min(startIndex, list.length - 1));
  let scale = 1;
  let tx = 0;
  let ty = 0;
  let rot = 0;
  let dragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let pinchStartDist = 0;
  let pinchStartScale = 1;
  let lastTapTime = 0;

  const overlay = document.createElement('div');
  overlay.className = 'img-lightbox';
  overlay.innerHTML = `
    <div class="img-lb-bar">
      <div class="img-lb-caption" id="lb-caption"></div>
      <div class="img-lb-tools">
        <button type="button" class="img-lb-btn" id="lb-zoom-out" title="Diminuir zoom (−)">−</button>
        <button type="button" class="img-lb-btn" id="lb-zoom-reset" title="Resetar zoom">100%</button>
        <button type="button" class="img-lb-btn" id="lb-zoom-in" title="Aumentar zoom (+)">+</button>
        <button type="button" class="img-lb-btn" id="lb-rotate" title="Girar 90°">${icon('refresh', 16)}</button>
        <a class="img-lb-btn" id="lb-open" href="#" target="_blank" rel="noopener" title="Abrir original em nova aba">${icon('externalLink', 16)}</a>
        <button type="button" class="img-lb-btn close" id="lb-close" title="Fechar (Esc)">${icon('x', 16)}</button>
      </div>
    </div>
    <div class="img-lb-stage" id="lb-stage">
      ${list.length > 1 ? `<button type="button" class="img-lb-nav prev" id="lb-prev" aria-label="Foto anterior">${icon('back', 18)}</button>` : ''}
      <img id="lb-img" alt="Visualização ampliada" draggable="false" />
      ${list.length > 1 ? `<button type="button" class="img-lb-nav next" id="lb-next" aria-label="Próxima foto">${icon('chev', 18)}</button>` : ''}
    </div>
    <div class="img-lb-hint">Roda do mouse, botões ou duplo toque para zoom • Arraste para mover</div>
  `;
  document.body.appendChild(overlay);

  const img = overlay.querySelector('#lb-img');
  const stage = overlay.querySelector('#lb-stage');
  const capEl = overlay.querySelector('#lb-caption');
  const resetBtn = overlay.querySelector('#lb-zoom-reset');
  const openLink = overlay.querySelector('#lb-open');

  const applyTransform = () => {
    img.style.transform = `translate(${tx}px, ${ty}px) scale(${scale}) rotate(${rot}deg)`;
    resetBtn.textContent = `${Math.round(scale * 100)}%`;
    stage.classList.toggle('is-zoomed', scale > 1.02);
  };

  const resetView = () => { scale = 1; tx = 0; ty = 0; rot = 0; applyTransform(); };

  const show = (nextIdx) => {
    idx = (nextIdx + list.length) % list.length;
    const item = list[idx];
    img.src = item.url;
    openLink.href = item.url;
    const counter = list.length > 1 ? `${idx + 1}/${list.length}` : '';
    capEl.textContent = [counter, item.caption].filter(Boolean).join(' • ') || 'Visualização de imagem';
    resetView();
  };

  const setZoom = (nextScale) => {
    scale = Math.max(1, Math.min(4.5, nextScale));
    if (scale === 1) { tx = 0; ty = 0; }
    applyTransform();
  };

  const close = () => {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  };

  const onKey = (e) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight' && list.length > 1) show(idx + 1);
    else if (e.key === 'ArrowLeft' && list.length > 1) show(idx - 1);
    else if (e.key === '+' || e.key === '=') setZoom(scale + 0.5);
    else if (e.key === '-') setZoom(scale - 0.5);
  };
  document.addEventListener('keydown', onKey);

  overlay.querySelector('#lb-close').onclick = close;
  overlay.querySelector('#lb-zoom-in').onclick = () => setZoom(scale + 0.5);
  overlay.querySelector('#lb-zoom-out').onclick = () => setZoom(scale - 0.5);
  resetBtn.onclick = resetView;
  overlay.querySelector('#lb-rotate').onclick = () => { rot = (rot + 90) % 360; applyTransform(); };
  overlay.querySelector('#lb-prev')?.addEventListener('click', (e) => { e.stopPropagation(); show(idx - 1); });
  overlay.querySelector('#lb-next')?.addEventListener('click', (e) => { e.stopPropagation(); show(idx + 1); });

  stage.addEventListener('click', (e) => { if (e.target === stage) close(); });

  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    setZoom(scale + (e.deltaY < 0 ? 0.35 : -0.35));
  }, { passive: false });

  img.addEventListener('dblclick', (e) => {
    e.stopPropagation();
    if (scale > 1.2) resetView();
    else setZoom(2.5);
  });

  // Arrastar com mouse
  img.addEventListener('mousedown', (e) => {
    if (scale <= 1) return;
    e.preventDefault();
    dragging = true;
    dragStartX = e.clientX - tx;
    dragStartY = e.clientY - ty;
    stage.classList.add('is-dragging');
  });
  window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    tx = e.clientX - dragStartX;
    ty = e.clientY - dragStartY;
    applyTransform();
  });
  window.addEventListener('mouseup', () => {
    if (!dragging) return;
    dragging = false;
    stage.classList.remove('is-dragging');
  });

  // Touch: pinça (pinch-to-zoom), arrastar e duplo toque no celular
  stage.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist = Math.hypot(dx, dy);
      pinchStartScale = scale;
      dragging = false;
    } else if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapTime < 280 && e.target === img) {
        if (scale > 1.2) resetView();
        else setZoom(2.5);
        lastTapTime = 0;
        return;
      }
      lastTapTime = now;
      if (scale > 1) {
        dragging = true;
        dragStartX = e.touches[0].clientX - tx;
        dragStartY = e.touches[0].clientY - ty;
      }
    }
  }, { passive: true });

  stage.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2 && pinchStartDist > 0) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      setZoom(pinchStartScale * (Math.hypot(dx, dy) / pinchStartDist));
    } else if (e.touches.length === 1 && dragging && scale > 1) {
      e.preventDefault();
      tx = e.touches[0].clientX - dragStartX;
      ty = e.touches[0].clientY - dragStartY;
      applyTransform();
    }
  }, { passive: false });

  stage.addEventListener('touchend', () => {
    dragging = false;
    pinchStartDist = 0;
  });

  show(idx);
}
