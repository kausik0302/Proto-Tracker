const API_URL = "https://script.google.com/macros/s/AKfycbxnS4uP_HqqCPwj6vetDcZr4u2b4ipVkaP6Rh96GO2b4e8Ozh9RcpR2xSmYjZtYmyaWQQ/exec";
// Example: "https://script.google.com/macros/s/AKfycbwXXXXX.../exec"

/* ── LOCAL STORAGE KEYS ── */
const CACHE_KEY  = "lcv_records_v2";
const MODELS_KEY = "lcv_models_v2";

/* ── DEFAULT MODELS ── */
const DEFAULT_MODELS = ["IeV3", "IeV4", "M101"];

/* ── COLOUR PALETTE — cycles as models are added ── */
const PALETTE = [
  { main:"#00e5ff", dark:"#0a6d7f" },
  { main:"#a78bfa", dark:"#4c1d95" },
  { main:"#00ffaa", dark:"#065f46" },
  { main:"#ffe600", dark:"#7a5900" },
  { main:"#ff7c00", dark:"#7c3800" },
  { main:"#f472b6", dark:"#831843" },
  { main:"#34d399", dark:"#064e3b" },
  { main:"#60a5fa", dark:"#1e3a5f" },
];

const DAILY_HRS = 8;

let records = [];
let models  = [];
let charts  = {};

/* ═══════════════════════════════════════════
   INIT
═══════════════════════════════════════════ */
async function init() {
  if (!API_URL || API_URL === "YOUR_GOOGLE_APPS_SCRIPT_URL_HERE") {
    setTimeout(() => showError(
      "API URL not set!\n\nOpen script.js in VS Code.\nFind line 9 and replace:\nYOUR_GOOGLE_APPS_SCRIPT_URL_HERE\nwith your real Google Apps Script URL."
    ), 600);
  }
  loadModels();
  setDefaultDate();
  loadCachedData();
  await syncFromSheets();
  initParticles();
}

/* ═══════════════════════════════════════════
   MODELS
═══════════════════════════════════════════ */
function loadModels() {
  const s = localStorage.getItem(MODELS_KEY);
  models  = s ? JSON.parse(s) : [...DEFAULT_MODELS];
  renderModelList();
  populateDropdowns();
}

function saveModels() {
  localStorage.setItem(MODELS_KEY, JSON.stringify(models));
}

function addModel() {
  const input = document.getElementById("newModelInput");
  const name  = input.value.trim().toUpperCase().replace(/\s+/g,"");
  if (!name) { showError("Please enter a model name."); return; }
  if (models.includes(name)) { showError(`Model "${name}" already exists.`); return; }
  models.push(name);
  saveModels();
  renderModelList();
  populateDropdowns();
  renderCharts();
  input.value = "";
}

function removeModel(name) {
  if (!confirm(`Remove model "${name}"?\n\nData in Google Sheets stays safe.`)) return;
  models = models.filter(m => m !== name);
  saveModels();
  renderModelList();
  populateDropdowns();
  renderCharts();
}

function renderModelList() {
  const list = document.getElementById("modelList");
  list.innerHTML = "";
  models.forEach((m, i) => {
    const col = PALETTE[i % PALETTE.length];
    const tag = document.createElement("div");
    tag.className = "mtag";
    tag.style.cssText = `border-color:${col.main};color:${col.main}`;
    tag.innerHTML = `<span>${m}</span><button class="mtag-del" onclick="removeModel('${m}')" title="Remove">✕</button>`;
    list.appendChild(tag);
  });
  document.getElementById("totalModels").textContent = models.length;
}

function populateDropdowns() {
  const mSel = document.getElementById("model");
  const fSel = document.getElementById("pdfFilter");
  const mP = mSel.value, fP = fSel.value;
  mSel.innerHTML = `<option value="">Select Model</option>`;
  fSel.innerHTML = `<option value="all">All Models</option>`;
  models.forEach(m => {
    mSel.innerHTML += `<option value="${m}">${m}</option>`;
    fSel.innerHTML += `<option value="${m}">${m}</option>`;
  });
  if (mP) mSel.value = mP;
  if (fP) fSel.value = fP;
}

