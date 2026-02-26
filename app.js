/* ════════════════════════════════════════
   FocusFlow — app.js
   Full Application Logic
   ════════════════════════════════════════ */

'use strict';

// ──────────────────────────────────────
// STATE
// ──────────────────────────────────────
let tasks = [];
let activeCategory = 'all';
let activeFilter = 'all';
let sortBy = 'created';
let pomodoroState = { running: false, mode: 'focus', timeLeft: 25 * 60, sessions: 0, interval: null };
let dragSrc = null;

const QUOTES = [
    { text: "The secret of getting ahead is getting started.", author: "Mark Twain" },
    { text: "It always seems impossible until it's done.", author: "Nelson Mandela" },
    { text: "Focus on being productive instead of busy.", author: "Tim Ferriss" },
    { text: "You don't have to be great to start, but you have to start to be great.", author: "Zig Ziglar" },
    { text: "Action is the foundational key to all success.", author: "Pablo Picasso" },
    { text: "Either you run the day, or the day runs you.", author: "Jim Rohn" },
    { text: "Productivity is never an accident.", author: "Paul J. Meyer" },
    { text: "Start where you are. Use what you have. Do what you can.", author: "Arthur Ashe" },
    { text: "Done is better than perfect.", author: "Sheryl Sandberg" },
    { text: "Small disciplines repeated with consistency lead to great achievements.", author: "John C. Maxwell" },
    { text: "Success is the sum of small efforts repeated day in and day out.", author: "Robert Collier" },
    { text: "The way to get started is to quit talking and begin doing.", author: "Walt Disney" },
];

// ──────────────────────────────────────
// DOM REFS
// ──────────────────────────────────────
const taskList = document.getElementById('task-list');
const emptyState = document.getElementById('empty-state');
const taskForm = document.getElementById('task-form');
const editForm = document.getElementById('edit-form');
const editModal = document.getElementById('edit-modal');
const filterBar = document.getElementById('filter-bar');
const progressFill = document.getElementById('progress-fill');
const progressGlow = document.getElementById('progress-glow');
const progressPct = document.getElementById('progress-pct');
const statTotal = document.getElementById('stat-total');
const statDone = document.getElementById('stat-done');
const statPending = document.getElementById('stat-pending');
const pageTitle = document.getElementById('page-title');
const headerDate = document.getElementById('header-date');
const quoteText = document.getElementById('quote-text');
const quoteAuthor = document.getElementById('quote-author');
const pomoTime = document.getElementById('pomo-time');
const pomoModeLabel = document.getElementById('pomo-mode-label');
const pomoSessions = document.getElementById('pomo-session-count');
const addTaskCard = document.getElementById('add-task-card');
const addTaskToggle = document.getElementById('add-task-toggle');
const sidebar = document.getElementById('sidebar');
const sidebarOverlay = document.getElementById('sidebar-overlay');
const canvas = document.getElementById('confetti-canvas');

// ──────────────────────────────────────
// UTILS
// ──────────────────────────────────────
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2);

function saveTasks() {
    localStorage.setItem('focusflow_tasks', JSON.stringify(tasks));
}
function loadTasks() {
    try { tasks = JSON.parse(localStorage.getItem('focusflow_tasks')) || []; }
    catch { tasks = []; }
}
function saveSettings() {
    localStorage.setItem('focusflow_settings', JSON.stringify({
        theme: document.documentElement.dataset.theme,
        pomodoro: { sessions: pomodoroState.sessions }
    }));
}
function loadSettings() {
    try {
        const s = JSON.parse(localStorage.getItem('focusflow_settings'));
        if (s) {
            document.documentElement.dataset.theme = s.theme || 'dark';
            if (s.pomodoro) pomodoroState.sessions = s.pomodoro.sessions || 0;
        }
    } catch { /* ignore */ }
}

function formatDeadline(iso) {
    const d = new Date(iso);
    const now = new Date();
    const diff = d - now;
    const days = Math.floor(diff / 86400000);
    const hrs = Math.floor((diff % 86400000) / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);

    if (diff < 0) return { label: '⚠️ Overdue', cls: 'overdue', countdown: formatDate(d) };
    if (diff < 3600000) return { label: '🔥 Due soon', cls: 'soon', countdown: `${mins}m left` };
    if (diff < 86400000) return { label: '⏰ Today', cls: 'soon', countdown: `${hrs}h ${mins}m left` };
    if (days === 1) return { label: '📅 Tomorrow', cls: '', countdown: '' };
    return { label: '📅 ' + formatDate(d), cls: '', countdown: days + 'd left' };
}

