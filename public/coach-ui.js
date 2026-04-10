
const API_BASE = "/api/coaching";
const COACH_STORAGE_KEYS = {
  sessionId: "smartcoaching_last_session_id",
  coachUserId: "smartcoaching_last_coach_user_id"
};

const sessionIdInput = document.getElementById("sessionIdInput");
const coachUserIdInput = document.getElementById("coachUserIdInput");
const loadSessionBtn = document.getElementById("loadSessionBtn");
const sendCoachBtn = document.getElementById("sendCoachBtn");
const coachMicBtn = document.getElementById("coachMicBtn");
const coachInput = document.getElementById("coach-input");
const chatMessages = document.getElementById("chat-messages");
const studentList = document.getElementById("student-list");
const searchInput = document.getElementById("searchInput");

const convoAv = document.getElementById("convo-av");
const convoName = document.getElementById("convo-name");
const convoDetail = document.getElementById("convo-detail");
const convoStatus = document.getElementById("convo-status");

const rpAv = document.getElementById("rp-av");
const rpName = document.getElementById("rp-name");
const rpSub = document.getElementById("rp-sub");
const rpSession = document.getElementById("rp-session");
const rpMessages = document.getElementById("rp-messages");
const rpCoachMessages = document.getElementById("rp-coach-messages");

const noteTitle = document.getElementById("note-title");
const notesArea = document.getElementById("notes-area");
const saveNoteBtn = document.getElementById("saveNoteBtn");
const notesTs = document.getElementById("notes-ts");
const toastEl = document.getElementById("toast");

let currentSessionId = null;
let currentCoachUserId = null;
let autoRefreshInterval = null;
let currentStats = { total: 0, coach: 0 };
let currentStudentName = " tudiant";
let currentStudentInitial = "E";

let coachMediaRecorder = null;
let coachAudioChunks = [];
let coachIsRecording = false; 

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  setTimeout(() => toastEl.classList.remove("show"), 3000);
}

