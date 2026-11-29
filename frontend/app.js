/**
 * StudyMate Frontend Application (Vanilla JavaScript + Fetch API)
 *
 * Ubah konstanta API_BASE_URL di bawah ini sesuai alamat backend Flask / Nginx LB.
 */
const API_BASE_URL = "http://localhost:5000/api";
let currentApiBaseUrl = localStorage.getItem("studymate_api_url") || API_BASE_URL;

const state = {
  user: JSON.parse(localStorage.getItem("studymate_user") || "null"),
  courses: [],
  tasks: [],
  tasksByCourse: [],
  reminders: [],
  dashboard: null,
  activeTab: "dashboard",
};

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(message, type = "info") {
  const container = document.getElementById("toast-container");
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3400);
}

function formatDeadline(isoString) {
  if (!isoString) return "-";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatRemaining(hoursRemaining, isCompleted) {
  if (isCompleted) return "Selesai";
  if (hoursRemaining === null || hoursRemaining === undefined) return "-";
  if (hoursRemaining < 0) return `Terlewat ${Math.abs(Math.round(hoursRemaining))} jam`;
  if (hoursRemaining < 1) return `< 1 jam lagi`;
  if (hoursRemaining < 24) return `${Math.round(hoursRemaining)} jam lagi`;
  const days = Math.floor(hoursRemaining / 24);
  const remHours = Math.round(hoursRemaining % 24);
  return `${days} hari ${remHours} jam lagi`;
}

function statusBadgeHtml(status) {
  const normalized = String(status || "").toLowerCase();
  if (normalized === "selesai" || normalized === "completed") {
    return `<span class="badge badge-success">${escapeHtml(status)}</span>`;
  }
  if (normalized === "proses" || normalized === "in_progress") {
    return `<span class="badge badge-warning">${escapeHtml(status)}</span>`;
  }
  return `<span class="badge badge-primary">${escapeHtml(status)}</span>`;
}

function defaultDatetimeLocal() {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function apiRequest(endpoint, options = {}) {
  const url = `${currentApiBaseUrl}${endpoint}`;
  const config = {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  };
  const response = await fetch(url, config);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request gagal (${response.status})`);
  }
  return data;
}

// ---------------------------------------------------------------------------
// Health & Auth
// ---------------------------------------------------------------------------

async function checkApiHealth() {
  const badge = document.getElementById("api-status-badge");
  const instanceLabel = document.getElementById("instance-label");
  try {
    const info = await apiRequest("/health");
    badge.textContent = "API: Terhubung";
    badge.className = "status-pill status-ok";
    instanceLabel.textContent = `Instance: ${info.instance || "backend"}`;
  } catch {
    badge.textContent = "API: Offline";
    badge.className = "status-pill status-err";
    instanceLabel.textContent = `Target: ${currentApiBaseUrl}`;
  }
}

function setLoggedInUser(user) {
  state.user = user;
  if (user) {
    localStorage.setItem("studymate_user", JSON.stringify(user));
  } else {
    localStorage.removeItem("studymate_user");
  }
  renderAuthOrApp();
}

function renderAuthOrApp() {
  const authSection = document.getElementById("auth-section");
  const appSection = document.getElementById("app-section");

  if (!state.user) {
    authSection.classList.remove("hidden");
    appSection.classList.add("hidden");
    return;
  }

  authSection.classList.add("hidden");
  appSection.classList.remove("hidden");
  document.getElementById("greeting-text").textContent = `Halo, ${state.user.name}`;
  document.getElementById("profile-name").value = state.user.name || "";
  document.getElementById("profile-email").value = state.user.email || "";
  document.getElementById("api-url-input").value = currentApiBaseUrl;

  checkApiHealth();
  loadAllUserData();
}

// ---------------------------------------------------------------------------
// Data Fetching (Multi-Entity & CRUD)
// ---------------------------------------------------------------------------

async function loadAllUserData() {
  if (!state.user) return;
  const uid = state.user.id;
  try {
    const [dashboardRes, tasksByCourseRes, remindersRes, coursesRes, tasksRes] = await Promise.all([
      apiRequest(`/users/${uid}/dashboard`),
      apiRequest(`/users/${uid}/tasks-by-course`),
      apiRequest(`/users/${uid}/reminders`),
      apiRequest(`/courses?user_id=${uid}`),
      apiRequest(`/tasks?user_id=${uid}`),
    ]);

    state.dashboard = dashboardRes;
    state.tasksByCourse = tasksByCourseRes.courses || [];
    state.reminders = remindersRes.reminders || [];
    state.courses = coursesRes || [];
    state.tasks = tasksRes || [];

    renderDashboard();
    renderAllTasksTable();
    renderCoursesTable();
    renderRemindersTable();
    populateSelectOptions();
  } catch (err) {
    showToast(`Gagal memuat data: ${err.message}`, "error");
  }
}

// ---------------------------------------------------------------------------
// Rendering Functions
// ---------------------------------------------------------------------------

function renderDashboard() {
  const stats = state.dashboard?.stats || {};
  document.getElementById("stat-total").textContent = stats.total_tasks ?? 0;
  document.getElementById("stat-pending").textContent = stats.pending_tasks ?? 0;
  document.getElementById("stat-due24h").textContent = stats.due_within_24h ?? 0;
  document.getElementById("stat-completed").textContent = stats.completed_tasks ?? 0;

  // Urgent Reminders
  const urgentContainer = document.getElementById("urgent-reminders-list");
  const activeUrgent = state.reminders.filter(
    (r) => r.active && !["selesai", "completed"].includes(String(r.task_status || "").toLowerCase())
  );
  document.getElementById("urgent-count-badge").textContent = `${activeUrgent.length} Aktif`;

  if (activeUrgent.length === 0) {
    urgentContainer.innerHTML = `<p class="empty-state">Tidak ada pengingat aktif saat ini.</p>`;
  } else {
    urgentContainer.innerHTML = activeUrgent
      .map((r) => {
        const isCritical = r.is_triggered || r.is_overdue || r.is_due_3h;
        return `
          <div class="urgent-item ${isCritical ? "critical" : ""}">
            <div class="urgent-item-head">
              <strong>${escapeHtml(r.task_title)}</strong>
              <span class="badge ${isCritical ? "badge-danger" : "badge-warning"}">${escapeHtml(r.type)}</span>
            </div>
            <div class="muted">${escapeHtml(r.course_code)} - ${escapeHtml(r.course_name)}</div>
            <div class="muted">Deadline: ${formatDeadline(r.task_deadline)} (${formatRemaining(r.hours_remaining, false)})</div>
            <div class="btn-row" style="margin-top:4px;">
              <button class="btn btn-success btn-xs" onclick="completeTask(${r.task_id})">Tandai Selesai</button>
              <button class="btn btn-outline btn-xs" onclick="toggleReminder(${r.id}, false)">Nonaktifkan</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  // Tasks grouped by course
  const groupsContainer = document.getElementById("tasks-by-course-container");
  if (state.tasksByCourse.length === 0) {
    groupsContainer.innerHTML = `<p class="empty-state">Belum ada mata kuliah. Tambahkan mata kuliah terlebih dahulu di menu <strong>Mata Kuliah</strong>.</p>`;
    return;
  }

  groupsContainer.innerHTML = state.tasksByCourse
    .map((course) => {
      const rows =
        course.tasks.length === 0
          ? `<tr><td colspan="5" class="muted">Belum ada tugas untuk mata kuliah ini.</td></tr>`
          : course.tasks
              .map((task) => {
                const remText =
                  task.reminders && task.reminders.length
                    ? task.reminders.map((r) => `${r.type}${r.active ? "" : " (off)"}`).join(", ")
                    : "-";
                return `
                  <tr>
                    <td>
                      <strong>${escapeHtml(task.title)}</strong>
                      <div class="muted">${formatRemaining(task.hours_remaining, task.is_completed)} · Pengingat: ${escapeHtml(remText)}</div>
                    </td>
                    <td>${formatDeadline(task.deadline)}</td>
                    <td>${statusBadgeHtml(task.status)}</td>
                    <td class="actions-cell">
                      ${
                        !task.is_completed
                          ? `<button class="btn btn-success btn-xs" onclick="completeTask(${task.id})">Selesai</button>`
                          : ""
                      }
                      <button class="btn btn-outline btn-xs" onclick="startEditTask(${task.id})">Edit</button>
                      <button class="btn btn-danger btn-xs" onclick="deleteTask(${task.id})">Hapus</button>
                    </td>
                  </tr>
                `;
              })
              .join("");

      return `
        <div class="course-group">
          <div class="course-group-header">
            <div>
              <span class="badge badge-primary">${escapeHtml(course.code)}</span>
              <span class="course-group-title">${escapeHtml(course.name)}</span>
              <span class="muted"> · Dosen: ${escapeHtml(course.lecturer)}</span>
            </div>
            <span class="muted">${course.pending_tasks} belum selesai / ${course.total_tasks} total</span>
          </div>
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Judul Tugas</th>
                  <th>Deadline</th>
                  <th>Status</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderAllTasksTable() {
  const tbody = document.getElementById("all-tasks-tbody");
  const query = document.getElementById("task-search-input").value.trim().toLowerCase();
  const statusFilter = document.getElementById("task-filter-status").value;

  const filtered = state.tasks.filter((task) => {
    const matchText =
      !query ||
      task.title.toLowerCase().includes(query) ||
      (task.course_name || "").toLowerCase().includes(query) ||
      (task.course_code || "").toLowerCase().includes(query);

    if (!matchText) return false;
    if (statusFilter === "ALL") return true;
    if (statusFilter === "PENDING") return !task.is_completed;
    return task.status.toLowerCase() === statusFilter.toLowerCase();
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Tidak ada tugas yang sesuai filter.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((task) => {
      const remList =
        task.reminders && task.reminders.length
          ? task.reminders
              .map((r) => `<span class="badge ${r.active ? "badge-warning" : "badge-muted"}">${escapeHtml(r.type)}</span>`)
              .join(" ")
          : `<span class="muted">-</span>`;

      return `
        <tr>
          <td><strong>${escapeHtml(task.title)}</strong></td>
          <td>${escapeHtml(task.course_code)} - ${escapeHtml(task.course_name)}</td>
          <td>
            ${formatDeadline(task.deadline)}
            <div class="muted">${formatRemaining(task.hours_remaining, task.is_completed)}</div>
          </td>
          <td>${statusBadgeHtml(task.status)}</td>
          <td>${remList}</td>
          <td class="actions-cell">
            ${!task.is_completed ? `<button class="btn btn-success btn-xs" onclick="completeTask(${task.id})">Selesai</button>` : ""}
            <button class="btn btn-outline btn-xs" onclick="startEditTask(${task.id}, true)">Edit</button>
            <button class="btn btn-danger btn-xs" onclick="deleteTask(${task.id})">Hapus</button>
          </td>
        </tr>
      `;
    })
    .join("");
}

function renderCoursesTable() {
  const tbody = document.getElementById("courses-tbody");
  if (state.courses.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" class="empty-state">Belum ada mata kuliah.</td></tr>`;
    return;
  }

  tbody.innerHTML = state.courses
    .map(
      (c) => `
      <tr>
        <td><span class="badge badge-primary">${escapeHtml(c.code)}</span></td>
        <td><strong>${escapeHtml(c.name)}</strong></td>
        <td>${escapeHtml(c.lecturer)}</td>
        <td class="actions-cell">
          <button class="btn btn-outline btn-xs" onclick="startEditCourse(${c.id})">Edit</button>
          <button class="btn btn-danger btn-xs" onclick="deleteCourse(${c.id})">Hapus</button>
        </td>
      </tr>
    `
    )
    .join("");
}

function renderRemindersTable() {
  const tbody = document.getElementById("reminders-tbody");
  if (state.reminders.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Belum ada pengingat terdaftar.</td></tr>`;
    return;
  }

  tbody.innerHTML = state.reminders
    .map(
      (r) => `
      <tr>
        <td><strong>${escapeHtml(r.task_title)}</strong></td>
        <td>${escapeHtml(r.course_code)} - ${escapeHtml(r.course_name)}</td>
        <td>${formatDeadline(r.task_deadline)}</td>
        <td><span class="badge badge-primary">${escapeHtml(r.type)}</span></td>
        <td>
          <span class="badge ${r.active ? "badge-success" : "badge-muted"}">
            ${r.active ? "Aktif" : "Nonaktif"}
          </span>
        </td>
        <td class="actions-cell">
          <button class="btn btn-outline btn-xs" onclick="toggleReminder(${r.id}, ${!r.active})">
            ${r.active ? "Matikan" : "Aktifkan"}
          </button>
          <button class="btn btn-outline btn-xs" onclick="startEditReminder(${r.id})">Edit</button>
          <button class="btn btn-danger btn-xs" onclick="deleteReminder(${r.id})">Hapus</button>
        </td>
      </tr>
    `
    )
    .join("");
}

function toggleInlineCourseFields() {
  const courseSelect = document.getElementById("task-course-select");
  const container = document.getElementById("inline-new-course-fields");
  const nameInput = document.getElementById("inline-course-name");
  const isNew = courseSelect.value === "__NEW__";
  container.classList.toggle("hidden", !isNew);
  nameInput.required = isNew;
}

function populateSelectOptions() {
  const courseSelect = document.getElementById("task-course-select");
  const previousValue = courseSelect.value;
  const courseOptions = state.courses
    .map((c) => `<option value="${c.id}">${escapeHtml(c.code)} - ${escapeHtml(c.name)}</option>`)
    .join("");
  courseSelect.innerHTML = `${courseOptions}<option value="__NEW__">+ Tulis Mata Kuliah Baru...</option>`;

  if (previousValue && (previousValue === "__NEW__" || state.courses.some((c) => String(c.id) === previousValue))) {
    courseSelect.value = previousValue;
  } else if (state.courses.length === 0) {
    courseSelect.value = "__NEW__";
  }
  toggleInlineCourseFields();

  const reminderTaskSelect = document.getElementById("reminder-task-select");
  if (state.tasks.length === 0) {
    reminderTaskSelect.innerHTML = `<option value="">-- Belum ada tugas --</option>`;
  } else {
    reminderTaskSelect.innerHTML = state.tasks
      .map((t) => `<option value="${t.id}">${escapeHtml(t.title)} (${escapeHtml(t.course_code)})</option>`)
      .join("");
  }

  const deadlineInput = document.getElementById("task-deadline-input");
  if (!deadlineInput.value) {
    deadlineInput.value = defaultDatetimeLocal();
  }
}

// ---------------------------------------------------------------------------
// CRUD Action Handlers (exposed globally for inline row buttons)
// ---------------------------------------------------------------------------

window.completeTask = async function (taskId) {
  try {
    await apiRequest(`/tasks/${taskId}/complete`, { method: "PATCH" });
    showToast("Tugas ditandai selesai & pengingat dinonaktifkan.", "success");
    await loadAllUserData();
  } catch (err) {
    showToast(err.message, "error");
  }
};

window.startEditTask = function (taskId, switchToDashboard = false) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;

  if (switchToDashboard) switchTab("dashboard");
  document.getElementById("task-edit-id").value = task.id;
  document.getElementById("task-form-title").textContent = `Edit Tugas #${task.id}`;
  document.getElementById("task-title-input").value = task.title;
  document.getElementById("task-course-select").value = task.course_id;
  toggleInlineCourseFields();
  document.getElementById("task-deadline-input").value = String(task.deadline).slice(0, 16);
  const statusSelect = document.getElementById("task-status-select");
  const normalizedStatus = String(task.status || "").toLowerCase();
  if (normalizedStatus === "completed") statusSelect.value = "Selesai";
  else if (normalizedStatus === "in_progress") statusSelect.value = "Proses";
  else if (normalizedStatus === "pending") statusSelect.value = "Baru";
  else statusSelect.value = task.status;
  document.getElementById("task-reminder-field").classList.add("hidden");
  document.getElementById("task-submit-btn").textContent = "Update";
  document.getElementById("btn-cancel-task-edit").classList.remove("hidden");
  document.getElementById("dashboard-task-form-card").scrollIntoView({ behavior: "smooth" });
};

function resetTaskForm() {
  document.getElementById("task-form").reset();
  document.getElementById("task-edit-id").value = "";
  document.getElementById("task-form-title").textContent = "Form Tambah / Ubah Tugas";
  document.getElementById("task-deadline-input").value = defaultDatetimeLocal();
  document.getElementById("task-reminder-field").classList.remove("hidden");
  document.getElementById("task-submit-btn").textContent = "Simpan";
  document.getElementById("btn-cancel-task-edit").classList.add("hidden");
  if (state.courses.length > 0) {
    document.getElementById("task-course-select").value = String(state.courses[0].id);
  } else {
    document.getElementById("task-course-select").value = "__NEW__";
  }
  toggleInlineCourseFields();
}

window.deleteTask = async function (taskId) {
  if (!confirm("Hapus tugas ini beserta pengingatnya?")) return;
  try {
    await apiRequest(`/tasks/${taskId}`, { method: "DELETE" });
    showToast("Tugas dihapus.", "success");
    await loadAllUserData();
  } catch (err) {
    showToast(err.message, "error");
  }
};

window.startEditCourse = function (courseId) {
  const course = state.courses.find((c) => c.id === courseId);
  if (!course) return;
  document.getElementById("course-edit-id").value = course.id;
  document.getElementById("course-form-title").textContent = `Edit Mata Kuliah #${course.id}`;
  document.getElementById("course-code-input").value = course.code;
  document.getElementById("course-name-input").value = course.name;
  document.getElementById("course-lecturer-input").value = course.lecturer;
  document.getElementById("course-submit-btn").textContent = "Update";
  document.getElementById("btn-cancel-course-edit").classList.remove("hidden");
};

function resetCourseForm() {
  document.getElementById("course-form").reset();
  document.getElementById("course-edit-id").value = "";
  document.getElementById("course-form-title").textContent = "Tambah Mata Kuliah";
  document.getElementById("course-submit-btn").textContent = "Simpan";
  document.getElementById("btn-cancel-course-edit").classList.add("hidden");
}

window.deleteCourse = async function (courseId) {
  if (!confirm("Hapus mata kuliah ini? Semua tugas di dalamnya juga akan dihapus.")) return;
  try {
    await apiRequest(`/courses/${courseId}`, { method: "DELETE" });
    showToast("Mata kuliah dihapus.", "success");
    await loadAllUserData();
  } catch (err) {
    showToast(err.message, "error");
  }
};

window.toggleReminder = async function (reminderId, activeState) {
  try {
    await apiRequest(`/reminders/${reminderId}`, {
      method: "PUT",
      body: JSON.stringify({ active: activeState }),
    });
    showToast(`Pengingat ${activeState ? "diaktifkan" : "dinonaktifkan"}.`, "success");
    await loadAllUserData();
  } catch (err) {
    showToast(err.message, "error");
  }
};

window.startEditReminder = function (reminderId) {
  const rem = state.reminders.find((r) => r.id === reminderId);
  if (!rem) return;
  document.getElementById("reminder-edit-id").value = rem.id;
  document.getElementById("reminder-form-title").textContent = `Edit Pengingat #${rem.id}`;
  document.getElementById("reminder-task-select").value = rem.task_id;
  document.getElementById("reminder-type-select").value = rem.type;
  document.getElementById("reminder-active-select").value = String(rem.active);
  document.getElementById("reminder-submit-btn").textContent = "Update";
  document.getElementById("btn-cancel-reminder-edit").classList.remove("hidden");
};

function resetReminderForm() {
  document.getElementById("reminder-form").reset();
  document.getElementById("reminder-edit-id").value = "";
  document.getElementById("reminder-form-title").textContent = "Tambah Pengingat Baru";
  document.getElementById("reminder-submit-btn").textContent = "Simpan";
  document.getElementById("btn-cancel-reminder-edit").classList.add("hidden");
}

window.deleteReminder = async function (reminderId) {
  if (!confirm("Hapus pengingat ini?")) return;
  try {
    await apiRequest(`/reminders/${reminderId}`, { method: "DELETE" });
    showToast("Pengingat dihapus.", "success");
    await loadAllUserData();
  } catch (err) {
    showToast(err.message, "error");
  }
};

// ---------------------------------------------------------------------------
// Tab Navigation & Event Listeners
// ---------------------------------------------------------------------------

function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tabName);
  });
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("hidden", panel.id !== `tab-${tabName}`);
  });
  document.getElementById("sidebar").classList.remove("open");
}

