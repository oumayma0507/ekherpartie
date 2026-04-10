
const API_BASE = "http://localhost:3000/api/coaching";

const studentIdInput = document.getElementById("studentId");
const realCoachIdInput = document.getElementById("realCoachId");

const homeScreen = document.getElementById("home-screen");
const chatScreen = document.getElementById("chat-screen");
const startSmartBtn = document.getElementById("startSmartBtn");
const backBtn = document.getElementById("backBtn");

const chatNm = document.getElementById("chat-nm");
const chatStatusText = document.getElementById("chat-st-txt");
const chatAvWrap = document.getElementById("chat-av-wrap");
const sessionInfoLabel = document.getElementById("sessionInfoLabel");

const messagesEl = document.getElementById("messages");
const txtEl = document.getElementById("txt");
const sendBtn = document.getElementById("sendBtn");
const micBtn = document.getElementById("mic");
const qrs = document.getElementById("qrs");
const timerEl = document.getElementById("timer");
const toastEl = document.getElementById("toast");

let currentSessionId = null;
let currentMode = null;
let currentCoachId = null;
let refreshInterval = null;
let timerInterval = null;
let timerSeconds = 0;
let mediaRecorder = null;
let audioChunks = [];
let isRecording = false;

const coaches = [
  {
    id: 0,
    coachCollectionId: "69d7cf714257ab59fa81e74f",
    name: "Dr. Sophie Martin",
    title: "Psychologue clinicienne",
    spec: "Th rapie Cognitivo-Comportementale",
    tags: ["tcc"],
    rating: 4.9,
    sessions: 312,
    exp: "8 ans",
    status: "Disponible",
    ok: true,
    desc: "Sp cialis e dans les troubles anxieux, la d pression l g re et le d veloppement personnel chez les  tudiants.",
    themes: ["Anxi t ", "D pression", "Confiance"],
    color: "#6d3ae8",
    bg: "linear-gradient(135deg,#2e1065,#4c1d95)",
    skin: "#f5c890",
    hair: "#3d1a0a",
    outfit: "#6d3ae8",
    hs: "bun"
  },
  {
    id: 1,
    coachCollectionId: "69d7cf714257ab59fa81e74f",
    name: "Dr. Karim Mansouri",
    title: "Coach certifi  Mindfulness",
    spec: "Mindfulness & M ditation",
    tags: ["mindfulness"],
    rating: 4.8,
    sessions: 198,
    exp: "6 ans",
    status: "Disponible",
    ok: true,
    desc: "Guide ses clients vers la pleine conscience et la r silience   travers des pratiques m ditatives.",
    themes: ["Stress", "Concentration", " quilibre"],
    color: "#14b8a6",
    bg: "linear-gradient(135deg,#042f2e,#0d9488)",
    skin: "#c8823c",
    hair: "#100804",
    outfit: "#0d9488",
    hs: "beard"
  },
  {
    id: 2,
    coachCollectionId: "69d7cf714257ab59fa81e74f",
    name: "Prof. Leila Hamdi",
    title: "Chercheure Psycho Positive",
    spec: "Psychologie Positive",
    tags: ["positif"],
    rating: 5.0,
    sessions: 445,
    exp: "12 ans",
    status: "Complet",
    ok: false,
    desc: "Pionni re de l'approche forces en Tunisie. Aide   construire un  tat d'esprit de croissance et d' panouissement.",
    themes: ["Motivation", "Bonheur", "Potentiel"],
    color: "#d97706",
    bg: "linear-gradient(135deg,#78350f,#d97706)",
    skin: "#7c4010",
    hair: "#120600",
    outfit: "#d97706",
    hs: "afro"
  },
  {
    id: 3,
    coachCollectionId: "69d7cf714257ab59fa81e74f",
    name: "Coach Youssef Belhadj",
    title: "Praticien PNL & Hypnoth rapeute",
    spec: "Programmation Neurolinguistique",
    tags: ["pnl"],
    rating: 4.7,
    sessions: 267,
    exp: "10 ans",
    status: "Disponible",
    ok: true,
    desc: "Expert en PNL et hypnose ericksonienne pour lever les blocages et maximiser le potentiel personnel.",
    themes: ["Blocages", "Performance", "Confiance"],
    color: "#f43f7a",
    bg: "linear-gradient(135deg,#500724,#db2777)",
    skin: "#c8883a",
    hair: "#0d0806",
    outfit: "#db2777",
    hs: "fade"
  }
];

