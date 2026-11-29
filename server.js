const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const uploads = path.join(ROOT, "uploads");
const output = path.join(ROOT, "output");
for (const dir of [uploads, output]) fs.mkdirSync(dir, { recursive: true });

app.use(express.json());
app.use(express.static(path.join(ROOT, "public")));
app.use("/output", express.static(output));

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploads),
  filename: (_req, file, cb) => {
    const safe = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, "_");
    cb(null, `${Date.now()}-${Math.random().toString(16).slice(2)}-${safe}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = file.mimetype.startsWith("video/") || file.mimetype.startsWith("audio/");
    cb(ok ? null : new Error("Envie somente arquivos de vídeo ou áudio."), ok);
  }
});

app.get("/api/config", (_req, res) => {
  res.json({ youtubeSearchEnabled: Boolean(process.env.YOUTUBE_API_KEY) });
});

// Pesquisa metadados públicos via YouTube Data API; não baixa vídeos.
app.get("/api/youtube", async (req, res) => {
  const key = process.env.YOUTUBE_API_KEY;
  const q = String(req.query.q || "América Mineiro gols dribles").slice(0, 100);
  if (!key) return res.status(503).json({ error: "Configure YOUTUBE_API_KEY no ambiente do servidor." });
  try {
    const url = new URL("https://www.googleapis.com/youtube/v3/search");
    url.search = new URLSearchParams({
      part: "snippet", type: "video", maxResults: "8", q, key
    }).toString();
    const response = await fetch(url);
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: data.error?.message || "Falha na busca." });
    res.json((data.items || []).map(item => ({
      id: item.id.videoId,
      title: item.snippet.title,
      channel: item.snippet.channelTitle,
      thumbnail: item.snippet.thumbnails?.medium?.url,
      url: `https://www.youtube.com/watch?v=${item.id.videoId}`
    })));
  } catch {
    res.status(500).json({ error: "Não foi possível consultar o YouTube." });
  }
});

app.post("/api/upload", upload.array("clips", 12), (req, res) => {
  const clips = (req.files || []).filter(f => f.mimetype.startsWith("video/"));
  const audio = (req.files || []).find(f => f.mimetype.startsWith("audio/"));
  res.json({
    clips: clips.map(f => ({ name: f.originalname, path: f.path })),
    audio: audio ? { name: audio.originalname, path: audio.path } : null
  });
});

app.post("/api/render", async (req, res) => {
  const { clips = [], audio = null, duration = 30 } = req.body || {};
  if (!Array.isArray(clips) || clips.length === 0) {
    return res.status(400).json({ error: "Envie pelo menos um vídeo antes de renderizar." });
  }
  const valid = clips.filter(p => typeof p === "string" && path.resolve(p).startsWith(uploads + path.sep) && fs.existsSync(p));
  if (!valid.length) return res.status(400).json({ error: "Nenhum clip válido encontrado." });
  const audioPath = typeof audio === "string" && path.resolve(audio).startsWith(uploads + path.sep) && fs.existsSync(audio) ? audio : null;
  const seconds = Math.min(60, Math.max(10, Number(duration) || 30));
  const out = path.join(output, `editai-${Date.now()}.mp4`);

  // Normaliza os clips, concatena e aplica enquadramento vertical 9:16.
  const args = [];
  for (const p of valid) args.push("-i", p);
  if (audioPath) args.push("-stream_loop", "-1", "-i", audioPath);
  const n = valid.length;
  const filters = [];
  valid.forEach((_p, i) => {
    filters.push(`[${i}:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30,format=yuv420p[v${i}]`);
    filters.push(`[${i}:a]aresample=44100,asetpts=PTS-STARTPTS[a${i}]`);
  });
  const concatInputs = valid.map((_p, i) => `[v${i}][a${i}]`).join("");
  filters.push(`${concatInputs}concat=n=${n}:v=1:a=1[vcat][acat]`);
  if (audioPath) {
    filters.push(`[${n}:a]aresample=44100,volume=0.85[music]`);
    filters.push(`[acat][music]amix=inputs=2:duration=first:dropout_transition=2[aout]`);
  } else {
    filters.push(`[acat]anull[aout]`);
  }
  args.push(
    "-filter_complex", filters.join(";"),
    "-map", "[vcat]", "-map", "[aout]",
    "-t", String(seconds), "-c:v", "libx264", "-preset", "veryfast",
    "-crf", "23", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out
  );

  const ffmpeg = spawn("ffmpeg", args);
  let err = "";
  ffmpeg.stderr.on("data", d => { err += d.toString(); });
  ffmpeg.on("error", () => res.status(500).json({ error: "FFmpeg não encontrado. Instale o FFmpeg e adicione ao PATH." }));
  ffmpeg.on("close", code => {
    if (res.headersSent) return;
    if (code !== 0) return res.status(500).json({ error: "Falha ao renderizar. Confira se os arquivos têm áudio e vídeo compatíveis.", details: err.slice(-1200) });
    res.json({ url: `/output/${path.basename(out)}` });
  });
});

app.use((err, _req, res, _next) => res.status(400).json({ error: err.message || "Erro no envio." }));
app.listen(PORT, () => console.log(`EditAI Studio rodando em http://localhost:${PORT}`));
