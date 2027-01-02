const $ = (id) => document.getElementById(id);

const TITLES = {
  play: '播放',
  style: '字体与字效',
  layout: '版式与动效',
  bg: '窗口设置',
  about: '关于',
};

// 浏览器直接打开时用内置状态预览；pywebview 内则走真实 API
function apiAvailable() {
  return !!(window.pywebview && window.pywebview.api &&
            typeof window.pywebview.api.get_state === 'function');
}
const MOCK_STATE = {
  version: '', player: 'kugou',
  font_family: 'Microsoft YaHei',
  cur_color: '#ffffff', cur_size: 64,
  other_color: '#9a9a9a', other_size: 30,
  align: 'left', triangle: true, tri_size: 26, line_gap: 14,
  lyric_mode: 'parallel', letter_rows: 1, letter_offset: 200,
  layout_zone: 'basic', motion_effect: '11',
  analytics_enabled: true,
  // 仅浏览器直接预览时使用两套离线兜底；真实环境以 get_state().motion_effects 为准。
  motion_effects: [
    { id: '11', skin_id: 11, name: '星弦漫天', author: 'SLW_0731', access_type: 'free', price: 0.00, style: '情感', uploaded_at: '2026.12.22 14:00', recommended: false, is_new: false, orientation: 'landscape', skin_state: 'installed', can_use: true, can_download: true, preview_url: 'bundled-skins/11.png' },
    { id: '19', skin_id: 19, name: '素色信笺', author: 'SLW_0731', access_type: 'free', price: 0.00, style: '情感', uploaded_at: '2026.12.28 12:00', recommended: false, is_new: false, orientation: 'landscape', skin_state: 'installed', can_use: true, can_download: true, preview_url: 'bundled-skins/19.png' },
  ],
  member: { status: 'unactivated', effective: false, license_number: '', level_name: '', expires_at: '', used_devices: 0, max_devices: 0, offline_until: '', message: '', busy: '', online: true },
  prev_rows: 1, next_rows: 2, scroll_speed: 0.45, offset_ms: 0,
  bg_color: '#00ff00', bg_mode: 'green', max_chars: 22,
  click_through: false, karaoke: false, karaoke_color: '#ff4d4d',
  karaoke_reveal: false, vertical: false, scroll_anim: true,
  skipped_version: '',
  connected: true, playing: true, title: '真的爱你', artist: 'BEYOND',
  position_ms: 5200, duration_ms: 225000, ts: 0,
  lyric_status: 'ok', lyric_error: '', audio_error: '', overlay_open: false,
  lines: [
    { start_ms: 0, end_ms: 4000, text: '带出温暖永远在背后' },
    { start_ms: 4000, end_ms: 8000, text: '无法可修饰的一对手' },
    { start_ms: 8000, end_ms: 12000, text: '纵使啰嗦始终关注' },
    { start_ms: 12000, end_ms: 16000, text: '不懂珍惜太内疚' },
  ],
};

// 浏览器直接打开时的本地歌词预览数据
const LYRIC_API_NAMES = ['get_lyrics_dir', 'set_lyrics_dir', 'pick_lyrics_dir',
  'import_lyrics', 'pick_lyrics_files', 'open_lyrics_dir'];
const MOCK_LYRIC_DIR = JSON.stringify({
  dir: 'C:\\Users\\<用户名>\\AppData\\Local\\TiktokLiveBroadcast-PersonalizedLyricsTool\\Standard\\lyrics',
  default: 'C:\\Users\\<用户名>\\AppData\\Local\\TiktokLiveBroadcast-PersonalizedLyricsTool\\Standard\\lyrics',
  is_default: true, copied: [], skipped: [], conflicts: [], errors: [], paths: [],
  files: [
    { name: 'BEYOND - 真的爱你.lrc', size: 2048 },
    { name: '听雨的声音(司凤版).krc', size: 8192 },
  ],
});

function call(name, ...args) {
  const api = window.pywebview && window.pywebview.api;
  if (api && typeof api[name] === 'function') return api[name](...args);
  if (window.JLSPreview) {
    if (name === 'get_state') return window.JLSPreview.state(S);
    const result = window.JLSPreview.call(name, ...args);
    if (result) return result;
  }
  if (name === 'get_state') {
    const mock = JSON.parse(JSON.stringify(MOCK_STATE));
    const params = new URLSearchParams(window.location.search || '');
    if (params.get('license_demo') === 'active') {
      mock.member = {
        status: 'active', effective: true, license_number: '7K3M9Q2D8W6P',
        level_name: '普通会员', expires_at: '2026-08-01 15:59:59',
        used_devices: 1, max_devices: 3, offline_until: '2026-07-29 15:59:59',
        message: '', busy: '', online: true, has_credentials: true, secure_storage: true,
      };
    }
    if (params.get('locked_demo') === '1') {
      mock.motion_effects.push({
        id: '99', skin_id: 99, name: '会员专属示例', author: 'demo', access_type: 'level',
        price: 1, style: '情感', uploaded_at: '2026.12.30 12:00', recommended: false,
        is_new: false, orientation: 'landscape', skin_state: 'locked', can_use: false,
        can_download: false, preview_url: 'bundled-skins/11.png',
      });
    }
    return Promise.resolve(JSON.stringify(mock));
  }
  if (LYRIC_API_NAMES.includes(name)) return Promise.resolve(MOCK_LYRIC_DIR);
  if (name === 'get_fonts') {
    return Promise.resolve(JSON.stringify([
      'Microsoft YaHei', 'SimHei', 'KaiTi', 'FangSong', 'DengXian',
      'SimSun', 'YouYuan', 'STXihei', 'Arial', 'Impact',
    ]));
  }
  if (name === 'check_update') {
    return Promise.resolve(JSON.stringify(
      { has_update: false, current: '', latest: '', url: '' }));
  }
  if (name === 'activate_code') {
    return Promise.resolve(JSON.stringify({
      started: false,
      message: '未连接桌面客户端，激活码未提交。请在 Windows 客户端中激活。',
    }));
  }
  if (name === 'refresh_license') return Promise.resolve(JSON.stringify({started: true}));
  if (name === 'remove_local_license') return Promise.resolve('ok');
  return Promise.resolve('ok');
}

let S = Object.assign({}, MOCK_STATE);
let licenseView = null;
let pendingSkinAfterLicense = null;
let awaitingLicenseResult = false;
let licenseActivationStartedAt = 0;
let resumeAttempts = 0;
let maxCharsTimer = null;
let maxCharsLocalUntil = 0;

function fmt(ms) {
  const t = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
}

function livePos(s) {
  // 后端已按本地时钟推进位置且保证不回跳，这里不再二次加时，避免暂停时小幅回退
  const p = Number(s.position_ms) || 0;
  return Math.max(0, p + (Number(s.offset_ms) || 0));
}

function rangeFill(el) {
  const min = Number(el.min) || 0;
  const max = Number(el.max) || 100;
  const val = Number(el.value);
  const p = max === min ? 0 : ((val - min) / (max - min)) * 100;
  el.style.setProperty('--p', p + '%');
}

/* ---------- 自定义下拉 ---------- */
// 选项被点选后到后端配置落盘之间有短暂窗口，期间以本地值为准，避免 300ms 轮询把标签拉回旧值
const pickerLocal = {};

function pickerSet(id, value) {
  const p = $(id);
  if (!p || p.dataset.current === value) return;
  const opts = Array.from(p.querySelectorAll('.picker-opt'));
  const hit = opts.find(o => !o.disabled && o.dataset.value === value);
  if (!hit) return;
  p.dataset.current = value;
  opts.forEach(o => o.setAttribute('aria-selected', String(o === hit)));
  const label = p.querySelector('.picker-label');
  label.textContent = hit.textContent.trim();
  label.style.fontFamily = hit.dataset.font ? '"' + hit.dataset.font + '"' : '';
}

function syncPicker(id, value) {
  const local = pickerLocal[id];
  if (local && Date.now() < local.until) value = local.value;
  if (value) pickerSet(id, value);
}

function closePickers() {
  document.querySelectorAll('.picker.open').forEach(p => {
    p.classList.remove('open');
    const btn = p.querySelector('.picker-btn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  });
}

function initPicker(id, onSelect) {
  const p = $(id);
  const btn = p.querySelector('.picker-btn');
  const menu = p.querySelector('.picker-menu');
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = !p.classList.contains('open');
    closePickers();
    if (!open) return;
    p.classList.add('open');
    btn.setAttribute('aria-expanded', 'true');
  });
  menu.addEventListener('click', (e) => {
    const opt = e.target.closest('.picker-opt');
    if (!opt || opt.disabled) return;
    e.stopPropagation();
    pickerSet(id, opt.dataset.value);
    pickerLocal[id] = { value: opt.dataset.value, until: Date.now() + 1500 };
    closePickers();
    if (onSelect) onSelect(opt.dataset.value, opt);
  });
}

document.addEventListener('click', closePickers);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closePickers();
});

/* ---------- 字体列表 ---------- */
let fontList = [];
let fontsLoaded = false;

function appendFontOption(family) {
  const menu = $('fontPicker').querySelector('.picker-menu');
  const o = document.createElement('button');
  o.type = 'button';
  o.className = 'picker-opt font-opt';
  o.setAttribute('role', 'option');
  o.dataset.value = family;
  o.dataset.font = family;
  // 预渲染：选项在页面加载时就以自身字体渲染，打开面板时不会出现字形跳变
  o.style.fontFamily = '"' + family + '"';
  o.textContent = family;
  menu.appendChild(o);
}