function rb() {
  const cvs = document.getElementById("bg");
  const cx = cvs.getContext("2d");
  cvs.width = innerWidth;
  cvs.height = innerHeight;
  return { cvs, cx };
}
let bgState = rb();
addEventListener("resize", () => {
  bgState = rb();
});
const pts = Array.from({ length: 55 }, () => ({
  x: Math.random() * innerWidth,
  y: Math.random() * innerHeight,
  vx: (Math.random() - 0.5) * 0.22,
  vy: (Math.random() - 0.5) * 0.22,
  r: Math.random() * 1.6 + 0.4,
  p: Math.random() * Math.PI * 2,
}));
function drawBg() {
  const { cvs, cx } = bgState;
  cx.clearRect(0, 0, cvs.width, cvs.height);
  const t = Date.now() * 0.001;
  pts.forEach((p) => {
    p.x += p.vx;
    p.y += p.vy;
    if (p.x < 0 || p.x > cvs.width) p.vx *= -1;
    if (p.y < 0 || p.y > cvs.height) p.vy *= -1;
    const a = 0.5 + 0.5 * Math.sin(t + p.p);
    cx.beginPath();
    cx.arc(p.x, p.y, p.r * (1 + 0.3 * a), 0, Math.PI * 2);
    cx.fillStyle = `rgba(109,58,232,${0.07 + 0.1 * a})`;
    cx.fill();
  });
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const dx = pts[i].x - pts[j].x;
      const dy = pts[i].y - pts[j].y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < 115) {
        cx.beginPath();
        cx.moveTo(pts[i].x, pts[i].y);
        cx.lineTo(pts[j].x, pts[j].y);
        cx.strokeStyle = `rgba(109,58,232,${(1 - d / 115) * 0.06})`;
        cx.lineWidth = 0.5;
        cx.stroke();
      }
    }
  }
  requestAnimationFrame(drawBg);
}
drawBg();