function formatDate(d) {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ──────────────────────────────────────
// DATE / QUOTE
// ──────────────────────────────────────
function updateHeaderDate() {
    const now = new Date();
    headerDate.textContent = now.toLocaleDateString('en-US', {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
}

let quoteIdx = 0;
function showQuote() {
    const q = QUOTES[quoteIdx];
    quoteText.style.opacity = '0';
    quoteAuthor.style.opacity = '0';
    setTimeout(() => {
        quoteText.textContent = `"${q.text}"`;
        quoteAuthor.textContent = `— ${q.author}`;
        quoteText.style.opacity = '1';
        quoteAuthor.style.opacity = '1';
    }, 200);
}
function nextQuote() {
    quoteIdx = (quoteIdx + 1) % QUOTES.length;
    showQuote();
}

// ──────────────────────────────────────
// PROGRESS & STATS
// ──────────────────────────────────────
function updateStats() {
    const filtered = getFilteredTasks();
    const total = filtered.length;
    const done = filtered.filter(t => t.completed).length;
    const pending = total - done;
    const pct = total ? Math.round((done / total) * 100) : 0;

    statTotal.textContent = total;
    statDone.textContent = done;
    statPending.textContent = pending;
    progressFill.style.width = pct + '%';
    progressGlow.style.width = pct + '%';
    progressPct.textContent = pct + '%';

    // Category badges
    const cats = ['all', 'work', 'study', 'personal', 'health'];
    cats.forEach(cat => {
        const count = cat === 'all' ? tasks.length : tasks.filter(t => t.category === cat).length;
        const el = document.getElementById(`badge-${cat}`);
        if (el) el.textContent = count;
    });
}

// ──────────────────────────────────────
// TASK FILTERING / SORTING
// ──────────────────────────────────────
function getFilteredTasks() {
    let list = [...tasks];

    // Category
    if (activeCategory !== 'all') list = list.filter(t => t.category === activeCategory);

    // Status filter
    if (activeFilter === 'pending') list = list.filter(t => !t.completed);
    if (activeFilter === 'completed') list = list.filter(t => t.completed);

    // Sort
    if (sortBy === 'deadline') {
        list.sort((a, b) => {
            if (!a.deadline && !b.deadline) return 0;
            if (!a.deadline) return 1;
            if (!b.deadline) return -1;
            return new Date(a.deadline) - new Date(b.deadline);
        });
    } else if (sortBy === 'priority') {
        const order = { high: 0, medium: 1, low: 2 };
        list.sort((a, b) => (order[a.priority] ?? 1) - (order[b.priority] ?? 1));
    } else {
        list.sort((a, b) => b.createdAt - a.createdAt);
    }

    return list;
}

// ──────────────────────────────────────
// RENDER TASKS
// ──────────────────────────────────────
function renderTasks() {
    const list = getFilteredTasks();
    taskList.innerHTML = '';

    if (list.length === 0) {
        emptyState.style.display = 'flex';
    } else {
        emptyState.style.display = 'none';
        list.forEach((task, i) => {
            const card = buildTaskCard(task, i);
            taskList.appendChild(card);
        });
    }
    updateStats();
}

function buildTaskCard(task, i) {
    const card = document.createElement('div');
    card.className = `task-card${task.completed ? ' completed' : ''}`;
    card.dataset.id = task.id;
    card.dataset.priority = task.priority || 'medium';
    card.style.animationDelay = `${i * 0.04}s`;

    // Deadline info
    let deadlineHTML = '';
    if (task.deadline) {
        const info = formatDeadline(task.deadline);
        deadlineHTML = `
      <span class="task-deadline ${info.cls}">
        ${info.label}
        ${info.countdown ? `<span class="countdown-badge">${info.countdown}</span>` : ''}
      </span>`;
    }

    card.innerHTML = `
    <div class="task-check" role="checkbox" aria-checked="${task.completed}" tabindex="0" title="Toggle complete">
      <svg viewBox="0 0 14 10" width="12" height="12" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="1 5 5 9 13 1"/>
      </svg>
    </div>
    <div class="task-body">
      <div class="task-title-row">
        <span class="task-name">${escHtml(task.title)}</span>
      </div>
      ${task.description ? `<p class="task-desc">${escHtml(task.description)}</p>` : ''}
      <div class="task-meta">
        <span class="tag tag-${task.category}">${catEmoji(task.category)} ${capitalize(task.category)}</span>
        <span class="tag-priority ${task.priority || 'medium'}">${priorityLabel(task.priority)}</span>
        ${deadlineHTML}
      </div>
    </div>
    <div class="task-actions">
      <button class="action-btn edit" title="Edit task" aria-label="Edit task">✏️</button>
      <button class="action-btn delete" title="Delete task" aria-label="Delete task">🗑️</button>
    </div>`;

    // Checkbox
    const check = card.querySelector('.task-check');
    check.addEventListener('click', () => toggleTask(task.id, card));
    check.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') toggleTask(task.id, card); });

    // Edit
    card.querySelector('.action-btn.edit').addEventListener('click', () => openEditModal(task.id));

    // Delete
    card.querySelector('.action-btn.delete').addEventListener('click', () => deleteTask(task.id, card));

    // Drag & drop
    card.draggable = true;
    card.addEventListener('dragstart', e => handleDragStart(e, card));
    card.addEventListener('dragover', e => handleDragOver(e, card));
    card.addEventListener('drop', e => handleDrop(e, card));
    card.addEventListener('dragend', () => handleDragEnd());

    return card;
}

function escHtml(str) {
    return (str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function catEmoji(cat) {
    return { work: '💼', study: '📚', personal: '🏠', health: '💪' }[cat] || '📌';
}
function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function priorityLabel(p) {
    return { high: '🔴 High', medium: '🟡 Medium', low: '🟢 Low' }[p] || '🟡 Medium';
}

// ──────────────────────────────────────
// TASK CRUD
// ──────────────────────────────────────
function addTask(title, category, priority, description, deadline) {
    const task = {
        id: uid(),
        title: title.trim(),
        category,
        priority,
        description: description.trim(),
        deadline,
        completed: false,
        createdAt: Date.now()
    };
    tasks.unshift(task);
    saveTasks();
    renderTasks();
}

function toggleTask(id, card) {
    const task = tasks.find(t => t.id === id);
    if (!task) return;
    task.completed = !task.completed;
    saveTasks();

    // Animate
    if (task.completed) {
        card.classList.add('completing');
        setTimeout(() => card.classList.remove('completing'), 300);
        launchConfetti();
    }
    renderTasks();
}

function deleteTask(id, card) {
    card.style.transition = 'all .25s ease';
    card.style.opacity = '0';
    card.style.transform = 'translateX(20px) scale(.95)';
    setTimeout(() => {
        tasks = tasks.filter(t => t.id !== id);
        saveTasks();
        renderTasks();
    }, 250);
}

function openEditModal(id) {
    const task = tasks.find(t => t.id === id);
    if (!task) return;
    document.getElementById('edit-task-id').value = task.id;
    document.getElementById('edit-title').value = task.title;
    document.getElementById('edit-category').value = task.category;
    document.getElementById('edit-priority').value = task.priority || 'medium';
    document.getElementById('edit-desc').value = task.description || '';
    document.getElementById('edit-deadline').value = task.deadline || '';
    editModal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
}

function closeEditModal() {
    editModal.style.display = 'none';
    document.body.style.overflow = '';
}

// ──────────────────────────────────────
// DRAG & DROP
// ──────────────────────────────────────
function handleDragStart(e, card) {
    dragSrc = card;
    e.dataTransfer.effectAllowed = 'move';
    card.style.opacity = '0.4';
}
function handleDragOver(e, card) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    card.classList.add('drag-over');
}
function handleDrop(e, target) {
    e.preventDefault();
    if (dragSrc === target) return;

    const srcId = dragSrc.dataset.id;
    const tgtId = target.dataset.id;

    // Reorder tasks array
    const srcIdx = tasks.findIndex(t => t.id === srcId);
    const tgtIdx = tasks.findIndex(t => t.id === tgtId);
    if (srcIdx === -1 || tgtIdx === -1) return;

    const [removed] = tasks.splice(srcIdx, 1);
    tasks.splice(tgtIdx, 0, removed);
    saveTasks();
    renderTasks();
}
function handleDragEnd() {
    document.querySelectorAll('.task-card').forEach(c => {
        c.style.opacity = '';
        c.classList.remove('drag-over');
    });
    dragSrc = null;
}

// ──────────────────────────────────────
// CONFETTI
// ──────────────────────────────────────
function launchConfetti() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const ctx = canvas.getContext('2d');
    const pieces = [];
    const colors = ['#a855f7', '#3b82f6', '#ec4899', '#22c55e', '#f59e0b', '#f43f5e', '#38bdf8'];

    for (let i = 0; i < 130; i++) {
        pieces.push({
            x: Math.random() * canvas.width,
            y: Math.random() * -canvas.height * .5,
            w: Math.random() * 10 + 5,
            h: Math.random() * 5 + 4,
            color: colors[Math.floor(Math.random() * colors.length)],
            vx: (Math.random() - .5) * 4,
            vy: Math.random() * 3 + 2,
            angle: Math.random() * 360,
            spin: (Math.random() - .5) * 8,
            alpha: 1
        });
    }

    let frame;
    let ttl = 160;

    function draw() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ttl--;
        pieces.forEach(p => {
            p.x += p.vx;
            p.y += p.vy;
            p.angle += p.spin;
            p.vy += .05;
            if (ttl < 60) p.alpha = Math.max(0, p.alpha - 1 / 60);

            ctx.save();
            ctx.globalAlpha = p.alpha;
            ctx.translate(p.x, p.y);
            ctx.rotate(p.angle * Math.PI / 180);
            ctx.fillStyle = p.color;
            ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
            ctx.restore();
        });
        if (ttl > 0) { frame = requestAnimationFrame(draw); }
        else { ctx.clearRect(0, 0, canvas.width, canvas.height); }
    }
    cancelAnimationFrame(frame);
    draw();
}

// ──────────────────────────────────────
// POMODORO TIMER
// ──────────────────────────────────────
const POMO_DURATIONS = { focus: 25 * 60, short: 5 * 60, long: 15 * 60 };

function formatTime(secs) {
    const m = String(Math.floor(secs / 60)).padStart(2, '0');
    const s = String(secs % 60).padStart(2, '0');
    return `${m}:${s}`;
}

function updatePomoDisplay() {
    pomoTime.textContent = formatTime(pomodoroState.timeLeft);
    pomoModeLabel.textContent = { focus: 'Focus', short: 'Short Break', long: 'Long Break' }[pomodoroState.mode];
    pomoSessions.textContent = pomodoroState.sessions;
}

function pomodoroTick() {
    if (pomodoroState.timeLeft > 0) {
        pomodoroState.timeLeft--;
        updatePomoDisplay();
    } else {
        clearInterval(pomodoroState.interval);
        pomodoroState.running = false;
        // Switch mode
        if (pomodoroState.mode === 'focus') {
            pomodoroState.sessions++;
            pomodoroState.mode = pomodoroState.sessions % 4 === 0 ? 'long' : 'short';
            document.getElementById('pomo-start').textContent = '▶';
        } else {
            pomodoroState.mode = 'focus';
            document.getElementById('pomo-start').textContent = '▶';
        }
        pomodoroState.timeLeft = POMO_DURATIONS[pomodoroState.mode];
        updatePomoDisplay();
        saveSettings();
        // Buzz notification
        if ('Notification' in window && Notification.permission === 'granted') {
            new Notification('FocusFlow ⏱️', {
                body: pomodoroState.mode === 'focus' ? 'Time to focus!' : 'Take a break!',
                icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">🍅</text></svg>'
            });
        }
    }
}

document.getElementById('pomo-start').addEventListener('click', () => {
    if (pomodoroState.running) {
        clearInterval(pomodoroState.interval);
        pomodoroState.running = false;
        document.getElementById('pomo-start').textContent = '▶';
    } else {
        pomodoroState.interval = setInterval(pomodoroTick, 1000);
        pomodoroState.running = true;
        document.getElementById('pomo-start').textContent = '⏸';
        // Request notification permission
        if ('Notification' in window && Notification.permission === 'default') {
            Notification.requestPermission();
        }
    }
});

document.getElementById('pomo-reset').addEventListener('click', () => {
    clearInterval(pomodoroState.interval);
    pomodoroState.running = false;
    pomodoroState.timeLeft = POMO_DURATIONS[pomodoroState.mode];
    document.getElementById('pomo-start').textContent = '▶';
    updatePomoDisplay();
});

document.getElementById('pomo-skip').addEventListener('click', () => {
    clearInterval(pomodoroState.interval);
    pomodoroState.running = false;
    if (pomodoroState.mode === 'focus') {
        pomodoroState.sessions++;
        pomodoroState.mode = pomodoroState.sessions % 4 === 0 ? 'long' : 'short';
    } else {
        pomodoroState.mode = 'focus';
    }
    pomodoroState.timeLeft = POMO_DURATIONS[pomodoroState.mode];
    document.getElementById('pomo-start').textContent = '▶';
    updatePomoDisplay();
});

// ──────────────────────────────────────
// FORM HANDLERS
// ──────────────────────────────────────
taskForm.addEventListener('submit', e => {
    e.preventDefault();
    const title = document.getElementById('task-title').value.trim();
    if (!title) {
        document.getElementById('task-title').focus();
        document.getElementById('task-title').style.borderColor = 'var(--high)';
        setTimeout(() => document.getElementById('task-title').style.borderColor = '', 1500);
        return;
    }
    addTask(
        title,
        document.getElementById('task-category').value,
        document.getElementById('task-priority').value,
        document.getElementById('task-desc').value,
        document.getElementById('task-deadline').value
    );
    taskForm.reset();
    addTaskCard.classList.remove('open');
});

editForm.addEventListener('submit', e => {
    e.preventDefault();
    const id = document.getElementById('edit-task-id').value;
    const task = tasks.find(t => t.id === id);
    if (!task) return;

    const newTitle = document.getElementById('edit-title').value.trim();
    if (!newTitle) return;

    task.title = newTitle;
    task.category = document.getElementById('edit-category').value;
    task.priority = document.getElementById('edit-priority').value;
    task.description = document.getElementById('edit-desc').value.trim();
    task.deadline = document.getElementById('edit-deadline').value;

    saveTasks();
    renderTasks();
    closeEditModal();
});

// ──────────────────────────────────────
// UI HANDLERS
// ──────────────────────────────────────

// Add task toggle
addTaskToggle.addEventListener('click', () => {
    addTaskCard.classList.toggle('open');
    if (addTaskCard.classList.contains('open')) {
        setTimeout(() => document.getElementById('task-title').focus(), 50);
    }
});

// Sidebar nav
document.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        activeCategory = btn.dataset.category;
        const labels = { all: 'All Tasks', work: 'Work', study: 'Study', personal: 'Personal', health: 'Health' };
        pageTitle.textContent = labels[activeCategory] || 'All Tasks';
        renderTasks();
        // Close sidebar on mobile
        if (window.innerWidth < 768) closeSidebar();
    });
});

