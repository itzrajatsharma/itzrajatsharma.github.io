const $ = (id) => document.getElementById(id);
const text = $('text'), count = $('count'), speed = $('speed'), speedValue = $('speedValue');
const generate = $('generate'), voice = $('voice'), audio = $('audio'), download = $('download');
const statusTitle = $('statusTitle'), statusText = $('statusText'), statusPct = $('statusPct'), progress = $('progress');
const result = $('result'), empty = $('empty'), log = $('log'), device = $('device');
let worker, audioBlob = null, audioUrl = null, busy = false;

function setStatus(title, message, pct = null){statusTitle.textContent=title;statusText.textContent=message;statusPct.textContent=pct==null?'':`${Math.round(pct)}%`;progress.style.width=pct==null?'0%':`${Math.max(0,Math.min(100,pct))}%`;}
function addLog(message){log.textContent += `\n${message}`; log.scrollTop=log.scrollHeight;}
function resetLog(){log.textContent='';}
function updateCount(){count.textContent=`${text.value.length} / 2500`;}
text.addEventListener('input',updateCount); speed.addEventListener('input',()=>speedValue.textContent=`${Number(speed.value).toFixed(2)}×`); updateCount();

device.textContent = 'WebGPU: ' + (navigator.gpu ? 'available' : 'not detected — WASM fallback');

function startWorker(){
  if(worker) worker.terminate();
  worker = new Worker(new URL('./tts.worker.js', import.meta.url), {type:'module'});
  worker.onmessage = async ({data}) => {
    if(data.type==='log') addLog(data.message);
    if(data.type==='status') setStatus(data.title,data.message,data.progress);
    if(data.type==='ready') { busy=false; generate.disabled=false; setStatus('Ready',`Model loaded using ${data.device}. Enter text and generate.`,100); addLog(`Ready: ${data.device}`); }
    if(data.type==='audio') {
      audioBlob=data.blob;
      if(audioUrl) URL.revokeObjectURL(audioUrl);
      audioUrl=URL.createObjectURL(audioBlob);
      audio.src=audioUrl; audio.load(); empty.hidden=true; result.hidden=false;
      audio.onloadedmetadata=()=>{ $('duration').textContent=`${audio.duration.toFixed(1)} seconds`; };
      download.disabled=false; setStatus('Complete','Audio is ready to play or download.',100); busy=false; generate.disabled=false; addLog(`Audio blob: ${Math.round(audioBlob.size/1024)} KB`);
      try { await audio.play(); } catch { addLog('Autoplay was blocked by the browser. Press Play.'); }
    }
    if(data.type==='error') { setStatus('Generation failed',data.message,0); addLog('ERROR: '+data.message); busy=false; generate.disabled=false; }
  };
 worker.onerror=(e)=>{
  console.error('TTS Worker Error:', e);
  console.error('Message:', e.message);
  console.error('Filename:', e.filename);
  console.error('Line:', e.lineno);
  console.error('Column:', e.colno);

  setStatus(
    'Worker error',
    'The TTS worker crashed. Check the browser console.',
    0
  );

  addLog(
    `Worker crashed\n` +
    `Message: ${e.message || 'Unknown'}\n` +
    `File: ${e.filename || 'Unknown'}\n` +
    `Line: ${e.lineno || 'Unknown'}\n` +
    `Column: ${e.colno || 'Unknown'}`
  );

  busy=false;
  generate.disabled=false;
};
  worker.postMessage({type:'init'});
}

startWorker();
generate.addEventListener('click',()=>{
  if(busy) return; const value=text.value.trim(); if(!value){setStatus('Missing text','Enter some text first.',0);return;}
  busy=true; generate.disabled=true; setStatus('Generating','Kokoro is synthesizing your voice…'); addLog(`Generating ${value.length} characters with ${voice.value} at ${speed.value}×`);
  worker.postMessage({type:'generate',text:value,voice:voice.value,speed:Number(speed.value)});
});
download.addEventListener('click',()=>{if(!audioBlob)return;const a=document.createElement('a');a.href=audioUrl;a.download='voiceforge-kokoro.wav';a.click();});
