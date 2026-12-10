// SPDX-License-Identifier: AGPL-3.0-only
import {
  APP_NAME, createProject, createDemoProject, createElement, sanitizeProject,
  serializeProject, typeLabel, elementLength, elementArea, projectStats, parseAssistantCommand
} from './model.js';

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const canvas = $('#designCanvas');
const ctx = canvas.getContext('2d');
const STORAGE_KEY = 'hung-tri-design-project-v1';
const icons = { wall:'╱',door:'∩',window:'▤',room:'▦',slab:'▱',column:'▣',beam:'━',pipe:'●',duct:'▰',note:'T' };
const colors = { wall:'#263447',door:'#f59e0b',window:'#0ea5e9',room:'#dbeafe',slab:'#e2e8f0',column:'#64748b',beam:'#7c3aed',pipe:'#16a34a',duct:'#db7c1d',note:'#1f2937' };

let project = loadLocal() || createDemoProject();
let selectedId = null;
let tool = 'select';
let view = 'plan';
let drawingStart = null;
let pointerModel = {x:0,y:0};
let dragging = null;
let draft = null;
let historyPast = [];
let historyFuture = [];
let camera = { zoom: 0.09, ox: 100, oy: 80 };
let dirtyTimer;

function loadLocal(){
  try { const raw = localStorage.getItem(STORAGE_KEY); return raw ? sanitizeProject(JSON.parse(raw)) : null; }
  catch { return null; }
}
function snapshot(){ return JSON.stringify({name:project.name,levels:project.levels,activeLevelId:project.activeLevelId,elements:project.elements}); }
function restore(raw){ const s=JSON.parse(raw); project.name=s.name; project.levels=s.levels; project.activeLevelId=s.activeLevelId; project.elements=s.elements; selectedId=null; drawingStart=null; refreshAll(); }
function commit(label='Cập nhật mô hình'){
  historyPast.push(snapshot()); if(historyPast.length>80) historyPast.shift(); historyFuture=[];
  $('#statusText').textContent=label; scheduleSave();
}
function scheduleSave(){
  $('#saveState').textContent='Đang lưu…'; clearTimeout(dirtyTimer);
  dirtyTimer=setTimeout(()=>{ project.updatedAt=new Date().toISOString(); localStorage.setItem(STORAGE_KEY,serializeProject(project)); $('#saveState').textContent='Đã lưu cục bộ'; },250);
}
function undo(){ if(!historyPast.length)return toast('Không còn thao tác để hoàn tác.'); historyFuture.push(snapshot()); restore(historyPast.pop()); toast('Đã hoàn tác.'); }
function redo(){ if(!historyFuture.length)return toast('Không còn thao tác để làm lại.'); historyPast.push(snapshot()); restore(historyFuture.pop()); toast('Đã làm lại.'); }

function activeElements(){ return project.elements.filter(e=>e.levelId===project.activeLevelId); }
function selected(){ return project.elements.find(e=>e.id===selectedId); }
function mm(n){ return `${Math.round(n).toLocaleString('vi-VN')} mm`; }
function m2(n){ return `${(n/1e6).toLocaleString('vi-VN',{maximumFractionDigits:2})} m²`; }

function resizeCanvas(){
  const rect=canvas.getBoundingClientRect(), dpr=Math.min(devicePixelRatio||1,2);
  canvas.width=Math.max(1,Math.round(rect.width*dpr)); canvas.height=Math.max(1,Math.round(rect.height*dpr));
  ctx.setTransform(dpr,0,0,dpr,0,0); draw();
}
new ResizeObserver(resizeCanvas).observe($('#canvasWrap'));

function toScreen(x,y){ return {x:x*camera.zoom+camera.ox,y:y*camera.zoom+camera.oy}; }
function toModel(x,y){ return {x:(x-camera.ox)/camera.zoom,y:(y-camera.oy)/camera.zoom}; }
function snap(v){ return Math.round(v/100)*100; }
function pointerPos(ev){ const r=canvas.getBoundingClientRect(); return {x:ev.clientX-r.left,y:ev.clientY-r.top}; }