function now() {
  return new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

function formatDateTime(dateStr) {
  if (!dateStr) return now();
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return now();
  return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

function escapeHtml(text) {
  return (text || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function addMessage(type, text, time = now()) {
  const div = document.createElement("div");
  div.className = type === "coach" ? "msg coach-msg" : "msg student-msg";
  div.innerHTML = `
    <div class="msg-av">${type === "coach" ? "C" : currentStudentInitial}</div>
    <div class="msg-wrap">
      <div class="bubble ${type === "coach" ? "coach-bubble" : "student-bubble"}">${escapeHtml(text).replace(/\n/g, "<br>")}</div>
      <div class="msg-time">${time}</div>
    </div>`;
  chatMessages.appendChild(div);
}

function resetChatMessages() {
  chatMessages.innerHTML = `<div class="day-div"><span>Aujourd'hui</span></div>`;
}

function setStudentProfile(name, sessionId) {
  currentStudentName = name || " tudiant";
  currentStudentInitial = currentStudentName.charAt(0).toUpperCase();

  convoAv.textContent = currentStudentInitial;
  convoName.textContent = currentStudentName;
  convoDetail.textContent = sessionId ? `Session : ${sessionId}` : "Session non charg e";

  rpAv.textContent = currentStudentInitial;
  rpName.textContent = currentStudentName;
  rpSub.textContent = sessionId ? "Session active" : "Chargez une session";
  rpSession.textContent = sessionId || " ";
}

function renderStudentList(filterText = "") {
  const value = filterText.trim().toLowerCase();
  studentList.innerHTML = "";

  const items = currentSessionId
    ? [{
        name: currentStudentName,
        last: currentSessionId,
        initial: currentStudentInitial
      }]
    : [];

  items
    .filter((item) => item.name.toLowerCase().includes(value) || item.last.toLowerCase().includes(value))
    .forEach((item) => {
      const div = document.createElement("div");
      div.className = "student-item active";
      div.innerHTML = `
        <div class="stu-av">${item.initial}<div class="online online-g"></div></div>
        <div class="stu-info">
          <div class="stu-name">${item.name}</div>
          <div class="stu-last">${item.last}</div>
        </div>`;
      studentList.appendChild(div);
    });
}

function updateStats(docs) {
  const total = docs.length;
  const coachCount = docs.filter((m) => m.senderType === "coach").length;
  currentStats = { total, coach: coachCount };
  rpMessages.textContent = String(total);
  rpCoachMessages.textContent = String(coachCount);
}

function startAutoRefresh() {
  stopAutoRefresh();
  autoRefreshInterval = setInterval(loadMessages, 3000);
}

function stopAutoRefresh() {
  if (autoRefreshInterval) {
    clearInterval(autoRefreshInterval);
    autoRefreshInterval = null;
  }
}

function drawBg() {
  const cvs = document.getElementById("bg");
  const cx = cvs.getContext("2d");
  function resize() {
    cvs.width = innerWidth;
    cvs.height = innerHeight;
  }
  resize();
  window.addEventListener("resize", resize);

  const pts = Array.from({ length: 50 }, () => ({
    x: Math.random() * innerWidth,
    y: Math.random() * innerHeight,
    vx: (Math.random() - 0.5) * 0.2,
    vy: (Math.random() - 0.5) * 0.2,
    r: Math.random() * 1.5 + 0.4,
    p: Math.random() * Math.PI * 2
  }));

  function frame() {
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
      cx.fillStyle = `rgba(109,58,232,${0.06 + 0.08 * a})`;
      cx.fill();
    });
    requestAnimationFrame(frame);
  }
  frame();
}
drawBg();

const savedSessionId = localStorage.getItem(COACH_STORAGE_KEYS.sessionId);
const savedCoachUserId = localStorage.getItem(COACH_STORAGE_KEYS.coachUserId);

if (savedSessionId) {
  sessionIdInput.value = savedSessionId;
}
if (savedCoachUserId) {
  coachUserIdInput.value = savedCoachUserId;
}


if (searchInput) {
  searchInput.addEventListener("input", () => {
    renderStudentList(searchInput.value);
  });
}
async function loadMessages() {
  if (!currentSessionId) return;

  try {
    const res = await fetch(`${API_BASE}/session/${currentSessionId}/messages`);
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || "Erreur de chargement des messages.");
    }

    const docs = data.docs || [];
    resetChatMessages();

    docs.forEach((msg) => {
      const time = formatDateTime(msg.createdAt);
      if (msg.senderType === "coach") {
        addMessage("coach", msg.content || "", time);
      } else {
        addMessage("student", msg.content || "", time);
      }
    });

    updateStats(docs);
    chatMessages.scrollTop = chatMessages.scrollHeight;
    convoStatus.textContent = "Session active";
  } catch (error) {
    console.error("Erreur loadMessages coach:", error);
    convoStatus.textContent = "Erreur";
  }
}

async function loadSession() {
  const sessionId = sessionIdInput.value.trim();
  const coachUserId = coachUserIdInput.value.trim();

  if (!sessionId) {
    showToast("Veuillez saisir l'ID session.");
    return;
  }

  if (!coachUserId) {
    showToast("Veuillez saisir l'ID utilisateur du coach.");
    return;
  }

  currentSessionId = sessionId;
  currentCoachUserId = coachUserId;

  localStorage.setItem(COACH_STORAGE_KEYS.sessionId, sessionId);
  localStorage.setItem(COACH_STORAGE_KEYS.coachUserId, coachUserId);

  sessionStorage.setItem("activeCoachId", "69d7cf714257ab59fa81e74f");
  sessionStorage.setItem("activeStudentId", "69d7cf494257ab59fa81e729");

  setStudentProfile(" tudiant", sessionId);
  renderStudentList();
  convoStatus.textContent = "Chargement...";

  await loadMessages();
  startAutoRefresh();
  showToast("Session charg e.");
}

