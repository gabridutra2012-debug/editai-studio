const $ = id => document.getElementById(id);
let uploaded = { clips: [], audio: null };
const message = (text, error=false) => { $("message").textContent=text; $("message").style.color=error?"#ff9c9c":"#9aa79f"; };

$("searchBtn").addEventListener("click", async () => {
  const q=$("search").value.trim(); if(!q) return;
  $("results").textContent="Buscando vídeos...";
  try {
    const r=await fetch(`/api/youtube?q=${encodeURIComponent(q)}`);
    const data=await r.json();
    if(!r.ok) throw new Error(data.error);
    $("results").innerHTML="";
    data.forEach(item=>{
      const el=document.createElement("div"); el.className="result";
      const img=document.createElement("img"); img.src=item.thumbnail||""; img.alt="";
      const wrap=document.createElement("div"); const a=document.createElement("a");
      a.href=item.url; a.target="_blank"; a.rel="noopener"; a.textContent=item.title;
      const small=document.createElement("small"); small.textContent=item.channel+" · abrir no YouTube";
      wrap.append(a,small); el.append(img,wrap); $("results").append(el);
    });
    if(!data.length) $("results").textContent="Nenhum resultado encontrado.";
  } catch(e) { $("results").textContent=e.message+" (A busca precisa de uma chave da YouTube Data API)."; }
});

$("clips").addEventListener("change", () => {
  const files=[...$("clips").files];
  $("clipList").textContent=files.length ? files.map(f=>`• ${f.name}`).join("\n") : "";
});
$("music").addEventListener("change", () => {
  $("musicName").textContent=$("music").files[0] ? "Faixa selecionada: "+$("music").files[0].name : "";
});

$("renderBtn").addEventListener("click", async () => {
  const clips=[...$("clips").files], music=$("music").files[0];
  if(!clips.length) return message("Adicione pelo menos um clip de vídeo.",true);
  const btn=$("renderBtn"); btn.disabled=true; btn.textContent="ENVIANDO ARQUIVOS...";
  $("output").innerHTML="";
  try {
    const form=new FormData(); clips.forEach(f=>form.append("clips",f)); if(music) form.append("clips",music);
    const up=await fetch("/api/upload",{method:"POST",body:form}); const uploadedData=await up.json();
    if(!up.ok) throw new Error(uploadedData.error);
    btn.textContent="RENDERIZANDO...";
    message("Montando seu edit. Isso pode levar alguns minutos...");
    const render=await fetch("/api/render",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
      clips:uploadedData.clips.map(f=>f.path), audio:uploadedData.audio?.path||null, duration:30
    })});
    const result=await render.json(); if(!render.ok) throw new Error(result.error+(result.details?" — "+result.details:""));
    $("output").innerHTML=`<video controls playsinline src="${result.url}"></video><a href="${result.url}" download>⬇ Baixar meu edit em MP4</a>`;
    message("Seu vídeo foi renderizado! Confira o resultado abaixo.");
  } catch(e) { message(e.message,true); }
  finally { btn.disabled=false; btn.textContent="✦ GERAR MEU EDIT"; }
});
