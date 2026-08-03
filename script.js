/* ===== Data & Storage ===== */
const STORAGE_KEY = 'calendarTodoApp';
const ROOM_STORAGE_KEY = 'calendarTodoRoom';
const HOST_ROOM_KEY = 'calendarTodoHostRoom';
const PLAYER_NAME_KEY = 'calendarTodoPlayerName';
const CLIENT_ID_KEY = 'calendarTodoClientId';
const USER_SETTINGS_KEY = 'calendarTodoSettings';
const ROUTINE_COLORS = ['#6bcbff', '#38b764', '#ff8844', '#c77dff', '#29adff', '#b13e53'];
const AUTHOR_COLORS = ['#6bcbff', '#ff8844', '#c77dff', '#38b764', '#ffcd75', '#ff6b9d', '#29adff', '#b13e53'];

/** 할 일(캘린더)은 이 API → MongoDB Atlas. 루틴·메모는 브라우저 localStorage. */
const API_BASE_URL = 'http://localhost:5000';

const defaultState = () => ({
  todos: [],
  routines: [],
  routineCompletions: [],
  inbox: [],
  meta: { hostedRoom: false, joinedRoom: false }
});

let state = defaultState();
let currentMonth = new Date();
let selectedDate = null;
let statsPeriod = 'week';
let copyTargetId = null;
let copyModalMode = 'assign';

function getClientId() {
  let id = localStorage.getItem(CLIENT_ID_KEY);
  if (!id) {
    id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    localStorage.setItem(CLIENT_ID_KEY, id);
  }
  return id;
}

const COLLAB = {
  roomId: null,
  db: null,
  listener: null,
  isApplyingRemote: false,
  clientId: getClientId(),
  hostClientId: null,
  members: {}
};

function getUserSettings() {
  try {
    return { defaultTodoTime: '09:00', xpToast: true, ...JSON.parse(localStorage.getItem(USER_SETTINGS_KEY) || '{}') };
  } catch {
    return { defaultTodoTime: '09:00', xpToast: true };
  }
}

function saveUserSettings(prefs) {
  localStorage.setItem(USER_SETTINGS_KEY, JSON.stringify({ ...getUserSettings(), ...prefs }));
}

/* ===== Utilities ===== */
function pad(n) { return String(n).padStart(2, '0'); }

function toDateKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseDateKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function isSameDay(a, b) {
  return a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
}

function formatMonthLabel(d) {
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}`;
}

function formatDateLabel(key) {
  const d = parseDateKey(key);
  const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${weekdays[d.getDay()]})`;
}

function formatShortDate(key) {
  const d = parseDateKey(key);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function getWeekRange(ref = new Date()) {
  const day = ref.getDay();
  const start = new Date(ref);
  start.setDate(ref.getDate() - day);
  start.setHours(0, 0, 0, 0);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    days.push(d);
  }
  return days;
}

function getMonthRange(ref = new Date()) {
  const start = new Date(ref.getFullYear(), ref.getMonth(), 1);
  const end = new Date(ref.getFullYear(), ref.getMonth() + 1, 0);
  const days = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    days.push(new Date(d));
  }
  return days;
}

function getTodayStart() {
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  return t;
}

function dateKeyCompare(key) {
  const d = parseDateKey(key);
  d.setHours(0, 0, 0, 0);
  const today = getTodayStart();
  if (d < today) return -1;
  if (d > today) return 1;
  return 0;
}
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2500);
}

function showXpToast(msg) {
  if (getUserSettings().xpToast) showToast(msg);
}

/* ===== Party / Author ===== */
function isInCoopRoom() {
  return !!COLLAB.roomId;
}

function getPlayerName() {
  return localStorage.getItem(PLAYER_NAME_KEY)?.trim() || '';
}

function setPlayerName(name) {
  localStorage.setItem(PLAYER_NAME_KEY, name.trim());
}

function ensurePlayerName() {
  const input = document.getElementById('settingsPlayerName');
  const name = input?.value?.trim() || getPlayerName();
  if (!name) {
    openSettingsModal('profile');
    showToast('설정에서 닉네임을 먼저 입력하세요');
    input?.focus();
    return null;
  }
  setPlayerName(name);
  if (input) input.value = name;
  return name;
}

function isPartyHost() {
  return isInCoopRoom() && COLLAB.hostClientId === COLLAB.clientId;
}

function getPartyRole() {
  if (!isInCoopRoom()) return null;
  return isPartyHost() ? 'host' : 'member';
}

function getPartyRoleLabel(role) {
  return role === 'host' ? '👑 파티장' : '🤝 파티원';
}

function getAuthorMeta() {
  if (!isInCoopRoom()) return {};
  return {
    authorId: COLLAB.clientId,
    authorName: getPlayerName() || '익명'
  };
}

function getCompletionMeta() {
  if (!isInCoopRoom()) return {};
  return {
    completedBy: COLLAB.clientId,
    completedByName: getPlayerName() || '익명'
  };
}

function normalizeRemoteRoom(remote) {
  if (!remote) return null;
  return {
    hostClientId: remote.hostClientId || null,
    todos: remote.todos || [],
    routines: (remote.routines || []).map(normalizeRoutine),
    routineCompletions: remote.routineCompletions || [],
    inbox: remote.inbox || [],
    members: remote.members || {}
  };
}

function computeMemberStats(clientId) {
  const questDone = t => {
    if (!t.completed) return false;
    if (t.completedBy === clientId) return true;
    if (!t.completedBy && t.authorId === clientId) return true;
    return false;
  };
  const totalQuestsDone = state.todos.filter(questDone).length;
  const totalRoutineDone = state.routineCompletions.filter(c => c.completed && c.completedBy === clientId).length;
  const xp = totalQuestsDone * 10 + totalRoutineDone * 5;
  const level = Math.min(Math.floor(xp / 100) + 1, 99);
  const xpInLevel = xp % 100;
  const title = PLAYER_TITLES[Math.min(level - 1, PLAYER_TITLES.length - 1)];
  const badgeIds = BADGE_DEFS.filter(b => b.test(getPersonalBadgeContext(clientId))).map(b => b.id);
  return {
    xp,
    level,
    xpInLevel,
    title,
    totalQuestsDone,
    totalRoutineDone,
    badgeCount: badgeIds.length,
    badgeIds
  };
}

function buildMemberEntry(role) {
  const prev = COLLAB.members[COLLAB.clientId] || {};
  return {
    name: getPlayerName() || '익명',
    role,
    joinedAt: prev.joinedAt || Date.now(),
    lastSeen: Date.now(),
    stats: computeMemberStats(COLLAB.clientId)
  };
}

function updateOwnMemberEntry() {
  if (!isInCoopRoom()) return;
  const role = isPartyHost() ? 'host' : 'member';
  COLLAB.members[COLLAB.clientId] = buildMemberEntry(role);
}

function getPartyMemberList() {
  return Object.entries(COLLAB.members || {})
    .map(([id, m]) => ({ id, ...m }))
    .sort((a, b) => {
      if (a.role === 'host') return -1;
      if (b.role === 'host') return 1;
      return (a.joinedAt || 0) - (b.joinedAt || 0);
    });
}

function getAuthorColor(authorId) {
  if (!authorId) return 'var(--text-muted)';
  let hash = 0;
  for (let i = 0; i < authorId.length; i++) {
    hash = (hash + authorId.charCodeAt(i) * (i + 1)) % AUTHOR_COLORS.length;
  }
  return AUTHOR_COLORS[hash];
}

function authorTagHtml(todo) {
  if (!todo?.authorName) return '';
  const color = getAuthorColor(todo.authorId || todo.authorName);
  return `<span class="author-tag" style="background:${color};color:#000" title="등록: ${escapeHtml(todo.authorName)}">${escapeHtml(todo.authorName)}</span>`;
}

function formatCalendarTodoLabel(todo, maxLen = 5) {
  const title = (todo.title || '').trim();
  if (title.length <= maxLen) return title;
  return `${title.slice(0, maxLen)}…`;
}

function formatCalendarTodoTooltip(todo) {
  const time = todo.time ? `${todo.time.slice(0, 5)} ` : '';
  const author = todo.authorName ? ` · @${todo.authorName}` : '';
  return `${time}${todo.title}${author}`.trim();
}

/* ===== Todo API (MongoDB via backend) ===== */
async function apiRequest(path, options = {}) {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `서버 오류 (${res.status})`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function loadTodosFromApi() {
  try {
    state.todos = await apiRequest('/api/todos');
  } catch (err) {
    console.error(err);
    state.todos = [];
    showToast('할 일 불러오기 실패 — backend에서 npm run dev 켜져 있는지 확인하세요');
  }
}

/* ===== Persistence & Sync ===== */
function getLocalStatePayload() {
  return {
    routines: state.routines,
    routineCompletions: state.routineCompletions,
    inbox: state.inbox,
    meta: state.meta
  };
}

function saveLocal() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(getLocalStatePayload()));
}