function fillFonts(cur) {
  const menu = $('fontPicker').querySelector('.picker-menu');
  menu.innerHTML = '';
  const list = fontList.slice();
  if (cur && !list.includes(cur)) list.unshift(cur);
  list.forEach(appendFontOption);
  delete $('fontPicker').dataset.current;
}

async function loadFonts(cur) {
  try {
    const list = JSON.parse(await call('get_fonts'));
    if (Array.isArray(list) && list.length) fontList = list;
  } catch (e) {}
  fontsLoaded = true;
  fillFonts(cur);
}

/* ---------- 布局：一个下拉同时决定模式、对齐、行数 ---------- */
const LAYOUT_MAP = {
  'parallel-left-1': ['parallel', 'left', 1],
  'parallel-center-1': ['parallel', 'center', 1],
  'parallel-right-1': ['parallel', 'right', 1],
  'fan-left-1': ['fan', 'left', 1],
  'fan-right-1': ['fan', 'right', 1],
  'letter-left-2': ['letter', 'left', 2],
};

// 该布局下不适用的设置项（行上的 data-freeze 值）
const LAYOUT_FREEZE = {
  'parallel-left-1': ['offset'],
  'parallel-center-1': ['offset'],
  'parallel-right-1': ['offset'],
  'fan-left-1': ['offset'],
  'fan-right-1': ['offset'],
  'letter-left-2': ['rows'],
};

function layoutKey(s) {
  const rows = Number(s.letter_rows) === 1 ? 1 : 2;
  const mode = s.lyric_mode || 'parallel';
  const align = s.align || 'left';
  const key = mode + '-' + align + '-' + rows;
  if (LAYOUT_MAP[key]) return key;
  // 兼容旧配置：映射到菜单里最接近的一项（双行只有左对齐）
  if (mode === 'letter' || rows === 2) return 'letter-left-2';
  if (mode === 'fan') return align === 'center' ? 'parallel-center-1' : 'fan-' + align + '-1';
  return 'parallel-' + (align === 'center' ? 'center' : (align === 'right' ? 'right' : 'left')) + '-1';
}

// 不适用的设置项整行置灰、禁止交互。hint 非空时替换默认的「不适用」角标
// （动效模式用的是「动效固定」）。
function applyFreeze(page, keys, hint) {
  document.querySelectorAll('.page[data-page="' + page + '"] .row[data-freeze]').forEach(row => {
    const locked = keys.includes(row.dataset.freeze);
    row.classList.toggle('is-locked', locked);
    if (locked && hint) row.dataset.lockHint = hint;
    else delete row.dataset.lockHint;
    row.querySelectorAll('input, button').forEach(el => {
      if (locked) {
        if (!el.disabled) { el.disabled = true; el.dataset.lockDisabled = '1'; }
      } else if (el.dataset.lockDisabled) {
        el.disabled = false;
        delete el.dataset.lockDisabled;
      }
    });
  });
}

function applyLayoutFreeze(key) {
  // 文字方向在基础模式组内，动效模式整组隐藏，不再单独冻结
  applyFreeze('layout', LAYOUT_FREEZE[key] || [], '');
}

/* ---------- 布局模式：基础 / 动效 ---------- */
// 定制皮肤需要当前授权快照与服务端目录同时允许，普通会员皮肤仍可展示锁定卡片。
let motionCardsKey = null;
const fxFilter = { orientation: 'all', sort: 'hot-desc', style: 'all' };
// 动效卡片分页：每页 3×3 张，不用滚动加载；首页 / 尾页可一键跳转
const FX_PAGE_SIZE = 9;
let fxPage = 1;
let fxLastFilterKey = '';
let fxListCache = [];
let fxSoonCard = null;

function motionEffects(state) {
  const s = state || S;
  if (!Array.isArray(s.motion_effects)) return [];
  const member = s.member || {};
  const allowed = new Set(member.effective && Array.isArray(member.allowed_skin_ids)
    ? member.allowed_skin_ids.map(Number) : []);
  return s.motion_effects.filter(item => item && (
    item.access_type === 'free' || item.access_type === 'level' ||
    (item.access_type === 'license' && item.can_use === true && allowed.has(Number(item.skin_id)))
  ));
}

function motionChoice(state) {
  const list = motionEffects(state);
  const s = state || S;
  const selected = String(s.motion_effect || '');
  return list.some(e => e && String(e.id) === selected)
    ? selected
    : (list.length && list[0].id ? String(list[0].id) : '');
}

// 价格只存数字（0.00 即免费），「免费 / 收费」一律由价格派生。
// 兼容数字、数字字符串（可带 ￥/¥ 与千分位逗号）；只有个位 + 两位小数（0.00–9.99），
// 写 "220.00" 或 220 等超上限值会钳到 9.99，不会被误判成免费的 0.00。
const EFFECT_PRICE_MAX = 9.99;
function effectPrice(e) {
  const raw = e && e.price;
  if (raw === null || raw === undefined || raw === '') return 0;
  const n = Number(String(raw).replace(/[￥¥,\s]/g, ''));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(Math.round(n * 100) / 100, EFFECT_PRICE_MAX);
}
function effectFree(e) { return effectPrice(e) <= 0.00001; }
function effectPriceText(e) {
  return effectFree(e) ? '免费' : '￥' + effectPrice(e).toFixed(2);
}
function effectUploadTs(e) {
  const n = Number(e && e.upload_ts);
  if (Number.isFinite(n) && n > 0) return n;
  const m = /^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})[ T](\d{1,2}):(\d{2})/.exec(String((e && e.uploaded_at) || '').trim());
  if (!m) return 0;
  const pad = v => String(v).padStart(2, '0');
  const t = Date.parse(m[1] + '-' + pad(m[2]) + '-' + pad(m[3]) + 'T' + pad(m[4]) + ':' + m[5]);
  return Number.isFinite(t) ? t : 0;
}
// 新角标：发布时间距今 3 天内显示（优先于 Hot），超过 3 天不再显示
const EFFECT_NEW_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
function effectIsNew(e) {
  if (e && typeof e.is_new === 'boolean') return e.is_new;
  const ts = effectUploadTs(e);
  if (!ts) return false;
  // upload_ts 来自后端是 epoch 秒，正则兜底得到的是毫秒
  const ms = ts < 1e12 ? ts * 1000 : ts;
  return Math.abs(Date.now() - ms) <= EFFECT_NEW_WINDOW_MS;
}
// 悬浮详情里的发布时间：统一显示成「2026.12.21 09:51」；解析不了显示「—」
function effectDateText(e) {
  const m = /^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})[ T](\d{1,2}):(\d{2})/.exec(String((e && e.uploaded_at) || '').trim());
  if (!m) return '—';
  const pad = v => String(v).padStart(2, '0');
  return m[1] + '.' + pad(m[2]) + '.' + pad(m[3]) + ' ' + pad(m[4]) + ':' + m[5];
}
// 悬浮详情里的作者：最多显示前 8 个字，超出用「…」截断；缺省/空显示「匿名」
const EFFECT_AUTHOR_SHOWN = 8;
function effectAuthor(e) {
  const raw = e && typeof e.author === 'string' ? e.author.trim() : '';
  const name = raw || '匿名';
  return name.length > EFFECT_AUTHOR_SHOWN ? name.slice(0, EFFECT_AUTHOR_SHOWN) + '…' : name;
}

function filteredMotionEffects(list) {
  const out = list.filter(e => e && e.id)
    .filter(e => fxFilter.orientation === 'all' || e.orientation === fxFilter.orientation)
    .filter(e => fxFilter.style === 'all' || (e.style || '') === fxFilter.style);
  const byUpload = (a, b) => effectUploadTs(b) - effectUploadTs(a);
  // 热门推荐：推荐位在前；推荐位中显示 Hot 角标的优先于被 New 角标盖住的，同档按发布时间最新排序
  const fxHotRank = e => (e.recommended ? (effectIsNew(e) ? 2 : 3) : 0);
  const fxHotCompare = (a, b) => (fxHotRank(b) - fxHotRank(a)) || byUpload(a, b);
  const cmp = {
    'price-desc': (a, b) => effectPrice(b) - effectPrice(a) || byUpload(a, b),
    'price-asc': (a, b) => effectPrice(a) - effectPrice(b) || byUpload(a, b),
    'upload-desc': (a, b) => byUpload(a, b),
    'hot-desc': fxHotCompare,
  }[fxFilter.sort] || byUpload;
  // Array.prototype.sort 稳定，同分时保持 effect.json 扫描顺序
  return out.sort(cmp);
}

function renderMotionCards(state) {
  const all = motionEffects(state);
  const list = filteredMotionEffects(all);
  const filterKey = JSON.stringify(fxFilter);
  if (filterKey !== fxLastFilterKey) {  // 筛选 / 排序变化时回到第一页
    fxLastFilterKey = filterKey;
    fxPage = 1;
  }
  const key = JSON.stringify([all, fxFilter, all.map(e => effectIsNew(e) ? 1 : 0)]);
  if (key === motionCardsKey) return;  // 300ms 轮询不重建 DOM
  motionCardsKey = key;
  fxListCache = list;
  renderFxPage();
}

function fxSetPage(page) {
  if (page === fxPage) return;
  fxPage = page;
  renderFxPage();
}