function draw(){
  const w=canvas.clientWidth,h=canvas.clientHeight; ctx.clearRect(0,0,w,h);
  if(view==='3d') draw3d(w,h); else drawPlan(w,h);
}
function drawPlan(w,h){
  ctx.fillStyle='#f8fafc';ctx.fillRect(0,0,w,h);drawGrid(w,h);
  const items=activeElements().slice().sort((a,b)=>layer(a.type)-layer(b.type));
  for(const e of items) drawElement(e, e.id===selectedId, false);
  if(draft) for(const e of draft.elements) drawElement(e,false,true);
  if(drawingStart){ const end=toScreen(pointerModel.x,pointerModel.y), start=toScreen(drawingStart.x,drawingStart.y); ctx.save();ctx.strokeStyle='#16a34a';ctx.setLineDash([6,4]);ctx.lineWidth=2; if(['room','slab'].includes(tool))ctx.strokeRect(start.x,start.y,end.x-start.x,end.y-start.y);else{ctx.beginPath();ctx.moveTo(start.x,start.y);ctx.lineTo(end.x,end.y);ctx.stroke()}ctx.restore(); }
}
function layer(type){ return ({slab:0,room:1,wall:2,beam:3,pipe:4,duct:4,door:5,window:5,column:6,note:7})[type]??5; }
function drawGrid(w,h){
  const step=500*camera.zoom;if(step<9)return; ctx.save();ctx.lineWidth=1;
  const x0=((camera.ox%step)+step)%step,y0=((camera.oy%step)+step)%step;
  for(let x=x0;x<w;x+=step){const major=Math.round((x-camera.ox)/step)%10===0;ctx.strokeStyle=major?'#d5dce6':'#e9edf3';ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke()}
  for(let y=y0;y<h;y+=step){const major=Math.round((y-camera.oy)/step)%10===0;ctx.strokeStyle=major?'#d5dce6':'#e9edf3';ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke()}
  const o=toScreen(0,0);ctx.strokeStyle='#94a3b8';ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(0,o.y);ctx.lineTo(w,o.y);ctx.moveTo(o.x,0);ctx.lineTo(o.x,h);ctx.stroke();ctx.restore();
}
function drawElement(e,isSelected,isDraft){
  const a=toScreen(e.x1,e.y1),b=toScreen(e.x2,e.y2);ctx.save();
  ctx.globalAlpha=isDraft?.62:1;ctx.strokeStyle=isDraft?'#16a34a':colors[e.type];ctx.fillStyle=isDraft?'rgba(34,197,94,.22)':colors[e.type];ctx.lineCap='round';ctx.lineJoin='round';
  if(e.type==='wall'){ctx.lineWidth=Math.max(4,e.thickness*camera.zoom);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.lineWidth=1;ctx.strokeStyle='#111827';ctx.stroke()}
  else if(['door','window','beam','pipe','duct'].includes(e.type)){ctx.lineWidth=Math.max(e.type==='pipe'?3:5,e.thickness*camera.zoom*.35);ctx.setLineDash(e.type==='window'?[5,3]:[]);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();if(e.type==='door'){const ang=Math.atan2(b.y-a.y,b.x-a.x);const r=Math.hypot(b.x-a.x,b.y-a.y);ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(a.x,a.y,r,ang,ang+Math.PI/2);ctx.stroke()}}
  else if(['room','slab'].includes(e.type)){const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y),ww=Math.abs(b.x-a.x),hh=Math.abs(b.y-a.y);ctx.fillStyle=isDraft?'rgba(34,197,94,.16)':e.type==='room'?'rgba(59,130,246,.10)':'rgba(100,116,139,.09)';ctx.fillRect(x,y,ww,hh);ctx.lineWidth=1.2;ctx.setLineDash(e.type==='room'?[4,3]:[]);ctx.strokeRect(x,y,ww,hh);if(e.type==='room'&&ww>55&&hh>35){ctx.fillStyle='#475569';ctx.font='600 11px Segoe UI';ctx.textAlign='center';ctx.fillText(e.name,(x+x+ww)/2,(y+y+hh)/2);ctx.font='10px Segoe UI';ctx.fillText(m2(elementArea(e)),(x+x+ww)/2,(y+y+hh)/2+14)}}
  else if(e.type==='column'){const s=Math.max(8,e.width*camera.zoom),t=Math.max(8,e.thickness*camera.zoom);ctx.fillRect(a.x-s/2,a.y-t/2,s,t);ctx.strokeStyle='#1e293b';ctx.lineWidth=1;ctx.strokeRect(a.x-s/2,a.y-t/2,s,t)}
  else if(e.type==='note'){ctx.fillStyle='#1f2937';ctx.font='12px Segoe UI';ctx.fillText(e.name,a.x,a.y)}
  if(isSelected){ctx.strokeStyle='#22c55e';ctx.fillStyle='#fff';ctx.setLineDash([]);ctx.lineWidth=2;const x=Math.min(a.x,b.x)-7,y=Math.min(a.y,b.y)-7,ww=Math.max(14,Math.abs(b.x-a.x)+14),hh=Math.max(14,Math.abs(b.y-a.y)+14);ctx.strokeRect(x,y,ww,hh);for(const p of [a,b]){ctx.beginPath();ctx.arc(p.x,p.y,4,0,Math.PI*2);ctx.fill();ctx.stroke()}}
  ctx.restore();
}

