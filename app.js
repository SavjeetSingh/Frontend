const API = "http://localhost:3000";

// ── STATE ──────────────────────────────────────────────
let token = localStorage.getItem("cal_token") || null;
let calendars = [];       // user's calendars
let events = [];          // events for current view
let visibleCals = new Set(); // calendar IDs that are toggled on
let currentDate = new Date(); // drives the main grid
let miniDate = new Date();    // drives the mini calendar
let editingEventId = null;    // null = create, else = update

// ── INIT ───────────────────────────────────────────────
window.addEventListener("DOMContentLoaded", () => {
  if (token) showApp();
  else showAuth();
});

// ── AUTH ───────────────────────────────────────────────
function showAuth() {
  document.getElementById("auth-screen").classList.remove("hidden");
  document.getElementById("app-screen").classList.add("hidden");
}

function showApp() {
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("app-screen").classList.remove("hidden");
  loadCalendars();
}

function switchTab(tab) {
  document.getElementById("login-form").classList.toggle("hidden", tab !== "login");
  document.getElementById("register-form").classList.toggle("hidden", tab !== "register");
  document.getElementById("tab-login").classList.toggle("active", tab === "login");
  document.getElementById("tab-register").classList.toggle("active", tab === "register");
}

async function handleLogin(e) {
  e.preventDefault();
  clearError("login-error");
  const email = document.getElementById("login-email").value;
  const password = document.getElementById("login-password").value;
  const res = await api("POST", "/auth/login", { email, password }, false);
  if (res.error) return showError("login-error", res.error);
  token = res.token;
  localStorage.setItem("cal_token", token);
  showApp();
}

async function handleRegister(e) {
  e.preventDefault();
  clearError("register-error");
  const name = document.getElementById("reg-name").value;
  const email = document.getElementById("reg-email").value;
  const password = document.getElementById("reg-password").value;
  const timezone = document.getElementById("reg-timezone").value;
  const res = await api("POST", "/auth/register", { name, email, password, timezone }, false);
  if (res.error) return showError("register-error", res.error);
  token = res.token;
  localStorage.setItem("cal_token", token);
  showApp();
}

function logout() {
  token = null;
  localStorage.removeItem("cal_token");
  calendars = [];
  events = [];
  visibleCals.clear();
  showAuth();
}

// ── DATA LOADING ───────────────────────────────────────
async function loadCalendars() {
  const res = await api("GET", "/calendars");
  if (res.error) return;
  calendars = res.data || [];

  // If no calendars, create a default one
  if (calendars.length === 0) {
    const created = await api("POST", "/calendars", { name: "My Calendar", color: "#4f8ef7", isDefault: true });
    if (!created.error) calendars = [created.data];
  }

  visibleCals = new Set(calendars.map(c => c._id));
  renderCalendarList();
  await loadEvents();
  renderMainGrid();
  renderMiniCal();
}

async function loadEvents() {
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const start = new Date(year, month, 1).toISOString();
  const end = new Date(year, month + 1, 0, 23, 59, 59).toISOString();
  const res = await api("GET", `/events?start=${start}&end=${end}`);
  if (!res.error) events = res.data || [];
}

// ── CALENDAR LIST (SIDEBAR) ────────────────────────────
function renderCalendarList() {
  const ul = document.getElementById("calendar-list");
  ul.innerHTML = calendars.map(cal => `
    <li class="cal-item ${visibleCals.has(cal._id) ? "" : "unchecked"}" onclick="toggleCalendar('${cal._id}')">
      <span class="cal-dot" style="background:${cal.color || "#4f8ef7"}"></span>
      <span>${escHtml(cal.name)}</span>
    </li>
  `).join("");
}

function toggleCalendar(id) {
  if (visibleCals.has(id)) visibleCals.delete(id);
  else visibleCals.add(id);
  renderCalendarList();
  renderMainGrid();
}

// ── MINI CALENDAR ──────────────────────────────────────
function renderMiniCal() {
  const y = miniDate.getFullYear();
  const m = miniDate.getMonth();
  document.getElementById("mini-month-label").textContent =
    miniDate.toLocaleDateString("en-US", { month: "short", year: "numeric" });

  const days = ["Su","Mo","Tu","We","Th","Fr","Sa"];
  let html = days.map(d => `<div class="mini-day-hdr">${d}</div>`).join("");

  const first = new Date(y, m, 1).getDay();
  const lastDay = new Date(y, m + 1, 0).getDate();
  const today = new Date();

  for (let i = 0; i < first; i++) {
    const d = new Date(y, m, -first + i + 1);
    html += `<div class="mini-day other-month">${d.getDate()}</div>`;
  }

  for (let d = 1; d <= lastDay; d++) {
    const isToday = today.getFullYear() === y && today.getMonth() === m && today.getDate() === d;
    const isSel = currentDate.getFullYear() === y && currentDate.getMonth() === m && currentDate.getDate() === d;
    const cls = isToday ? "today" : isSel ? "selected" : "";
    html += `<div class="mini-day ${cls}" onclick="jumpToDate(${y},${m},${d})">${d}</div>`;
  }

  document.getElementById("mini-cal").innerHTML = html;
}