// 分页渲染：每页最多 FX_PAGE_SIZE 张（3×3），列表本身不滚动；
// 「更多动效敬请期待」占位卡作为最后一张卡一起参与分页，只在最后一页出现，保证每页不超过 3 行。
function renderFxPage() {
  const box = $('fxList');
  if (!box) return;
  if (!fxSoonCard) fxSoonCard = box.querySelector('.fx-soon');
  const total = fxListCache.length + (fxSoonCard ? 1 : 0);
  const pages = Math.max(1, Math.ceil(total / FX_PAGE_SIZE));
  fxPage = Math.min(Math.max(1, fxPage), pages);
  const start = (fxPage - 1) * FX_PAGE_SIZE;
  const items = fxListCache.slice(start, start + FX_PAGE_SIZE);
  box.querySelectorAll('button.fx-card').forEach(el => el.remove());
  items.forEach(e => {
    const btn = document.createElement('button');
    const skinState = e.skin_state || 'installed';
    const busy = ['checking', 'downloading', 'verifying', 'applying'].includes(skinState);
    const locked = !e.can_use || skinState === 'locked' || !e.can_download;
    btn.className = 'fx-card' + (locked ? ' is-locked' : '') + (busy ? ' is-busy' : '');
    btn.type = 'button';
    btn.dataset.fx = String(e.id);
    btn.disabled = busy;
    btn.setAttribute('aria-pressed', 'false');
    const wrap = document.createElement('span');
    wrap.className = 'fx-shot-wrap';
    const img = document.createElement('img');
    img.className = 'fx-shot';
    img.src = e.preview_url || '';
    img.alt = '';
    img.width = 176;
    img.height = 88;
    wrap.appendChild(img);
    // 左上角：发布时间 3 天内挂「New」绿底三角角标（优先于 Hot）；否则推荐皮肤挂「Hot」红底三角角标
    const isNew = effectIsNew(e);
    if (isNew || e.recommended) {
      const sticker = document.createElement('span');
      sticker.className = 'fx-sticker ' + (isNew ? 'fx-sticker--new' : 'fx-sticker--hot');
      sticker.setAttribute('aria-label', isNew ? '最新' : '热门');
      const stickerText = document.createElement('span');
      stickerText.className = isNew ? 'fx-sticker-new-text' : 'fx-sticker-hot-text';
      stickerText.textContent = isNew ? 'New' : 'Hot';
      sticker.appendChild(stickerText);
      btn.appendChild(sticker);
    }
    // 右上角：白线「i」详情标识（无底色）；仅悬浮在该按钮上时下方出现模糊详情蒙版
    const info = document.createElement('span');
    info.className = 'fx-sticker fx-sticker--info';
    info.title = '查看详情';
    info.setAttribute('aria-hidden', 'true');
    info.innerHTML = '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true">'
      + '<circle cx="12" cy="12" r="9.4" stroke="currentColor" stroke-width="1.9"/>'
      + '<circle cx="12" cy="7.5" r="1.5" fill="currentColor"/>'
      + '<rect x="10.85" y="10.4" width="2.3" height="7.2" rx="1.15" fill="currentColor"/>'
      + '</svg>';
    btn.appendChild(info);
    // 右下角价签贴纸：免费由价格派生，免费只写「免费」、收费只写价格，二者不同时出现
    const price = document.createElement('span');
    const access = e.access_type || 'free';
    const free = access === 'free';
    price.className = 'fx-sticker fx-sticker--price' + (free ? ' is-free' : ' is-paid');
    const priceText = document.createElement('span');
    priceText.className = 'fx-sticker-text' + (free ? '' : ' fx-price');
    if (free) {
      priceText.textContent = '免费';
    } else {
      priceText.textContent = access === 'license' ? '定制' : '会员';
    }
    price.appendChild(priceText);
    btn.appendChild(price);
    const name = document.createElement('span');
    name.className = 'fx-name';
    name.textContent = window.JLSPreview ? '#' + e.id + ' ' + (e.name || '') : (e.name || e.id);
    btn.appendChild(wrap);
    btn.appendChild(name);
    const stateText = {
      locked: access === 'license' ? '仅指定激活码可用' : '需要对应会员等级',
      checking: '正在检查最新版…',
      downloading: '正在下载最新版…',
      verifying: '正在校验安装…',
      applying: '正在应用…',
      error: e.job_message || '处理失败，点击重试',
      update_available: '有更新，应用时下载',
      not_installed: '应用时下载',
      installed: '',
    }[skinState] || '';
    const stateEl = document.createElement('span');
    stateEl.className = 'fx-state'
      + (skinState === 'error' ? ' is-error' : '')
      + (busy ? ' is-progress' : '')
      + (skinState === 'update_available' ? ' is-update' : '');
    stateEl.textContent = stateText;
    btn.appendChild(stateEl);
    // 悬浮详情蒙版：磨砂玻璃上显示名称 / 作者 / 发布时间 / 售价
    const detail = document.createElement('span');
    detail.className = 'fx-detail';
    detail.setAttribute('aria-hidden', 'true');
    const addDetailRow = (key, value) => {
      const row = document.createElement('span');
      row.className = 'fx-detail-row';
      const k = document.createElement('span');
      k.className = 'fx-detail-k';
      k.textContent = key + '：';
      const v = document.createElement('span');
      v.className = 'fx-detail-v';
      v.textContent = value;
      row.appendChild(k);
      row.appendChild(v);
      detail.appendChild(row);
    };
    addDetailRow('动效名称', name.textContent);
    addDetailRow('作者', effectAuthor(e));
    addDetailRow('发布时间', effectDateText(e));
    addDetailRow('使用权限', access === 'license' ? '指定激活码' : (access === 'level' ? '会员等级' : '免费'));
    btn.appendChild(detail);
    box.appendChild(btn);
  });
  // 占位卡片只在最后一页末尾出现
  if (fxSoonCard) {
    if (fxPage === pages) box.appendChild(fxSoonCard);
    else fxSoonCard.remove();
  }
  renderFxPager(pages);
  setPressed('fxList', 'fx', motionChoice());
}

function renderFxPager(pages) {
  const bar = $('fxPager');
  if (!bar) return;
  bar.textContent = '';
  if (pages <= 1) { bar.hidden = true; return; }
  bar.hidden = false;
  const mk = (label, page, opts) => {
    const o = opts || {};
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'fx-pager-btn';
    b.textContent = label;
    if (o.disabled) b.disabled = true;
    if (o.current) b.setAttribute('aria-current', 'page');
    b.addEventListener('click', () => fxSetPage(page));
    return b;
  };
  // 首页 / 尾页快捷跳转 + 上一页 / 下一页 + 页码
  bar.appendChild(mk('首页', 1, { disabled: fxPage === 1 }));
  bar.appendChild(mk('上一页', fxPage - 1, { disabled: fxPage === 1 }));
  for (let i = 1; i <= pages; i++) {
    bar.appendChild(mk(String(i), i, { current: i === fxPage }));
  }
  bar.appendChild(mk('下一页', fxPage + 1, { disabled: fxPage === pages }));
  bar.appendChild(mk('尾页', pages, { disabled: fxPage === pages }));
}

// 动效模式下除字体外全部参数由特效自身固定、不可自定义（冻结行的角标文案）。
// 窗口设置页只保留鼠标模式与窗口置顶，背景恒为透明。
const MOTION_FREEZE = '动效固定';

function isMotion() {
  return S.layout_zone === 'motion';
}

// 背景模式冻结规则：动效模式背景恒为透明（控件冻结，但如实显示页面实际用的背景）；
// 基础模式只有透明时背景色不适用。
function applyBgFreeze() {
  const motion = isMotion();
  setPressed('bgSeg', 'bg', motion ? 'transparent' : (S.bg_mode || 'green'));
  applyFreeze('bg',
    motion ? ['bgmode', 'bgcolor'] : (S.bg_mode === 'transparent' ? ['bgcolor'] : []),
    motion ? MOTION_FREEZE : '');
}

// 只切换显示区域，不改动任何布局参数，两个模式各自的选择互不覆盖
function applyZone(zone) {
  const basic = zone !== 'motion';
  $('basicGroup').hidden = !basic;
  $('motionGroup').hidden = basic;
  setPressed('zoneSeg', 'zone', basic ? 'basic' : 'motion');
  // 动效模式提示：字体与字效页、窗口设置页底部提示部分功能不可用
  document.querySelectorAll('[data-motion-tip]').forEach(el => { el.hidden = basic; });
  // 动效模式：字体与字效页只放开字体
  applyFreeze('style', basic ? [] : ['motion'], basic ? '' : MOTION_FREEZE);
  applyLayoutFreeze(layoutKey(S));
  applyBgFreeze();
}

/* ---------- 同步界面 ---------- */
function syncRange(id, value, labelId, format) {
  const el = $(id);
  const active = document.activeElement === el;
  const v = active ? Number(el.value) : Number(value);
  if (!active) el.value = v;
  rangeFill(el);
  if (labelId) $(labelId).textContent = format ? format(v) : v;
}

function syncColor(id, value) {
  // 正在取色时以本地取色器为准，避免 300ms 轮询把颜色拉回旧值
  if (cpTarget === id) return;
  setColorValue(id, String(value || '#000000').toLowerCase());
}

