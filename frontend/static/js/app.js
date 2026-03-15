/* ============================================================
   BabyLLM — Frontend Logic
   ============================================================ */

const API = '';  // same origin

// State
let currentMode = 'chat';
let lastQuestion = '';
let lastAnswer = '';
let isLoading = false;

// ---- Init ----
document.addEventListener('DOMContentLoaded', () => {
    checkHealth();
    loadStats();
    setupDragDrop();
    autoResizeTextarea(document.getElementById('chatInput'));
    setInterval(loadStats, 30000);
});

// ---- Mode Switching ----
function switchMode(mode) {
    currentMode = mode;
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.querySelector(`.nav-btn[data-mode="${mode}"]`).classList.add('active');
    document.querySelectorAll('.mode-panel').forEach(p => p.classList.remove('active'));
    document.getElementById(`panel${mode.charAt(0).toUpperCase() + mode.slice(1)}`).classList.add('active');

    if (mode === 'memory') loadMemories();
    if (mode === 'chat') {
        setTimeout(() => document.getElementById('chatInput')?.focus(), 100);
    }
}

// ---- Health Check ----
async function checkHealth() {
    try {
        const r = await fetch(`${API}/api/health`);
        const data = await r.json();
        const el = document.getElementById('healthDot');
        const txt = document.getElementById('healthText');
        if (data.status === 'healthy' && data.groq_configured) {
            el.className = 'health-indicator connected';
            txt.textContent = 'Connected';
        } else if (!data.groq_configured) {
            el.className = 'health-indicator error';
            txt.textContent = 'No API key';
        }
    } catch {
        const el = document.getElementById('healthDot');
        el.className = 'health-indicator error';
        document.getElementById('healthText').textContent = 'Offline';
    }
}

// ---- Stats ----
async function loadStats() {
    try {
        const r = await fetch(`${API}/api/stats`);
        const data = await r.json();
        document.getElementById('statMemories').textContent = data.total_memories;
        document.getElementById('statModel').textContent = data.model.split('-').slice(0, 2).join('-');
    } catch {}
}

// ---- Chat ----
function handleChatKey(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
}

async function sendMessage() {
    const input = document.getElementById('chatInput');
    const question = input.value.trim();
    if (!question || isLoading) return;

    isLoading = true;
    lastQuestion = question;
    input.value = '';
    input.style.height = 'auto';

    // Remove welcome message
    const welcome = document.querySelector('.welcome-message');
    if (welcome) welcome.remove();

    // Add user message
    appendMessage('user', question);

    // Show typing
    const typingId = showTyping();

    try {
        const r = await fetch(`${API}/api/ask`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ question }),
        });

        removeTyping(typingId);

        if (!r.ok) {
            const err = await r.json();
            appendMessage('assistant', `Error: ${err.detail || 'Something went wrong'}`, 0, true);
            return;
        }

        const data = await r.json();
        lastAnswer = data.answer;
        appendMessage('assistant', data.answer, data.memories_used);
    } catch (err) {
        removeTyping(typingId);
        appendMessage('assistant', 'Failed to connect to the server. Is BabyLLM running?', 0, true);
    } finally {
        isLoading = false;
        loadStats();
    }
}

function appendMessage(role, text, memoriesUsed = 0, isError = false) {
    const container = document.getElementById('chatMessages');
    const msg = document.createElement('div');
    msg.className = `message ${role}`;

    const avatar = role === 'user' ? 'Y' : '🧒';

    let metaHtml = '';
    if (role === 'assistant' && !isError) {
        metaHtml = `
            <div class="msg-meta">
                <span>${memoriesUsed} memor${memoriesUsed === 1 ? 'y' : 'ies'} used</span>
                <button class="msg-feedback-btn" onclick="openFeedback()">Rate answer</button>
            </div>`;
    }

    msg.innerHTML = `
        <div class="msg-avatar">${avatar}</div>
        <div class="msg-body">
            <div class="msg-content" ${isError ? 'style="border-color: var(--error); color: var(--error);"' : ''}>${escapeHtml(text)}</div>
            ${metaHtml}
        </div>`;

    container.appendChild(msg);
    container.scrollTop = container.scrollHeight;
}

function showTyping() {
    const container = document.getElementById('chatMessages');
    const id = 'typing-' + Date.now();
    const msg = document.createElement('div');
    msg.className = 'message assistant';
    msg.id = id;
    msg.innerHTML = `
        <div class="msg-avatar">🧒</div>
        <div class="msg-body">
            <div class="msg-content">
                <div class="typing-indicator"><span></span><span></span><span></span></div>
            </div>
        </div>`;
    container.appendChild(msg);
    container.scrollTop = container.scrollHeight;
    return id;
}

function removeTyping(id) {
    document.getElementById(id)?.remove();
}