/* ═══════════════════════════════════════════
   CACHE — instant load on open
═══════════════════════════════════════════ */
function loadCachedData() {
  const raw = localStorage.getItem(CACHE_KEY);
  if (!raw) return;
  try {
    records = JSON.parse(raw);
    updateStats(); renderCharts(); renderTable();
  } catch(e) {}
}

function saveCache(d) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(d)); } catch(e) {}
}

/* ═══════════════════════════════════════════
   SYNC FROM GOOGLE SHEETS (lifetime data)
═══════════════════════════════════════════ */
async function syncFromSheets() {
  showLoader();
  try {
    const res = await fetch(API_URL + "?t=" + Date.now());
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    if (Array.isArray(data)) {
      records = data;
      saveCache(records);
      updateStats(); renderCharts(); renderTable();
    } else if (data.error) throw new Error(data.error);
  } catch (err) {
    if (records.length === 0) {
      showError("Cannot connect to Google Sheets.\n\nCheck:\n1) API_URL in script.js is your real URL\n2) Script deployed as Web App\n3) Access set to 'Anyone'");
    }
    console.warn("Sync failed:", err.message);
  } finally {
    hideLoader();
  }
}

/* ═══════════════════════════════════════════
   SUBMIT
═══════════════════════════════════════════ */
async function addData() {
  const model    = document.getElementById("model").value.trim();
  const issue    = document.getElementById("issue").value.trim();
  const workedBy = document.getElementById("workedBy").value.trim();
  const date     = document.getElementById("date").value;
  const hoursRaw = document.getElementById("hours").value;
  const hours    = parseFloat(hoursRaw);

  if (!model)                          { showError("Please select a Model."); return; }
  if (!issue)                          { showError("Please enter Issue / Task."); return; }
  if (!workedBy)                       { showError("Please enter Worked By name."); return; }
  if (!date)                           { showError("Please select a Date."); return; }
  if (!hoursRaw||isNaN(hours)||hours<=0) { showError("Please enter valid hours (e.g. 2.5)."); return; }
  if (hours > DAILY_HRS)               { showError(`Hours cannot exceed ${DAILY_HRS} per day.`); return; }

  const entry = { model, issue, workedBy, date, hours };
  showLoader();
  try {
    await fetch(API_URL, { method:"POST", body:JSON.stringify(entry) });
    records.push(entry);
    saveCache(records);
    updateStats(); renderCharts(); renderTable();
    document.getElementById("model").value    = "";
    document.getElementById("issue").value    = "";
    document.getElementById("workedBy").value = "";
    document.getElementById("hours").value    = "";
    showPopup();
  } catch(err) {
    showError("Failed to save to Google Sheets.\nCheck your API URL and internet.");
    console.error(err);
  } finally {
    hideLoader();
  }
}

/* ═══════════════════════════════════════════
   STATS
═══════════════════════════════════════════ */
function updateStats() {
  const totalHrs = records.reduce((s,r) => s+Number(r.hours||0), 0);
  document.getElementById("totalIssues").textContent = records.length;
  document.getElementById("totalHours").textContent  = totalHrs.toFixed(1);
  document.getElementById("totalModels").textContent = models.length;
  const today    = todayStr();
  const todayHrs = records.filter(r=>r.date===today).reduce((s,r)=>s+Number(r.hours||0),0);
  document.getElementById("todayHours").textContent = `${todayHrs.toFixed(1)} / ${DAILY_HRS}`;
}