function iso(x,y,z,w,h,scale){return {x:w*.5+(x-y)*scale*.62,y:h*.68+(x+y)*scale*.29-z*scale*.72};}
function draw3d(w,h){
  const grad=ctx.createLinearGradient(0,0,0,h);grad.addColorStop(0,'#e8f0f8');grad.addColorStop(1,'#f8fafc');ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);
  const els=activeElements();if(!els.length){ctx.fillStyle='#64748b';ctx.font='13px Segoe UI';ctx.textAlign='center';ctx.fillText('Chưa có cấu kiện ở tầng này.',w/2,h/2);return}
  const bounds=getBounds(els),span=Math.max(bounds.maxX-bounds.minX,bounds.maxY-bounds.minY,4000),scale=Math.min(w,h)*.7/span;
  const centerX=(bounds.minX+bounds.maxX)/2,centerY=(bounds.minY+bounds.maxY)/2;
  const P=(x,y,z)=>iso(x-centerX,y-centerY,z,w,h,scale);
  const base=P(bounds.minX,bounds.minY,0),p2=P(bounds.maxX,bounds.minY,0),p3=P(bounds.maxX,bounds.maxY,0),p4=P(bounds.minX,bounds.maxY,0);poly([base,p2,p3,p4],'rgba(148,163,184,.16)','#cbd5e1');
  const ordered=els.slice().sort((a,b)=>(a.x1+a.y1)-(b.x1+b.y1));
  for(const e of ordered){
    if(e.type==='wall'){const dx=e.x2-e.x1,dy=e.y2-e.y1,len=Math.hypot(dx,dy)||1,nx=-dy/len*e.thickness/2,ny=dx/len*e.thickness/2;const q=[P(e.x1+nx,e.y1+ny,0),P(e.x2+nx,e.y2+ny,0),P(e.x2+nx,e.y2+ny,e.height),P(e.x1+nx,e.y1+ny,e.height)];poly(q,e.id===selectedId?'#86efac':'#cbd5e1','#64748b');const top=[P(e.x1+nx,e.y1+ny,e.height),P(e.x2+nx,e.y2+ny,e.height),P(e.x2-nx,e.y2-ny,e.height),P(e.x1-nx,e.y1-ny,e.height)];poly(top,e.id===selectedId?'#4ade80':'#eef2f7','#64748b')}
    else if(e.type==='column'){const s=e.width/2,t=e.thickness/2;const face=[P(e.x1-s,e.y1-t,0),P(e.x1+s,e.y1-t,0),P(e.x1+s,e.y1-t,e.height),P(e.x1-s,e.y1-t,e.height)];poly(face,e.id===selectedId?'#4ade80':'#64748b','#334155');const side=[P(e.x1+s,e.y1-t,0),P(e.x1+s,e.y1+t,0),P(e.x1+s,e.y1+t,e.height),P(e.x1+s,e.y1-t,e.height)];poly(side,'#475569','#334155')}
    else if(e.type==='slab'){const z=e.thickness;poly([P(e.x1,e.y1,z),P(e.x2,e.y1,z),P(e.x2,e.y2,z),P(e.x1,e.y2,z)],e.id===selectedId?'rgba(74,222,128,.65)':'rgba(148,163,184,.45)','#64748b')}
    else if(['beam','pipe','duct'].includes(e.type)){const a=P(e.x1,e.y1,2400),b=P(e.x2,e.y2,2400);ctx.save();ctx.strokeStyle=e.id===selectedId?'#22c55e':colors[e.type];ctx.lineWidth=Math.max(2,e.thickness*scale*.25);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.restore()}
    else if(['door','window'].includes(e.type)){const z=e.type==='window'?900:0,a=P(e.x1,e.y1,z),b=P(e.x2,e.y2,z),a2=P(e.x1,e.y1,z+e.height),b2=P(e.x2,e.y2,z+e.height);poly([a,b,b2,a2],e.type==='window'?'rgba(56,189,248,.45)':'rgba(245,158,11,.55)',colors[e.type])}
  }
}
function poly(points,fill,stroke){ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(const p of points.slice(1))ctx.lineTo(p.x,p.y);ctx.closePath();ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke()}
function getBounds(els){let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;for(const e of els){minX=Math.min(minX,e.x1,e.x2);minY=Math.min(minY,e.y1,e.y2);maxX=Math.max(maxX,e.x1,e.x2);maxY=Math.max(maxY,e.y1,e.y2)}return {minX,minY,maxX,maxY};}