/* ---------- 取色器（替代系统颜色弹窗） ---------- */
const CP_PRESETS = [
  '#ffffff', '#c8c8c8', '#8a8a8a', '#ffd60a', '#ff9f0a', '#ff453a',
  '#ff2d55', '#bf5af2', '#0a84ff', '#32d74b', '#64d2ff', '#101216',
];
let cpTarget = null;   // 当前取色的颜色控件 id
let cpApply = null;    // 颜色变更回调
let cpLastApply = 0;
let cpTimer = null;
let cpHsv = { h: 0, s: 0, v: 100 };
let cpFmt = 'hex';   // 输入框显示格式：hex / rgb / hsl

function colorOf(id) {
  return String($(id).dataset.color || '#000000').toLowerCase();
}

function setColorValue(id, hex) {
  const el = $(id);
  el.dataset.color = hex;
  el.style.setProperty('--c', hex);
}

function hexToRgb(hex) {
  let h = String(hex).replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHex(r, g, b) {
  const to = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return '#' + to(r) + to(g) + to(b);
}

function rgbToHsv({ r, g, b }) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn), d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max > 0 ? (d / max) * 100 : 0, v: max * 100 };
}

function hsvToHex({ h, s, v }) {
  const sn = s / 100, vn = v / 100;
  const c = vn * sn;
  const x = c * (1 - Math.abs((h / 60) % 2 - 1));
  const m = vn - c;
  const seg = h / 60;
  let r = 0, g = 0, b = 0;
  if (seg < 1) { r = c; g = x; }
  else if (seg < 2) { r = x; g = c; }
  else if (seg < 3) { g = c; b = x; }
  else if (seg < 4) { g = x; b = c; }
  else if (seg < 5) { r = x; b = c; }
  else { r = c; b = x; }
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

function rgbToHsl({ r, g, b }) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn), d = max - min;
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (d > 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: s * 100, l: l * 100 };
}

function hslToRgb(h, s, l) {
  const sn = s / 100, ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs((h / 60) % 2 - 1));
  const m = ln - c / 2;
  const seg = h / 60;
  let r = 0, g = 0, b = 0;
  if (seg < 1) { r = c; g = x; }
  else if (seg < 2) { r = x; g = c; }
  else if (seg < 3) { g = c; b = x; }
  else if (seg < 4) { g = x; b = c; }
  else if (seg < 5) { r = x; b = c; }
  else { r = c; b = x; }
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

function cpPaint() {
  $('cpSv').style.backgroundColor = `hsl(${cpHsv.h} 100% 50%)`;
  $('cpDot').style.left = cpHsv.s + '%';
  $('cpDot').style.top = (100 - cpHsv.v) + '%';
  $('cpHueDot').style.left = (cpHsv.h / 360 * 100) + '%';
}

// 输入框按当前格式（HEX / RGB / HSL）显示色值
function cpSyncValue() {
  const hex = hsvToHex(cpHsv);
  const { r, g, b } = hexToRgb(hex);
  if (cpFmt === 'rgb') {
    $('cpHex').value = `${r}, ${g}, ${b}`;
    return;
  }
  if (cpFmt === 'hsl') {
    const o = rgbToHsl({ r, g, b });
    $('cpHex').value = `hsl(${Math.round(o.h)} ${Math.round(o.s)}% ${Math.round(o.l)}%)`;
    return;
  }
  $('cpHex').value = hex;
}

// 解析输入框内容，返回 {h,s,v}；非法返回 null
function cpParseValue(text) {
  const v = String(text).trim();
  if (cpFmt === 'rgb') {
    const m = v.match(/^(\d{1,3})\D+(\d{1,3})\D+(\d{1,3})$/);
    if (!m) return null;
    const [r, g, b] = [+m[1], +m[2], +m[3]];
    if ([r, g, b].some(c => c > 255)) return null;
    return rgbToHsv({ r, g, b });
  }
  if (cpFmt === 'hsl') {
    const m = v.match(/^hsl?\(?\s*(\d{1,3})(?:\D+(\d{1,3}))?(?:\D+(\d{1,3}))?/i);
    if (!m) return null;
    const h = Math.min(360, +m[1]);
    const s = Math.min(100, +(m[2] || 100));
    const l = Math.min(100, +(m[3] || 50));
    return rgbToHsv(hexToRgb(hslToRgb(h, s, l)));
  }
  if (!/^#?[0-9a-f]{6}$/i.test(v)) return null;
  return rgbToHsv(hexToRgb(v.charAt(0) === '#' ? v : '#' + v));
}

// 拖动时即时改本地色块，回调最多每 80ms 触发一次
function cpCommit() {
  if (!cpTarget) return;
  const hex = hsvToHex(cpHsv);
  setColorValue(cpTarget, hex);
  const run = () => {
    if (cpApply) cpApply(hex);
  };
  if (Date.now() - cpLastApply >= 80) {
    cpLastApply = Date.now();
    run();
  } else {
    clearTimeout(cpTimer);
    cpTimer = setTimeout(() => {
      cpLastApply = Date.now();
      run();
    }, 90);
  }
}

function cpPlace(anchor) {
  const pop = $('cpPop');
  const a = anchor.getBoundingClientRect();
  const w = pop.offsetWidth;
  const h = pop.offsetHeight;
  let top = a.bottom + 8;
  if (top + h > window.innerHeight - 8) top = a.top - h - 8;
  const left = Math.max(8, Math.min(a.left, window.innerWidth - w - 8));
  pop.style.left = left + 'px';
  pop.style.top = Math.max(8, top) + 'px';
}

function cpOutside(e) {
  if ($('cpPop').contains(e.target)) return;
  if (cpTarget && $(cpTarget) === e.target) return;
  closeColorPicker();
}

function closeColorPicker() {
  if (!cpTarget) return;
  $(cpTarget).setAttribute('aria-expanded', 'false');
  cpTarget = null;
  cpApply = null;
  $('cpPop').hidden = true;
  document.removeEventListener('pointerdown', cpOutside, true);
  document.removeEventListener('keydown', cpEsc, true);
}

function cpEsc(e) {
  if (e.key !== 'Escape') return;
  closeColorPicker();
}

function openColorPicker(id, apply) {
  closePickers();
  cpTarget = id;
  cpApply = apply;
  cpHsv = rgbToHsv(hexToRgb(colorOf(id)));
  const pop = $('cpPop');
  pop.hidden = false;
  $(id).setAttribute('aria-expanded', 'true');
  cpPaint();
  cpSyncValue();
  cpPlace($(id));
  document.addEventListener('pointerdown', cpOutside, true);
  document.addEventListener('keydown', cpEsc, true);
}

function cpInit() {
  const box = $('cpPresets');
  CP_PRESETS.forEach((hex) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.background = hex;
    b.setAttribute('aria-label', hex);
    b.addEventListener('click', () => {
      cpHsv = rgbToHsv(hexToRgb(hex));
      cpPaint();
      cpSyncValue();
      cpCommit();
    });
    box.appendChild(b);
  });

  // 右侧按钮点击循环切换 HEX → RGB → HSL
  const fmt = $('cpFmt');
  fmt.textContent = cpFmt.toUpperCase();
  fmt.addEventListener('click', () => {
    cpFmt = cpFmt === 'hex' ? 'rgb' : cpFmt === 'rgb' ? 'hsl' : 'hex';
    fmt.textContent = cpFmt.toUpperCase();
    cpSyncValue();
    $('cpHex').focus();
  });

  // 屏幕吸管：优先走 Python 侧全局取色（WebView2 不支持 EyeDropper），
  // 浏览器预览时退回 EyeDropper
  const drop = $('cpDrop');
  const apiPick = () => apiAvailable() &&
    typeof window.pywebview.api.pick_screen_color === 'function';
  drop.addEventListener('click', async () => {
    if (drop.getAttribute('aria-busy') === 'true') return;
    drop.setAttribute('aria-busy', 'true');
    try {
      let hex = '';
      if (apiPick()) {
        hex = await call('pick_screen_color');
      } else if (window.EyeDropper) {
        hex = (await new window.EyeDropper().open()).sRGBHex;
      }
      if (hex && /^#[0-9a-f]{6}$/i.test(hex)) {
        cpHsv = rgbToHsv(hexToRgb(hex));
        cpPaint();
        cpSyncValue();
        cpCommit();
      }
    } catch (err) {
      // 用户取消取色
    } finally {
      drop.removeAttribute('aria-busy');
    }
  });

  const sv = $('cpSv');
  const svMove = (e) => {
    const r = sv.getBoundingClientRect();
    cpHsv.s = Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100));
    cpHsv.v = Math.max(0, Math.min(100, (1 - (e.clientY - r.top) / r.height) * 100));
    cpPaint();
    cpSyncValue();
    cpCommit();
  };
  sv.addEventListener('pointerdown', (e) => {
    sv.setPointerCapture(e.pointerId);
    svMove(e);
  });
  sv.addEventListener('pointermove', (e) => {
    if (e.buttons === 1) svMove(e);
  });

  const hue = $('cpHue');
  const hueMove = (e) => {
    const r = hue.getBoundingClientRect();
    cpHsv.h = Math.max(0, Math.min(359.9, (e.clientX - r.left) / r.width * 360));
    cpPaint();
    cpSyncValue();
    cpCommit();
  };
  hue.addEventListener('pointerdown', (e) => {
    hue.setPointerCapture(e.pointerId);
    hueMove(e);
  });
  hue.addEventListener('pointermove', (e) => {
    if (e.buttons === 1) hueMove(e);
  });

  const hex = $('cpHex');
  hex.addEventListener('input', () => {
    const parsed = cpParseValue(hex.value);
    if (!parsed) return;
    cpHsv = parsed;
    cpPaint();
    cpCommit();
  });
  hex.addEventListener('blur', () => {
    if (cpTarget) cpSyncValue();
  });
}