/* ═══════════════════════════════════════════
   DUAL 3D CHARTS
   LEFT  — Issue breakdown doughnut (outer: issues, inner: workers)
   RIGHT — 8hr speedometer gauge (today hrs vs 8hr target)
═══════════════════════════════════════════ */
function renderCharts() {
  const container = document.getElementById("charts");
  const noData    = document.getElementById("noCharts");

  Object.values(charts).forEach(p => { if(p.issues) p.issues.destroy(); if(p.gauge) p.gauge.destroy(); });
  charts = {};
  container.innerHTML = "";

  if (!models.length) { noData.classList.remove("hidden"); return; }
  noData.classList.add("hidden");

  models.forEach((key, idx) => {
    const col      = PALETTE[idx % PALETTE.length];
    const filtered = records.filter(r => r.model === key);
    const issueCount = filtered.length;
    const totalHrs   = filtered.reduce((s,r) => s+Number(r.hours||0), 0);

    const wMap = {};
    filtered.forEach(r => { const w=r.workedBy||"Unknown"; wMap[w]=(wMap[w]||0)+1; });

    const iMap = {};
    filtered.forEach(r => { const k=(r.issue||"Other").slice(0,22); iMap[k]=(iMap[k]||0)+1; });

    const today    = todayStr();
    const todayHrs = filtered.filter(r=>r.date===today).reduce((s,r)=>s+Number(r.hours||0),0);

    // Card
    const card = document.createElement("div");
    card.className = "chart-card";
    card.innerHTML = `
      <h3 style="color:${col.main}">${key}</h3>
      <div class="dual-charts">
        <div class="chart-sub">
          <div class="chart-sub-label">ISSUE BREAKDOWN</div>
          <div class="chart-wrap"><canvas id="ci_${key}" height="185"></canvas></div>
        </div>
        <div class="chart-sub">
          <div class="chart-sub-label">TODAY ${todayHrs.toFixed(1)} / ${DAILY_HRS} HRS</div>
          <div class="chart-wrap"><canvas id="cg_${key}" height="185"></canvas></div>
        </div>
      </div>
      <div class="chart-stats">
        <div class="cs-item"><div class="cs-num" style="color:${col.main}">${issueCount}</div><div class="cs-label">ISSUES</div></div>
        <div class="cs-item"><div class="cs-num" style="color:${col.main}">${totalHrs.toFixed(1)}</div><div class="cs-label">TOTAL HRS</div></div>
        <div class="cs-item"><div class="cs-num" style="color:${todayHrs>=DAILY_HRS?"#00ffaa":col.main}">${todayHrs.toFixed(1)}</div><div class="cs-label">TODAY HRS</div></div>
        <div class="cs-item"><div class="cs-num" style="color:${col.main}">${Object.keys(wMap).length}</div><div class="cs-label">TECHS</div></div>
      </div>
    `;
    container.appendChild(card);

    charts[key] = {};

    /* Shadow plugin */
    const shadow3d = {
      id:"shadow3d",
      beforeDraw(c){ c.ctx.save(); c.ctx.shadowColor=col.main+"55"; c.ctx.shadowBlur=20; c.ctx.shadowOffsetX=3; c.ctx.shadowOffsetY=7; },
      afterDraw(c){ c.ctx.restore(); }
    };

    /* ── LEFT: Issue chart ── */
    const oD = Object.values(iMap).length ? Object.values(iMap) : [1];
    const oL = Object.keys(iMap).length   ? Object.keys(iMap)   : ["No Data"];
    const iD = Object.values(wMap).length ? Object.values(wMap) : [1];
    const iL = Object.keys(wMap).length   ? Object.keys(wMap)   : ["No Data"];
    const oC = oD.map((_,i) => hexRgba(col.main, 0.28+(i/Math.max(oD.length-1,1))*0.62));
    const iC = iD.map((_,i) => hexRgba(col.dark||"#111", 0.45+(i/Math.max(iD.length-1,1))*0.5));

    charts[key].issues = new Chart(document.getElementById(`ci_${key}`), {
      type:"doughnut",
      data:{
        labels:[...oL,...iL],
        datasets:[
          { label:"Issues",  data:oD, backgroundColor:oC, borderColor:"#040c1a", borderWidth:4, hoverOffset:12, hoverBorderColor:col.main, weight:2.2 },
          { label:"Workers", data:iD, backgroundColor:iC, borderColor:"#040c1a", borderWidth:2.5, hoverOffset:7, hoverBorderColor:col.main, weight:1 }
        ]
      },
      options: buildOptions(col),
      plugins:[shadow3d,{
        id:"cl",
        afterDraw(c){
          const {ctx,chartArea:{left,top,right,bottom}}=c;
          const cx=(left+right)/2, cy=(top+bottom)/2;
          ctx.save();
          ctx.font=`bold 10px Orbitron,monospace`; ctx.fillStyle=col.main;
          ctx.textAlign="center"; ctx.textBaseline="middle";
          ctx.shadowColor=col.main+"88"; ctx.shadowBlur=8;
          ctx.fillText(key,cx,cy-9);
          ctx.font=`600 11px Rajdhani,sans-serif`; ctx.fillStyle="#dff0ff"; ctx.shadowBlur=0;
          ctx.fillText(`${issueCount} issues`,cx,cy+9);
          ctx.restore();
        }
      }]
    });

    /* ── RIGHT: 8hr Gauge ── */
    const worked    = Math.min(todayHrs, DAILY_HRS);
    const remaining = Math.max(DAILY_HRS - todayHrs, 0);
    const over      = Math.max(todayHrs - DAILY_HRS, 0);
    const pct       = Math.min((todayHrs/DAILY_HRS)*100,100).toFixed(0);

    const gData   = over > 0 ? [worked, over, remaining] : [worked, remaining];
    const gLabels = over > 0 ? ["Worked","Overtime","Remaining"] : ["Worked","Remaining"];
    const gColors = over > 0 ? [col.main,"#ff3c5a","rgba(255,255,255,0.06)"] : [col.main,"rgba(255,255,255,0.07)"];

    charts[key].gauge = new Chart(document.getElementById(`cg_${key}`), {
      type:"doughnut",
      data:{ labels:gLabels, datasets:[{ data:gData, backgroundColor:gColors, borderColor:"#040c1a", borderWidth:4, hoverOffset:10, hoverBorderColor:col.main, borderRadius:3 }] },
      options:{ ...buildOptions(col), rotation:-120, circumference:240 },
      plugins:[shadow3d,{
        id:"gauge",
        afterDraw(c){
          const {ctx,chartArea:{left,top,right,bottom}}=c;
          const cx=(left+right)/2, cy=(top+bottom)/2+14;
          ctx.save();
          const clr = todayHrs>=DAILY_HRS?"#00ffaa":col.main;
          ctx.font=`900 20px Orbitron,monospace`; ctx.fillStyle=clr;
          ctx.textAlign="center"; ctx.textBaseline="middle";
          ctx.shadowColor=clr+"99"; ctx.shadowBlur=14;
          ctx.fillText(`${pct}%`,cx,cy-10);
          ctx.font=`600 10px Rajdhani,sans-serif`; ctx.fillStyle="#dff0ff"; ctx.shadowBlur=0;
          ctx.fillText(`${todayHrs.toFixed(1)} / ${DAILY_HRS} hrs`,cx,cy+9);
          ctx.restore();
        }
      }]
    });
  });
}