function save() {
  saveLocal();
  syncToRoom();
}

function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      state = { ...defaultState(), ...parsed, todos: [] };
      state.routines = state.routines.map(normalizeRoutine);
      if (!state.inbox) state.inbox = [];
      if (!state.meta) state.meta = { hostedRoom: false, joinedRoom: false };
    }
  } catch {
    state = defaultState();
  }
}

function encodeStateForUrl() {
  const json = JSON.stringify(state);
  return btoa(unescape(encodeURIComponent(json)));
}

function decodeStateFromUrl(encoded) {
  try {
    const json = decodeURIComponent(escape(atob(encoded)));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function loadFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const room = params.get('room');
  if (room) return false;

  const hash = window.location.hash.slice(1);
  const encoded = params.get('data') || (hash.startsWith('data=') ? hash.slice(5) : hash);
  if (!encoded) return false;
  const imported = decodeStateFromUrl(encoded);
  if (imported) {
    state = { ...defaultState(), ...imported };
    saveLocal();
    window.history.replaceState({}, '', window.location.pathname);
    showToast('공유된 데이터를 불러왔습니다');
    return true;
  }
  return false;
}

/* ===== Real-time Collaboration ===== */
function isFirebaseReady() {
  return typeof firebase !== 'undefined' &&
    typeof firebaseConfig !== 'undefined' &&
    firebaseConfig.apiKey &&
    firebaseConfig.apiKey !== 'YOUR_API_KEY' &&
    firebaseConfig.databaseURL &&
    !firebaseConfig.databaseURL.includes('YOUR_PROJECT');
}

function initFirebase() {
  if (!isFirebaseReady()) return null;
  if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
  return firebase.database();
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function getRoomUrl(code) {
  const url = new URL(window.location.href);
  url.searchParams.set('room', code);
  url.searchParams.delete('data');
  return url.toString();
}

function updatePartyUI() {
  const badge = document.getElementById('collabBadge');
  const idle = document.getElementById('partyIdle');
  const active = document.getElementById('partyActive');
  const codeEl = document.getElementById('activeRoomCode');
  const roleBadge = document.getElementById('partyRoleBadge');

  if (COLLAB.roomId) {
    badge.hidden = false;
    const name = getPlayerName() || '파티';
    const role = getPartyRole();
    const rolePrefix = role === 'host' ? '👑' : '🤝';
    document.getElementById('collabBadgeText').textContent = `${rolePrefix} ${name} · ${COLLAB.roomId}`;
    if (idle) idle.hidden = true;
    if (active) active.hidden = false;
    if (codeEl) codeEl.textContent = COLLAB.roomId;
    if (roleBadge) {
      roleBadge.textContent = getPartyRoleLabel(role);
      roleBadge.className = `party-role-badge${role === 'host' ? ' host' : ''}`;
    }
  } else {
    badge.hidden = true;
    if (idle) idle.hidden = false;
    if (active) active.hidden = true;
  }

  renderPartyRosterSettings();
}

function renderPartyRosterSettings() {
  const el = document.getElementById('partyRosterSettings');
  if (!el) return;
  if (!isInCoopRoom()) {
    el.innerHTML = '';
    return;
  }
  el.innerHTML = getPartyMemberList().map(renderPartyMemberCardHtml).join('');
}

function renderPartyMemberCardHtml(member) {
  const isMe = member.id === COLLAB.clientId;
  const isHost = member.role === 'host' || member.id === COLLAB.hostClientId;
  const stats = member.stats || computeMemberStats(member.id);
  const badges = (stats.badgeIds || []).slice(0, 6).map(id => {
    const b = BADGE_DEFS.find(x => x.id === id);
    return b ? `<span class="party-mini-badge earned" title="${escapeHtml(b.desc)}">${b.icon}</span>` : '';
  }).join('');
  return `
    <div class="party-member-card${isHost ? ' host' : ''}${isMe ? ' is-me' : ''}">
      <div class="party-member-top">
        <span class="party-member-name">${escapeHtml(member.name || '익명')}</span>
        <span class="party-role-tag${isHost ? ' host' : ''}">${isHost ? '파티장' : '파티원'}${isMe ? ' · 나' : ''}</span>
      </div>
      <div class="party-member-stats">LV.${stats.level} ${escapeHtml(stats.title)} · ⚔ ${stats.totalQuestsDone} · ↻ ${stats.totalRoutineDone} · ★ ${stats.badgeCount}</div>
      <div class="party-member-badges">${badges || '<span class="party-mini-badge">업적 없음</span>'}</div>
    </div>`;
}

function renderPartyMembers() {
  const section = document.getElementById('partyMembersSection');
  const el = document.getElementById('partyMembersList');
  if (!section || !el) return;
  if (!isInCoopRoom()) {
    section.hidden = true;
    el.innerHTML = '';
    return;
  }
  section.hidden = false;
  el.innerHTML = getPartyMemberList().map(renderPartyMemberCardHtml).join('');
}

function openSettingsModal(section = 'profile') {
  const nameInput = document.getElementById('settingsPlayerName');
  if (nameInput) nameInput.value = getPlayerName();
  const prefs = getUserSettings();
  const timeInput = document.getElementById('settingsDefaultTime');
  const xpInput = document.getElementById('settingsXpToast');
  if (timeInput) timeInput.value = prefs.defaultTodoTime || '09:00';
  if (xpInput) xpInput.checked = prefs.xpToast !== false;
  switchSettingsPanel(section);
  updatePartyUI();
  document.getElementById('settingsModal').classList.add('open');
  document.getElementById('settingsModal').setAttribute('aria-hidden', 'false');
}

function closeSettingsModal() {
  document.getElementById('settingsModal').classList.remove('open');
  document.getElementById('settingsModal').setAttribute('aria-hidden', 'true');
}

function switchSettingsPanel(section) {
  document.querySelectorAll('.settings-tab').forEach(tab => {
    tab.classList.toggle('active', tab.dataset.settings === section);
  });
  document.querySelectorAll('.settings-panel').forEach(panel => {
    const active = panel.dataset.panel === section;
    panel.classList.toggle('active', active);
    panel.hidden = !active;
  });
}

function savePlayerNameFromSettings() {
  const input = document.getElementById('settingsPlayerName');
  const name = input?.value?.trim();
  if (!name) {
    showToast('닉네임을 입력하세요');
    input?.focus();
    return;
  }
  setPlayerName(name);
  updateOwnMemberEntry();
  save();
  updatePartyUI();
  renderPartyMembers();
  showToast('닉네임이 저장되었습니다');
}

function savePrefsFromSettings() {
  const defaultTodoTime = document.getElementById('settingsDefaultTime')?.value || '09:00';
  const xpToast = document.getElementById('settingsXpToast')?.checked !== false;
  saveUserSettings({ defaultTodoTime, xpToast });
  applyDefaultTodoTime();
  showToast('설정이 저장되었습니다');
}

function applyDefaultTodoTime() {
  const time = getUserSettings().defaultTodoTime || '09:00';
  const todoTime = document.getElementById('todoTime');
  const copyTime = document.getElementById('copyTime');
  if (todoTime && todoTime.dataset.userEdited !== 'true') todoTime.value = time;
  if (copyTime && copyTime.dataset.userEdited !== 'true') copyTime.value = time;
}

function applyRemoteState(remote, silent = false) {
  const norm = normalizeRemoteRoom(remote);
  if (!norm) return;
  COLLAB.hostClientId = norm.hostClientId;
  COLLAB.members = norm.members || {};
  COLLAB.isApplyingRemote = true;
  const todos = state.todos;
  state = {
    todos,
    routines: norm.routines,
    routineCompletions: norm.routineCompletions,
    inbox: norm.inbox,
    meta: state.meta
  };
  saveLocal();
  renderAll();
  COLLAB.isApplyingRemote = false;
  if (!silent) showToast('파티원의 변경사항이 반영되었습니다');
}

function subscribeRoom(roomId) {
  if (!COLLAB.db) return;
  if (COLLAB.listener) COLLAB.db.ref(`rooms/${COLLAB.roomId}`).off('value', COLLAB.listener);

  COLLAB.roomId = roomId;
  localStorage.setItem(ROOM_STORAGE_KEY, roomId);

  const url = new URL(window.location.href);
  url.searchParams.set('room', roomId);
  window.history.replaceState({}, '', url.toString());

  COLLAB.listener = snap => {
    if (COLLAB.isApplyingRemote) return;
    const remote = snap.val();
    if (!remote) return;
    if (remote.updatedBy === COLLAB.clientId) return;
    applyRemoteState(remote, true);
  };

  COLLAB.db.ref(`rooms/${roomId}`).on('value', COLLAB.listener);
  updatePartyUI();
}

function syncToRoom() {
  if (!COLLAB.roomId || !COLLAB.db || COLLAB.isApplyingRemote) return;
  updateOwnMemberEntry();
  COLLAB.db.ref(`rooms/${COLLAB.roomId}`).set({
    hostClientId: COLLAB.hostClientId,
    routines: state.routines,
    routineCompletions: state.routineCompletions,
    inbox: state.inbox,
    members: COLLAB.members,
    updatedAt: Date.now(),
    updatedBy: COLLAB.clientId
  });
}

async function createRoom() {
  if (!ensurePlayerName()) return;
  COLLAB.db = initFirebase();
  if (!COLLAB.db) {
    showToast('firebase-config.js 설정이 필요합니다');
    return;
  }

  const code = generateRoomCode();
  COLLAB.roomId = code;
  COLLAB.hostClientId = COLLAB.clientId;
  COLLAB.members = { [COLLAB.clientId]: buildMemberEntry('host') };
  localStorage.setItem(ROOM_STORAGE_KEY, code);
  localStorage.setItem(HOST_ROOM_KEY, code);

  await COLLAB.db.ref(`rooms/${code}`).set({
    hostClientId: COLLAB.clientId,
    routines: state.routines,
    routineCompletions: state.routineCompletions,
    inbox: state.inbox,
    members: COLLAB.members,
    updatedAt: Date.now(),
    updatedBy: COLLAB.clientId
  });

  subscribeRoom(code);
  state.meta.hostedRoom = true;
  state.meta.joinedRoom = false;
  saveLocal();
  openSettingsModal('party');
  showToast(`파티 ${code} 생성! 당신이 파티장입니다`);
}

async function joinRoom(code, options = {}) {
  code = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    showToast('올바른 6자리 방 코드를 입력하세요');
    return;
  }
  if (!ensurePlayerName()) return;

  COLLAB.db = initFirebase();
  if (!COLLAB.db) {
    showToast('firebase-config.js 설정이 필요합니다');
    return;
  }

  const snap = await COLLAB.db.ref(`rooms/${code}`).once('value');
  if (!snap.exists()) {
    showToast('존재하지 않는 방입니다');
    return;
  }

  const remote = snap.val();
  const isHostRejoin =
    remote.hostClientId === COLLAB.clientId ||
    localStorage.getItem(HOST_ROOM_KEY) === code;

  applyRemoteState(remote, true);

  if (!COLLAB.hostClientId && isHostRejoin) {
    COLLAB.hostClientId = COLLAB.clientId;
  }

  const role = COLLAB.hostClientId === COLLAB.clientId ? 'host' : 'member';
  COLLAB.members[COLLAB.clientId] = buildMemberEntry(role);

  if (role === 'host') {
    state.meta.hostedRoom = true;
    state.meta.joinedRoom = false;
    localStorage.setItem(HOST_ROOM_KEY, code);
  } else {
    state.meta.joinedRoom = true;
    state.meta.hostedRoom = false;
  }

  saveLocal();
  subscribeRoom(code);
  syncToRoom();
  updatePartyUI();
  if (!options.silent) {
    closeSettingsModal();
    showToast(role === 'host'
      ? `파티 ${code}에 파티장으로 접속했습니다`
      : `파티 ${code}에 파티원으로 참여했습니다`);
  }
}

function disconnectParty() {
  if (COLLAB.listener && COLLAB.db && COLLAB.roomId) {
    COLLAB.db.ref(`rooms/${COLLAB.roomId}`).off('value', COLLAB.listener);
  }
  COLLAB.roomId = null;
  COLLAB.hostClientId = null;
  COLLAB.members = {};
  COLLAB.listener = null;
  localStorage.removeItem(ROOM_STORAGE_KEY);
  localStorage.removeItem(HOST_ROOM_KEY);

  const url = new URL(window.location.href);
  url.searchParams.delete('room');
  window.history.replaceState({}, '', url.toString());
}

function leaveRoom() {
  disconnectParty();
  state.meta.hostedRoom = false;
  state.meta.joinedRoom = false;
  saveLocal();
  updatePartyUI();
  renderPartyMembers();
  closeSettingsModal();
  showToast('파티를 나갔습니다');
}

function resetAllData() {
  const ok = confirm(
    '루틴·메모·파티 연결을 이 기기에서 초기화합니다.\n\n캘린더 할 일(MongoDB)은 Compass에서 직접 지울 수 있어요.\n닉네임과 앱 설정은 유지됩니다. 계속할까요?'
  );
  if (!ok) return;

  disconnectParty();
  state.routines = [];
  state.routineCompletions = [];
  state.inbox = [];
  state.meta = { hostedRoom: false, joinedRoom: false };
  selectedDate = null;
  currentMonth = new Date();
  localStorage.removeItem(STORAGE_KEY);
  saveLocal();
  closeDetail();
  updatePartyUI();
  renderAll();
  showToast('로컬 데이터가 초기화되었습니다');
}

function copyRoomLink() {
  if (!COLLAB.roomId) return;
  const url = getRoomUrl(COLLAB.roomId);
  navigator.clipboard.writeText(url).then(() => {
    showToast('초대 링크가 복사되었습니다');
  }).catch(() => prompt('아래 링크를 복사하세요:', url));
}

async function autoJoinFromUrl() {
  if (!isFirebaseReady()) return;
  const params = new URLSearchParams(window.location.search);
  const room = params.get('room') || localStorage.getItem(ROOM_STORAGE_KEY);
  if (!room) return;
  if (COLLAB.roomId === room) return;
  await joinRoom(room, { silent: true });
}

/* ===== Data Queries ===== */
function getTodosForDate(key) {
  return state.todos
    .filter(t => t.date === key)
    .sort((a, b) => (a.time || '').localeCompare(b.time || ''));
}

function getRoutinesForDate(key) {
  return state.routines.filter(r => canCheckRoutineOnDate(normalizeRoutine(r), key));
}

function normalizeRoutine(r) {
  if (!r) return r;
  return {
    id: r.id,
    title: r.title,
    color: r.color || ROUTINE_COLORS[0],
    frequency: r.frequency || 'daily',
    targetCount: r.targetCount || 1,
    days: r.days || [0, 1, 2, 3, 4, 5, 6]
  };
}

function countCompletionsInRange(routineId, startKey, endKey) {
  return state.routineCompletions.filter(c => {
    if (c.routineId !== routineId || !c.completed) return false;
    return c.date >= startKey && c.date <= endKey;
  }).length;
}

function canCheckRoutineOnDate(r, key) {
  const d = parseDateKey(key);
  const dow = d.getDay();

  if (r.frequency === 'daily') return r.days.includes(dow);

  if (r.frequency === 'weekly') {
    const week = getWeekRange(d);
    const done = countCompletionsInRange(r.id, toDateKey(week[0]), toDateKey(week[6]));
    return done < r.targetCount || isRoutineDone(r.id, key);
  }

  if (r.frequency === 'monthly') {
    const start = toDateKey(new Date(d.getFullYear(), d.getMonth(), 1));
    const end = toDateKey(new Date(d.getFullYear(), d.getMonth() + 1, 0));
    const done = countCompletionsInRange(r.id, start, end);
    return done < r.targetCount || isRoutineDone(r.id, key);
  }

  return false;
}

function getFrequencyLabel(r) {
  const nr = normalizeRoutine(r);
  if (nr.frequency === 'daily') {
    const dayNames = ['일', '월', '화', '수', '목', '금', '토'];
    const selected = nr.days.map(d => dayNames[d]).join('·');
    return nr.days.length === 7 ? '매일' : `매일 (${selected})`;
  }
  if (nr.frequency === 'weekly') return `주 ${nr.targetCount}회`;
  return `월 ${nr.targetCount}회`;
}

function getRoutineProgress(r, period, refDate = new Date()) {
  const nr = normalizeRoutine(r);

  if (period === 'week') {
    const days = getWeekRange(refDate);
    const wStart = toDateKey(days[0]);
    const wEnd = toDateKey(days[6]);

    if (nr.frequency === 'daily') {
      let expected = 0;
      let done = 0;
      days.forEach(d => {
        if (nr.days.includes(d.getDay())) {
          expected++;
          if (isRoutineDone(nr.id, toDateKey(d))) done++;
        }
      });
      return { done, expected };
    }
    if (nr.frequency === 'weekly') {
      const done = countCompletionsInRange(nr.id, wStart, wEnd);
      return { done: Math.min(done, nr.targetCount), expected: nr.targetCount };
    }
    const done = countCompletionsInRange(nr.id, wStart, wEnd);
    return { done, expected: nr.targetCount };
  }

  if (period === 'month') {
    const days = getMonthRange(refDate);
    const mStart = toDateKey(days[0]);
    const mEnd = toDateKey(days[days.length - 1]);

    if (nr.frequency === 'daily') {
      let expected = 0;
      let done = 0;
      days.forEach(d => {
        if (nr.days.includes(d.getDay())) {
          expected++;
          if (isRoutineDone(nr.id, toDateKey(d))) done++;
        }
      });
      return { done, expected };
    }
    if (nr.frequency === 'monthly') {
      const done = countCompletionsInRange(nr.id, mStart, mEnd);
      return { done: Math.min(done, nr.targetCount), expected: nr.targetCount };
    }
    const done = countCompletionsInRange(nr.id, mStart, mEnd);
    const weekCount = Math.ceil(days.length / 7);
    return { done, expected: nr.targetCount * weekCount };
  }

  /* year */
  const yStart = toDateKey(new Date(refDate.getFullYear(), 0, 1));
  const yEnd = toDateKey(new Date(refDate.getFullYear(), 11, 31));
  const yearDays = [];
  for (let m = 0; m < 12; m++) {
    getMonthRange(new Date(refDate.getFullYear(), m, 15)).forEach(d => yearDays.push(d));
  }

  if (nr.frequency === 'daily') {
    let expected = 0;
    let done = 0;
    yearDays.forEach(d => {
      if (nr.days.includes(d.getDay())) {
        expected++;
        if (isRoutineDone(nr.id, toDateKey(d))) done++;
      }
    });
    return { done, expected };
  }
  if (nr.frequency === 'monthly') {
    let expected = 0;
    let done = 0;
    for (let m = 0; m < 12; m++) {
      const ms = toDateKey(new Date(refDate.getFullYear(), m, 1));
      const me = toDateKey(new Date(refDate.getFullYear(), m + 1, 0));
      expected += nr.targetCount;
      done += Math.min(countCompletionsInRange(nr.id, ms, me), nr.targetCount);
    }
    return { done, expected };
  }
  const done = countCompletionsInRange(nr.id, yStart, yEnd);
  return { done, expected: nr.targetCount * 52 };
}

function isRoutineDone(routineId, key) {
  return state.routineCompletions.some(
    c => c.routineId === routineId && c.date === key && c.completed
  );
}

function getRoutineStats(key) {
  const when = dateKeyCompare(key);
  if (when > 0) return null;

  const d = parseDateKey(key);
  const dow = d.getDay();
  let expected = 0;
  let done = 0;

  state.routines.forEach(r => {
    const nr = normalizeRoutine(r);

    if (nr.frequency === 'daily') {
      if (!nr.days.includes(dow)) return;
      expected += 1;
      if (isRoutineDone(nr.id, key)) done += 1;
      return;
    }

    if (nr.frequency === 'weekly') {
      const week = getWeekRange(d);
      const weekDone = countCompletionsInRange(nr.id, toDateKey(week[0]), toDateKey(week[6]));
      if (when === 0 || (when < 0 && isSameDay(d, week[6]))) {
        expected += nr.targetCount;
        done += Math.min(weekDone, nr.targetCount);
      }
      return;
    }

    if (nr.frequency === 'monthly') {
      const monthEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0);
      const monthDone = countCompletionsInRange(
        nr.id,
        toDateKey(new Date(d.getFullYear(), d.getMonth(), 1)),
        toDateKey(monthEnd)
      );
      if (when === 0 || (when < 0 && isSameDay(d, monthEnd))) {
        expected += nr.targetCount;
        done += Math.min(monthDone, nr.targetCount);
      }
    }
  });

  if (expected === 0) return null;
  return { total: expected, done, pct: Math.round((done / expected) * 100) };
}