function setPressed(containerId, attr, value) {
  document.querySelectorAll('#' + containerId + ' button').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset[attr] === String(value)));
  });
}

function setSwitch(id, on) {
  $(id).setAttribute('aria-checked', String(!!on));
}

function setStatus(id, tone, text) {
  const el = $(id);
  el.querySelector('i').className = tone;
  el.querySelector('span').textContent = text;
}

function syncOverlayBtn(open) {
  $('overlayLabel').textContent = open ? '关闭歌词窗口' : '开启歌词窗口';
  $('overlayBtn').classList.toggle('is-open', !!open);
}

function syncOffset(v) {
  v = Math.max(-3000, Math.min(3000, Math.round(Number(v) || 0)));
  const r = $('offsetRange'), n = $('offsetNum');
  if (document.activeElement !== r) r.value = v;
  if (document.activeElement !== n) n.value = v;
  rangeFill(r);
}

function syncUI(s) {
  // 正在拖动的控件以本地值为准，避免 300ms 轮询用旧值把它拉回去造成闪烁
  const ae = document.activeElement;
  const val = id => Number($(id).value);
  if (ae === $('maxChars') || Date.now() < maxCharsLocalUntil) {
    s.max_chars = Math.max(6, Math.min(50, val('maxChars')));
  }
  if (ae === $('curSize')) s.cur_size = val('curSize');
  if (ae === $('otherSize')) s.other_size = val('otherSize');
  if (ae === $('triSize')) s.tri_size = val('triSize');
  if (ae === $('lineGap')) s.line_gap = val('lineGap');
  if (ae === $('scrollSpeed')) s.scroll_speed = val('scrollSpeed') / 100;
  if (ae === $('offsetRange') || ae === $('offsetNum')) {
    s.offset_ms = Math.max(-3000, Math.min(3000, Number($('offsetRange').value) || 0));
  }
  if (cpTarget === 'curColor') s.cur_color = colorOf('curColor');
  if (cpTarget === 'otherColor') s.other_color = colorOf('otherColor');
  if (cpTarget === 'ktvColor') s.karaoke_color = colorOf('ktvColor');
  if (cpTarget === 'bgColor') s.bg_color = colorOf('bgColor');
  if (ae === $('letterOffset')) s.letter_offset = val('letterOffset');
  S = Object.assign({}, S, s);

  $('verText').textContent = s.version ? 'v' + s.version : '';
  $('aboutVer').textContent = (s.version ? 'v' + s.version + ' ' : '') + '正式版';

  const pos = livePos(S);
  const dur = Number(s.duration_ms) || 0;
  $('playCounter').textContent = fmt(pos) + ' / ' + (dur > 0 ? fmt(dur) : '--:--');
  $('playTitle').textContent = s.title || '未在播放';
  $('playArtist').textContent = s.artist || '';

  const pct = dur > 0 ? Math.max(0, Math.min(100, pos / dur * 100)) : 0;
  $('progressFill').style.width = pct + '%';
  $('progressNote').style.left = pct + '%';

  const pName = PLAYER_NAMES[s.player] || PLAYER_NAMES.kugou;
  setStatus('connStatus', s.connected ? 'ok' : 'bad', s.connected ? '已连接' : '未连接');
  const lyricMap = { ok: '歌词就绪', searching: '搜索中', none: '无歌词', idle: '等待播放' };
  const lyricOk = s.lyric_status === 'ok';
  setStatus('lyricStatus',
    lyricOk ? 'ok' : (s.lyric_status === 'searching' ? 'warn' : 'bad'),
    lyricMap[s.lyric_status] || '等待播放');

  const hasLines = !!(s.lines && s.lines.length);
  const wordSync = hasLines && s.lines.some(l => l.words && l.words.length);
  const hint = s.lyric_error || (hasLines
    ? (wordSync ? '歌词已加载（逐字）' : '歌词已加载（LRC，无逐字效果）')
    : '等待歌词…');
  const audioErr = s.audio_error ? ' · ' + s.audio_error : '';
  $('statusText').textContent =
    (s.connected ? pName + '窗口正常' : '未检测到' + pName) + ' · ' + hint + audioErr;

  $('footTitle').textContent = s.title || '未在播放';
  $('footPlayer').textContent = pName;
  $('footState').textContent = s.playing ? '播放中' : '待命';
  $('footLive').classList.toggle('on', !!s.playing);

  syncOverlayBtn(!!s.overlay_open);

  syncRange('curSize', s.cur_size, 'curSizeVal');
  syncRange('otherSize', s.other_size, 'otherSizeVal');
  syncRange('triSize', s.tri_size, 'triSizeVal', v => (v > 0 ? String(v) : '关'));
  syncRange('lineGap', s.line_gap, 'lineGapVal');
  syncRange('letterOffset', Math.round(Number(s.letter_offset) || 0), 'letterOffsetVal');
  syncRange('scrollSpeed', Math.round((Number(s.scroll_speed) || 0) * 100),
    'scrollSpeedVal', v => (v > 0 ? (v / 100).toFixed(2) : '关'));
  const mc = Math.max(6, Math.min(50, Number(s.max_chars) || 10));
  syncRange('maxChars', mc, 'maxCharsVal');

  syncColor('curColor', s.cur_color);
  syncColor('otherColor', s.other_color);
  syncColor('ktvColor', s.karaoke_color || '#ff4d4d');
  syncColor('bgColor', s.bg_color || '#00ff00');

  if (fontsLoaded) {
    const menu = $('fontPicker').querySelector('.picker-menu');
    if (s.font_family && !Array.from(menu.querySelectorAll('.picker-opt'))
      .some(o => o.dataset.value === s.font_family)) {
      // 配置里的字体可能不在系统字体列表里（如旧配置），补一个选项避免标签空白
      appendFontOption(s.font_family);
    }
    syncPicker('fontPicker', s.font_family);
  }

  syncPicker('playerPicker', s.player || 'kugou');
  const key = layoutKey(s);
  syncPicker('layoutPicker', key);
  applyLayoutFreeze(key);
  applyZone(s.layout_zone === 'motion' ? 'motion' : 'basic');
  renderMotionCards(s);
  setPressed('fxList', 'fx', motionChoice(s));

  setPressed('prevSeg', 'prev', s.prev_rows);
  setPressed('nextSeg', 'next', s.next_rows);
  setPressed('ctSeg', 'ct', s.click_through ? '1' : '0');
  setSwitch('topmostSwitch', s.topmost);
  setPressed('dirSeg', 'dir', s.vertical ? 'v' : 'h');
  setSwitch('ktvSwitch', s.karaoke);
  setSwitch('ktvRevealSwitch', s.karaoke_reveal);
  if (licenseView) {
    licenseView.setState({ member: s.member || {} });
    handleLicenseState(s);
  }

  syncOffset(s.offset_ms);
}

/* ---------- 控件绑定 ---------- */
function bindRange(id, labelId, apply, format) {
  const el = $(id);
  el.addEventListener('input', () => {
    const v = Number(el.value);
    rangeFill(el);
    if (labelId) $(labelId).textContent = format ? format(v) : v;
    apply(v);
  });
}

function bindColor(id, apply) {
  $(id).addEventListener('click', () => {
    if (cpTarget === id) closeColorPicker();
    else openColorPicker(id, apply);
  });
}

function bindSeg(containerId, attr, apply) {
  const box = $(containerId);
  box.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    box.querySelectorAll('button').forEach(b =>
      b.setAttribute('aria-pressed', String(b === btn)));
    apply(btn.dataset[attr]);
  });
}

function bindSwitch(id, apply) {
  const el = $(id);
  el.addEventListener('click', () => {
    const on = el.getAttribute('aria-checked') !== 'true';
    el.setAttribute('aria-checked', String(on));
    apply(on);
  });
}

bindSwitch('analyticsSwitch', on => {
  S.analytics_enabled = on;
  call('set_analytics_enabled', on);
});

async function activateLicenseFromView(code) {
  try {
    const raw = await call('activate_code', code);
    const result = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!result || !result.started) {
      licenseView.setError(result && result.message ? result.message : '暂时无法提交激活请求。');
      return false;
    }
    awaitingLicenseResult = true;
    licenseActivationStartedAt = Date.now();
    setTimeout(refresh, 150);
    setTimeout(refresh, 600);
    setTimeout(refresh, 1300);
    return true;
  } catch (e) {
    licenseView.setError('无法提交激活码，请检查网络后重试。');
    return false;
  }
}

function resumePendingSkin(s) {
  if (pendingSkinAfterLicense === null) return;
  const targetId = String(pendingSkinAfterLicense);
  const effect = motionEffects(s).find(item => String(item.id) === targetId);
  if (effect && effect.can_use) {
    const skinId = targetId;
    pendingSkinAfterLicense = null;
    resumeAttempts = 0;
    licenseView.closeDialog();
    call('set_motion_effect', skinId);
    setTimeout(refresh, 250);
    setTimeout(refresh, 800);
    return;
  }
  resumeAttempts += 1;
  if (resumeAttempts >= 8) {
    const skinName = effect && effect.name ? effect.name : '这套皮肤';
    pendingSkinAfterLicense = null;
    resumeAttempts = 0;
    licenseView.setError('新许可证不包含“' + skinName + '”，目标皮肤未应用。');
    return;
  }
  setTimeout(refresh, 300);
}