// Filter chips
document.querySelectorAll('.filter-chip').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-chip').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        activeFilter = btn.dataset.filter;
        renderTasks();
    });
});

// Sort
document.getElementById('sort-select').addEventListener('change', e => {
    sortBy = e.target.value;
    renderTasks();
});

// Filter bar toggle
document.getElementById('filter-toggle').addEventListener('click', () => {
    filterBar.classList.toggle('open');
});

// Theme toggle
document.getElementById('theme-toggle').addEventListener('click', () => {
    const html = document.documentElement;
    html.dataset.theme = html.dataset.theme === 'dark' ? 'light' : 'dark';
    saveSettings();
});

// Edit modal close
document.getElementById('modal-close').addEventListener('click', closeEditModal);
editModal.addEventListener('click', e => { if (e.target === editModal) closeEditModal(); });

// Escape key
document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
        closeEditModal();
        if (addTaskCard.classList.contains('open')) addTaskCard.classList.remove('open');
    }
});

// Mobile sidebar
document.getElementById('menu-toggle').addEventListener('click', () => {
    sidebar.classList.toggle('open');
    sidebarOverlay.classList.toggle('open');
});
sidebarOverlay.addEventListener('click', closeSidebar);
function closeSidebar() {
    sidebar.classList.remove('open');
    sidebarOverlay.classList.remove('open');
}

// Quote refresh
document.getElementById('quote-refresh').addEventListener('click', nextQuote);

// Countdown refresh (every minute)
setInterval(() => {
    if (tasks.some(t => t.deadline && !t.completed)) renderTasks();
}, 60000);

// ──────────────────────────────────────
// KEYBOARD SHORTCUT
// ──────────────────────────────────────
document.addEventListener('keydown', e => {
    // Ctrl/Cmd + N → open add task
    if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
        e.preventDefault();
        addTaskCard.classList.add('open');
        setTimeout(() => document.getElementById('task-title').focus(), 60);
    }
});

// ──────────────────────────────────────
// INIT
// ──────────────────────────────────────
function init() {
    loadSettings();
    loadTasks();
    updateHeaderDate();
    updatePomoDisplay();
    showQuote();

    // Pick random intro quote
    quoteIdx = Math.floor(Math.random() * QUOTES.length);
    showQuote();

    renderTasks();
}

init();