function getRoutineSpriteType(key) {
  const stats = getRoutineStats(key);
  if (!stats) return null;

  const when = dateKeyCompare(key);
  if (when > 0) return null;

  if (when < 0) {
    if (stats.done === 0) return 'fail';
    if (stats.pct === 100) return 'complete';
    return 'partial';
  }

  if (stats.pct === 100) return 'complete';
  if (stats.done > 0) return 'battle';
  return null;
}

function getEventsForDate(key) {
  return {
    todos: getTodosForDate(key),
    routines: getRoutinesForDate(key)
  };
}

function renderDayCellEvents(eventsEl, key) {
  const todos = getTodosForDate(key);
  const maxShow = 3;

  todos.slice(0, maxShow).forEach(t => {
    const dot = document.createElement('div');
    dot.className = `event-dot todo${t.completed ? ' done' : ''}`;
    dot.textContent = formatCalendarTodoLabel(t);
    dot.title = formatCalendarTodoTooltip(t);
    if (t.authorName) dot.style.borderLeft = `2px solid ${getAuthorColor(t.authorId || t.authorName)}`;
    eventsEl.appendChild(dot);
  });

  if (todos.length > maxShow) {
    const more = document.createElement('div');
    more.className = 'event-more';
    more.textContent = `+${todos.length - maxShow}`;
    eventsEl.appendChild(more);
  }
}

