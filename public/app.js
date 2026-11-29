
const $ = id => document.getElementById(id);
const chat = $("chat");
let busy = false;

function addBubble(role, text) {
  const bubble = document.createElement("div");
  bubble.className = "bubble " + role;
  const p = document.createElement("p");
  p.textContent = text;
  bubble.appendChild(p);
  chat.appendChild(bubble);
  chat.scrollTop = chat.scrollHeight;
  return bubble;
}

async function sendPrompt(value) {
  const prompt = value.trim();
  if (!prompt || busy) return;
  busy = true;
  $("prompt").value = "";
  addBubble("user", prompt);
  const pending = addBubble("assistant", "Pensando na sua edit...");
  $("sendBtn").disabled = true;
  $("chatStatus").textContent = "Consultando a IA...";

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: prompt })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Não foi possível enviar sua mensagem.");
    pending.querySelector("p").textContent = data.reply;
    $("chatStatus").textContent = "Resposta recebida.";
  } catch (error) {
    pending.querySelector("p").textContent = error.message;
    $("chatStatus").textContent = "Confira a configuração da IA no servidor.";
  } finally {
    busy = false;
    $("sendBtn").disabled = false;
    $("prompt").focus();
    chat.scrollTop = chat.scrollHeight;
  }
}

$("chatForm").addEventListener("submit", event => {
  event.preventDefault();
  sendPrompt($("prompt").value);
});

$("prompt").addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    $("chatForm").requestSubmit();
  }
});

document.querySelectorAll(".suggestion").forEach(button => {
  button.addEventListener("click", () => sendPrompt(button.dataset.prompt));
});

$("clips").addEventListener("change", () => {
  const files = [...$("clips").files];
  $("clipList").textContent = files.length
    ? files.map(file => "• " + file.name).join("\n")
    : "";
});

$("music").addEventListener("change", () => {
  $("musicName").textContent = $("music").files[0]
    ? "Faixa selecionada: " + $("music").files[0].name
    : "";
});

$("renderBtn").addEventListener("click", async () => {
  const clips = [...$("clips").files];
  const music = $("music").files[0];

  if (!clips.length) {
    $("renderStatus").textContent = "Adicione pelo menos um vídeo.";
    return;
  }

  const button = $("renderBtn");
  button.disabled = true;
  button.textContent = "ENVIANDO ARQUIVOS...";
  $("output").textContent = "";

  try {
    const form = new FormData();
    clips.forEach(file => form.append("clips", file));
    if (music) form.append("clips", music);

    const upload = await fetch("/api/upload", {
      method: "POST",
      body: form
    });
    const uploaded = await upload.json();
    if (!upload.ok) throw new Error(uploaded.error || "Falha no envio.");

    button.textContent = "RENDERIZANDO...";
    $("renderStatus").textContent = "Montando o vídeo. Isso pode levar alguns minutos...";

    const response = await fetch("/api/render", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clips: uploaded.clips.map(file => file.path),
        audio: uploaded.audio ? uploaded.audio.path : null,
        duration: 30
      })
    });

    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Falha na renderização.");

    const video = document.createElement("video");
    video.controls = true;
    video.playsInline = true;
    video.src = result.url;

    const link = document.createElement("a");
    link.href = result.url;
    link.download = "editai-video.mp4";
    link.textContent = "⬇ Baixar vídeo MP4";

    $("output").replaceChildren(video, link);
    $("renderStatus").textContent = "Vídeo pronto! Confira e baixe abaixo.";
  } catch (error) {
    $("renderStatus").textContent = error.message;
  } finally {
    button.disabled = false;
    button.textContent = "Montar vídeo com meus arquivos";
  }
});