function handleLicenseState(s) {
  if (!awaitingLicenseResult || Date.now() - licenseActivationStartedAt < 200) return;
  const member = s.member || {};
  if (member.busy === 'activate') return;
  awaitingLicenseResult = false;
  if (!member.effective) {
    licenseView.setError(member.message || '许可证激活失败，请检查激活码后重试。');
    return;
  }
  if (pendingSkinAfterLicense !== null) resumePendingSkin(s);
}

function cancelLicenseView(mode) {
  if (mode === 'dialog') {
    pendingSkinAfterLicense = null;
    awaitingLicenseResult = false;
    licenseView.closeDialog();
    return;
  }
  // 关于页内的许可证区块保持原位；组件已在点击取消时清空输入。
}

async function removeLocalLicense() {
  const confirmed = window.confirm(
    '移除本机许可证？\n\n这只清除这台电脑上的凭据，不会释放服务器的设备名额。如需释放名额，请联系管理员解绑。'
  );
  if (!confirmed) return;
  await call('remove_local_license');
  setTimeout(refresh, 100);
}

if (window.JLLicenseView) {
  licenseView = new window.JLLicenseView({
    pageHost: document.querySelector('[data-license-page-host]'),
    dialog: $('licenseModal'),
    dialogHost: document.querySelector('[data-license-dialog-host]'),
    copyText,
    onActivate: activateLicenseFromView,
    onCancel: cancelLicenseView,
    onRemove: removeLocalLicense,
    onRefresh: async () => {
      try { await call('refresh_license'); } catch (e) {}
      setTimeout(refresh, 250);
      setTimeout(refresh, 1100);
    },
  });
}

bindRange('curSize', 'curSizeVal', v => { S.cur_size = v; call('set_cur_size', v); });
bindRange('otherSize', 'otherSizeVal', v => { S.other_size = v; call('set_other_size', v); });
bindRange('triSize', 'triSizeVal', v => {
  S.tri_size = v;
  call('set_tri_size', v);
  const on = v > 0;  // 箭头大小拉到 0 即隐藏三角标记
  if (S.triangle !== on) {
    S.triangle = on;
    call('set_triangle', on);
  }
}, v => (v > 0 ? String(v) : '关'));
bindRange('lineGap', 'lineGapVal', v => { S.line_gap = v; call('set_line_gap', v); });
bindRange('letterOffset', 'letterOffsetVal', v => {
  S.letter_offset = v;
  call('set_letter_offset', v);
});
bindRange('scrollSpeed', 'scrollSpeedVal', v => {
  S.scroll_speed = v / 100;
  call('set_scroll_speed', v / 100);
  const anim = v > 0;  // 速度拉到 0 即无滚动动画
  if (S.scroll_anim !== anim) {
    S.scroll_anim = anim;
    call('set_scroll_anim', anim);
  }
}, v => (v > 0 ? (v / 100).toFixed(2) : '关'));
bindRange('maxChars', 'maxCharsVal', v => {
  S.max_chars = v;
  maxCharsLocalUntil = Date.now() + 800;
  // 本地预览立即跟随；写配置/浮窗窗口防抖，避免拖动时反复改宽高
  clearTimeout(maxCharsTimer);
  maxCharsTimer = setTimeout(() => call('set_max_chars', v), 120);
});

bindColor('curColor', v => { S.cur_color = v; call('set_cur_color', v); });
bindColor('otherColor', v => { S.other_color = v; call('set_other_color', v); });
bindColor('ktvColor', v => { S.karaoke_color = v; call('set_karaoke_color', v); });
bindColor('bgColor', v => { S.bg_color = v; call('set_bg_color', v); });
cpInit();

initPicker('playerPicker', (pid) => {
  if (!PLAYER_NAMES[pid]) return;
  S.player = pid;
  call('set_player', pid);
});

initPicker('fontPicker', (family) => {
  S.font_family = family;
  call('set_font', family);
});

initPicker('layoutPicker', (key) => {
  const it = LAYOUT_MAP[key];
  if (!it) return;
  S.lyric_mode = it[0];
  S.align = it[1];
  S.letter_rows = it[2];
  applyLayoutFreeze(key);
  if (it[2] === 2 || it[0] === 'letter') {
    S.prev_rows = 0;
    S.next_rows = 0;
    setPressed('prevSeg', 'prev', 0);
    setPressed('nextSeg', 'next', 0);
  }
  call('set_layout_mode', key);
});

let lastCatalogRequest = -Infinity;
function refreshCatalogOnEntry() {
  if (performance.now() - lastCatalogRequest < 3000) return;
  lastCatalogRequest = performance.now();
  call('refresh_skins').catch(() => {});
}

bindSeg('zoneSeg', 'zone', v => {
  const zone = v === 'motion' ? 'motion' : 'basic';
  S.layout_zone = zone;
  applyZone(zone);
  call('set_layout_zone', zone);
  if (zone === 'motion') {
    refreshCatalogOnEntry();
    // 新装没有动效记录，落到清单第一位并回写，保证浮窗拿到的动效是明确的
    const fx = motionChoice();
    if (fx) {
      S.motion_effect = fx;
      setPressed('fxList', 'fx', fx);
      if (!window.JLSPreview) call('set_motion_effect', fx);
    }
  }
});

function onFxFilterChange() {
  renderMotionCards();
  setPressed('fxList', 'fx', motionChoice());
}
initPicker('fxLayoutPicker', v => { fxFilter.orientation = v; onFxFilterChange(); });
initPicker('fxSortPicker', v => { fxFilter.sort = v; onFxFilterChange(); });
initPicker('fxStylePicker', v => { fxFilter.style = v; onFxFilterChange(); });
$('fxResetFilters')?.addEventListener('click', () => {
  fxFilter.orientation = 'all';
  fxFilter.sort = 'hot-desc';
  fxFilter.style = 'all';
  pickerSet('fxLayoutPicker', 'all');
  pickerSet('fxSortPicker', 'hot-desc');
  pickerSet('fxStylePicker', 'all');
  onFxFilterChange();
});

$('fxList').addEventListener('click', (e) => {
  const card = e.target.closest('.fx-card');
  if (!card || card.disabled || !card.dataset.fx) return;
  const fx = card.dataset.fx;
  const effect = motionEffects(S).find(item => String(item.id) === String(fx));
  if (effect && !effect.can_use) {
    pendingSkinAfterLicense = String(fx);
    if (licenseView) licenseView.openForSkin(effect.name || fx);
    return;
  }
  call('set_motion_effect', fx);
});

bindSeg('dirSeg', 'dir', v => {
  S.vertical = v === 'v';
  call('set_vertical', v === 'v');
});
bindSeg('prevSeg', 'prev', v => {
  S.prev_rows = Number(v);
  call('set_prev_rows', v);
});
bindSeg('nextSeg', 'next', v => {
  S.next_rows = Number(v);
  call('set_next_rows', v);
});
bindSeg('bgSeg', 'bg', v => {
  S.bg_mode = v;
  applyBgFreeze();
  call('set_bg_mode', v);
});
bindSeg('ctSeg', 'ct', v => {
  S.click_through = v === '1';
  call('set_click_through', v === '1');
});
bindSwitch('topmostSwitch', on => {
  S.topmost = on;
  call('set_topmost', on);
});

bindSwitch('ktvSwitch', on => {
  S.karaoke = on;
  if (on) { S.karaoke_reveal = false; setSwitch('ktvRevealSwitch', false); }
  call('set_karaoke', on);
});
bindSwitch('ktvRevealSwitch', on => {
  S.karaoke_reveal = on;
  if (on) { S.karaoke = false; setSwitch('ktvSwitch', false); }
  call('set_karaoke_reveal', on);
});

/* ---------- 延迟补偿：滑杆即时生效，数字框防抖 ---------- */
const offRange = $('offsetRange');
const offNum = $('offsetNum');
let offTimer = null;
function applyOffset(v, from) {
  v = Math.max(-3000, Math.min(3000, Math.round(Number(v) || 0)));
  if (from !== 'range') offRange.value = v;
  if (from !== 'num' && document.activeElement !== offNum) offNum.value = v;
  rangeFill(offRange);
  S.offset_ms = v;
  call('set_sync_offset', v);
}
offRange.addEventListener('input', () => applyOffset(offRange.value, 'range'));
offNum.addEventListener('input', () => {
  const raw = offNum.value;
  if (raw === '' || raw === '-' || isNaN(Number(raw))) return;
  if (offTimer) clearTimeout(offTimer);
  offTimer = setTimeout(() => applyOffset(raw, 'num'), 180);
});
offNum.addEventListener('change', () => {
  if (offTimer) { clearTimeout(offTimer); offTimer = null; }
  applyOffset(offNum.value, 'num');
});

/* ---------- 侧栏 tab ---------- */
$('nav').addEventListener('click', (e) => {
  const item = e.target.closest('.nav-item');
  if (!item) return;
  const key = item.dataset.page;
  if (key === 'layout') refreshCatalogOnEntry();
  if (key === 'about') {
    if (licenseView) licenseView.openPage();
  } else if (licenseView) {
    licenseView.leavePage();
  }
  document.querySelectorAll('.nav-item').forEach(n => {
    const on = n === item;
    n.classList.toggle('on', on);
    if (on) n.setAttribute('aria-current', 'page');
    else n.removeAttribute('aria-current');
  });
  document.querySelectorAll('.page').forEach(p => {
    p.classList.toggle('on', p.dataset.page === key);
  });
  $('crumbs').textContent = TITLES[key] || '';
  $('content').scrollTop = 0;
  closePickers();
});