document.addEventListener("DOMContentLoaded", () => {
  // Toggle Login <-> Register
  document.getElementById("show-register-link").addEventListener("click", (e) => {
    e.preventDefault();
    document.getElementById("login-form").classList.add("hidden");
    document.getElementById("register-form").classList.remove("hidden");
  });

  document.getElementById("show-login-link").addEventListener("click", (e) => {
    e.preventDefault();
    document.getElementById("register-form").classList.add("hidden");
    document.getElementById("login-form").classList.remove("hidden");
  });

  // Demo quick-fill login buttons
  document.querySelectorAll("[data-demo-email]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("login-email").value = btn.dataset.demoEmail;
      document.getElementById("login-password").value = btn.dataset.demoPass;
    });
  });

  // Login Submit
  document.getElementById("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("login-email").value.trim();
    const password = document.getElementById("login-password").value;
    try {
      const res = await apiRequest("/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      showToast(`Selamat datang, ${res.user.name}!`, "success");
      setLoggedInUser(res.user);
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Register Submit
  document.getElementById("register-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("reg-name").value.trim();
    const email = document.getElementById("reg-email").value.trim();
    const password = document.getElementById("reg-password").value;
    try {
      const res = await apiRequest("/register", {
        method: "POST",
        body: JSON.stringify({ name, email, password }),
      });
      showToast("Akun berhasil dibuat!", "success");
      setLoggedInUser(res.user);
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Logout
  document.getElementById("logout-btn").addEventListener("click", () => {
    setLoggedInUser(null);
    showToast("Anda telah logout.", "info");
  });

  // Sidebar navigation
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.getElementById("sidebar-toggle").addEventListener("click", () => {
    document.getElementById("sidebar").classList.toggle("open");
  });

  document.getElementById("btn-scroll-task-form").addEventListener("click", () => {
    resetTaskForm();
    document.getElementById("dashboard-task-form-card").scrollIntoView({ behavior: "smooth" });
    document.getElementById("task-title-input").focus();
  });

  document.getElementById("btn-goto-add-task").addEventListener("click", () => {
    switchTab("dashboard");
    resetTaskForm();
    document.getElementById("dashboard-task-form-card").scrollIntoView({ behavior: "smooth" });
  });

  document.getElementById("btn-refresh-dashboard").addEventListener("click", loadAllUserData);

  // Toggle inline new course inputs inside task form
  document.getElementById("task-course-select").addEventListener("change", () => {
    toggleInlineCourseFields();
    if (document.getElementById("task-course-select").value === "__NEW__") {
      document.getElementById("inline-course-name").focus();
    }
  });

  // Task Form Submit (Create or Update)
  document.getElementById("task-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("task-edit-id").value;
    let courseId = document.getElementById("task-course-select").value;

    try {
      if (courseId === "__NEW__") {
        const newCourseName = document.getElementById("inline-course-name").value.trim();
        const newCourseCode = document.getElementById("inline-course-code").value.trim() || `MK${String(state.courses.length + 1).padStart(2, "0")}`;
        const newCourseLecturer = document.getElementById("inline-course-lecturer").value.trim() || "-";

        if (!newCourseName) {
          showToast("Nama mata kuliah baru wajib diisi!", "error");
          document.getElementById("inline-course-name").focus();
          return;
        }

        const createdCourse = await apiRequest("/courses", {
          method: "POST",
          body: JSON.stringify({
            user_id: state.user.id,
            name: newCourseName,
            code: newCourseCode,
            lecturer: newCourseLecturer,
          }),
        });
        courseId = createdCourse.id;
      } else if (!courseId) {
        showToast("Pilih atau tulis mata kuliah terlebih dahulu!", "error");
        return;
      }

      const payload = {
        user_id: state.user.id,
        course_id: Number(courseId),
        title: document.getElementById("task-title-input").value.trim(),
        deadline: document.getElementById("task-deadline-input").value,
        status: document.getElementById("task-status-select").value,
      };

      if (editId) {
        await apiRequest(`/tasks/${editId}`, { method: "PUT", body: JSON.stringify(payload) });
        showToast("Tugas berhasil diperbarui.", "success");
      } else {
        const reminderType = document.getElementById("task-reminder-select").value;
        if (reminderType) payload.reminder_type = reminderType;
        await apiRequest("/tasks", { method: "POST", body: JSON.stringify(payload) });
        showToast("Tugas baru berhasil ditambahkan.", "success");
      }
      resetTaskForm();
      await loadAllUserData();
    } catch (err) {
      showToast(err.message, "error");
    }
  });
  document.getElementById("btn-cancel-task-edit").addEventListener("click", resetTaskForm);

  // Task Filters
  document.getElementById("task-search-input").addEventListener("input", renderAllTasksTable);
  document.getElementById("task-filter-status").addEventListener("change", renderAllTasksTable);

  // Course Form Submit
  document.getElementById("course-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("course-edit-id").value;
    const payload = {
      user_id: state.user.id,
      code: document.getElementById("course-code-input").value.trim(),
      name: document.getElementById("course-name-input").value.trim(),
      lecturer: document.getElementById("course-lecturer-input").value.trim(),
    };

    try {
      if (editId) {
        await apiRequest(`/courses/${editId}`, { method: "PUT", body: JSON.stringify(payload) });
        showToast("Mata kuliah diperbarui.", "success");
      } else {
        await apiRequest("/courses", { method: "POST", body: JSON.stringify(payload) });
        showToast("Mata kuliah ditambahkan.", "success");
      }
      resetCourseForm();
      await loadAllUserData();
    } catch (err) {
      showToast(err.message, "error");
    }
  });
  document.getElementById("btn-cancel-course-edit").addEventListener("click", resetCourseForm);

  // Reminder Form Submit
  document.getElementById("reminder-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("reminder-edit-id").value;
    const taskId = document.getElementById("reminder-task-select").value;
    if (!taskId) {
      showToast("Pilih tugas terlebih dahulu!", "error");
      return;
    }

    const payload = {
      task_id: Number(taskId),
      type: document.getElementById("reminder-type-select").value,
      active: document.getElementById("reminder-active-select").value === "true",
    };

    try {
      if (editId) {
        await apiRequest(`/reminders/${editId}`, { method: "PUT", body: JSON.stringify(payload) });
        showToast("Pengingat diperbarui.", "success");
      } else {
        await apiRequest("/reminders", { method: "POST", body: JSON.stringify(payload) });
        showToast("Pengingat baru ditambahkan.", "success");
      }
      resetReminderForm();
      await loadAllUserData();
    } catch (err) {
      showToast(err.message, "error");
    }
  });
  document.getElementById("btn-cancel-reminder-edit").addEventListener("click", resetReminderForm);

  // Profile Update Form
  document.getElementById("profile-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      name: document.getElementById("profile-name").value.trim(),
      email: document.getElementById("profile-email").value.trim(),
    };
    const newPassword = document.getElementById("profile-password").value.trim();
    if (newPassword) payload.password = newPassword;

    try {
      const res = await apiRequest(`/users/${state.user.id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      document.getElementById("profile-password").value = "";
      showToast("Profil berhasil diperbarui.", "success");
      setLoggedInUser(res.user);
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // API Base URL Config Form
  document.getElementById("api-config-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const nextUrl = document.getElementById("api-url-input").value.trim().replace(/\/+$/, "");
    if (!nextUrl) return;
    currentApiBaseUrl = nextUrl;
    localStorage.setItem("studymate_api_url", nextUrl);
    showToast(`API URL diatur ke ${nextUrl}`, "info");
    checkApiHealth();
    loadAllUserData();
  });

  document.getElementById("btn-reset-api-url").addEventListener("click", () => {
    currentApiBaseUrl = API_BASE_URL;
    localStorage.removeItem("studymate_api_url");
    document.getElementById("api-url-input").value = API_BASE_URL;
    showToast("API URL direset ke default.", "info");
    checkApiHealth();
    loadAllUserData();
  });

  // Initial render
  renderAuthOrApp();
});