function distanceToSegment(p,a,b){const dx=b.x-a.x,dy=b.y-a.y,l2=dx*dx+dy*dy;if(!l2)return Math.hypot(p.x-a.x,p.y-a.y);let t=((p.x-a.x)*dx+(p.y-a.y)*dy)/l2;t=Math.max(0,Math.min(1,t));return Math.hypot(p.x-(a.x+t*dx),p.y-(a.y+t*dy));}
function hitTest(p){
  const tolerance=10/camera.zoom, els=activeElements().slice().reverse();
  for(const e of els){if(['room','slab'].includes(e.type)){if(p.x>=Math.min(e.x1,e.x2)&&p.x<=Math.max(e.x1,e.x2)&&p.y>=Math.min(e.y1,e.y2)&&p.y<=Math.max(e.y1,e.y2))return e}
    else if(e.type==='column'){if(Math.abs(p.x-e.x1)<=e.width/2+tolerance&&Math.abs(p.y-e.y1)<=e.thickness/2+tolerance)return e}
    else if(distanceToSegment(p,{x:e.x1,y:e.y1},{x:e.x2,y:e.y2})<=Math.max(tolerance,e.thickness/2))return e}
  return null;
}

canvas.addEventListener('pointermove',ev=>{
  const p=pointerPos(ev);pointerModel=toModel(p.x,p.y);pointerModel={x:snap(pointerModel.x),y:snap(pointerModel.y)};$('#cursorText').textContent=`X: ${Math.round(pointerModel.x)} · Y: ${Math.round(pointerModel.y)} mm`;
  if(dragging){const e=selected(),dx=pointerModel.x-dragging.start.x,dy=pointerModel.y-dragging.start.y;e.x1=dragging.element.x1+dx;e.y1=dragging.element.y1+dy;e.x2=dragging.element.x2+dx;e.y2=dragging.element.y2+dy;draw();}
  else if(drawingStart)draw();
});
canvas.addEventListener('pointerdown',ev=>{
  if(view==='3d')return;canvas.setPointerCapture(ev.pointerId);const p=pointerModel;
  if(tool==='select'){
    const hit=hitTest(p);selectedId=hit?.id||null;if(hit){dragging={start:{...p},element:structuredClone(hit)};commit('Di chuyển cấu kiện');}refreshSelection();draw();return;
  }
  if(['column','note'].includes(tool)){commit(`Thêm ${typeLabel(tool)}`);const e=createElement(tool,{x1:p.x,y1:p.y,x2:p.x,y2:p.y,name:typeLabel(tool)},project.activeLevelId);project.elements.push(e);selectedId=e.id;setTool('select');refreshAll();return}
  if(!drawingStart){drawingStart={...p};$('#toolHint').textContent=`Chọn điểm kết thúc cho ${typeLabel(tool).toLowerCase()}.`;draw();return}
  commit(`Thêm ${typeLabel(tool)}`);const e=createElement(tool,{x1:drawingStart.x,y1:drawingStart.y,x2:p.x,y2:p.y,name:typeLabel(tool)},project.activeLevelId);project.elements.push(e);selectedId=e.id;drawingStart=null;setTool('select');refreshAll();
});
canvas.addEventListener('pointerup',()=>{if(dragging){dragging=null;scheduleSave();refreshAll()}});
canvas.addEventListener('wheel',ev=>{ev.preventDefault();const p=pointerPos(ev),before=toModel(p.x,p.y),factor=ev.deltaY<0?1.12:.89;camera.zoom=Math.max(.02,Math.min(.35,camera.zoom*factor));camera.ox=p.x-before.x*camera.zoom;camera.oy=p.y-before.y*camera.zoom;updateZoom();draw()},{passive:false});