/* ---------- 操作按钮 ---------- */
$('overlayBtn').addEventListener('click', async () => {
  if (!apiAvailable()) {
    S.overlay_open = !S.overlay_open;
    syncOverlayBtn(S.overlay_open);
    return;
  }
  try {
    const s = JSON.parse(await call('get_state'));
    if (s.overlay_open) await call('stop_overlay');
    else await call('start_overlay');
  } catch (e) {}
  setTimeout(refresh, 200);
  setTimeout(refresh, 800);
});

$('reloadBtn').addEventListener('click', () => call('refresh_lyrics'));

/* ---------- 关于 · 联系方式 ---------- */
// 悬浮或点击图标弹出可复制文本（不展示二维码）
const CONTACTS = {
  wechat: { name: '微信', value: 'SLW_0731' },
  douyin: { name: '抖音', value: '30418670457' },
  mail: { name: '网易邮箱', value: 'jianliuforge@163.com' },
};

const contactPop = $('contactPop');
let contactKey = null;
let contactHideTimer = null;

function placeContactPop() {
  const btn = document.querySelector('.contact-ico[aria-expanded="true"]');
  if (!btn) return;
  const r = btn.getBoundingClientRect();
  const w = contactPop.offsetWidth, h = contactPop.offsetHeight;
  let left = r.left, top = r.bottom + 8;
  if (left + w > window.innerWidth - 8) left = window.innerWidth - w - 8;
  if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 8);
  contactPop.style.left = Math.max(8, left) + 'px';
  contactPop.style.top = top + 'px';
}

function showContactPop(key) {
  const c = CONTACTS[key];
  if (!c) return;
  clearTimeout(contactHideTimer);
  contactKey = key;
  $('qcName').textContent = c.name;
  $('qcValue').textContent = c.value;
  $('qcCopy').classList.remove('copied');
  $('qcTip').hidden = true;

  document.querySelectorAll('.contact-ico').forEach(b =>
    b.setAttribute('aria-expanded', String(b.dataset.contact === key)));
  contactPop.hidden = false;
  placeContactPop();
}

function hideContactPop() {
  clearTimeout(contactHideTimer);
  contactPop.hidden = true;
  contactKey = null;
  document.querySelectorAll('.contact-ico').forEach(b => b.setAttribute('aria-expanded', 'false'));
}

function scheduleHide() {
  clearTimeout(contactHideTimer);
  contactHideTimer = setTimeout(hideContactPop, 160);
}

async function copyText(value) {
  let ok = false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      ok = true;
    }
  } catch (e) {}
  if (!ok) {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { ok = document.execCommand('copy'); } catch (e) {}
    ta.remove();
  }
  return ok;
}

async function copyContact() {
  const c = CONTACTS[contactKey];
  if (!c) return;
  if (await copyText(c.value)) {
    $('qcCopy').classList.add('copied');
    $('qcTip').hidden = false;
    setTimeout(() => {
      $('qcCopy').classList.remove('copied');
      $('qcTip').hidden = true;
    }, 1600);
  }
}

document.querySelectorAll('.contact-ico').forEach(btn => {
  // 图标没加载出来时退回文字，按钮仍可点击
  const img = btn.querySelector('img');
  const fallback = () => btn.classList.add('no-img');
  img.addEventListener('error', fallback);
  if (img.complete && img.naturalWidth === 0) fallback();

  btn.addEventListener('mouseenter', () => showContactPop(btn.dataset.contact));
  btn.addEventListener('focus', () => showContactPop(btn.dataset.contact));
  btn.addEventListener('click', () => showContactPop(btn.dataset.contact));
  btn.addEventListener('mouseleave', scheduleHide);
});
contactPop.addEventListener('mouseenter', () => clearTimeout(contactHideTimer));
contactPop.addEventListener('mouseleave', scheduleHide);
$('qcCopy').addEventListener('click', copyContact);
document.addEventListener('click', (e) => {
  if (contactPop.hidden) return;
  if (!e.target.closest('.contact-ico') && !e.target.closest('.contact-pop')) hideContactPop();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideContactPop(); });
window.addEventListener('resize', () => { if (!contactPop.hidden) placeContactPop(); });
$('content').addEventListener('scroll', () => { if (!contactPop.hidden) hideContactPop(); });

/* ---------- 关于 · 更新 ---------- */
// 后端读 COS 上的版本清单与本机版本比较；有新版则下载安装包、覆盖安装并重启。
let updateAction = null;
let updateSkip = null;
let updateTimer = null;

function showUpdateModal(title, text, opts) {
  opts = opts || {};
  $('updateTitle').textContent = title;
  $('updateText').textContent = text;
  updateAction = opts.action || null;
  updateSkip = opts.skip || null;
  $('updateAction').hidden = false;
  $('updateAction').disabled = false;
  $('updateAction').textContent = opts.actionLabel || '知道了';
  $('updateLater').hidden = !opts.skip;
  $('updateLater').textContent = opts.skipLabel || '跳过此版本';
  $('updateModal').hidden = false;
}

function closeUpdateModal() {
  if (updateTimer) { clearInterval(updateTimer); updateTimer = null; }
  $('updateModal').hidden = true;
  updateAction = null;
  updateSkip = null;
}

// 提示有新版本：立即更新（下载+覆盖安装）或跳过此版本（记下不再提示）
function promptUpdate(res) {
  const notes = res.notes ? '\n' + res.notes : '';
  showUpdateModal('发现新版本 v' + res.latest,
    '当前 v' + res.current + '，最新 v' + res.latest + '。是否立即更新？' + notes,
    {
      actionLabel: '立即更新',
      action: () => startUpdate(res),
      skip: () => call('skip_version', res.latest),
    });
}

async function startUpdate(res) {
  $('updateAction').hidden = true;
  $('updateLater').hidden = true;
  updateAction = null;
  updateSkip = null;
  $('updateTitle').textContent = '正在更新';
  $('updateText').textContent = '正在下载更新包，请稍候…';
  let started = null;
  try { started = JSON.parse(await call('start_update', res.url)); } catch (e) {}
  if (!started || started.error) {
    // 开发环境等无法自助覆盖安装：退回浏览器打开下载页
    showUpdateModal('发现新版本 v' + res.latest,
      '无法自动更新，是否前往下载页手动安装？',
      { actionLabel: '前往下载', action: () => call('open_url', res.url) });
    return;
  }
  updateTimer = setInterval(async () => {
    let p = null;
    try { p = JSON.parse(await call('get_update_progress')); } catch (e) { return; }
    if (!p) return;
    if (p.state === 'downloading') {
      $('updateText').textContent = '正在下载更新包 ' + (p.percent || 0) + '%，请勿关闭程序…';
    } else if (p.state === 'ready') {
      clearInterval(updateTimer); updateTimer = null;
      $('updateText').textContent = '下载完成，正在退出并安装，程序将自动重启…';
    } else if (p.state === 'error') {
      clearInterval(updateTimer); updateTimer = null;
      showUpdateModal('更新失败', p.error || '更新失败，请稍后重试。');
    }
  }, 400);
}

$('checkUpdateBtn').addEventListener('click', async () => {
  const btn = $('checkUpdateBtn');
  if (btn.getAttribute('aria-busy') === 'true') return;
  const label = btn.textContent;
  btn.setAttribute('aria-busy', 'true');
  btn.disabled = true;
  btn.textContent = '检测中…';
  let res = null;
  try { res = JSON.parse(await call('check_update')); } catch (e) {}
  btn.removeAttribute('aria-busy');
  btn.disabled = false;
  btn.textContent = label;

  if (!res || res.error) {
    showUpdateModal('检查更新', '检查更新失败，请确认网络后重试。');
  } else if (res.has_update) {
    promptUpdate(res);
  } else {
    const cur = res.current || S.version || '';
    showUpdateModal('检查更新', '当前为最新版本' + (cur ? '（v' + cur + '）' : ''));
  }
});

// 启动时静默检测一次：有新版才弹窗，已最新或检查失败都不打扰
let updateChecked = false;
async function autoCheckUpdate() {
  if (updateChecked || !apiAvailable()) return;
  updateChecked = true;
  let res = null;
  try { res = JSON.parse(await call('check_update')); } catch (e) { return; }
  if (!res || res.error || !res.has_update) return;
  if (res.latest && res.latest === S.skipped_version) return;
  promptUpdate(res);
}

$('updateAction').addEventListener('click', () => {
  const fn = updateAction;
  if (fn) fn(); else closeUpdateModal();
});
$('updateLater').addEventListener('click', () => {
  const fn = updateSkip;
  closeUpdateModal();
  if (fn) fn();
});

$('minBtn').addEventListener('click', () => call('minimize_console'));
$('closeBtn').addEventListener('click', () => call('close_console'));

// 顶栏整条是拖动区：窗口按钮自己拦下 mousedown，避免点击时被拖拽吃掉
document.querySelector('.win').addEventListener('mousedown', (e) => e.stopPropagation());

// 顶栏与 logo 区拖动窗口：走 Python 侧跟随鼠标，缩放屏上也不会错位
document.querySelectorAll('.logo, .topbar').forEach((zone) => {
  zone.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !apiAvailable()) return;
    if (e.target.closest('button, input, select, textarea, a, .swatch')) return;
    call('begin_drag');
  });
});