// ---- Teach ----
async function teachFact() {
    const text = document.getElementById('teachInput').value.trim();
    const source = document.getElementById('teachSource').value.trim() || 'community';
    const category = document.getElementById('teachCategory').value.trim() || 'general';
    const result = document.getElementById('teachResult');

    if (!text) return;

    try {
        const r = await fetch(`${API}/api/teach`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, source, category }),
        });

        if (r.ok) {
            result.className = 'result-msg success';
            result.textContent = '✓ BabyLLM learned this fact!';
            document.getElementById('teachInput').value = '';
            loadStats();
        } else {
            const err = await r.json();
            result.className = 'result-msg error';
            result.textContent = `✗ ${err.detail}`;
        }
    } catch {
        result.className = 'result-msg error';
        result.textContent = '✗ Failed to connect to server';
    }

    setTimeout(() => { result.className = 'result-msg'; }, 4000);
}

async function bulkTeach() {
    const text = document.getElementById('bulkInput').value.trim();
    const result = document.getElementById('bulkResult');

    if (!text) return;

    const facts = text.split('\n').map(f => f.trim()).filter(f => f.length > 2);

    if (facts.length === 0) {
        result.className = 'result-msg error';
        result.textContent = '✗ No valid facts found';
        return;
    }

    try {
        const r = await fetch(`${API}/api/bulk-teach`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ facts }),
        });

        if (r.ok) {
            const data = await r.json();
            result.className = 'result-msg success';
            result.textContent = `✓ Taught ${data.count} facts to BabyLLM!`;
            document.getElementById('bulkInput').value = '';
            loadStats();
        } else {
            result.className = 'result-msg error';
            result.textContent = '✗ Failed to teach facts';
        }
    } catch {
        result.className = 'result-msg error';
        result.textContent = '✗ Failed to connect to server';
    }

    setTimeout(() => { result.className = 'result-msg'; }, 4000);
}

async function uploadFile(input) {
    const file = input.files[0];
    if (!file) return;

    const result = document.getElementById('uploadResult');
    const formData = new FormData();
    formData.append('file', file);

    try {
        const r = await fetch(`${API}/api/upload`, { method: 'POST', body: formData });

        if (r.ok) {
            const data = await r.json();
            result.className = 'result-msg success';
            result.textContent = `✓ Loaded "${data.filename}" — ${data.chunks_taught} knowledge chunks taught!`;
            loadStats();
        } else {
            const err = await r.json();
            result.className = 'result-msg error';
            result.textContent = `✗ ${err.detail}`;
        }
    } catch {
        result.className = 'result-msg error';
        result.textContent = '✗ Upload failed';
    }

    input.value = '';
    setTimeout(() => { result.className = 'result-msg'; }, 5000);
}

function setupDragDrop() {
    const zone = document.getElementById('dropZone');
    if (!zone) return;

    ['dragenter', 'dragover'].forEach(e => {
        zone.addEventListener(e, ev => { ev.preventDefault(); zone.classList.add('dragover'); });
    });

    ['dragleave', 'drop'].forEach(e => {
        zone.addEventListener(e, ev => { ev.preventDefault(); zone.classList.remove('dragover'); });
    });

    zone.addEventListener('drop', ev => {
        const file = ev.dataTransfer.files[0];
        if (file) {
            const input = document.getElementById('fileInput');
            const dt = new DataTransfer();
            dt.items.add(file);
            input.files = dt.files;
            uploadFile(input);
        }
    });
}

// ---- Memory ----
async function loadMemories() {
    const grid = document.getElementById('memoryGrid');

    try {
        const r = await fetch(`${API}/api/memories?limit=100`);
        const data = await r.json();

        if (data.memories.length === 0) {
            grid.innerHTML = '<div class="empty-state"><p>No memories yet. Go teach BabyLLM something!</p></div>';
            return;
        }

        grid.innerHTML = data.memories.map(m => {
            const badge = m.category || 'general';
            const badgeClass = ['correction', 'verified', 'uploaded'].includes(badge) ? badge : 'taught';
            const date = m.created_at ? new Date(m.created_at).toLocaleDateString() : '';

            return `
                <div class="memory-item">
                    <span class="memory-badge ${badgeClass}">${badge}</span>
                    <span class="memory-text">${escapeHtml(m.text_preview || '(no preview)')}</span>
                    <span class="memory-meta">${date}</span>
                </div>`;
        }).join('');
    } catch {
        grid.innerHTML = '<div class="empty-state"><p>Failed to load memories</p></div>';
    }
}

// ---- Feedback ----
function openFeedback() {
    document.getElementById('feedbackModal').classList.add('visible');
    document.getElementById('correctionArea').style.display = 'none';
}

function closeFeedback() {
    document.getElementById('feedbackModal').classList.remove('visible');
}

function showCorrection() {
    document.getElementById('correctionArea').style.display = 'flex';
}

async function submitFeedback(type) {
    const body = {
        question: lastQuestion,
        original_answer: lastAnswer,
        rating: type,
    };

    if (type === 'correct') {
        body.correct_answer = document.getElementById('correctionInput').value.trim();
        if (!body.correct_answer) return;
    }

    try {
        await fetch(`${API}/api/feedback`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
    } catch {}

    closeFeedback();
    document.getElementById('correctionInput').value = '';
    loadStats();
}

// ---- Helpers ----
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function autoResizeTextarea(el) {
    if (!el) return;
    el.addEventListener('input', () => {
        el.style.height = 'auto';
        el.style.height = Math.min(el.scrollHeight, 120) + 'px';
    });
}