function buildOptions(col) {
  return {
    responsive:true, cutout:"46%",
    plugins:{
      legend:{display:false},
      tooltip:{
        backgroundColor:"rgba(7,21,37,0.96)", borderColor:col.main, borderWidth:1,
        titleColor:col.main, bodyColor:"#dff0ff", padding:11,
        titleFont:{family:"Orbitron",size:10,weight:"bold"},
        bodyFont:{family:"Rajdhani",size:13},
        callbacks:{ label:ctx=>`  ${ctx.label}: ${ctx.parsed}` }
      }
    },
    animation:{ animateRotate:true, animateScale:true, duration:950, easing:"easeInOutQuart" },
    elements:{ arc:{ borderRadius:3 } }
  };
}

/* ═══════════════════════════════════════════
   TABLE
═══════════════════════════════════════════ */
function renderTable() {
  const tbody = document.getElementById("tableBody");
  tbody.innerHTML = "";
  document.getElementById("recCount").textContent = `${records.length} record${records.length!==1?"s":""}`;

  if (!records.length) {
    tbody.innerHTML=`<tr><td colspan="7" class="ltxt">No records yet. Submit your first entry!</td></tr>`;
    return;
  }
  [...records].reverse().slice(0,50).forEach((r,i) => {
    const idx = models.indexOf(r.model);
    const col = PALETTE[(idx>=0?idx:0) % PALETTE.length];
    const h   = Number(r.hours||0);
    const pct = Math.min((h/DAILY_HRS)*100,100);
    const fc  = pct>=100?"#00ffaa":col.main;
    const tr  = document.createElement("tr");
    tr.innerHTML=`
      <td class="rnum">${records.length-i}</td>
      <td><span class="badge" style="color:${col.main};border-color:${col.main};background:${col.main}18">${escHtml(r.model)}</span></td>
      <td>${escHtml(r.issue)}</td>
      <td>${escHtml(r.workedBy)}</td>
      <td>${fmtDate(r.date)}</td>
      <td>${h} hrs</td>
      <td><div class="pct-bar"><div class="pct-track"><div class="pct-fill" style="width:${pct}%;background:${fc}"></div></div><span style="font-size:.68rem;font-family:Orbitron,monospace;color:${fc};min-width:34px">${pct.toFixed(0)}%</span></div></td>`;
    tbody.appendChild(tr);
  });
}