/* ---------- 本地歌词 ---------- */
const LYRIC_HINT = '把 .lrc / .krc / .qrc 歌词文件拖进列表即可加入';
let lyricHintTimer = null;
let conflictPaths = [];

function fmtSize(n) {
  n = Number(n) || 0;
  return n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB';
}

function renderLyricList(files) {
  const box = $('lyricList');
  box.innerHTML = '';
  if (!files || !files.length) {
    const empty = document.createElement('div');
    empty.className = 'lyric-empty';
    empty.textContent = '目录里还没有歌词文件';
    box.appendChild(empty);
    return;
  }
  files.forEach((f) => {
    const it = document.createElement('div');
    it.className = 'lyric-item';
    const nm = document.createElement('span');
    nm.className = 'nm';
    nm.textContent = f.name;
    nm.title = f.name;
    const sz = document.createElement('span');
    sz.className = 'sz';
    sz.textContent = fmtSize(f.size);
    it.append(nm, sz);
    box.appendChild(it);
  });
}

function lyricHint(text) {
  const el = $('lyricHint');
  el.textContent = text || LYRIC_HINT;
  clearTimeout(lyricHintTimer);
  if (text) lyricHintTimer = setTimeout(() => { el.textContent = LYRIC_HINT; }, 4000);
}

function applyLyricDir(d) {
  if (!d || d.error) return;
  $('lyricDirPath').textContent = d.dir || '';
  $('lyricDirPath').title = d.dir || '';
  $('lyricResetDir').hidden = !!d.is_default;
  renderLyricList(d.files);
}

function reportImport(res) {
  if (!res) return;
  const bits = [];
  if (res.copied && res.copied.length) bits.push('已加入 ' + res.copied.length + ' 个');
  if (res.skipped && res.skipped.length) bits.push('跳过 ' + res.skipped.length + ' 个（格式不支持）');
  if (res.errors && res.errors.length) bits.push('失败 ' + res.errors.length + ' 个');
  lyricHint(bits.length ? bits.join(' · ') : LYRIC_HINT);
}

// 导入结果统一处理：重名先弹提示，其余直接给结果反馈
function handleImport(res) {
  if (!res) return;
  applyLyricDir(res);
  if (res.conflicts && res.conflicts.length) {
    conflictPaths = res.paths || [];
    $('conflictNames').textContent = res.conflicts.join('、');
    $('conflictModal').hidden = false;
    return;
  }
  reportImport(res);
}

async function importLyricPaths(paths) {
  if (!paths || !paths.length) return;
  let res = null;
  try {
    res = JSON.parse(await call('import_lyrics', paths, false));
    res.paths = paths;
  } catch (e) {}
  handleImport(res);
}

async function loadLyricDir() {
  try { applyLyricDir(JSON.parse(await call('get_lyrics_dir'))); } catch (e) {}
}

$('localLyricBtn').addEventListener('click', async () => {
  $('lyricModal').hidden = false;
  await loadLyricDir();
});
$('lyricClose').addEventListener('click', () => { $('lyricModal').hidden = true; });

$('lyricPickDir').addEventListener('click', async () => {
  try { applyLyricDir(JSON.parse(await call('pick_lyrics_dir'))); } catch (e) {}
});
$('lyricResetDir').addEventListener('click', async () => {
  try { applyLyricDir(JSON.parse(await call('set_lyrics_dir', ''))); } catch (e) {}
});
$('lyricOpenDir').addEventListener('click', () => call('open_lyrics_dir'));

$('lyricAddFiles').addEventListener('click', async () => {
  let res = null;
  try { res = JSON.parse(await call('pick_lyrics_files', false)); } catch (e) {}
  handleImport(res);
});

$('conflictSkip').addEventListener('click', () => {
  conflictPaths = [];
  $('conflictModal').hidden = true;
  lyricHint('已跳过重名文件');
});
$('conflictOverwrite').addEventListener('click', async () => {
  const paths = conflictPaths;
  conflictPaths = [];
  $('conflictModal').hidden = true;
  if (!paths.length) return;
  let res = null;
  try {
    res = JSON.parse(await call('import_lyrics', paths, true));
    res.paths = paths;
  } catch (e) {}
  handleImport(res);
});

const dropper = $('lyricDropper');
['dragenter', 'dragover'].forEach((ev) => dropper.addEventListener(ev, (e) => {
  e.preventDefault();
  e.stopPropagation();
  dropper.classList.add('over');
}));
dropper.addEventListener('dragleave', (e) => {
  if (dropper.contains(e.relatedTarget)) return;
  dropper.classList.remove('over');
});
dropper.addEventListener('drop', (e) => {
  e.preventDefault();
  e.stopPropagation();
  dropper.classList.remove('over');
});
// 拖到列表以外时也要拦下默认行为，否则 WebView 会直接打开被拖入的文件
['dragover', 'drop'].forEach((ev) => document.addEventListener(ev, (e) => {
  if (!dropper.contains(e.target)) e.preventDefault();
}));

// pywebview 原生拖入：Python 侧拿到完整路径后回传到这里（普通浏览器拿不到本地路径）
window.__lyricDrop = (paths) => {
  if ($('lyricModal').hidden) return;
  importLyricPaths(paths);
};

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('updateModal').hidden) {
    closeUpdateModal();
    return;
  }
  if (!$('conflictModal').hidden) {
    conflictPaths = [];
    $('conflictModal').hidden = true;
    return;
  }
  if (!$('lyricModal').hidden) $('lyricModal').hidden = true;
});

/* ---------- 关于：活动广告轮播（img 多于一张时自动切换，单张时静态显示） ---------- */
const AD_AUTOPLAY_MS = 4500;
function initAdCarousel() {
  const bar = $('adBar');
  if (!bar) return;
  const track = $('adTrack');
  const dotBox = $('adDots');
  const page = bar.closest('.page');
  const slides = Array.from(track.querySelectorAll('.adbar-slide'));
  if (slides.length < 2) return;
  const dots = slides.map((_, i) => {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'adbar-dot' + (i === 0 ? ' on' : '');
    dot.setAttribute('aria-label', '切换到第 ' + (i + 1) + ' 张广告');
    dot.addEventListener('click', () => { go(i); start(); });
    dotBox.appendChild(dot);
    return dot;
  });
  dotBox.hidden = false;
  let idx = 0;
  let timer = null;
  let hoverIn = false;
  let focusIn = false;
  function go(i) {
    idx = (i + slides.length) % slides.length;
    track.style.transform = 'translateX(' + (-idx * 100) + '%)';
    dots.forEach((d, n) => {
      d.classList.toggle('on', n === idx);
      if (n === idx) d.setAttribute('aria-current', 'true');
      else d.removeAttribute('aria-current');
    });
  }
  function canPlay() {
    return !hoverIn && !focusIn && !document.hidden && !(page && !page.classList.contains('on'));
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }
  function start() {
    stop();
    if (!canPlay()) return;
    timer = setInterval(() => { if (canPlay()) go(idx + 1); }, AD_AUTOPLAY_MS);
  }
  // 鼠标悬停、键盘聚焦到圆点时暂停；切到别页或窗口隐藏时停止空转
  bar.addEventListener('mouseenter', () => { hoverIn = true; stop(); });
  bar.addEventListener('mouseleave', () => { hoverIn = false; start(); });
  bar.addEventListener('focusin', () => { focusIn = true; stop(); });
  bar.addEventListener('focusout', (e) => {
    if (e.relatedTarget && bar.contains(e.relatedTarget)) return;
    focusIn = false;
    start();
  });
  document.addEventListener('visibilitychange', start);
  document.querySelectorAll('.nav-item').forEach(n => n.addEventListener('click', start));
  go(0);
  start();
}

/* ---------- 启动 ---------- */
let busy = false;
let pollTimer = null;
let realStarted = false;

async function refresh() {
  if ((!apiAvailable() && !window.JLSPreview) || busy) return;
  busy = true;
  try {
    const raw = await call('get_state');
    syncUI(JSON.parse(raw));
  } catch (e) {
    if (window.JLSPreview && licenseView) {
      awaitingLicenseResult = false;
      licenseView.setState({ member: { ...S.member, busy: '' } });
      licenseView.setError('本地联调服务连接失败，请重启服务并刷新页面。');
    }
  } finally {
    busy = false;
  }
}

async function onApiReady() {
  if (!apiAvailable()) return;
  const first = !realStarted;
  realStarted = true;
  if (first) {
    // 先拿到真实配置里的字体名，再重建字体下拉，避免按预览默认值选中导致空白
    await refresh();
    await loadFonts(S.font_family);
    syncUI(S);
    autoCheckUpdate();
  } else {
    await refresh();
  }
  if (!pollTimer) pollTimer = setInterval(refresh, 300);
}

// pywebview 的 API 在页面加载后注入；就绪后再切到真实数据
window.addEventListener('pywebviewready', onApiReady);

async function boot() {
  initAdCarousel();
  await loadFonts(S.font_family);
  if (apiAvailable()) {
    onApiReady();
  } else {
    if (window.JLSPreview) {
      await refresh();
      pollTimer = setInterval(refresh, 300);
      return;
    }
    // 浏览器预览：先用内置状态渲染，等 pywebviewready 再接管
    syncUI(JSON.parse(await call('get_state')));
  }
}

boot();