function setTool(name){tool=name;drawingStart=null;$$('[data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===name));const hints={select:'Chọn và kéo cấu kiện để di chuyển.',wall:'Chọn hai điểm để vẽ tường.',door:'Chọn hai điểm để đặt cửa đi.',window:'Chọn hai điểm để đặt cửa sổ.',room:'Chọn hai góc để tạo vùng phòng.',slab:'Chọn hai góc để tạo sàn.',column:'Nhấp để đặt cột.',beam:'Chọn hai điểm để vẽ dầm.',pipe:'Chọn hai điểm để vẽ ống.',duct:'Chọn hai điểm để vẽ ống gió.'};$('#toolHint').textContent=hints[name]||'Sẵn sàng';}
$$('[data-tool]').forEach(b=>b.addEventListener('click',()=>setTool(b.dataset.tool)));

function refreshAll(){
  $('#projectName').textContent=project.name;renderLevels();renderTree();refreshSelection();renderStats();renderSchedule();$('#elementCount').textContent=`${project.elements.length} cấu kiện`;updateUndoRedo();draw();
}
function renderLevels(){const root=$('#levelList');root.innerHTML='';for(const l of project.levels){const d=document.createElement('div');d.className=`tree-item ${l.id===project.activeLevelId?'active':''}`;d.innerHTML=`<span class="tree-icon">▱</span><span>${escapeHtml(l.name)}</span><small>${(l.elevation/1000).toFixed(1)}m</small>`;d.onclick=()=>{project.activeLevelId=l.id;selectedId=null;renderLevels();renderTree();refreshSelection();draw()};root.append(d)}}
function renderTree(){const root=$('#elementTree');root.innerHTML='';const groups=Object.groupBy?Object.groupBy(activeElements(),e=>e.type):activeElements().reduce((a,e)=>((a[e.type]??=[]).push(e),a),{});for(const [type,items] of Object.entries(groups)){const h=document.createElement('div');h.className='tree-item';h.innerHTML=`<span class="tree-icon">${icons[type]}</span><span>${typeLabel(type)}</span><small>${items.length}</small>`;root.append(h);for(const e of items){const d=document.createElement('div');d.className=`tree-item ${e.id===selectedId?'active':''}`;d.style.paddingLeft='24px';d.innerHTML=`<span class="tree-icon">↳</span><span>${escapeHtml(e.name)}</span>`;d.onclick=()=>{selectedId=e.id;refreshSelection();renderTree();draw()};root.append(d)}}}
function refreshSelection(){const e=selected();$('#emptyProperties').classList.toggle('hidden',!!e);$('#propertiesForm').classList.toggle('hidden',!e);if(!e)return;const f=$('#propertiesForm');for(const key of ['name','type','tag','x1','y1','x2','y2','width','height','thickness','material','notes'])f.elements[key].value=e[key]??'';}
function renderStats(){const s=projectStats(project);$('#statsCard').innerHTML=`<div><b>${s.total}</b>Cấu kiện</div><div><b>${project.levels.length}</b>Tầng</div><div><b>${(s.wallLength/1000).toFixed(1)}m</b>Tường</div><div><b>${(s.floorArea/1e6).toFixed(1)}m²</b>Diện tích</div>`;}
function renderSchedule(){const body=$('#scheduleBody');body.innerHTML='';project.elements.forEach((e,i)=>{const tr=document.createElement('tr');const level=project.levels.find(l=>l.id===e.levelId);const size=['wall','beam','pipe','duct','door','window'].includes(e.type)?mm(elementLength(e)):['room','slab'].includes(e.type)?m2(elementArea(e)):`${mm(e.width)} × ${mm(e.thickness)}`;tr.innerHTML=`<td>${i+1}</td><td>${escapeHtml(e.tag||e.id.slice(-6).toUpperCase())}</td><td>${typeLabel(e.type)}</td><td>${escapeHtml(e.name)}</td><td>${escapeHtml(level?.name||'')}</td><td>${size}</td><td>${escapeHtml(e.material)}</td>`;tr.onclick=()=>{selectedId=e.id;switchView('plan');refreshAll()};body.append(tr)});}
function updateUndoRedo(){$('#undoBtn').disabled=!historyPast.length;$('#redoBtn').disabled=!historyFuture.length;}
function escapeHtml(v){return String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));}