/* ═══════════════════════════════════════════
   EXPORTS
═══════════════════════════════════════════ */
function exportPDF() {
  const {jsPDF}=window.jspdf;
  const doc=new jsPDF({orientation:"landscape"});
  const f=document.getElementById("pdfFilter").value;
  const from=document.getElementById("dateFrom").value;
  const to=document.getElementById("dateTo").value;
  let d=f==="all"?records:records.filter(r=>r.model===f);
  if(from) d=d.filter(r=>r.date>=from);
  if(to)   d=d.filter(r=>r.date<=to);
  doc.setFillColor(4,12,26); doc.rect(0,0,297,30,"F");
  doc.setFontSize(14); doc.setFont("helvetica","bold"); doc.setTextColor(0,229,255);
  doc.text("LCV PROTOSHOP — WORK REPORT",14,14);
  doc.setFontSize(8); doc.setTextColor(74,106,138);
  doc.text("Lifetime data · "+new Date().toLocaleString("en-IN"),14,22);
  const hrs=d.reduce((s,r)=>s+Number(r.hours||0),0);
  doc.setFontSize(9); doc.setTextColor(0,229,255);
  doc.text(`Issues: ${d.length}  |  Total Hours: ${hrs.toFixed(1)}  |  Daily Target: ${DAILY_HRS}hrs  |  Model: ${f==="all"?"All":f}`,14,38);
  doc.autoTable({
    startY:44,
    head:[["Model","Issue / Task","Worked By","Date","Hours","Day %"]],
    body:d.map(r=>{ const h=Number(r.hours||0); return [r.model,r.issue,r.workedBy,r.date,h+" hrs",Math.min((h/DAILY_HRS)*100,100).toFixed(0)+"%"]; }),
    headStyles:{fillColor:[13,30,56],textColor:[0,229,255],fontSize:8,fontStyle:"bold"},
    bodyStyles:{fillColor:[7,21,37],textColor:[223,240,255],fontSize:7.5},
    alternateRowStyles:{fillColor:[4,12,26]},
    styles:{cellPadding:4}
  });
  doc.save(f==="all"?"LCV_Lifetime_Report.pdf":`LCV_${f}_Report.pdf`);
}