async function sendCoachMessage() {
  const content = coachInput.value.trim();

  if (!currentSessionId) {
    showToast("Veuillez charger une session.");
    return;
  }

  if (!currentCoachUserId) {
    showToast("ID utilisateur du coach manquant.");
    return;
  }

  if (!content) {
    showToast("Veuillez  crire une r ponse.");
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/send-message`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        sessionId: currentSessionId,
        content,
        senderType: "coach",
        senderUser: currentCoachUserId
      })
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || "Erreur lors de l'envoi du message coach.");
    }

    coachInput.value = "";
    coachInput.style.height = "auto";
    convoStatus.textContent = "R ponse envoy e";
    await loadMessages();
  } catch (error) {
    console.error(error);
    convoStatus.textContent = "Erreur";
    showToast(error.message || "Erreur inconnue.");
  }
}

async function saveCoachNote() {
  const sessionId = currentSessionId;
  const coachUserId = currentCoachUserId;
  const title = noteTitle.value.trim();
  const note = notesArea.value.trim();

  if (!sessionId) {
    showToast("Chargez d'abord une session.");
    return;
  }

  if (!coachUserId) {
    showToast("ID coach utilisateur manquant.");
    return;
  }

  if (!note) {
    showToast("Veuillez  crire une note.");
    return;
  }

  const studentId = sessionStorage.getItem("activeStudentId") || "";
  const coachId = sessionStorage.getItem("activeCoachId") || "";

  try {
    const res = await fetch(`${API_BASE}/save-note`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        sessionId,
        studentId,
        coachId,
        title,
        note
      })
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || "Erreur d'enregistrement de la note.");
    }

    notesTs.textContent = `Sauvegard    ${now()}`;
    showToast("Note sauvegard e.");
  } catch (error) {
    console.error(error);
    showToast(error.message || "Erreur inconnue.");
  }
}

loadSessionBtn.addEventListener("click", loadSession);
sendCoachBtn.addEventListener("click", sendCoachMessage);
saveNoteBtn.addEventListener("click", saveCoachNote);

coachMicBtn.addEventListener("click", startCoachVoiceMessage); 

coachInput.addEventListener("keydown", async (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    await sendCoachMessage();
  }
});

coachInput.addEventListener("input", () => {
  coachInput.style.height = "auto";
  coachInput.style.height = Math.min(coachInput.scrollHeight, 110) + "px";
});

window.addEventListener("beforeunload", stopAutoRefresh);

showToast("Page coach pr te.");

async function startCoachVoiceMessage() {
  if (coachIsRecording) {
    coachMediaRecorder.stop();
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    coachAudioChunks = [];
    coachMediaRecorder = new MediaRecorder(stream, { mimeType: "audio/webm" });

    coachMediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        coachAudioChunks.push(event.data);
      }
    };

    coachMediaRecorder.onstop = async () => {
      coachIsRecording = false;
      coachMicBtn.classList.remove("active");

      const audioBlob = new Blob(coachAudioChunks, { type: "audio/webm" });
      const reader = new FileReader();

      reader.onloadend = async () => {
        const base64Audio = reader.result;

        try {
          const res = await fetch(`${API_BASE}/voice`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              sttOnly: true,
              audioBase64: base64Audio
            })
          });

          const data = await res.json();

          if (!res.ok) {
            throw new Error(data.error || "Erreur transcription coach.");
          }

          if (data.userText) {
            coachInput.value = data.userText;
            await sendCoachMessage();
          }
        } catch (error) {
          console.error(error);
          showToast(error.message || "Erreur transcription.");
        }
      };

      reader.readAsDataURL(audioBlob);
      stream.getTracks().forEach((track) => track.stop());
    };

    coachMediaRecorder.start();
    coachIsRecording = true;
    coachMicBtn.classList.add("active");
    showToast("Coach : parlez maintenant...");
  } catch (error) {
    showToast("Micro coach non disponible.");
  }
}