function makeAv(c) {
  const id = c.id, s = c.skin, h = c.hair, o = c.outfit;
  let hp = '', brd = '', ex = '';
  if (c.hs === 'bun') {
    hp = `<ellipse cx="36" cy="14" rx="24" ry="14" fill="${h}"/><ellipse cx="36" cy="9" rx="10" ry="10" fill="${h}" opacity=".85"/><circle cx="36" cy="5" r="7" fill="${h}"/>`;
  } else if (c.hs === 'beard') {
    hp = `<path d="M13 22 Q14 4 36 2 Q58 4 59 22 Q53 10 36 9 Q19 10 13 22Z" fill="${h}"/>`;
    brd = `<path d="M18 44 Q20 57 36 59 Q52 57 54 44 Q47 51 36 52 Q25 51 18 44Z" fill="${h}" opacity=".88"/>`;
  } else if (c.hs === 'afro') {
    hp = `<ellipse cx="36" cy="14" rx="30" ry="22" fill="${h}"/><ellipse cx="20" cy="24" rx="10" ry="16" fill="${h}"/><ellipse cx="52" cy="24" rx="10" ry="16" fill="${h}"/>`;
    ex = `<path d="M14 16 Q36 8 58 16" stroke="#c9a84c" stroke-width="2.5" fill="none" opacity=".9"/><circle cx="36" cy="7" r="4.5" fill="#c9a84c"/>`;
  } else if (c.hs === 'fade') {
    hp = `<path d="M13 22 Q14 4 36 2 Q58 4 59 22 Q53 10 36 9 Q19 10 13 22Z" fill="${h}"/><path d="M13 22 Q12 28 13 37" stroke="${h}" stroke-width="5" fill="none" opacity=".55"/><path d="M59 22 Q60 28 59 37" stroke="${h}" stroke-width="5" fill="none" opacity=".55"/>`;
  }
  return `<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg">
<defs><linearGradient id="abg${id}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${o}" stop-opacity=".45"/><stop offset="100%" stop-color="${o}" stop-opacity=".1"/></linearGradient></defs>
<rect width="72" height="72" rx="36" fill="url(#abg${id})"/>
${hp}
<ellipse cx="36" cy="33" rx="19" ry="22" fill="${s}"/>
${brd}
<ellipse cx="28.5" cy="31" rx="3.5" ry="3.5" fill="white"/>
<ellipse cx="43.5" cy="31" rx="3.5" ry="3.5" fill="white"/>
<circle cx="29" cy="31" r="2.2" fill="${h}"/>
<circle cx="44" cy="31" r="2.2" fill="${h}"/>
<circle cx="29.8" cy="30" r=".8" fill="white"/>
<circle cx="44.8" cy="30" r=".8" fill="white"/>
<path d="M25 24 Q29 21 33 23" stroke="${h}" stroke-width="1.8" fill="none" stroke-linecap="round"/>
<path d="M39 23 Q43 21 47 24" stroke="${h}" stroke-width="1.8" fill="none" stroke-linecap="round"/>
<path d="M34 36 Q36 39 38 36" stroke="${s === '#7c4010' ? '#5a2808' : '#c8996a'}" stroke-width="1.4" fill="none" stroke-linecap="round"/>
<path d="M30 44 Q36 49 42 44" stroke="${s === '#7c4010' ? '#8b3a18' : '#c07060'}" stroke-width="2" fill="none" stroke-linecap="round"/>
<path d="M16 72 Q14 60 18 55 L36 61 L54 55 Q58 60 56 72 Z" fill="${o}"/>
${ex}
</svg>`;
}

function stars(n) {
  return '?'.repeat(Math.floor(n)) + (n % 1 >= 0.5 ? ' ' : '');
}

function renderGrid() {
  const g = document.getElementById('grid');
  g.innerHTML = '';
  coaches.forEach((c) => {
    const el = document.createElement('div');
    el.className = 'coach-card';
    el.innerHTML = `
<div class="card-banner" style="background:${c.bg}">
  <div style="position:absolute;inset:0;opacity:.25;background:radial-gradient(circle at 25% 50%,rgba(255,255,255,.15),transparent)"></div>
  <div style="position:absolute;top:13px;right:13px"><span class="badge badge-${c.ok ? 'green' : 'orange'}">${c.status}</span></div>
</div>
<div class="card-body">
  <div class="coach-photo">${makeAv(c)}</div>
  <div class="coach-meta">
    <div><div class="coach-fullname">${c.name}</div><div class="coach-title-text">${c.title}</div></div>
  </div>
  <div class="coach-spec-lbl">${c.spec}</div>
  <p class="coach-desc">${c.desc}</p>
  <div class="coach-stats">
    <div class="stat"><span class="stars">${stars(c.rating)}</span><span>${c.rating}</span></div>
    <div class="stat">${c.exp}</div>
    <div class="stat">${c.sessions}</div>
  </div>
  <div class="coach-tags">${c.themes.map((t) => `<span class="tag">${t}</span>`).join('')}</div>
  <div class="card-actions">
    <button class="btn-start" data-coach-id="${c.coachCollectionId}" data-coach-name="${c.name}" data-coach-title="${c.title}" data-coach-color="${c.color}">
      Discuter
    </button>
  </div>
</div>`;
    g.appendChild(el);
  });
}
renderGrid();

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  setTimeout(() => toastEl.classList.remove("show"), 3000);
}

function getStudentId() {
  return studentIdInput.value.trim();
}