function miniPrev() { miniDate.setMonth(miniDate.getMonth() - 1); renderMiniCal(); }
function miniNext() { miniDate.setMonth(miniDate.getMonth() + 1); renderMiniCal(); }

function jumpToDate(y, m, d) {
  currentDate = new Date(y, m, d);
  miniDate = new Date(y, m, d);
  loadEvents().then(() => { renderMainGrid(); renderMiniCal(); });
}

// ── MAIN GRID ──────────────────────────────────────────
function renderMainGrid() {
  const y = currentDate.getFullYear();
  const m = currentDate.getMonth();

  document.getElementById("current-month-label").textContent =
    new Date(y, m, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const first = new Date(y, m, 1).getDay();
  const lastDay = new Date(y, m + 1, 0).getDate();
  const today = new Date();

  let html = "";

  // Prefix days from previous month
  for (let i = 0; i < first; i++) {
    const d = new Date(y, m, -first + i + 1);
    html += buildCell(d, true, today);
  }

  // Current month days
  for (let d = 1; d <= lastDay; d++) {
    html += buildCell(new Date(y, m, d), false, today);
  }

  // Suffix days to fill grid
  const total = first + lastDay;
  const remaining = total % 7 === 0 ? 0 : 7 - (total % 7);
  for (let d = 1; d <= remaining; d++) {
    html += buildCell(new Date(y, m + 1, d), true, today);
  }

  document.getElementById("cal-cells").innerHTML = html;
}

function buildCell(date, otherMonth, today) {
  const isToday = date.toDateString() === today.toDateString();
  const cls = [
    "cal-cell",
    otherMonth ? "other-month" : "",
    isToday ? "today-cell" : "",
  ].filter(Boolean).join(" ");

  const dayEvents = getEventsForDate(date);
  const MAX = 3;
  const shown = dayEvents.slice(0, MAX);
  const overflow = dayEvents.length - MAX;

  const chips = shown.map(ev => {
    const cal = calendars.find(c => c._id === ev.calendarId);
    const color = cal ? cal.color || "#4f8ef7" : "#4f8ef7";
    return `<div class="event-chip" style="background:${color}" onclick="editEvent(event,'${ev._id}')" title="${escHtml(ev.title)}">${escHtml(ev.title)}</div>`;
  }).join("");

  const moreTag = overflow > 0 ? `<div class="more-events">+${overflow} more</div>` : "";

  return `
    <div class="${cls}" onclick="openEventModalOnDate('${date.toISOString()}')">
      <div class="date-num">${date.getDate()}</div>
      ${chips}
      ${moreTag}
    </div>
  `;
}

function getEventsForDate(date) {
  return events.filter(ev => {
    if (!visibleCals.has(ev.calendarId)) return false;
    const start = new Date(ev.startTime);
    return start.toDateString() === date.toDateString();
  });
}

function prevMonth() {
  currentDate.setDate(1);
  currentDate.setMonth(currentDate.getMonth() - 1);
  miniDate = new Date(currentDate);
  loadEvents().then(() => { renderMainGrid(); renderMiniCal(); });
}

function nextMonth() {
  currentDate.setDate(1);
  currentDate.setMonth(currentDate.getMonth() + 1);
  miniDate = new Date(currentDate);
  loadEvents().then(() => { renderMainGrid(); renderMiniCal(); });
}

function goToday() {
  currentDate = new Date();
  miniDate = new Date();
  loadEvents().then(() => { renderMainGrid(); renderMiniCal(); });
}

// ── EVENT MODAL ────────────────────────────────────────
function openEventModal(defaultStart) {
  editingEventId = null;
  document.getElementById("event-modal-title").textContent = "New Event";
  document.getElementById("delete-btn").classList.add("hidden");
  clearError("event-error");

  // Populate calendar select
  populateCalendarSelect();

  // Default times
  const start = defaultStart ? new Date(defaultStart) : new Date();
  start.setSeconds(0, 0);
  const end = new Date(start.getTime() + 60 * 60 * 1000);

  document.getElementById("ev-title").value = "";
  document.getElementById("ev-start").value = toLocalDateTimeInput(start);
  document.getElementById("ev-end").value = toLocalDateTimeInput(end);
  document.getElementById("ev-allday").checked = false;
  document.getElementById("ev-description").value = "";
  document.getElementById("ev-location").value = "";
  document.getElementById("ev-status").value = "confirmed";

  document.getElementById("event-modal").classList.remove("hidden");
}

function openEventModalOnDate(isoDate) {
  const d = new Date(isoDate);
  d.setHours(9, 0, 0, 0);
  openEventModal(d.toISOString());
}

function editEvent(e, id) {
  e.stopPropagation();
  const ev = events.find(ev => ev._id === id);
  if (!ev) return;

  editingEventId = id;
  document.getElementById("event-modal-title").textContent = "Edit Event";
  document.getElementById("delete-btn").classList.remove("hidden");
  clearError("event-error");

  populateCalendarSelect(ev.calendarId);

  document.getElementById("ev-title").value = ev.title;
  document.getElementById("ev-start").value = toLocalDateTimeInput(new Date(ev.startTime));
  document.getElementById("ev-end").value = toLocalDateTimeInput(new Date(ev.endTime));
  document.getElementById("ev-allday").checked = ev.isAllDay;
  document.getElementById("ev-description").value = ev.description || "";
  document.getElementById("ev-location").value = ev.location || "";
  document.getElementById("ev-status").value = ev.status || "confirmed";

  toggleAllDay();
  document.getElementById("event-modal").classList.remove("hidden");
}

function populateCalendarSelect(selectedId) {
  const sel = document.getElementById("ev-calendar");
  sel.innerHTML = calendars.map(c =>
    `<option value="${c._id}" ${c._id === selectedId ? "selected" : ""}>${escHtml(c.name)}</option>`
  ).join("");
}

function toggleAllDay() {
  const isAllDay = document.getElementById("ev-allday").checked;
  document.getElementById("ev-start").type = isAllDay ? "date" : "datetime-local";
  document.getElementById("ev-end").type = isAllDay ? "date" : "datetime-local";
}

async function handleSaveEvent(e) {
  e.preventDefault();
  clearError("event-error");

  const isAllDay = document.getElementById("ev-allday").checked;
  const startVal = document.getElementById("ev-start").value;
  const endVal = document.getElementById("ev-end").value;

  const payload = {
    calendarId: document.getElementById("ev-calendar").value,
    title: document.getElementById("ev-title").value.trim(),
    description: document.getElementById("ev-description").value.trim(),
    location: document.getElementById("ev-location").value.trim(),
    startTime: new Date(startVal).toISOString(),
    endTime: new Date(endVal).toISOString(),
    isAllDay,
    status: document.getElementById("ev-status").value,
  };

  if (new Date(payload.startTime) >= new Date(payload.endTime)) {
    return showError("event-error", "End time must be after start time.");
  }

  let res;
  if (editingEventId) {
    res = await api("PATCH", `/events/${editingEventId}`, payload);
  } else {
    res = await api("POST", "/events", payload);
  }

  if (res.error) return showError("event-error", res.error);

  closeModal("event-modal");
  await loadEvents();
  renderMainGrid();
}

async function handleDeleteEvent() {
  if (!editingEventId) return;
  const res = await api("DELETE", `/events/${editingEventId}`);
  if (res.error) return showError("event-error", res.error);
  closeModal("event-modal");
  await loadEvents();
  renderMainGrid();
}

// ── CALENDAR MODAL ─────────────────────────────────────
function openCalendarModal() {
  clearError("calendar-error");
  document.getElementById("cal-name").value = "";
  document.getElementById("cal-color").value = "#4f8ef7";
  document.getElementById("calendar-modal").classList.remove("hidden");
}

async function handleSaveCalendar(e) {
  e.preventDefault();
  clearError("calendar-error");
  const name = document.getElementById("cal-name").value.trim();
  const color = document.getElementById("cal-color").value;
  const res = await api("POST", "/calendars", { name, color });
  if (res.error) return showError("calendar-error", res.error);
  calendars.push(res.data);
  visibleCals.add(res.data._id);
  renderCalendarList();
  closeModal("calendar-modal");
}

// ── MODAL HELPERS ──────────────────────────────────────
function closeModal(id) { document.getElementById(id).classList.add("hidden"); }
function closeOnBackdrop(e, id) { if (e.target.id === id) closeModal(id); }

// ── API ────────────────────────────────────────────────
async function api(method, path, body, auth = true) {
  const opts = {
    method,
    headers: { "Content-Type": "application/json" },
  };
  if (auth && token) opts.headers["Authorization"] = `Bearer ${token}`;
  if (body) opts.body = JSON.stringify(body);

  try {
    const res = await fetch(API + path, opts);
    const data = await res.json();
    if (!res.ok) return { error: data.message || "Request failed" };
    return data;
  } catch (err) {
    return { error: "Cannot connect to server. Is the backend running?" };
  }
}

// ── UTILITIES ──────────────────────────────────────────
function toLocalDateTimeInput(date) {
  const pad = n => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function escHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showError(id, msg) { document.getElementById(id).textContent = msg; }
function clearError(id) { document.getElementById(id).textContent = ""; }