/* ===== Mutations ===== */
async function addTodo(title, date, time) {
  try {
    const todo = await apiRequest('/api/todos', {
      method: 'POST',
      body: JSON.stringify({
        title: title.trim(),
        date,
        time: time || '09:00'
      })
    });
    state.todos.push(todo);
    renderAll();
  } catch (err) {
    showToast(err.message || '할 일 저장 실패');
  }
}

async function toggleTodo(id) {
  const t = state.todos.find(x => x.id === id);
  if (!t) return;
  const wasDone = t.completed;
  const completed = !t.completed;
  try {
    const updated = await apiRequest(`/api/todos/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ completed })
    });
    Object.assign(t, updated);
    renderAll();
    if (!wasDone && completed) showXpToast('+10 XP! 퀘스트 클리어!');
  } catch (err) {
    showToast(err.message || '수정 실패');
  }
}

async function deleteTodo(id) {
  try {
    await apiRequest(`/api/todos/${id}`, { method: 'DELETE' });
    state.todos = state.todos.filter(x => x.id !== id);
    state.inbox.forEach(item => {
      if (item.linkedTodoId === id) item.linkedTodoId = null;
    });
    saveLocal();
    renderAll();
  } catch (err) {
    showToast(err.message || '삭제 실패');
  }
}

function addRoutine(data) {
  state.routines.push({
    id: uid(),
    title: data.title.trim(),
    color: data.color,
    frequency: data.frequency,
    targetCount: data.targetCount,
    days: data.days
  });
  save();
  renderAll();
}

function updateRoutine(id, data) {
  const r = state.routines.find(x => x.id === id);
  if (!r) return;
  r.title = data.title.trim();
  r.color = data.color;
  r.frequency = data.frequency;
  r.targetCount = data.targetCount;
  r.days = data.days;
  save();
  renderAll();
}

function deleteRoutine(id) {
  state.routines = state.routines.filter(x => x.id !== id);
  state.routineCompletions = state.routineCompletions.filter(x => x.routineId !== id);
  save();
  renderAll();
}

function toggleRoutine(routineId, date) {
  const raw = state.routines.find(x => x.id === routineId);
  if (!raw) return;
  const r = normalizeRoutine(raw);
  const alreadyDone = isRoutineDone(routineId, date);

  if (!alreadyDone && (r.frequency === 'weekly' || r.frequency === 'monthly')) {
    const d = parseDateKey(date);
    let doneCount;
    if (r.frequency === 'weekly') {
      const week = getWeekRange(d);
      doneCount = countCompletionsInRange(routineId, toDateKey(week[0]), toDateKey(week[6]));
    } else {
      const start = toDateKey(new Date(d.getFullYear(), d.getMonth(), 1));
      const end = toDateKey(new Date(d.getFullYear(), d.getMonth() + 1, 0));
      doneCount = countCompletionsInRange(routineId, start, end);
    }
    if (doneCount >= r.targetCount) {
      showToast('이번 기간 목표 횟수를 모두 채웠습니다');
      return;
    }
  }

  const idx = state.routineCompletions.findIndex(
    c => c.routineId === routineId && c.date === date
  );
  if (idx >= 0) {
    const wasDone = state.routineCompletions[idx].completed;
    state.routineCompletions[idx].completed = !state.routineCompletions[idx].completed;
    if (isInCoopRoom()) {
      if (state.routineCompletions[idx].completed) {
        Object.assign(state.routineCompletions[idx], getCompletionMeta());
      } else {
        delete state.routineCompletions[idx].completedBy;
        delete state.routineCompletions[idx].completedByName;
      }
    }
    save();
    renderAll();
    if (!wasDone && state.routineCompletions[idx].completed) showXpToast('+5 XP! 루틴 클리어!');
  } else {
    state.routineCompletions.push({
      routineId,
      date,
      completed: true,
      ...getCompletionMeta()
    });
    save();
    renderAll();
    showXpToast('+5 XP! 루틴 클리어!');
  }
}

/* ===== Render: Calendar ===== */
function renderCalendar() {
  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  document.getElementById('monthLabel').textContent = formatMonthLabel(currentMonth);

  const firstDay = new Date(year, month, 1);
  const startOffset = firstDay.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrev = new Date(year, month, 0).getDate();

  const grid = document.getElementById('daysGrid');
  grid.innerHTML = '';

  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  for (let i = 0; i < totalCells; i++) {
    let date, otherMonth = false;
    if (i < startOffset) {
      date = new Date(year, month - 1, daysInPrev - startOffset + i + 1);
      otherMonth = true;
    } else if (i >= startOffset + daysInMonth) {
      date = new Date(year, month + 1, i - startOffset - daysInMonth + 1);
      otherMonth = true;
    } else {
      date = new Date(year, month, i - startOffset + 1);
    }

    const key = toDateKey(date);
    const cell = document.createElement('div');
    cell.className = 'day-cell';
    if (otherMonth) cell.classList.add('other-month');
    if (isSameDay(date, today)) cell.classList.add('today');
    if (selectedDate === key) cell.classList.add('selected');

    const top = document.createElement('div');
    top.className = 'day-top';

    const num = document.createElement('span');
    num.className = 'day-num';
    num.textContent = date.getDate();
    top.appendChild(num);

    const spriteType = getRoutineSpriteType(key);
    if (spriteType) {
      const spriteEl = document.createElement('span');
      spriteEl.className = 'routine-emoji';
      spriteEl.innerHTML = spriteHtml(spriteType);
      top.appendChild(spriteEl);
    }
    cell.appendChild(top);

    const events = document.createElement('div');
    events.className = 'day-events';
    renderDayCellEvents(events, key);
    cell.appendChild(events);

    cell.addEventListener('click', () => openDetail(key));
    grid.appendChild(cell);
  }
}

/* ===== Render: Detail Panel ===== */
function openDetail(key) {
  selectedDate = key;
  document.getElementById('detailDateLabel').textContent = formatDateLabel(key);
  renderDetailLists(key);
  document.getElementById('detailPanel').classList.add('open');
  document.getElementById('detailPanel').setAttribute('aria-hidden', 'false');
  renderCalendar();
}

function closeDetail() {
  selectedDate = null;
  document.getElementById('detailPanel').classList.remove('open');
  document.getElementById('detailPanel').setAttribute('aria-hidden', 'true');
  renderCalendar();
}

function renderDetailLists(key) {
  const todoList = document.getElementById('todoList');
  const routineList = document.getElementById('routineList');
  todoList.innerHTML = '';
  routineList.innerHTML = '';

  getTodosForDate(key).forEach(t => {
    const li = document.createElement('li');
    li.className = 'list-item';
    li.innerHTML = `
      <div class="checkbox${t.completed ? ' checked' : ''}" data-id="${t.id}" data-type="todo"></div>
      <div class="list-item-main">
        <span class="list-item-text${t.completed ? ' done' : ''}">${escapeHtml(t.title)}</span>
        ${authorTagHtml(t)}
      </div>
      <span class="list-item-time">${t.time ? t.time.slice(0, 5) : ''}</span>
      <button type="button" class="delete-btn" data-id="${t.id}" data-type="todo" aria-label="삭제">✕</button>
    `;
    todoList.appendChild(li);
  });

  const routines = getRoutinesForDate(key);
  if (routines.length === 0) {
    routineList.innerHTML = '<li class="week-empty">이 날짜에 등록된 루틴이 없습니다</li>';
  } else {
    routines.forEach(r => {
      const nr = normalizeRoutine(r);
      const done = isRoutineDone(r.id, key);
      const li = document.createElement('li');
      li.className = 'list-item';
      li.innerHTML = `
        <div class="checkbox${done ? ' checked' : ''}" data-id="${r.id}" data-type="routine"></div>
        <div>
          <span class="list-item-text${done ? ' done' : ''}" style="border-left: 3px solid ${nr.color}; padding-left: 8px">${escapeHtml(nr.title)}</span>
          <span class="routine-meta">${getFrequencyLabel(nr)}</span>
        </div>
      `;
      routineList.appendChild(li);
    });
  }
}

function escapeHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

/* ===== Inbox ===== */
function getInboxLinkedTodo(item) {
  if (!item?.linkedTodoId) return null;
  return state.todos.find(t => t.id === item.linkedTodoId) || null;
}

function sanitizeInboxLinks() {
  let changed = false;
  state.inbox.forEach(item => {
    if (item.linkedTodoId && !state.todos.some(t => t.id === item.linkedTodoId)) {
      item.linkedTodoId = null;
      changed = true;
    }
  });
  if (changed) saveLocal();
}

function formatScheduleBadge(todo) {
  const d = parseDateKey(todo.date);
  const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
  return `${d.getMonth() + 1}월 ${d.getDate()}일(${weekdays[d.getDay()]}) ${todo.time.slice(0, 5)}`;
}

function getSortedInboxGroups() {
  sanitizeInboxLinks();
  const unassigned = [];
  const assigned = [];

  state.inbox.forEach(item => {
    const linked = getInboxLinkedTodo(item);
    if (linked) assigned.push({ item, linked });
    else unassigned.push({ item, linked: null });
  });

  assigned.sort((a, b) => {
    const keyA = `${a.linked.date} ${a.linked.time || ''}`;
    const keyB = `${b.linked.date} ${b.linked.time || ''}`;
    return keyA.localeCompare(keyB);
  });

  return { unassigned, assigned };
}

function renderInboxItemHtml({ item, linked }) {
  const isAssigned = !!linked;
  return `
    <li class="inbox-item${isAssigned ? ' assigned' : ''}">
      <div class="inbox-item-main">
        <span class="inbox-item-text">${escapeHtml(item.title)}</span>
        ${isAssigned ? `<span class="inbox-schedule">▣ ${formatScheduleBadge(linked)}</span>` : ''}
      </div>
      <div class="inbox-item-actions">
        ${isAssigned
          ? `<button type="button" class="btn-copy btn-edit" data-id="${item.id}" data-action="edit">⏱ 시간 수정</button>`
          : `<button type="button" class="btn-copy" data-id="${item.id}" data-action="copy">▶ 일정 복사</button>`
        }
        <button type="button" class="delete-btn" data-id="${item.id}" data-type="inbox" aria-label="삭제">✕</button>
      </div>
    </li>`;
}

function addInboxItem(title) {
  state.inbox.push({ id: uid(), title: title.trim(), linkedTodoId: null });
  save();
  renderInbox();
}

function deleteInboxItem(id) {
  state.inbox = state.inbox.filter(x => x.id !== id);
  save();
  renderInbox();
}

function openCopyModal(inboxId, mode = 'assign') {
  const item = state.inbox.find(x => x.id === inboxId);
  if (!item) return;

  copyTargetId = inboxId;
  copyModalMode = mode;
  const linked = getInboxLinkedTodo(item);

  document.getElementById('copyPreview').textContent = `"${item.title}"`;
  document.getElementById('copyDate').value = linked ? linked.date : toDateKey(new Date());
  document.getElementById('copyTime').value = linked ? linked.time : '09:00';
  document.getElementById('copyModalTitle').textContent =
    mode === 'edit' ? '▶ EDIT SCHEDULE' : '▶ COPY TO SCHEDULE';
  document.getElementById('confirmCopy').textContent =
    mode === 'edit' ? '시간 수정!' : '일정에 추가!';

  document.getElementById('copyModal').classList.add('open');
  document.getElementById('copyModal').setAttribute('aria-hidden', 'false');
}

function closeCopyModal() {
  copyTargetId = null;
  copyModalMode = 'assign';
  document.getElementById('copyModal').classList.remove('open');
  document.getElementById('copyModal').setAttribute('aria-hidden', 'true');
}

async function copyInboxToSchedule() {
  if (!copyTargetId) return;
  const item = state.inbox.find(x => x.id === copyTargetId);
  if (!item) return;

  const date = document.getElementById('copyDate').value;
  const time = document.getElementById('copyTime').value;
  if (!date) {
    showToast('날짜를 선택하세요');
    return;
  }

  const existing = getInboxLinkedTodo(item);

  try {
    if (existing) {
      const updated = await apiRequest(`/api/todos/${existing.id}`, {
        method: 'PUT',
        body: JSON.stringify({ date, time: time || '09:00' })
      });
      Object.assign(existing, updated);
      renderAll();
      closeCopyModal();
      showToast(`${formatScheduleBadge(existing)} 으로 수정됐어요!`);
      return;
    }

    const todo = await apiRequest('/api/todos', {
      method: 'POST',
      body: JSON.stringify({
        title: item.title,
        date,
        time: time || '09:00'
      })
    });
    state.todos.push(todo);
    item.linkedTodoId = todo.id;
    saveLocal();
    renderAll();
    closeCopyModal();
    showToast(`${formatDateLabel(date)} 일정에 추가됐어요!`);
  } catch (err) {
    showToast(err.message || '일정 저장 실패');
  }
}

function renderInbox() {
  const list = document.getElementById('inboxList');
  if (!list) return;

  if (!state.inbox.length) {
    list.innerHTML = '<li class="stats-empty">메모가 비어있어요. 할 일을 자유롭게 적어보세요!</li>';
    return;
  }

  const { unassigned, assigned } = getSortedInboxGroups();
  let html = '';

  if (unassigned.length) {
    html += '<li class="inbox-section-label">— 미배정 —</li>';
    html += unassigned.map(renderInboxItemHtml).join('');
  }

  if (assigned.length) {
    html += '<li class="inbox-section-label assigned-label">— 일정 배정됨 —</li>';
    html += assigned.map(renderInboxItemHtml).join('');
  }

  if (!unassigned.length && !assigned.length) {
    html = '<li class="stats-empty">메모가 비어있어요. 할 일을 자유롭게 적어보세요!</li>';
  }

  list.innerHTML = html;
}

/* ===== Render: Weekly View ===== */
function renderWeekly() {
  const days = getWeekRange(new Date());
  const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  document.getElementById('weeklyRange').textContent =
    `${formatShortDate(toDateKey(days[0]))} ~ ${formatShortDate(toDateKey(days[6]))}`;

  const container = document.getElementById('weeklyContent');
  container.innerHTML = '';

  days.forEach(d => {
    const key = toDateKey(d);
    const { todos } = getEventsForDate(key);
    const spriteType = getRoutineSpriteType(key);
    const isToday = isSameDay(d, today);

    const card = document.createElement('div');
    card.className = 'week-day-card';
    card.innerHTML = `
      <div class="week-day-header">
        <span class="day-name${isToday ? ' today' : ''}">
          ${weekdays[d.getDay()]} ${d.getMonth() + 1}/${d.getDate()}
          ${spriteType ? `<span class="week-routine-emoji">${spriteHtml(spriteType)}</span>` : ''}
        </span>
        <span class="count">${todos.length}건</span>
      </div>
      <div class="week-day-body"></div>
    `;
    const body = card.querySelector('.week-day-body');

    if (todos.length === 0) {
      body.innerHTML = '<p class="week-empty">할 일 없음</p>';
    } else {
      todos.forEach(t => {
        const div = document.createElement('div');
        div.className = `week-item${t.completed ? ' done' : ''}`;
        div.innerHTML = `<span class="dot" style="background: ${t.authorName ? getAuthorColor(t.authorId || t.authorName) : 'var(--accent-blue)'}"></span>${t.time ? t.time.slice(0,5) + ' ' : ''}${escapeHtml(t.title)} ${authorTagHtml(t)}`;
        body.appendChild(div);
      });
    }

    card.addEventListener('click', () => openDetail(key));
    container.appendChild(card);
  });
}

/* ===== RPG / Achievement ===== */
const PLAYER_TITLES = ['견습 모험가', '숙련 모험가', '루틴 기사', '퀘스트 영웅', '전설의 챔피언'];

function getYearRange(ref = new Date()) {
  const days = [];
  for (let m = 0; m < 12; m++) {
    getMonthRange(new Date(ref.getFullYear(), m, 15)).forEach(d => days.push(d));
  }
  return days;
}

function getPeriodRange(period, ref = new Date()) {
  if (period === 'week') return getWeekRange(ref).map(toDateKey);
  if (period === 'month') return getMonthRange(ref).map(toDateKey);
  return getYearRange(ref).map(toDateKey);
}

function getQuestStats(period, ref = new Date()) {
  const keys = getPeriodRange(period, ref);
  const start = keys[0];
  const end = keys[keys.length - 1];
  const inPeriod = state.todos.filter(t => t.date >= start && t.date <= end);
  return {
    total: inPeriod.length,
    cleared: inPeriod.filter(t => t.completed).length,
    pending: inPeriod.filter(t => !t.completed).length
  };
}

function isPeriodRoutinePerfect(period, ref) {
  if (!state.routines.length) return false;
  return state.routines.every(r => {
    const { done, expected } = getRoutineProgress(r, period, ref);
    return expected === 0 || done >= expected;
  });
}

function hasHistoricalPerfect(period, lookback) {
  const today = new Date();
  for (let i = 0; i < lookback; i++) {
    const ref = new Date(today);
    if (period === 'week') ref.setDate(ref.getDate() - i * 7);
    else if (period === 'month') ref.setMonth(ref.getMonth() - i);
    else ref.setFullYear(ref.getFullYear() - i);
    if (isPeriodRoutinePerfect(period, ref)) return true;
  }
  return false;
}

function getPlayerProfile(clientId = null) {
  const memberId = clientId || (isInCoopRoom() ? COLLAB.clientId : null);
  if (memberId && isInCoopRoom()) {
    const cached = COLLAB.members[memberId]?.stats;
    const stats = cached || computeMemberStats(memberId);
    return {
      xp: stats.xp,
      level: stats.level,
      xpInLevel: stats.xpInLevel,
      title: stats.title,
      totalQuestsDone: stats.totalQuestsDone,
      totalRoutineDone: stats.totalRoutineDone
    };
  }
  const totalQuestsDone = state.todos.filter(t => t.completed).length;
  const totalRoutineDone = state.routineCompletions.filter(c => c.completed).length;
  const xp = totalQuestsDone * 10 + totalRoutineDone * 5;
  const level = Math.min(Math.floor(xp / 100) + 1, 99);
  const xpInLevel = xp % 100;
  const title = PLAYER_TITLES[Math.min(level - 1, PLAYER_TITLES.length - 1)];
  return { xp, level, xpInLevel, title, totalQuestsDone, totalRoutineDone };
}

function getPersonalBadgeContext(clientId) {
  const totalQuestsDone = state.todos.filter(t => t.completed && t.completedBy === clientId).length;
  const isHostMember = clientId === COLLAB.hostClientId;
  return {
    totalQuestsDone,
    totalQuestsAll: state.todos.filter(t => t.authorId === clientId).length,
    routineCount: state.routines.length,
    inboxCount: state.inbox.length,
    hasCooped: isInCoopRoom() && !isHostMember,
    hasHosted: isHostMember,
    perfectWeek: hasHistoricalPerfect('week', 52),
    perfectMonth: hasHistoricalPerfect('month', 12),
    perfectYear: isPeriodRoutinePerfect('year', new Date())
  };
}

function getBadgeContext() {
  if (isInCoopRoom()) {
    return getPersonalBadgeContext(COLLAB.clientId);
  }
  const profile = getPlayerProfile();
  return {
    totalQuestsDone: profile.totalQuestsDone,
    totalQuestsAll: state.todos.length,
    routineCount: state.routines.length,
    inboxCount: state.inbox.length,
    hasCooped: state.meta.joinedRoom || !!localStorage.getItem(ROOM_STORAGE_KEY),
    hasHosted: state.meta.hostedRoom,
    perfectWeek: hasHistoricalPerfect('week', 52),
    perfectMonth: hasHistoricalPerfect('month', 12),
    perfectYear: isPeriodRoutinePerfect('year', new Date())
  };
}

const BADGE_DEFS = [
  { id: 'quest_1', icon: '⚔', name: '첫 퀘스트', desc: '할 일 1개 클리어', test: c => c.totalQuestsDone >= 1 },
  { id: 'quest_10', icon: '🗡', name: '모험가', desc: '할 일 10개 클리어', test: c => c.totalQuestsDone >= 10 },
  { id: 'quest_50', icon: '🏹', name: '숙련가', desc: '할 일 50개 클리어', test: c => c.totalQuestsDone >= 50 },
  { id: 'quest_100', icon: '👑', name: '전설', desc: '할 일 100개 클리어', test: c => c.totalQuestsDone >= 100 },
  { id: 'routine_week', icon: '🛡', name: '주간 수호자', desc: '1주 루틴 올클리어', test: c => c.perfectWeek },
  { id: 'routine_month', icon: '🏰', name: '월간 기사', desc: '1달 루틴 올클리어', test: c => c.perfectMonth },
  { id: 'routine_year', icon: '🐉', name: '연간 챔피언', desc: '1년 루틴 올클리어', test: c => c.perfectYear },
  { id: 'routine_3', icon: '↻', name: '루틴 설계사', desc: '루틴 3개 등록', test: c => c.routineCount >= 3 },
  { id: 'inbox_5', icon: '📜', name: '메모 수집가', desc: '메모 5개 이상', test: c => c.inboxCount >= 5 },
  { id: 'coop_join', icon: '🤝', name: '파티원', desc: '협업 방 참여', test: c => c.hasCooped },
  { id: 'coop_host', icon: '⚑', name: '길드 마스터', desc: '협업 방 개설', test: c => c.hasHosted }
];

function initCalendarLegend() {
  const el = document.getElementById('calendarLegend');
  if (!el) return;
  el.innerHTML = ['fail', 'partial', 'complete', 'battle'].map(type => `
    <span class="legend-item">${spriteHtml(type)} ${SPRITE_LABELS[type].split('—')[0].trim()}</span>
  `).join('');
}

function renderPlayerHud() {
  const el = document.getElementById('playerHud');
  if (!el) return;
  const p = getPlayerProfile();
  el.innerHTML = `
    <span class="hud-lv">LV.${p.level}</span>
    <div class="hud-xp"><div class="hud-xp-fill" style="width:${p.xpInLevel}%"></div></div>
  `;
}

function renderPlayerCard() {
  const el = document.getElementById('playerCard');
  if (!el) return;
  const p = getPlayerProfile();
  const nameLine = getPlayerName() ? `<div class="player-nickname">${escapeHtml(getPlayerName())}${isInCoopRoom() ? ` · ${getPartyRoleLabel(getPartyRole())}` : ''}</div>` : '';
  el.innerHTML = `
    <div class="player-card-top">
      <div class="player-avatar">🧙</div>
      <div class="player-info">
        ${nameLine}
        <div class="player-title">${p.title}</div>
        <div class="player-level">LEVEL ${p.level}</div>
      </div>
      <div class="player-xp-text">${p.xpInLevel} / 100 XP</div>
    </div>
    <div class="player-xp-bar"><div class="player-xp-fill" style="width:${p.xpInLevel}%"></div></div>
    <div class="player-stats-row">
      <span>⚔ 퀘스트 ${p.totalQuestsDone}</span>
      <span>↻ 루틴 ${p.totalRoutineDone}</span>
      <span>★ XP ${p.xp}</span>
    </div>
  `;
}

function renderQuestStats() {
  const el = document.getElementById('questStats');
  if (!el) return;
  const ref = new Date();
  const periodLabel = { week: '이번 주', month: '이번 달', year: '올해' }[statsPeriod];
  const q = getQuestStats(statsPeriod, ref);
  const pct = q.total > 0 ? Math.round((q.cleared / q.total) * 100) : 0;
  el.innerHTML = `
    <div class="quest-summary pixel-box-sm">
      <div class="quest-summary-main">
        <span class="quest-big">${q.cleared}</span>
        <span class="quest-label">${periodLabel} 클리어</span>
      </div>
      <div class="quest-summary-sub">
        <span>전체 ${q.total}건</span>
        <span>·</span>
        <span>진행 중 ${q.pending}건</span>
        <span>·</span>
        <span>${pct}%</span>
      </div>
      <div class="stat-bar-bg" style="margin-top:10px">
        <div class="stat-bar-fill" style="width:${pct}%; background:var(--pixel-yellow)"></div>
      </div>
    </div>
  `;
}

function renderBadges() {
  const el = document.getElementById('badgeGrid');
  if (!el) return;
  const ctx = getBadgeContext();
  const earned = BADGE_DEFS.filter(b => b.test(ctx)).length;
  el.innerHTML = `
    <p class="badge-count">${earned} / ${BADGE_DEFS.length} 획득</p>
    ${BADGE_DEFS.map(b => {
      const ok = b.test(ctx);
      return `
        <div class="badge-card${ok ? ' earned' : ' locked'}">
          <div class="badge-icon">${b.icon}</div>
          <div class="badge-name">${b.name}</div>
          <div class="badge-desc">${b.desc}</div>
          ${ok ? '<span class="badge-stamp">GET!</span>' : '<span class="badge-lock">🔒</span>'}
        </div>`;
    }).join('')}
  `;
}

/* ===== Render: Stats ===== */
function renderStats() {
  renderPlayerHud();
  renderPlayerCard();
  renderQuestStats();
  renderPartyMembers();
  renderBadges();

  const container = document.getElementById('statsContent');
  const periodLabel = { week: '이번 주', month: '이번 달', year: '올해' }[statsPeriod];
  const ref = new Date();

  if (state.routines.length === 0) {
    container.innerHTML = '<div class="stats-empty">루틴이 없습니다. 루틴 설정 탭에서 RAID를 등록하세요!</div>';
    return;
  }

  container.innerHTML = state.routines.map(r => {
    const nr = normalizeRoutine(r);
    const { done, expected } = getRoutineProgress(nr, statsPeriod, ref);
    const pct = expected > 0 ? Math.round((done / expected) * 100) : 0;
    const sprite = pct === 100 ? 'complete' : pct > 0 ? (pct >= 50 ? 'partial' : 'battle') : 'fail';
    return `
      <div class="stat-card">
        <div class="stat-card-header">
          <span class="name" style="border-left: 3px solid ${nr.color}; padding-left: 8px">
            ${spriteHtml(sprite)} ${escapeHtml(nr.title)}
          </span>
          <span class="pct" style="color: ${nr.color}">${pct}%</span>
        </div>
        <div class="stat-bar-bg">
          <div class="stat-bar-fill" style="width: ${pct}%; background: ${nr.color}"></div>
        </div>
        <div class="stat-detail">${periodLabel} ${done}/${expected}회 · ${getFrequencyLabel(nr)}</div>
      </div>`;
  }).join('');
}

/* ===== Render: Routine Settings ===== */
function getSelectedDays() {
  return [...document.querySelectorAll('#dayPills .day-pill.active')]
    .map(btn => Number(btn.dataset.day))
    .sort((a, b) => a - b);
}

function setSelectedDays(days) {
  document.querySelectorAll('#dayPills .day-pill').forEach(btn => {
    btn.classList.toggle('active', days.includes(Number(btn.dataset.day)));
  });
}

function getFormFrequency() {
  return document.querySelector('input[name="frequency"]:checked')?.value || 'daily';
}

function getFormTargetCount(frequency) {
  if (frequency === 'weekly') {
    return Math.max(1, Math.min(7, Number(document.getElementById('weeklyCount').value) || 1));
  }
  if (frequency === 'monthly') {
    return Math.max(1, Math.min(31, Number(document.getElementById('monthlyCount').value) || 1));
  }
  return 1;
}

function updateFrequencyUI() {
  const frequency = getFormFrequency();
  document.getElementById('dailyDaysField').hidden = frequency !== 'daily';
  document.getElementById('weeklyCount').disabled = frequency !== 'weekly';
  document.getElementById('monthlyCount').disabled = frequency !== 'monthly';
}

function resetRoutineForm() {
  document.getElementById('routineForm').reset();
  document.getElementById('routineEditId').value = '';
  document.getElementById('routineSubmitBtn').textContent = '루틴 추가';
  document.getElementById('routineCancelEdit').hidden = true;
  document.getElementById('routineColor').value = ROUTINE_COLORS[0];
  setSelectedDays([0, 1, 2, 3, 4, 5, 6]);
  document.querySelectorAll('#colorPicker .color-swatch').forEach((sw, i) => {
    sw.classList.toggle('selected', i === 0);
  });
  document.querySelector('input[name="frequency"][value="daily"]').checked = true;
  document.getElementById('weeklyCount').value = 3;
  document.getElementById('monthlyCount').value = 4;
  updateFrequencyUI();
}

function readRoutineForm() {
  const frequency = getFormFrequency();
  return {
    title: document.getElementById('routineInput').value,
    color: document.getElementById('routineColor').value,
    frequency,
    targetCount: getFormTargetCount(frequency),
    days: frequency === 'daily' ? getSelectedDays() : [0, 1, 2, 3, 4, 5, 6]
  };
}

function fillRoutineForm(r) {
  const nr = normalizeRoutine(r);
  document.getElementById('routineEditId').value = nr.id;
  document.getElementById('routineInput').value = nr.title;
  document.getElementById('routineColor').value = nr.color;
  document.querySelector(`input[name="frequency"][value="${nr.frequency}"]`).checked = true;
  document.getElementById('weeklyCount').value = nr.frequency === 'weekly' ? nr.targetCount : 3;
  document.getElementById('monthlyCount').value = nr.frequency === 'monthly' ? nr.targetCount : 4;
  setSelectedDays(nr.days);
  document.querySelectorAll('#colorPicker .color-swatch').forEach(sw => {
    sw.classList.toggle('selected', sw.dataset.color === nr.color);
  });
  document.getElementById('routineSubmitBtn').textContent = '루틴 수정';
  document.getElementById('routineCancelEdit').hidden = false;
  updateFrequencyUI();
}

function initColorPicker() {
  const picker = document.getElementById('colorPicker');
  picker.innerHTML = ROUTINE_COLORS.map((color, i) =>
    `<button type="button" class="color-swatch${i === 0 ? ' selected' : ''}" data-color="${color}" style="background:${color}" aria-label="색상 ${color}"></button>`
  ).join('');

  picker.addEventListener('click', e => {
    const sw = e.target.closest('.color-swatch');
    if (!sw) return;
    document.getElementById('routineColor').value = sw.dataset.color;
    picker.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('selected'));
    sw.classList.add('selected');
  });
}

function renderRoutines() {
  const list = document.getElementById('routineSettingsList');
  if (state.routines.length === 0) {
    list.innerHTML = '<li class="stats-empty">등록된 루틴이 없습니다. 위에서 새 루틴을 추가해 보세요.</li>';
    return;
  }

  list.innerHTML = state.routines.map(r => {
    const nr = normalizeRoutine(r);
    return `
      <li class="routine-setting-card">
        <div class="color-tag" style="background:${nr.color}"></div>
        <div class="routine-setting-info">
          <div class="name">${escapeHtml(nr.title)}</div>
          <div class="meta">${getFrequencyLabel(nr)}</div>
        </div>
        <div class="routine-setting-actions">
          <button type="button" class="icon-btn-sm edit-routine" data-id="${nr.id}" aria-label="수정">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
          <button type="button" class="icon-btn-sm delete delete-routine" data-id="${nr.id}" aria-label="삭제">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>
      </li>`;
  }).join('');
}

/* ===== Tab Navigation ===== */
function switchTab(tabId) {
  document.querySelectorAll('.tab').forEach(t => {
    t.classList.toggle('active', t.dataset.tab === tabId);
  });
  document.querySelectorAll('.view').forEach(v => {
    const match = v.id === `view${capitalize(tabId)}`;
    v.classList.toggle('active', match);
    v.hidden = !match;
  });
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* ===== Render All ===== */
function renderAll() {
  renderPlayerHud();
  renderCalendar();
  if (selectedDate) renderDetailLists(selectedDate);
  renderInbox();
  renderWeekly();
  renderRoutines();
  renderStats();
}

/* ===== Event Handlers ===== */
function bindEvents() {
  document.getElementById('prevMonth').addEventListener('click', () => {
    currentMonth.setMonth(currentMonth.getMonth() - 1);
    renderCalendar();
  });

  document.getElementById('nextMonth').addEventListener('click', () => {
    currentMonth.setMonth(currentMonth.getMonth() + 1);
    renderCalendar();
  });

  document.getElementById('goToday').addEventListener('click', () => {
    currentMonth = new Date();
    renderCalendar();
  });

  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });

  document.getElementById('collabBtn').addEventListener('click', () => openSettingsModal('party'));
  document.getElementById('settingsBtn').addEventListener('click', () => openSettingsModal('profile'));
  document.getElementById('closeSettings').addEventListener('click', closeSettingsModal);
  document.getElementById('settingsOverlay').addEventListener('click', closeSettingsModal);
  document.getElementById('savePlayerName').addEventListener('click', savePlayerNameFromSettings);
  document.getElementById('saveUserPrefs').addEventListener('click', savePrefsFromSettings);
  document.getElementById('resetAllData').addEventListener('click', resetAllData);
  document.querySelectorAll('.settings-tab').forEach(tab => {
    tab.addEventListener('click', () => switchSettingsPanel(tab.dataset.settings));
  });
  document.getElementById('createRoom').addEventListener('click', createRoom);
  document.getElementById('joinRoomForm').addEventListener('submit', e => {
    e.preventDefault();
    joinRoom(document.getElementById('roomCodeInput').value);
  });
  document.getElementById('copyRoomLink').addEventListener('click', copyRoomLink);
  document.getElementById('leaveRoom').addEventListener('click', leaveRoom);
  document.getElementById('todoTime')?.addEventListener('change', e => { e.target.dataset.userEdited = 'true'; });
  document.getElementById('copyTime')?.addEventListener('change', e => { e.target.dataset.userEdited = 'true'; });

  document.getElementById('closeDetail').addEventListener('click', closeDetail);
  document.getElementById('detailOverlay').addEventListener('click', closeDetail);

  document.getElementById('todoForm').addEventListener('submit', e => {
    e.preventDefault();
    if (!selectedDate) return;
    const input = document.getElementById('todoInput');
    const time = document.getElementById('todoTime').value;
    if (input.value.trim()) {
      addTodo(input.value, selectedDate, time);
      input.value = '';
      input.focus();
    }
  });

  document.getElementById('inboxForm').addEventListener('submit', e => {
    e.preventDefault();
    const input = document.getElementById('inboxInput');
    if (input.value.trim()) {
      addInboxItem(input.value);
      input.value = '';
      input.focus();
    }
  });

  document.getElementById('inboxList').addEventListener('click', e => {
    const copyBtn = e.target.closest('[data-action="copy"]');
    if (copyBtn) {
      openCopyModal(copyBtn.dataset.id, 'assign');
      return;
    }
    const editBtn = e.target.closest('[data-action="edit"]');
    if (editBtn) {
      openCopyModal(editBtn.dataset.id, 'edit');
      return;
    }
    const del = e.target.closest('[data-type="inbox"]');
    if (del) deleteInboxItem(del.dataset.id);
  });

  document.getElementById('closeCopy').addEventListener('click', closeCopyModal);
  document.getElementById('copyOverlay').addEventListener('click', closeCopyModal);
  document.getElementById('confirmCopy').addEventListener('click', copyInboxToSchedule);

  document.getElementById('routineForm').addEventListener('submit', e => {
    e.preventDefault();
    const data = readRoutineForm();
    if (!data.title.trim()) return;
    if (data.frequency === 'daily' && data.days.length === 0) {
      showToast('최소 하나의 요일을 선택하세요');
      return;
    }

    const editId = document.getElementById('routineEditId').value;
    if (editId) updateRoutine(editId, data);
    else addRoutine(data);
    resetRoutineForm();
  });

  document.getElementById('routineCancelEdit').addEventListener('click', resetRoutineForm);

  document.querySelectorAll('input[name="frequency"]').forEach(radio => {
    radio.addEventListener('change', updateFrequencyUI);
  });

  document.getElementById('dayPills').addEventListener('click', e => {
    const pill = e.target.closest('.day-pill');
    if (!pill) return;
    pill.classList.toggle('active');
  });

  document.getElementById('routineSettingsList').addEventListener('click', e => {
    const editBtn = e.target.closest('.edit-routine');
    if (editBtn) {
      const r = state.routines.find(x => x.id === editBtn.dataset.id);
      if (r) fillRoutineForm(r);
      return;
    }
    const delBtn = e.target.closest('.delete-routine');
    if (delBtn) deleteRoutine(delBtn.dataset.id);
  });

  document.querySelectorAll('.period-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      statsPeriod = btn.dataset.period;
      renderStats();
    });
  });

  document.addEventListener('click', e => {
    const cb = e.target.closest('.checkbox');
    if (cb) {
      const { id, type } = cb.dataset;
      if (type === 'todo') toggleTodo(id);
      else if (type === 'routine') toggleRoutine(id, cb.dataset.date || selectedDate);
      return;
    }

    const del = e.target.closest('.delete-btn');
    if (del) {
      const { id, type } = del.dataset;
      if (type === 'todo') deleteTodo(id);
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeDetail();
      closeCopyModal();
    }
  });
}

/* ===== Sample Data ===== */
function seedSampleData() {
  const today = new Date();
  const key = toDateKey(today);
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  const r1 = uid();
  const r2 = uid();
  const r3 = uid();

  state.routines.push(
    { id: r1, title: '아침 스트레칭', color: ROUTINE_COLORS[0], frequency: 'daily', targetCount: 1, days: [0,1,2,3,4,5,6] },
    { id: r2, title: '독서 30분', color: ROUTINE_COLORS[1], frequency: 'weekly', targetCount: 3, days: [0,1,2,3,4,5,6] },
    { id: r3, title: '주간 회고', color: ROUTINE_COLORS[2], frequency: 'monthly', targetCount: 4, days: [0] }
  );

  state.inbox.push(
    { id: uid(), title: '장보기', linkedTodoId: null },
    { id: uid(), title: '친구에게 연락하기', linkedTodoId: null },
    { id: uid(), title: '책 읽기 — 요약 정리', linkedTodoId: null }
  );

  state.routineCompletions.push(
    { routineId: r1, date: toDateKey(yesterday), completed: true },
    { routineId: r2, date: toDateKey(yesterday), completed: false }
  );

  saveLocal();
}

async function seedSampleTodos() {
  const today = new Date();
  const key = toDateKey(today);
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);

  const samples = [
    { title: '월간 미팅', date: key, time: '10:00' },
    { title: '프로젝트 마감', date: key, time: '15:00' },
    { title: '운동', date: toDateKey(tomorrow), time: '07:00' }
  ];

  for (const s of samples) {
    try {
      const todo = await apiRequest('/api/todos', {
        method: 'POST',
        body: JSON.stringify(s)
      });
      state.todos.push(todo);
    } catch {
      break;
    }
  }
}

/* ===== Init ===== */
async function init() {
  loadFromStorage();
  await loadTodosFromApi();
  const imported = loadFromUrl();
  const isEmpty = state.todos.length === 0 && state.routines.length === 0 && state.inbox.length === 0;
  if (!imported && isEmpty) {
    seedSampleData();
    await seedSampleTodos();
  }
  bindEvents();
  initColorPicker();
  initCalendarLegend();
  resetRoutineForm();
  applyDefaultTodoTime();
  renderAll();
}

init();