function exportExcel() {
  const f=document.getElementById("pdfFilter").value;
  const from=document.getElementById("dateFrom").value;
  const to=document.getElementById("dateTo").value;
  let d=f==="all"?records:records.filter(r=>r.model===f);
  if(from) d=d.filter(r=>r.date>=from);
  if(to)   d=d.filter(r=>r.date<=to);
  let csv="Model,Issue/Task,WorkedBy,Date,Hours,DayPercent\n";
  d.forEach(r=>{ const h=Number(r.hours||0); const p=Math.min((h/DAILY_HRS)*100,100).toFixed(0)+"%"; csv+=`${r.model},"${String(r.issue||"").replace(/"/g,'""')}",${r.workedBy},${r.date},${h},${p}\n`; });
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));
  a.download=f==="all"?"LCV_Lifetime.csv":`LCV_${f}.csv`;
  a.click();
}

/* ═══════════════════════════════════════════
   HELPERS
═══════════════════════════════════════════ */
function todayStr(){ const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
function setDefaultDate(){ document.getElementById("date").value=todayStr(); }
function fmtDate(d){ if(!d)return"—"; const dt=new Date(d); return isNaN(dt)?d:dt.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"}); }
function escHtml(s){ return String(s||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }
function hexRgba(hex,a){ if(!hex||hex.length<7)return`rgba(0,229,255,${a})`; return`rgba(${parseInt(hex.slice(1,3),16)},${parseInt(hex.slice(3,5),16)},${parseInt(hex.slice(5,7),16)},${a})`; }

function showPopup(){ document.getElementById("popup").classList.remove("hidden"); }
function closePopup(){ document.getElementById("popup").classList.add("hidden"); }
function showError(msg){ document.getElementById("errorMsg").innerText=msg; document.getElementById("errorPopup").classList.remove("hidden"); }
function closeError(){ document.getElementById("errorPopup").classList.add("hidden"); }
function showLoader(){ document.getElementById("loader").classList.remove("hidden"); }
function hideLoader(){ document.getElementById("loader").classList.add("hidden"); }

/* ═══════════════════════════════════════════
   PARTICLES
═══════════════════════════════════════════ */
function initParticles(){
  const cv=document.getElementById("particles"),ctx=cv.getContext("2d");
  let W,H,pts;
  function resize(){ W=cv.width=window.innerWidth; H=cv.height=window.innerHeight; }
  resize(); window.addEventListener("resize",()=>{ resize(); build(); });
  function build(){ const n=Math.floor(W*H/18000); pts=Array.from({length:n},()=>({x:Math.random()*W,y:Math.random()*H,vx:(Math.random()-.5)*.22,vy:(Math.random()-.5)*.22,r:Math.random()*1.4+.3,a:Math.random()*.45+.1})); }
  build();
  function frame(){
    ctx.clearRect(0,0,W,H);
    pts.forEach(p=>{ p.x+=p.vx; p.y+=p.vy; if(p.x<0)p.x=W; if(p.x>W)p.x=0; if(p.y<0)p.y=H; if(p.y>H)p.y=0; ctx.beginPath(); ctx.arc(p.x,p.y,p.r,0,Math.PI*2); ctx.fillStyle=`rgba(0,229,255,${p.a})`; ctx.fill(); });
    for(let i=0;i<pts.length;i++) for(let j=i+1;j<pts.length;j++){ const dx=pts[i].x-pts[j].x,dy=pts[i].y-pts[j].y,d=Math.sqrt(dx*dx+dy*dy); if(d<85){ ctx.beginPath(); ctx.moveTo(pts[i].x,pts[i].y); ctx.lineTo(pts[j].x,pts[j].y); ctx.strokeStyle=`rgba(0,229,255,${.07*(1-d/85)})`; ctx.lineWidth=.5; ctx.stroke(); } }
    requestAnimationFrame(frame);
  }
  frame();
}

init();