function getRealCoachId() {
  return realCoachIdInput.value.trim();
}

function openChatScreen() {
  homeScreen.classList.add("hidden");
  chatScreen.classList.remove("hidden");
}

function goBack() {
  stopRefresh();
  stopTimer();
  currentSessionId = null;
  currentMode = null;
  currentCoachId = null;
  homeScreen.classList.remove("hidden");
  chatScreen.classList.add("hidden");
  messagesEl.innerHTML = "";
  txtEl.value = "";
  qrs.style.display = "flex";
}
backBtn.addEventListener("click", goBack);

function setHeaderAvatarSmart() {
  chatAvWrap.innerHTML = `<div class="chat-ai-ico"><svg viewBox="0 0 24 24" fill="none" width="18" height="18"><path d="M12 2L14.5 9.5H22L16 14L18.5 21.5L12 17L5.5 21.5L8 14L2 9.5H9.5L12 2Z" fill="white" opacity=".9"/></svg></div>`;
}

function setHeaderAvatarCoach(name, color) {
  const initial = (name || "C").charAt(0).toUpperCase();
  chatAvWrap.innerHTML = `<div style="width:40px;height:40px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:${color || '#6d3ae8'};color:white;font-weight:700;box-shadow:0 0 12px ${color || '#6d3ae8'}66;">${initial}</div>`;
}
async function startSmartSession() {
  const studentId = getStudentId();
  if (!studentId) {
    showToast("Saisissez d'abord l'ID  tudiant.");
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/start-session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentId,
        mode: "smart"
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Erreur cr ation session smart.");

    currentSessionId = data.session.id;
    currentMode = "smart";
    currentCoachId = null;

    chatNm.textContent = "Smart Coach IA";
    chatStatusText.textContent = "En ligne   Pr t   vous accompagner";
    sessionInfoLabel.textContent = currentSessionId;
    setHeaderAvatarSmart();

    openChatScreen();
    resetChatState();
    await loadMessages();

    appendSystemIntro("Bonjour ! Je suis votre Smart Coach IA ?? Dites-moi ce qui vous p se en ce moment.");
    startRefresh();
    startTimer();
  } catch (err) {
    showToast(err.message || "Erreur inconnue.");
  }
}
startSmartBtn.addEventListener("click", startSmartSession);
document.getElementById("smartCoachCard").addEventListener("click", (e) => {
  if (e.target.closest("button")) return;
  startSmartSession();
});

async function startRealSession(coachId, coachName, coachTitle, coachColor) {
  const studentId = getStudentId();
  if (!studentId) {
    showToast("Saisissez d'abord l'ID  tudiant.");
    return;
  }

  const finalCoachId = coachId || getRealCoachId();
  if (!finalCoachId) {
    showToast("ID coach r el manquant.");
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/start-session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentId,
        coachId: finalCoachId,
        mode: "real"
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Erreur cr ation session r elle.");

    currentSessionId = data.session.id;
    currentMode = "real";
    currentCoachId = finalCoachId;

    chatNm.textContent = coachName || "Coach R el";
    chatStatusText.textContent = `${coachTitle || "Coach"}   Session ouverte`;
    sessionInfoLabel.textContent = currentSessionId;
    setHeaderAvatarCoach(coachName, coachColor);

    openChatScreen();
    resetChatState();
    await loadMessages();

    appendSystemIntro(`Session ouverte avec ${coachName || "votre coach"}. Vous pouvez commencer    crire.`);
    startRefresh();
    startTimer();
  } catch (err) {
    showToast(err.message || "Erreur inconnue.");
  }
}

function resetChatState() {
  messagesEl.innerHTML = "";
  txtEl.value = "";
  qrs.style.display = "flex";
}

function appendSystemIntro(text) {
  if (messagesEl.children.length > 0) return;
  appendAI(text, "Maintenant");
}