$('#propertiesForm').addEventListener('submit',ev=>{ev.preventDefault();const e=selected();if(!e)return;commit('Cập nhật thuộc tính');const fd=new FormData(ev.currentTarget);for(const [k,v] of fd){if(['x1','y1','x2','y2','width','height','thickness'].includes(k))e[k]=Number(v)||0;else e[k]=v}refreshAll();toast('Đã cập nhật thuộc tính.')});
$('#deleteBtn').addEventListener('click',()=>{if(!selected())return toast('Hãy chọn cấu kiện cần xóa.');commit('Xóa cấu kiện');project.elements=project.elements.filter(e=>e.id!==selectedId);selectedId=null;refreshAll();toast('Đã xóa cấu kiện.')});
$('#addLevelBtn').addEventListener('click',()=>{const n=project.levels.length+1,last=project.levels.at(-1);commit('Thêm tầng');project.levels.push({id:`level-${Date.now()}`,name:`Tầng ${n}`,elevation:(last?.elevation||0)+(last?.height||3300),height:3300});refreshAll();toast(`Đã thêm Tầng ${n}.`)});
$('#undoBtn').onclick=undo;$('#redoBtn').onclick=redo;

function switchView(name){view=name;$$('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===name));$('#canvasWrap').classList.toggle('hidden',name==='schedule');$('#scheduleView').classList.toggle('hidden',name!=='schedule');$('#viewCube').classList.toggle('hidden',name==='schedule');if(name!=='schedule'){resizeCanvas();$('#toolHint').textContent=name==='3d'?'Phối cảnh 3D tự động từ mô hình.':'Chọn cấu kiện hoặc chọn một công cụ để bắt đầu.'}else renderSchedule();}
$$('[data-view]').forEach(b=>b.onclick=()=>switchView(b.dataset.view));
function updateZoom(){$('#zoomText').textContent=`${Math.round(camera.zoom/.09*100)}%`;}
$('#zoomInBtn').onclick=()=>{camera.zoom=Math.min(.35,camera.zoom*1.2);updateZoom();draw()};$('#zoomOutBtn').onclick=()=>{camera.zoom=Math.max(.02,camera.zoom/1.2);updateZoom();draw()};
$('#fitBtn').onclick=fitView;
function fitView(){const els=activeElements();if(!els.length)return;const b=getBounds(els),w=canvas.clientWidth,h=canvas.clientHeight,pad=70;camera.zoom=Math.max(.02,Math.min(.2,Math.min((w-pad*2)/Math.max(1000,b.maxX-b.minX),(h-pad*2)/Math.max(1000,b.maxY-b.minY))));camera.ox=w/2-(b.minX+b.maxX)/2*camera.zoom;camera.oy=h/2-(b.minY+b.maxY)/2*camera.zoom;updateZoom();draw();}

function download(name,content,type='application/octet-stream'){const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('#saveBtn').onclick=()=>{download(`${safeName(project.name)}.htd`,serializeProject(project),'application/json');toast('Đã tải tệp dự án .htd.')};
$('#openBtn').onclick=()=>$('#fileInput').click();
$('#fileInput').onchange=async ev=>{const file=ev.target.files[0];if(!file)return;try{const loaded=sanitizeProject(JSON.parse(await file.text()));historyPast.push(snapshot());project=loaded;historyFuture=[];selectedId=null;refreshAll();fitView();scheduleSave();toast('Đã mở dự án.')}catch(err){toast(err.message,true)}ev.target.value=''};
$('#svgBtn').onclick=()=>download(`${safeName(project.name)}-mat-bang.svg`,makeSvg(),'image/svg+xml');
$('#csvBtn').onclick=()=>{const rows=[['Mã','Loại','Tên','Tầng','Chiều dài mm','Diện tích m2','Vật liệu']];for(const e of project.elements){rows.push([e.tag||e.id,typeLabel(e.type),e.name,project.levels.find(l=>l.id===e.levelId)?.name||'',Math.round(elementLength(e)),(elementArea(e)/1e6).toFixed(2),e.material])}download(`${safeName(project.name)}-thong-ke.csv`,rows.map(r=>r.map(v=>`"${String(v).replaceAll('"','""')}"`).join(',')).join('\n'),'text/csv;charset=utf-8')};
function safeName(v){return String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-|-$/g,'')||'du-an'}
function makeSvg(){const els=activeElements(),b=getBounds(els.length?els:[{x1:0,y1:0,x2:10000,y2:8000}]),pad=500,w=b.maxX-b.minX+pad*2,h=b.maxY-b.minY+pad*2;const lines=els.map(e=>{const x1=e.x1-b.minX+pad,y1=e.y1-b.minY+pad,x2=e.x2-b.minX+pad,y2=e.y2-b.minY+pad;if(['room','slab'].includes(e.type))return `<rect x="${Math.min(x1,x2)}" y="${Math.min(y1,y2)}" width="${Math.abs(x2-x1)}" height="${Math.abs(y2-y1)}" fill="${e.type==='room'?'#dbeafe':'#e2e8f0'}" fill-opacity=".4" stroke="${colors[e.type]}"/>`;if(e.type==='column')return `<rect x="${x1-e.width/2}" y="${y1-e.thickness/2}" width="${e.width}" height="${e.thickness}" fill="${colors[e.type]}"/>`;return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${colors[e.type]}" stroke-width="${e.type==='wall'?e.thickness:Math.max(50,e.thickness/2)}" stroke-linecap="round"/>`}).join('');return `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${w/10}mm" height="${h/10}mm" viewBox="0 0 ${w} ${h}"><title>${escapeHtml(project.name)} - ${APP_NAME}</title><rect width="100%" height="100%" fill="white"/>${lines}</svg>`}

function openAssistant(){const d=$('#assistantDrawer');d.classList.add('open');d.setAttribute('aria-hidden','false');$('#scrim').classList.remove('hidden');setTimeout(()=>$('#chatInput').focus(),200)}
function closeAssistant(){const d=$('#assistantDrawer');d.classList.remove('open');d.setAttribute('aria-hidden','true');$('#scrim').classList.add('hidden')}
$('#assistantBtn').onclick=openAssistant;$('#closeAssistantBtn').onclick=closeAssistant;$('#scrim').onclick=closeAssistant;
$('#chatForm').onsubmit=ev=>{ev.preventDefault();const input=$('#chatInput'),text=input.value.trim();if(!text)return;addMessage(text,'user');input.value='';try{draft=parseAssistantCommand(text,project);addMessage(`${draft.message} Nhấn “Áp dụng” để đưa thay đổi vào mô hình.`,'assistant');$('#draftTitle').textContent=draft.title;$('#draftMessage').textContent=draft.message;$('#draftCard').classList.remove('hidden');draw()}catch(err){addMessage(err.message,'error')}};
function addMessage(text,kind){const d=document.createElement('div');d.className=`message ${kind}`;d.textContent=text;$('#chatBody').append(d);$('#chatBody').scrollTop=$('#chatBody').scrollHeight}
$('#discardDraftBtn').onclick=()=>{draft=null;$('#draftCard').classList.add('hidden');addMessage('Đã hủy bản nháp. Mô hình không thay đổi.','assistant');draw()};
$('#applyDraftBtn').onclick=()=>{if(!draft)return;commit(draft.title);project.elements.push(...draft.elements);selectedId=draft.elements[0]?.id||null;draft=null;$('#draftCard').classList.add('hidden');addMessage('Đã áp dụng bản nháp thành một bước có thể hoàn tác.','assistant');refreshAll();toast('Đã áp dụng bản nháp AI.')};

const menuItems={file:[['Dự án mẫu',()=>{historyPast.push(snapshot());project=createDemoProject();historyFuture=[];refreshAll();fitView();scheduleSave()}],['Dự án mới',()=>{historyPast.push(snapshot());project=createProject();historyFuture=[];refreshAll();scheduleSave()}],['Mở tệp…',()=>$('#fileInput').click()],['Lưu .htd',()=>$('#saveBtn').click()]],edit:[['Hoàn tác',undo],['Làm lại',redo],['Xóa đối tượng',()=>$('#deleteBtn').click()]],view:[['Mặt bằng',()=>switchView('plan')],['3D phối cảnh',()=>switchView('3d')],['Bảng thống kê',()=>switchView('schedule')],['Vừa khung',fitView]]};
$$('[data-menu]').forEach(btn=>btn.onclick=ev=>{const pop=$('#menuPopover');pop.innerHTML='';for(const [label,fn] of menuItems[btn.dataset.menu]){const b=document.createElement('button');b.textContent=label;b.onclick=()=>{fn();pop.classList.add('hidden')};pop.append(b)}const r=ev.currentTarget.getBoundingClientRect();pop.style.left=`${r.left}px`;pop.style.top=`${r.bottom}px`;pop.classList.remove('hidden')});
document.addEventListener('pointerdown',ev=>{if(!ev.target.closest('[data-menu],#menuPopover'))$('#menuPopover').classList.add('hidden')});
document.addEventListener('keydown',ev=>{const mod=ev.ctrlKey||ev.metaKey;if(mod&&ev.key.toLowerCase()==='z'){ev.preventDefault();ev.shiftKey?redo():undo()}else if(mod&&ev.key.toLowerCase()==='y'){ev.preventDefault();redo()}else if(ev.key==='Delete'&&!['INPUT','TEXTAREA'].includes(document.activeElement.tagName))$('#deleteBtn').click();else if(ev.key==='Escape'){drawingStart=null;setTool('select');draw()}else if(mod&&ev.key.toLowerCase()==='s'){ev.preventDefault();$('#saveBtn').click()}});
function toast(message,error=false){const d=document.createElement('div');d.className=`toast ${error?'error':''}`;d.textContent=message;$('#toastRegion').append(d);setTimeout(()=>d.remove(),2800)}

if('serviceWorker' in navigator&&location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(()=>{});
refreshAll();setTimeout(fitView,100);