function appendAI(text, time = now()) {
  const d = document.createElement("div");
  d.className = "msg ai";
  d.innerHTML = `${currentMode === "smart" ? `<div class="msg-av"><svg viewBox="0 0 24 24" fill="none"><path d="M12 2L14.5 9.5H22L16 14L18.5 21.5L12 17L5.5 21.5L8 14L2 9.5H9.5L12 2Z" fill="white" opacity=".9"/></svg></div>` : `<div class="msg-av">${(chatNm.textContent || "C").charAt(0)}</div>`}<div class="msg-wrap"><div class="bubble ai-bub">${escapeHtml(text).replace(/\n/g, "<br>")}</div><div class="msg-time">${time}</div></div>`;
  messagesEl.appendChild(d);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function appendUser(text, time = now()) {
  qrs.style.display = "none";
  const d = document.createElement("div");
  d.className = "msg user";
  d.innerHTML = `<div class="msg-av user-av">V</div><div class="msg-wrap"><div class="bubble user-bub">${escapeHtml(text)}</div><div class="msg-time">${time}</div></div>`;
  messagesEl.appendChild(d);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function appendTyping() {
  const d = document.createElement("div");
  d.className = "typing";
  d.id = "typing-indicator";
  d.innerHTML = `${currentMode === "smart" ? `<div class="msg-av"><svg viewBox="0 0 24 24" fill="none"><path d="M12 2L14.5 9.5H22L16 14L18.5 21.5L12 17L5.5 21.5L8 14L2 9.5H9.5L12 2Z" fill="white" opacity=".9"/></svg></div>` : `<div class="msg-av">${(chatNm.textContent || "C").charAt(0)}</div>`}<div class="typing-dots"><span></span><span></span><span></span></div>`;
  messagesEl.appendChild(d);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function removeTyping() {
  const el = document.getElementById("typing-indicator");
  if (el) el.remove();
}

function now() {
  return new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

function escapeHtml(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

async function sendMessageFlow(content) {
  if (!currentSessionId) {
    showToast("Aucune session active.");
    return;
  }
  const studentId = getStudentId();
  if (!studentId) {
    showToast("ID  tudiant manquant.");
    return;
  }

  appendUser(content);

  try {
    const res = await fetch(`${API_BASE}/send-message`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: currentSessionId,
        content,
        senderType: "student",
        senderUser: studentId
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Erreur envoi message.");

    txtEl.value = "";

    if (currentMode === "smart") {
      appendTyping();
      const aiRes = await fetch(`${API_BASE}/smart-reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: currentSessionId,
          content
        })
      });
      const aiData = await aiRes.json();
      removeTyping();
      if (!aiRes.ok) throw new Error(aiData.error || "Erreur smart coach.");

      await loadMessages();

      const aiText = aiData?.data?.content || aiData?.iaText || "";
      if (aiText) {
        await playTTS(aiText);
      }
    } else {
      await loadMessages();
    }
  } catch (err) {
    removeTyping();
    showToast(err.message || "Erreur inconnue.");
  }
}

async function loadMessages() {
  if (!currentSessionId) return;

  try {
    const res = await fetch(`${API_BASE}/session/${currentSessionId}/messages`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Erreur chargement messages.");

    messagesEl.innerHTML = "";
    data.docs.forEach((msg) => {
      const type = msg.senderType;
      const content = msg.content || "";
      const time = formatDateTime(msg.createdAt);
      if (type === "student") {
        appendUser(content, time);
      } else {
        appendAI(content, time);
      }
    });
  } catch (err) {
    console.error(err);
  }
}

function formatDateTime(dateStr) {
  if (!dateStr) return now();
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return now();
  return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

function startRefresh() {
  stopRefresh();
  refreshInterval = setInterval(loadMessages, 3000);
}
function stopRefresh() {
  if (refreshInterval) {
    clearInterval(refreshInterval);
    refreshInterval = null;
  }
}

function startTimer() {
  stopTimer();
  timerSeconds = 0;
  timerEl.textContent = "00:00";
  timerInterval = setInterval(() => {
    timerSeconds++;
    const m = String(Math.floor(timerSeconds / 60)).padStart(2, "0");
    const s = String(timerSeconds % 60).padStart(2, "0");
    timerEl.textContent = `${m}:${s}`;
  }, 1000);
}
function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

async function playTTS(text) {
  try {
    const res = await fetch(`${API_BASE}/voice`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ttsText: text })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Erreur TTS.");

    if (data.audioBase64) {
      const audio = new Audio(`data:audio/mp3;base64,${data.audioBase64}`);
      await audio.play();
    }
  } catch (err) {
    console.error("Erreur TTS:", err);
  }
}

sendBtn.addEventListener("click", async () => {
  const msg = txtEl.value.trim();
  if (!msg) return;
  await sendMessageFlow(msg);
});

txtEl.addEventListener("keydown", async (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    const msg = txtEl.value.trim();
    if (!msg) return;
    await sendMessageFlow(msg);
  }
});

txtEl.addEventListener("input", () => {
  txtEl.style.height = "auto";
  txtEl.style.height = Math.min(txtEl.scrollHeight, 120) + "px";
});

document.querySelectorAll(".qr").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const msg = btn.textContent.trim();
    txtEl.value = "";
    await sendMessageFlow(msg);
  });
});

document.querySelectorAll('.btn-start').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const coachId = btn.dataset.coachId;
    const coachName = btn.dataset.coachName;
    const coachTitle = btn.dataset.coachTitle;
    const coachColor = btn.dataset.coachColor;
    await startRealSession(coachId, coachName, coachTitle, coachColor);
  });
});

micBtn.addEventListener("click", async () => {
  if (isRecording) {
    mediaRecorder.stop();
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioChunks = [];
    mediaRecorder = new MediaRecorder(stream, { mimeType: "audio/webm" });

    mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) audioChunks.push(event.data);
    };

    mediaRecorder.onstop = async () => {
      isRecording = false;
      micBtn.classList.remove("active");

      const audioBlob = new Blob(audioChunks, { type: "audio/webm" });
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64Audio = reader.result;

        try {
          const res = await fetch(`${API_BASE}/voice`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sttOnly: true,
              audioBase64: base64Audio
            })
          });

          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Erreur STT.");

          if (data.userText) {
            txtEl.value = data.userText;
            await sendMessageFlow(data.userText);
          }
        } catch (err) {
          showToast(err.message || "Erreur transcription.");
        }
      };
      reader.readAsDataURL(audioBlob);

      stream.getTracks().forEach((track) => track.stop());
    };

    mediaRecorder.start();
    isRecording = true;
    micBtn.classList.add("active");
    showToast("Parlez maintenant...");
  } catch (err) {
    showToast("Micro non disponible.");
  }
});

window.addEventListener("beforeunload", () => {
  stopRefresh();
  stopTimer();
});

showToast("Page  tudiante pr te.");
const STORAGE_KEYS = {
  studentId: "smartcoaching_studentId",
  realCoachId: "smartcoaching_realCoachId"
};

function loadSavedStudentData() {
  const savedStudentId = localStorage.getItem(STORAGE_KEYS.studentId);
  const savedCoachId = localStorage.getItem(STORAGE_KEYS.realCoachId);

  if (savedStudentId && studentIdInput) studentIdInput.value = savedStudentId;
  if (savedCoachId && realCoachIdInput) realCoachIdInput.value = savedCoachId;
}

function saveStudentData() {
  if (studentIdInput) {
    localStorage.setItem(STORAGE_KEYS.studentId, studentIdInput.value.trim());
  }
  if (realCoachIdInput) {
    localStorage.setItem(STORAGE_KEYS.realCoachId, realCoachIdInput.value.trim());
  }
}

if (studentIdInput) studentIdInput.addEventListener("input", saveStudentData);
if (realCoachIdInput) realCoachIdInput.addEventListener("input", saveStudentData);

loadSavedStudentData();
