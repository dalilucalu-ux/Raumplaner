'use strict';
const $ = id => document.getElementById(id);
const canvas = $('plan'), ctx = canvas.getContext('2d');
const STORAGE = 'raumplaner-v1';
const LIBRARY_STORAGE = 'raumplaner-library-v1';
const blankRoom = () => ({width:500,depth:400,furniture:[],openings:[],snap:true});
const clone = value => JSON.parse(JSON.stringify(value));
const catalog = [
  {kind:'bed',name:'Bett',w:140,d:200,color:'#dce4cf'},
  {kind:'desk',name:'Schreibtisch',w:120,d:60,color:'#e7dcc9'},
  {kind:'shelf',name:'Regal',w:80,d:35,color:'#d9dfcd'},
  {kind:'sofa',name:'Sofa',w:200,d:90,color:'#d3dfdb'},
  {kind:'wardrobe',name:'Schrank',w:150,d:60,color:'#e4ded2'},
  {kind:'table',name:'Tisch',w:120,d:80,color:'#e8dfc6'}
];
let state = {width:500,depth:400,furniture:[],openings:[],snap:true};
let selected = null, step = 0, zoom = 1, drawing = false, gesture = null, history = [], view = {};
let toastTimer;
let pendingFrame=null, ideaNumber=0;
let lastTouchTap=null;
function scheduleDraw(){if(pendingFrame!==null)return;pendingFrame=requestAnimationFrame(()=>{pendingFrame=null;draw();});}
function flushDraw(){if(pendingFrame!==null){cancelAnimationFrame(pendingFrame);pendingFrame=null;}draw();}
const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
const fmt = (n,digits=0) => n.toLocaleString('de-DE',{minimumFractionDigits:digits,maximumFractionDigits:digits});
const clamp = (n,a,b) => Math.min(Math.max(n,a),b);
const snap = n => state.snap ? Math.round(n/5)*5 : Math.round(n);
const validName=n=>typeof n==='string'&&n.trim().length>0&&n.length<=100;
const validId=id=>typeof id==='string'&&id.length>0&&id.length<=100;
const uniqueIds=items=>new Set(items.map(x=>x.id)).size===items.length;
function validState(s) {
  return !!(s && Number.isFinite(s.width) && s.width>=100 && s.width<=3000 && Number.isFinite(s.depth) && s.depth>=100 && s.depth<=3000 && Array.isArray(s.furniture) && s.furniture.length<=100 && Array.isArray(s.openings) && s.openings.length<=100 && s.furniture.every(f => f&&validId(f.id)&&validName(f.name)&&['x','y','w','d'].every(k=>Number.isFinite(f[k])) && f.w>=5 && f.d>=5 && f.x>=0 && f.y>=0 && f.x+f.w<=s.width && f.y+f.d<=s.depth && (f.rotation===undefined||[0,90,180,270].includes(f.rotation)) && (f.color===undefined||/^#[0-9a-f]{6}$/i.test(f.color))) && s.openings.every(o=>o&&validId(o.id)&&validName(o.name)&&['window','door'].includes(o.kind) && ['top','right','bottom','left'].includes(o.wall) && (o.corner===undefined||['start','end'].includes(o.corner)) && Number.isFinite(o.w) && o.w>=10 && Number.isFinite(o.offset) && o.offset>=0 && o.offset+o.w<= (['top','bottom'].includes(o.wall)?s.width:s.depth)) && uniqueIds([...s.furniture,...s.openings]) && !s.openings.some((o,i)=>s.openings.some((p,j)=>i<j&&o.wall===p.wall&&o.offset<p.offset+p.w&&o.offset+o.w>p.offset)));
}
function validLibrary(lib){return !!(lib&&Array.isArray(lib.rooms)&&lib.rooms.length<=200&&lib.rooms.every(r=>r&&validId(r.id)&&validName(r.name)&&Array.isArray(r.layouts)&&r.layouts.length&&r.layouts.every(l=>l&&validId(l.id)&&validName(l.name)&&validState(l.state)))&&lib.rooms.reduce((n,r)=>n+r.layouts.length,0)<=500&&uniqueIds(lib.rooms)&&uniqueIds(lib.rooms.flatMap(r=>r.layouts)));}
function cleanState(s){return {width:s.width,depth:s.depth,snap:s.snap!==false,furniture:s.furniture.map(f=>({id:f.id,name:f.name,kind:['bed','desk','shelf','sofa','wardrobe','table'].includes(f.kind)?f.kind:'custom',x:f.x,y:f.y,w:f.w,d:f.d,rotation:f.rotation||0,color:f.color||'#e6d7c3'})),openings:s.openings.map(o=>({id:o.id,name:o.name,kind:o.kind,wall:o.wall,corner:o.corner||'start',w:o.w,offset:o.offset})),...(s.appearance?{appearance:{wallColor:/^#[0-9a-f]{6}$/i.test(s.appearance.wallColor)?s.appearance.wallColor:'#e9e5dc',floor:['oak','walnut','tile','concrete'].includes(s.appearance.floor)?s.appearance.floor:'oak',height:Number.isFinite(s.appearance.height)&&s.appearance.height>=2.2&&s.appearance.height<=4?s.appearance.height:2.6}}:{})};}
let persistedRaw=null,loadProblem='',saveProblem='';
try { const saved=JSON.parse(localStorage.getItem(STORAGE)); if(validState(saved)) state=saved; } catch {}
let roomLibrary = {activeId:null,rooms:[]};
let libraryLoaded=false;
try {
  persistedRaw=localStorage.getItem(LIBRARY_STORAGE);const saved=JSON.parse(persistedRaw);
  if(validLibrary(saved)){roomLibrary=saved;libraryLoaded=true;}else if(persistedRaw!==null)loadProblem='corrupt';
} catch {loadProblem=persistedRaw===null?'unavailable':'corrupt';}
if(!libraryLoaded){const layout={id:uid(),name:'Layout 1',state:clone(state),updated:Date.now()};roomLibrary={activeId:layout.id,rooms:[{id:uid(),name:'Mein Raum',layouts:[layout]}]};}
function makeDraft(){return {id:uid(),name:'Neuer Raum',layouts:[{id:uid(),name:'Layout 1',state:blankRoom(),updated:Date.now()}]};}
let draftRoom=makeDraft();
function roomKey(name){return name.trim().replace(/\s+/g,' ').toLocaleLowerCase('de-DE');}
function uniqueLayoutName(room,name){const names=new Set(room.layouts.map(l=>roomKey(l.name)));if(!names.has(roomKey(name)))return name;let n=2;while(names.has(roomKey(`${name} (${n})`)))n++;return `${name} (${n})`;}
function mergeSameRooms(){
  const groups=new Map();roomLibrary.rooms=roomLibrary.rooms.filter(room=>{const key=roomKey(room.name),existing=groups.get(key);if(!existing){room.name=room.name.trim();groups.set(key,room);return true;}for(const layout of room.layouts){layout.name=uniqueLayoutName(existing,layout.name);existing.layouts.push(layout);}return false;});
}
mergeSameRooms();
if(!roomLibrary.rooms.some(r=>r.layouts.some(l=>l.id===roomLibrary.activeId))) roomLibrary.activeId=(roomLibrary.rooms[0]||draftRoom).layouts[0].id;
state=clone(activeLayout().state);
function activeRoom(){return roomLibrary.rooms.find(r=>r.layouts.some(l=>l.id===roomLibrary.activeId))||draftRoom;}
function activeLayout(){return activeRoom().layouts.find(l=>l.id===roomLibrary.activeId)||draftRoom.layouts[0];}
function remember(){if(activeRoom()===draftRoom&&!roomLibrary.rooms.includes(draftRoom))roomLibrary.rooms.push(draftRoom);history.push(JSON.stringify(state));if(history.length>40)history.shift();$('undo').disabled=false;}
function storageNotice(message){saveProblem=message;$('storage-notice').hidden=!message;$('storage-message').textContent=message;$('saved').textContent=message?'Nicht gespeichert':'Lokal gespeichert';}
function persistLibrary(candidate,{recover=false}={}){
  if(loadProblem&&!recover){storageNotice(loadProblem==='corrupt'?'Gespeicherte Daten sind beschädigt. Sie werden nicht überschrieben. Unter „Daten & Hilfe“ kannst du sie sichern oder ein Backup wiederherstellen.':'Der Browserspeicher ist nicht verfügbar. Bitte sichere deine Planung als Datei.');return false;}
  try{
    if(localStorage.getItem(LIBRARY_STORAGE)!==persistedRaw){storageNotice('Die Bibliothek wurde in einem anderen Tab geändert. Sichere deine Änderungen als Datei und lade diese Seite neu.');return false;}
    if(recover&&loadProblem==='corrupt'&&persistedRaw)localStorage.setItem(LIBRARY_STORAGE+'-recovery',persistedRaw);
    const raw=JSON.stringify({...candidate,activeId:candidate.rooms.length?candidate.activeId:null});if(raw!==persistedRaw)localStorage.setItem(LIBRARY_STORAGE,raw);persistedRaw=raw;loadProblem='';storageNotice('');return true;
  }catch{storageNotice('Speichern fehlgeschlagen. Der Browserspeicher ist voll oder gesperrt. Deine aktuellen Änderungen sind noch geöffnet – bitte als Datei sichern.');return false;}
}
function save(){const layout=activeLayout();if(JSON.stringify(layout.state)!==JSON.stringify(state)){layout.state=clone(state);layout.updated=Date.now();}return persistLibrary(roomLibrary);}
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3200);}
function setStep(n){step=n;drawing=false;$('draw').classList.remove('active');$('draw-hint').hidden=true;['room','openings','furniture'].forEach((p,i)=>$(p+'-panel').hidden=i!==n);document.querySelectorAll('[data-step]').forEach((el,i)=>el.classList.toggle('active',i===n));draw();}
function picked(){return state.furniture.find(f=>f.id===selected)||state.openings.find(o=>o.id===selected);}
function select(id){selected=id;renderInspector();draw();}
function openObjectEditor(id){if(!id||gesture||drawing)return;select(id);if(picked()&&!$('inspector').open)$('inspector').showModal();}
function renderInspector(){
  const f=picked();$('selection-actions').hidden=!f;$('selection-name').textContent=f?.name||'';if(!f){$('inspector').close();return;}
  const opening='wall' in f;
  $('selection-title').textContent=opening?'Öffnung bearbeiten':'Möbel bearbeiten';
  $('object-name').value=f.name;$('object-width').value=f.w;$('object-depth').value=opening?referenceDistance(f):f.d;
  $('object-opening-fields').hidden=!opening;
  if(opening){$('object-wall').value=f.wall;updateCornerOptions('object-corner',f.wall,f.corner||'start');}
  $('width-label').firstChild.textContent='Breite (cm)';$('depth-label').firstChild.textContent=opening?'Abstand (cm)':'Tiefe (cm)';
  $('object-depth').min=opening?'0':'5';$('object-width').min=opening?'10':'5';
  $('position-fields').hidden=opening;$('object-x').required=!opening;$('object-y').required=!opening;
  $('object-x').value=f.x??0;$('object-y').value=f.y??0;$('rotate').hidden=opening;
  $('object-error').textContent='';
}
function refresh(){
  $('room-name').value=activeRoom().name;$('layout-name').value=activeLayout().name;
  $('room-width').value=state.width/100;$('room-depth').value=state.depth/100;$('snap').checked=state.snap;
  $('plan-title').replaceChildren(document.createTextNode(activeRoom().name+' '));const area=document.createElement('span');area.textContent=fmt(state.width*state.depth/10000,2)+' m²';$('plan-title').append(area);$('plan-subtitle').textContent=activeLayout().name;
  $('empty-hint').hidden=!!(state.furniture.length||state.openings.length)||drawing;
  const windows=state.openings.filter(o=>o.kind==='window').length,doors=state.openings.length-windows;
  $('opening-list').textContent=state.openings.length?`${windows} Fenster · ${doors} ${doors===1?'Tür':'Türen'} im Plan`:'';
  renderInspector();save();draw();
}
const wallName = wall => ({top:'Oben',right:'Rechts',bottom:'Unten',left:'Links'}[wall]);
function wallLength(wall,width=state.width,depth=state.depth){return ['top','bottom'].includes(wall)?width:depth;}
function cornerName(wall,corner='start'){return {top:['oben links','oben rechts'],bottom:['unten links','unten rechts'],left:['oben links','unten links'],right:['oben rechts','unten rechts']}[wall][corner==='end'?1:0];}
function referenceDistance(o){return o.corner==='end'?wallLength(o.wall)-o.offset-o.w:o.offset;}
function canonicalOffset(wall,corner,distance,width){return corner==='end'?wallLength(wall)-distance-width:distance;}
function updateCornerOptions(id,wall,corner='start'){const select=$(id);select.replaceChildren();for(const value of ['start','end']){const option=document.createElement('option');option.value=value;const text=cornerName(wall,value);option.textContent=text[0].toUpperCase()+text.slice(1);select.append(option);}select.value=corner;}
$('opening-wall').onchange=()=>updateCornerOptions('opening-corner',$('opening-wall').value,$('opening-corner').value);
$('object-wall').onchange=()=>updateCornerOptions('object-corner',$('object-wall').value,$('object-corner').value);
function openingError(o,ignoreId=null){
  const length=['top','bottom'].includes(o.wall)?state.width:state.depth;
  if(!Number.isFinite(o.w)||o.w<10||!Number.isFinite(o.offset)||o.offset<0)return 'Bitte gültige Maße in Zentimetern angeben.';
  if(o.offset+o.w>length)return `Die Öffnung reicht über die Wand hinaus. Wandlänge: ${fmt(length)} cm.`;
  if(state.openings.some(p=>p.id!==ignoreId&&p.wall===o.wall&&o.offset<p.offset+p.w&&o.offset+o.w>p.offset))return 'An dieser Stelle liegt bereits eine andere Öffnung.';
  return '';
}
$('room-form').onsubmit=e=>{
  e.preventDefault();const w=Math.round(Number($('room-width').value)*100),d=Math.round(Number($('room-depth').value)*100);
  if(!Number.isFinite(w)||!Number.isFinite(d)||w<100||w>3000||d<100||d>3000){$('room-error').textContent='Bitte Maße zwischen 1 und 30 Metern eingeben.';return;}
  const name=$('room-name').value.trim(),layoutName=$('layout-name').value.trim();
  if(!name||!layoutName){$('room-error').textContent='Bitte Raum und Layout benennen.';return;}
  const openings=state.openings.map(o=>({...o,offset:o.corner==='end'?wallLength(o.wall,w,d)-referenceDistance(o)-o.w:o.offset}));
  if(state.furniture.some(f=>f.x+f.w>w||f.y+f.d>d)||openings.some(o=>o.offset<0||o.offset+o.w>wallLength(o.wall,w,d))){$('room-error').textContent='Der kleinere Raum würde vorhandene Möbel oder Öffnungen abschneiden. Verschiebe oder entferne diese zuerst.';return;}
  if(openings.some((o,i)=>openings.some((p,j)=>i<j&&p.wall===o.wall&&o.offset<p.offset+p.w&&o.offset+o.w>p.offset))){$('room-error').textContent='Durch die neuen Maße würden sich Öffnungen überschneiden. Passe ihre Abstände zuerst an.';return;}
  remember();state.width=w;state.depth=d;state.openings=openings;activeRoom().name=name;activeLayout().name=layoutName;mergeSameRooms();$('room-error').textContent='';zoom=1;refresh();toast('Dein Raum ist aktualisiert.');
};
$('opening-form').onsubmit=e=>{e.preventDefault();if(state.openings.length>=100){$('opening-error').textContent='Pro Layout sind bis zu 100 Öffnungen möglich.';return;}const kind=$('opening-type').value,wall=$('opening-wall').value,corner=$('opening-corner').value,w=Number($('opening-width').value),distance=Number($('opening-offset').value);const o={id:uid(),kind,name:kind==='door'?'Tür':'Fenster',wall,corner,w,offset:canonicalOffset(wall,corner,distance,w)};const error=distance<0?'Der Abstand darf nicht negativ sein.':openingError(o);$('opening-error').textContent=error;if(error)return;remember();state.openings.push(o);selected=o.id;refresh();};
$('object-form').onsubmit=e=>{
  e.preventDefault();const f=picked();if(!f)return;const name=$('object-name').value.trim(),w=Number($('object-width').value),d=Number($('object-depth').value),x=Number($('object-x').value),y=Number($('object-y').value);let error='';
  if(!name)error='Bitte einen Namen eingeben.';
  const wall=$('object-wall').value,corner=$('object-corner').value;
  const offset='wall' in f?canonicalOffset(wall,corner,d,w):0;
  if(!error && 'wall' in f) error=d<0?'Der Abstand darf nicht negativ sein.':openingError({...f,w,wall,offset},f.id);
  else if(!error && !('wall' in f) && (![w,d,x,y].every(Number.isFinite)||w<5||d<5||w>state.width||d>state.depth))error='Das Möbel muss vollständig in den Raum passen. Bitte Maße und Position prüfen.';
  $('object-error').textContent=error;if(error)return;remember();Object.assign(f,{name,w});if('wall' in f)Object.assign(f,{wall,corner,offset});else {f.d=d;positionFurniture(f,x,y);}refresh();$('inspector').close();
};
$('rotate').onclick=()=>{const f=picked();if(!f||'wall'in f)return;if(f.d>state.width||f.w>state.depth){toast('Gedreht passt dieses Möbel nicht in den Raum.');return;}remember();[f.w,f.d]=[f.d,f.w];f.rotation=((f.rotation||0)+90)%360;f.x=clamp(f.x,0,state.width-f.w);f.y=clamp(f.y,0,state.depth-f.d);refresh();};
function removeSelected(){if(!picked())return;remember();state.furniture=state.furniture.filter(f=>f.id!==selected);state.openings=state.openings.filter(o=>o.id!==selected);selected=null;refresh();}
$('delete').onclick=removeSelected;$('deselect').onclick=()=>select(null);
$('edit-selection').onclick=()=>openObjectEditor(selected);$('clear-selection').onclick=()=>select(null);
$('inspector').oncancel=()=>select(null);
$('undo').onclick=()=>{if(!history.length)return;state=JSON.parse(history.pop());selected=null;$('undo').disabled=!history.length;$('room-error').textContent='';refresh();};
$('snap').onchange=()=>{state.snap=$('snap').checked;save();};
let creatingVariant=false;
let deletedRoom=null;
function renderRooms(){
  const count=roomLibrary.rooms.length,total=roomLibrary.rooms.reduce((n,r)=>n+r.layouts.length,0);
  $('room-count').textContent=`${count} ${count===1?'Raum':'Räume'} · ${total} ${total===1?'Layout':'Layouts'}`;
  $('room-collection').replaceChildren();
  $('restore-room').hidden=!deletedRoom;
  $('empty-library').hidden=roomLibrary.rooms.length>0;
  $('copy-layout').disabled=roomLibrary.rooms.length===0;
  for(const room of roomLibrary.rooms){
    const section=document.createElement('section');section.className='saved-room';
    const header=document.createElement('div');header.className='saved-room-heading';const heading=document.createElement('h3');heading.textContent=room.name;
    const countLabel=document.createElement('span');countLabel.textContent=`${room.layouts.length} ${room.layouts.length===1?'Layout':'Layouts'}`;heading.append(countLabel);
    const remove=document.createElement('button');remove.type='button';remove.className='button danger room-delete';remove.textContent='Raum löschen';remove.setAttribute('aria-label',`${room.name} mit allen Layouts löschen`);remove.onclick=()=>deleteRoom(room.id);header.append(heading,remove);section.append(header);
    for(const layout of room.layouts){
      const button=document.createElement('button');button.className='saved-layout';button.type='button';
      const active=layout.id===roomLibrary.activeId;button.classList.toggle('current',active);button.setAttribute('aria-current',active?'true':'false');
      const title=document.createElement('strong');title.textContent=layout.name;
      const detail=document.createElement('small');detail.textContent=`${fmt(layout.state.width/100,2)} × ${fmt(layout.state.depth/100,2)} m · ${layout.state.furniture.length} Möbel · ${layout.state.openings.length} Öffnungen`;
      const content=document.createElement('span');content.append(title,detail);
      const status=document.createElement('span');status.className='layout-status';status.textContent=active?'Geöffnet':'Öffnen →';
      button.append(content,status);button.onclick=()=>openLayout(layout.id);section.append(button);
    }
    $('room-collection').append(section);
  }
}
function deleteRoom(id){
  const room=roomLibrary.rooms.find(r=>r.id===id);if(!room)return;
  if(!prepareSwitch()){$('library-error').textContent='Der aktuelle Plan konnte nicht gespeichert werden. Bitte zuerst herunterladen.';return;}
  const candidate=clone(roomLibrary);candidate.rooms=candidate.rooms.filter(r=>r.id!==id);
  const wasActive=room.layouts.some(l=>l.id===candidate.activeId);
  if(wasActive)candidate.activeId=candidate.rooms[0]?.layouts[0].id||null;
  if(!persistLibrary(candidate)){$('library-error').textContent='Der Raum konnte nicht gelöscht werden. Bitte erneut versuchen.';return;}
  deletedRoom={room:clone(room),index:roomLibrary.rooms.indexOf(room),activeId:roomLibrary.activeId};roomLibrary=candidate;
  if(wasActive){if(!candidate.rooms.length){draftRoom=makeDraft();roomLibrary.activeId=draftRoom.layouts[0].id;}state=clone(activeLayout().state);resetEditor();}
  $('library-error').textContent='';renderRooms();toast('Raum gelöscht. In „Meine Räume“ kannst du ihn wiederherstellen.');
}
function restoreRoom(){
  if(!deletedRoom||!prepareSwitch())return;
  const candidate=clone(roomLibrary),room=clone(deletedRoom.room),existing=candidate.rooms.find(r=>roomKey(r.name)===roomKey(room.name));
  if(existing){for(const layout of room.layouts){layout.name=uniqueLayoutName(existing,layout.name);existing.layouts.push(layout);}}else candidate.rooms.splice(Math.min(deletedRoom.index,candidate.rooms.length),0,room);
  const needsSwitch=!roomLibrary.rooms.length;if(needsSwitch)candidate.activeId=room.layouts.some(l=>l.id===deletedRoom.activeId)?deletedRoom.activeId:room.layouts[0].id;
  if(!persistLibrary(candidate)){$('library-error').textContent='Der Raum konnte nicht wiederhergestellt werden.';return;}
  roomLibrary=candidate;deletedRoom=null;if(needsSwitch){state=clone(activeLayout().state);resetEditor();}renderRooms();toast('Raum wiederhergestellt.');
}
$('restore-room').onclick=restoreRoom;
function prepareSwitch(){if(gesture)cancelGesture();return save();}
function resetEditor(){selected=null;gesture=null;history=[];zoom=1;ideaNumber=0;$('arrange-status').textContent='';$('undo').disabled=true;$('room-error').textContent='';$('opening-error').textContent='';setStep(0);refresh();}
function openLayout(id){
  const layout=roomLibrary.rooms.flatMap(r=>r.layouts).find(l=>l.id===id);if(!layout)return;
  if(!prepareSwitch()){$('library-error').textContent='Der aktuelle Plan konnte nicht gespeichert werden. Lade ihn vor dem Wechsel als Datei herunter.';return;}
  roomLibrary.activeId=id;state=clone(layout.state);resetEditor();$('rooms-dialog').close();toast('Layout geöffnet.');
}
function showRooms(){if(!prepareSwitch()){toast('Speichern nicht verfügbar. Lade deinen Plan als Datei herunter.');return;}$('library-error').textContent='';renderRooms();$('rooms-dialog').showModal();}
function showCreate(variant){
  if(!prepareSwitch()){toast('Speichern nicht verfügbar. Lade deinen Plan als Datei herunter.');return;}
  creatingVariant=variant;$('rooms-dialog').close();$('create-room-label').hidden=variant;$('create-room-name').required=!variant;$('create-room-name').value='';
  $('create-heading').textContent=variant?'Neues Layout für '+activeRoom().name:'Neuer Raum';
  $('create-layout-name').value=variant?'Layout '+(activeRoom().layouts.length+1):'Layout 1';
  $('create-description').textContent=variant?'Der aktuelle Stand wird als unabhängige Variante kopiert. Dein bisheriges Layout bleibt erhalten.':'Deine bisherigen Räume bleiben in der Bibliothek erhalten.';
  $('create-submit').textContent=variant?'Variante anlegen':'Raum anlegen';$('create-error').textContent='';$('create-dialog').showModal();
}
$('show-rooms').onclick=showRooms;$('close-rooms').onclick=()=>$('rooms-dialog').close();
$('new-room').onclick=()=>showCreate(false);$('library-new-room').onclick=()=>showCreate(false);$('copy-layout').onclick=()=>showCreate(true);$('close-create').onclick=()=>$('create-dialog').close();
$('create-form').onsubmit=e=>{
  e.preventDefault();const roomName=$('create-room-name').value.trim(),layoutName=$('create-layout-name').value.trim();
  if(!layoutName||(!creatingVariant&&!roomName)){$('create-error').textContent='Bitte einen Namen eingeben.';return;}
  if(!prepareSwitch()){$('create-error').textContent='Speichern nicht verfügbar. Bitte zuerst den aktuellen Plan herunterladen.';return;}
  const previous=clone(roomLibrary),previousState=clone(state);
  const room=creatingVariant?activeRoom():(roomLibrary.rooms.find(r=>roomKey(r.name)===roomKey(roomName))||{id:uid(),name:roomName,layouts:[]});
  const layout={id:uid(),name:uniqueLayoutName(room,layoutName),state:creatingVariant?clone(state):blankRoom(),updated:Date.now()};
  room.layouts.push(layout);if(!roomLibrary.rooms.includes(room))roomLibrary.rooms.push(room);roomLibrary.activeId=layout.id;state=clone(layout.state);
  if(!save()){roomLibrary=previous;state=previousState;$('create-error').textContent='Die Bibliothek konnte nicht gespeichert werden. Möglicherweise ist der Browserspeicher voll.';return;}
  $('create-dialog').close();resetEditor();toast(creatingVariant?'Neue Layoutvariante angelegt.':'Neuer Raum angelegt. Trage jetzt seine Maße ein.');
};
document.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>setStep(Number(b.dataset.step)));
document.querySelectorAll('[data-next]').forEach(b=>b.onclick=()=>setStep(Number(b.dataset.next)));
$('zoom-in').onclick=()=>{zoom=Math.min(3,zoom+.2);draw();};$('zoom-out').onclick=()=>{zoom=Math.max(.4,zoom-.2);draw();};$('fit').onclick=()=>{zoom=1;draw();};
$('draw').onclick=()=>{drawing=!drawing;select(null);$('draw').classList.toggle('active',drawing);$('draw-hint').hidden=!drawing;$('empty-hint').hidden=drawing||!!(state.furniture.length||state.openings.length);canvas.style.cursor=drawing?'crosshair':'default';draw();};
function downloadJSON(data,name){const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
$('export').onclick=()=>{const data={roomName:activeRoom().name,layoutName:activeLayout().name,...state};downloadJSON(data,'Raumplaner-Layout.json');toast('Aktuelles Layout als Datei gesichert.');};
function libraryBackup(){const library=clone(roomLibrary);const layout=library.rooms.flatMap(r=>r.layouts).find(l=>l.id===library.activeId);if(layout)layout.state=clone(state);else if(state.furniture.length||state.openings.length)library.rooms.push({...clone(draftRoom),layouts:[{...clone(activeLayout()),state:clone(state)}]});return {format:'raumplaner-backup',version:1,exportedAt:new Date().toISOString(),library};}
$('backup-library').onclick=()=>{downloadJSON(libraryBackup(),'Raumplaner-Alle-Raeume.json');$('data-status').textContent='Alle geöffneten Räume wurden in die Sicherungsdatei übernommen.';};
$('show-data').onclick=()=>{$('data-error').textContent='';$('data-status').textContent='';$('recovery-download').hidden=loadProblem!=='corrupt';$('data-dialog').showModal();};
$('close-data').onclick=()=>$('data-dialog').close();
$('storage-backup').onclick=()=>{$('recovery-download').hidden=loadProblem!=='corrupt';$('data-dialog').showModal();};
$('storage-reload').onclick=()=>window.location.reload();
$('recovery-download').onclick=()=>{if(persistedRaw!==null)downloadJSON({format:'raumplaner-recovery',raw:persistedRaw},'Raumplaner-Rohdaten.json');};
function importData(data){
  let incoming;
  if(data?.format==='raumplaner-backup'){
    if(data.version!==1||!validLibrary(data.library))throw new Error('Diese Bibliotheksdatei ist ungültig oder hat eine nicht unterstützte Version.');incoming=data.library.rooms;
  }else if(validState(data))incoming=[{name:validName(data.roomName)?data.roomName:'Importierter Raum',layouts:[{name:validName(data.layoutName)?data.layoutName:'Importiertes Layout',state:data}]}];
  else throw new Error('Bitte eine gültige Raumplaner-Sicherung oder eine exportierte Layout-Datei auswählen.');
  if(!incoming.length)throw new Error('Die Sicherung enthält keine Räume.');
  if(!loadProblem&&!prepareSwitch())throw new Error('Der aktuelle Stand konnte nicht gespeichert werden. Sichere ihn bitte zuerst und lade die Seite neu.');
  const previous=roomLibrary,candidate=loadProblem?{activeId:null,rooms:[]}:clone(roomLibrary);let firstId=null;
  for(const sourceRoom of incoming){
    let room=candidate.rooms.find(r=>roomKey(r.name)===roomKey(sourceRoom.name));if(!room){room={id:uid(),name:sourceRoom.name.trim(),layouts:[]};candidate.rooms.push(room);}
    for(const sourceLayout of sourceRoom.layouts){const s=cleanState(sourceLayout.state);for(const item of [...s.furniture,...s.openings])item.id=uid();const layout={id:uid(),name:uniqueLayoutName(room,sourceLayout.name.trim()),state:s,updated:Date.now()};room.layouts.push(layout);firstId||=layout.id;}
  }
  candidate.activeId=firstId;if(!validLibrary(candidate))throw new Error('Die Bibliothek würde zu groß werden. Bitte weniger Räume auf einmal importieren.');
  if(!persistLibrary(candidate,{recover:loadProblem==='corrupt'})){roomLibrary=previous;throw new Error('Die importierten Daten konnten nicht gespeichert werden. Die bisherige Bibliothek bleibt erhalten.');}
  roomLibrary=candidate;state=clone(activeLayout().state);resetEditor();$('data-status').textContent='Import abgeschlossen. Deine bisherigen Räume und Layouts bleiben erhalten.';toast('Sicherung wiederhergestellt.');return true;
}
$('choose-import').onclick=()=>$('import-file').click();
function openImport(){
  $('rooms-dialog').close();$('data-error').textContent='';$('data-status').textContent='';$('recovery-download').hidden=loadProblem!=='corrupt';if(!$('data-dialog').open)$('data-dialog').showModal();$('import-file').value='';$('import-file').click();
}
$('import-room').onclick=openImport;$('library-import').onclick=openImport;
$('import-file').onchange=async e=>{
  const file=e.target.files?.[0];if(!file)return;$('data-error').textContent='';$('data-status').textContent='Sicherung wird geprüft …';$('choose-import').disabled=true;
  try{if(file.size>2*1024*1024)throw new Error('Die Datei ist zu groß. Maximal 2 MB sind erlaubt.');const data=JSON.parse(await file.text());importData(data);}catch(error){$('data-status').textContent='';$('data-error').textContent=error instanceof SyntaxError?'Die Datei enthält kein gültiges JSON.':error.message;}finally{$('choose-import').disabled=false;e.target.value='';}
};
window.addEventListener?.('storage',e=>{if(e.key===LIBRARY_STORAGE&&e.newValue!==persistedRaw)storageNotice('Die Bibliothek wurde in einem anderen Tab geändert. Sichere deinen Stand vor dem Neuladen als Datei.');});
window.addEventListener?.('beforeunload',e=>{if(saveProblem){e.preventDefault();e.returnValue='';}});
function furnitureIcon(kind){
  const shapes={bed:'<rect x="15" y="3" width="32" height="34" rx="3"/><path d="M15 13h32M31 3v10"/>',desk:'<rect x="6" y="6" width="50" height="23" rx="2"/><path d="M11 29v8m40-8v8M40 6v23M40 17h16"/>',shelf:'<rect x="8" y="5" width="46" height="30" rx="1"/><path d="M8 15h46M8 25h46M22 5v30m17-30v30"/>',sofa:'<rect x="7" y="8" width="48" height="25" rx="5"/><path d="M13 8v20h36V8M31 8v20M7 18h6m36 0h6"/>',wardrobe:'<rect x="10" y="4" width="42" height="32" rx="2"/><path d="M31 4v32m-5-19v6m10-6v6"/>',table:'<rect x="9" y="8" width="44" height="25" rx="4"/><path d="M14 5v3m34-3v3M14 33v4m34-4v4"/>'};
  return `<svg viewBox="0 0 62 42" fill="none" stroke="#81906f" stroke-width="1.4" aria-hidden="true">${shapes[kind]}</svg>`;
}
for(const item of catalog){const b=document.createElement('button');b.className='furniture-card';b.innerHTML=`<span class="furniture-icon">${furnitureIcon(item.kind)}</span><strong>${item.name}</strong><small>${item.w} × ${item.d} cm</small>`;b.onclick=()=>{
  if(state.furniture.length>=100){toast('Pro Layout sind bis zu 100 Möbel möglich.');return;}
  if(item.w>state.width||item.d>state.depth){toast('Dieses Möbel ist größer als der Raum. Zeichne ein kleineres eigenes Möbel.');return;}
  remember();const f={...item,id:uid(),x:snap((state.width-item.w)/2),y:snap((state.depth-item.d)/2),rotation:0};f.x=clamp(f.x,0,state.width-f.w);f.y=clamp(f.y,0,state.depth-f.d);state.furniture.push(f);selected=f.id;refresh();toast(`${item.name} hinzugefügt. Antippen und „Bearbeiten“ wählen.`);
};$('library').append(b);}
function overlap(a,b){return a.x<b.x+b.w-.1&&a.x+a.w>b.x+.1&&a.y<b.y+b.d-.1&&a.y+a.d>b.y+.1;}
function doorCollision(f,o){
  // Test the circular quarter-sector, rather than its bounding square.
  const hinge={top:[o.offset,0,1,1],bottom:[o.offset,state.depth,1,-1],left:[0,o.offset,1,1],right:[state.width,o.offset,-1,1]}[o.wall];
  const [hx,hy,sx,sy]=hinge;const xs=[(f.x-hx)*sx,(f.x+f.w-hx)*sx].sort((a,b)=>a-b),ys=[(f.y-hy)*sy,(f.y+f.d-hy)*sy].sort((a,b)=>a-b);
  if(xs[1]<=0||ys[1]<=0)return false;const dx=Math.max(0,xs[0]),dy=Math.max(0,ys[0]);return dx*dx+dy*dy<o.w*o.w;
}
function windowClearance(o){return {top:{x:o.offset,y:0,w:o.w,d:30},bottom:{x:o.offset,y:state.depth-30,w:o.w,d:30},left:{x:0,y:o.offset,w:30,d:o.w},right:{x:state.width-30,y:o.offset,w:30,d:o.w}}[o.wall];}
function arrangementFits(f,placed){return f.x>=0&&f.y>=0&&f.x+f.w<=state.width&&f.y+f.d<=state.depth&&!placed.some(p=>overlap(f,p))&&!state.openings.some(o=>o.kind==='door'?doorCollision(f,o):overlap(f,windowClearance(o)));}
function arrangementSignature(furniture){return [...furniture].sort((a,b)=>a.id.localeCompare(b.id)).map(f=>`${f.id}:${f.x},${f.y},${f.w},${f.d}`).join('|');}
function findArrangement(variant){
  if(!state.furniture.length||state.furniture.length>30||state.furniture.reduce((sum,f)=>sum+f.w*f.d,0)>state.width*state.depth)return null;
  const previous=arrangementSignature(state.furniture);
  // Bounded search: large objects first, perimeter positions preferred, then interior.
  const ordered=[...state.furniture].sort((a,b)=>b.w*b.d-a.w*a.d);
  const spacing=Math.max(10,Math.ceil(Math.max(state.width,state.depth)/25/5)*5);
  for(let attempt=0;attempt<8;attempt++){
    let seed=(variant*2654435761+attempt*1013904223)>>>0;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const choices=ordered.map(f=>{
      const candidates=[];
      for(const turn of [0,1]){
        const w=turn?f.d:f.w,d=turn?f.w:f.d;if(w>state.width||d>state.depth)continue;
        const xs=new Set([0,state.width-w,Math.round((state.width-w)/10)*5]),ys=new Set([0,state.depth-d,Math.round((state.depth-d)/10)*5]);
        for(let x=spacing;x<state.width-w;x+=spacing)xs.add(x);
        for(let y=spacing;y<state.depth-d;y+=spacing)ys.add(y);
        // Include exact edges of existing objects to fit tightly packed rooms too.
        for(const other of state.furniture.slice(0,12)){for(const x of [other.x-w,other.x+other.w])if(x>=0&&x+w<=state.width)xs.add(x);for(const y of [other.y-d,other.y+other.d])if(y>=0&&y+d<=state.depth)ys.add(y);}
        for(const x of xs)for(const y of ys){
          const candidate={...f,x,y,w,d,rotation:((f.rotation||0)+turn*90)%360};
          if(!arrangementFits(candidate,[]))continue;
          const wallDistance=Math.min(x,y,state.width-x-w,state.depth-y-d);
          let score=wallDistance/Math.max(state.width,state.depth)*3+random()*1.5;
          if(f.kind==='desk')for(const o of state.openings.filter(o=>o.kind==='window')){const target=windowClearance(o);score-=Math.max(0,1-Math.hypot(x+w/2-target.x-target.w/2,y+d/2-target.y-target.d/2)/Math.max(state.width,state.depth))*.3;}
          candidates.push({f:candidate,score});
        }
      }
      return candidates.sort((a,b)=>a.score-b.score).map(c=>c.f);
    });
    if(choices.some(c=>!c.length))return null;
    let budget=16000;const placed=[];
    function search(index){
      if(index===ordered.length)return arrangementSignature(placed)!==previous;
      for(const candidate of choices[index]){
        if(--budget<0)return false;
        if(!arrangementFits(candidate,placed))continue;
        placed.push(candidate);if(search(index+1))return true;placed.pop();
      }
      return false;
    }
    if(search(0)){const byId=new Map(placed.map(f=>[f.id,f]));return state.furniture.map(f=>byId.get(f.id));}
  }
  return null;
}
function arrangeFurniture(){
  if(gesture)return;
  if(!state.furniture.length){toast('Füge zuerst Möbel hinzu, für die du eine Einrichtungsidee möchtest.');return;}
  if(state.furniture.length>30){toast('Automatische Ideen sind für bis zu 30 Möbel möglich. Du kannst weiterhin alle Möbel selbst anordnen.');return;}
  const proposed=findArrangement(ideaNumber+1);
  if(!proposed){$('arrange-status').textContent='Keine weitere passende Anordnung gefunden.';toast('Keine neue passende Anordnung gefunden. Dein Plan bleibt erhalten.');return;}
  remember();state.furniture=proposed;ideaNumber++;selected=null;drawing=false;$('draw').classList.remove('active');$('draw-hint').hidden=true;canvas.style.cursor='default';
  $('arrange-status').textContent=`Einrichtungsidee ${ideaNumber}`;
  refresh();toast('Neue Einrichtungsidee. Mit „Rückgängig“ kommst du zurück.');
}
$('auto-arrange').onclick=arrangeFurniture;
function warnings(){const msgs=[];for(let i=0;i<state.furniture.length;i++){const f=state.furniture[i];for(let j=i+1;j<state.furniture.length;j++)if(overlap(f,state.furniture[j]))msgs.push(`${f.name} und ${state.furniture[j].name} überschneiden sich.`);for(const o of state.openings){if(o.kind==='door'&&doorCollision(f,o))msgs.push(`${f.name} steht im Schwenkbereich einer Tür.`);else if(o.kind==='window'){const rect={top:{x:o.offset,y:0,w:o.w,d:5},bottom:{x:o.offset,y:state.depth-5,w:o.w,d:5},left:{x:0,y:o.offset,w:5,d:o.w},right:{x:state.width-5,y:o.offset,w:5,d:o.w}}[o.wall];if(overlap(f,rect))msgs.push(`${f.name} steht direkt vor einem Fenster.`);}}}const unique=[...new Set(msgs)];$('warnings').textContent=unique.slice(0,4).join(' ')+(unique.length>4?` + ${unique.length-4} weitere Hinweise.`:'');}
function draw(){
  const box=canvas.getBoundingClientRect(),W=box.width,H=box.height;if(!W||!H)return;const dpr=window.devicePixelRatio||1;if(canvas.width!==Math.round(W*dpr)||canvas.height!==Math.round(H*dpr)){canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
  const padding=W<450?55:80;const scale=Math.min((W-padding*2)/state.width,(H-150)/state.depth)*zoom;const ox=(W-state.width*scale)/2,oy=(H-state.depth*scale)/2-10;view={scale,ox,oy,W,H};$('zoom-value').textContent=Math.round(zoom*100)+' %';
  ctx.fillStyle='#f0f1e9';ctx.fillRect(0,0,W,H);
  // World coordinates are centimetres. A single uniform scale preserves all proportions.
  ctx.save();ctx.translate(ox,oy);ctx.scale(scale,scale);
  ctx.shadowColor='#3c49321c';ctx.shadowBlur=22/scale;ctx.shadowOffsetY=5/scale;ctx.fillStyle='#fafbf5';ctx.fillRect(0,0,state.width,state.depth);ctx.shadowColor='transparent';
  const gridStep=scale*10<4?50:10;
  ctx.lineWidth=.65/scale;
  for(let x=0;x<=state.width;x+=gridStep){ctx.strokeStyle=x%100===0?'#d9dfcd':'#e9ecdf';ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,state.depth);ctx.stroke();}
  for(let y=0;y<=state.depth;y+=gridStep){ctx.strokeStyle=y%100===0?'#d9dfcd':'#e9ecdf';ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(state.width,y);ctx.stroke();}
  // Room dimensions describe the usable interior. Draw wall thickness outside it.
  ctx.strokeStyle='#5b6851';ctx.lineWidth=6/scale;ctx.strokeRect(-3/scale,-3/scale,state.width+6/scale,state.depth+6/scale);
  for(const o of state.openings)drawOpening(o,scale);
  for(const f of state.furniture)drawFurniture(f,scale);
  if(gesture?.type==='draw'){const r=drawRect(gesture.start,gesture.end);ctx.fillStyle='#9db38244';ctx.strokeStyle='#6d8654';ctx.lineWidth=1.5/scale;ctx.setLineDash([5/scale,4/scale]);ctx.fillRect(r.x,r.y,r.w,r.d);ctx.strokeRect(r.x,r.y,r.w,r.d);ctx.setLineDash([]);}
  ctx.restore();
  ctx.font='11px "Segoe UI",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.strokeStyle='#a8af9a';ctx.fillStyle='#78836b';ctx.lineWidth=1;
  const x2=ox+state.width*scale,y2=oy+state.depth*scale;
  line(ox,oy-27,x2,oy-27);line(ox,oy-32,ox,oy-22);line(x2,oy-32,x2,oy-22);ctx.fillStyle='#f0f1e9';ctx.fillRect((ox+x2)/2-34,oy-36,68,18);ctx.fillStyle='#718064';ctx.fillText(fmt(state.width/100,2)+' m',(ox+x2)/2,oy-27);
  line(ox-28,oy,ox-28,y2);line(ox-33,oy,ox-23,oy);line(ox-33,y2,ox-23,y2);ctx.save();ctx.translate(ox-28,(oy+y2)/2);ctx.rotate(-Math.PI/2);ctx.fillStyle='#f0f1e9';ctx.fillRect(-34,-9,68,18);ctx.fillStyle='#718064';ctx.fillText(fmt(state.depth/100,2)+' m',0,0);ctx.restore();
  const bar=100*scale;ctx.strokeStyle='#8d987c';const bx=ox,by=y2+27;line(bx,by,bx+bar,by);line(bx,by-3,bx,by+3);line(bx+bar,by-3,bx+bar,by+3);ctx.font='9px "Segoe UI",sans-serif';ctx.textAlign='left';ctx.fillStyle='#8d967f';ctx.fillText('1 m',bx+bar+8,by);
  if(!gesture)warnings();
}
function line(x1,y1,x2,y2){ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();}
function drawOpening(o,s){
  ctx.save();const horizontal=['top','bottom'].includes(o.wall);const x=horizontal?o.offset:(o.wall==='left'?0:state.width),y=horizontal?(o.wall==='top'?0:state.depth):o.offset;
  ctx.translate(x,y);if(!horizontal)ctx.rotate(Math.PI/2);ctx.strokeStyle='#fafbf5';ctx.lineWidth=14/s;line(0,0,o.w,0);
  if(o.kind==='window'){ctx.fillStyle='#e7f1ef';ctx.fillRect(0,-3/s,o.w,6/s);ctx.strokeStyle='#80aab2';ctx.lineWidth=1.5/s;ctx.strokeRect(0,-3/s,o.w,6/s);line(0,0,o.w,0);}
  else {const sign=(o.wall==='bottom'||o.wall==='left')?-1:1;ctx.fillStyle='#c5a47c18';ctx.strokeStyle='#b99b75';ctx.lineWidth=1/s;ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,o.w,0,sign*Math.PI/2,sign<0);ctx.closePath();ctx.fill();ctx.setLineDash([4/s,3/s]);ctx.beginPath();ctx.arc(0,0,o.w,0,sign*Math.PI/2,sign<0);ctx.stroke();ctx.setLineDash([]);ctx.lineWidth=2/s;line(0,0,0,sign*o.w);}
  if(selected===o.id){ctx.strokeStyle='#3b624c';ctx.lineWidth=2/s;ctx.strokeRect(-4/s,-8/s,o.w+8/s,16/s);}ctx.restore();
}
function drawFurniture(f,s){
  const active=f.id===selected;ctx.save();ctx.beginPath();ctx.rect(0,0,state.width,state.depth);ctx.clip();ctx.translate(f.x,f.y);ctx.fillStyle=f.color||'#e5d6c3';ctx.strokeStyle=active?'#375c49':'#a3ad96';ctx.lineWidth=(active?2:1)/s;ctx.fillRect(0,0,f.w,f.d);ctx.strokeRect(0,0,f.w,f.d);
  ctx.save();ctx.beginPath();ctx.rect(0,0,f.w,f.d);ctx.clip();ctx.strokeStyle='#9da98c';ctx.lineWidth=1/s;
  const rotated=(f.rotation||0)%180!==0;const w=rotated?f.d:f.w,d=rotated?f.w:f.d;if(rotated){ctx.translate(f.w,0);ctx.rotate(Math.PI/2);}
  if(f.kind==='bed'){ctx.fillStyle='#f4f5e9';ctx.fillRect(7,9,w-14,30);ctx.strokeRect(7,9,w-14,30);if(w>100)line(w/2,9,w/2,39);line(0,49,w,49);}
  if(f.kind==='desk'){line(w*.75,0,w*.75,d);line(w*.75,d/2,w,d/2);}
  if(f.kind==='shelf'){for(let i=1;i<4;i++)line(w*i/4,0,w*i/4,d);}
  if(f.kind==='wardrobe'){line(w/2,0,w/2,d);line(0,0,w/2,d);line(w/2,d,w,0);}
  if(f.kind==='sofa'){ctx.strokeRect(12,12,w-24,d-24);line(w/2,12,w/2,d-12);}
  ctx.restore();
  const px=f.w*s,py=f.d*s;if(px>48&&py>30){ctx.save();ctx.beginPath();ctx.rect(3/s,3/s,f.w-6/s,f.d-6/s);ctx.clip();ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#536049';ctx.font=`${Math.min(12,px/8)/s}px "Segoe UI",sans-serif`;ctx.fillText(f.name,f.w/2,f.d/2-5/s);if(py>43){ctx.fillStyle='#7d886f';ctx.font=`${9/s}px "Segoe UI",sans-serif`;ctx.fillText(`${fmt(f.w)} × ${fmt(f.d)} cm`,f.w/2,f.d/2+10/s);}ctx.restore();}
  if(active){for(const [x,y] of [[0,0],[f.w,0],[0,f.d],[f.w,f.d]]){ctx.fillStyle='#fff';ctx.strokeStyle='#375c49';ctx.lineWidth=1.5/s;ctx.fillRect(x-3/s,y-3/s,6/s,6/s);ctx.strokeRect(x-3/s,y-3/s,6/s,6/s);}}
  ctx.restore();
}
function point(e){const r=canvas.getBoundingClientRect();return{x:(e.clientX-r.left-view.ox)/view.scale,y:(e.clientY-r.top-view.oy)/view.scale};}
function positionFurniture(f,x,y,grid=false){f.x=clamp(grid?snap(x):x,0,state.width-f.w);f.y=clamp(grid?snap(y):y,0,state.depth-f.d);}
function drawRect(a,b){return{x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(b.x-a.x),d:Math.abs(b.y-a.y)};}
function hitObject(p,pointerType='mouse'){
  const touch=pointerType==='touch'||pointerType==='pen',reach=(touch?22:12)/view.scale;
  const opening=state.openings.find(o=>{const h=['top','bottom'].includes(o.wall),along=h?p.x:p.y,across=h?Math.abs(p.y-(o.wall==='top'?0:state.depth)):Math.abs(p.x-(o.wall==='left'?0:state.width));return along>=o.offset&&along<=o.offset+o.w&&across<reach;});
  const exact=[...state.furniture].reverse().find(f=>p.x>=f.x&&p.x<=f.x+f.w&&p.y>=f.y&&p.y<=f.y+f.d);
  if(opening||exact)return opening||exact;
  if(!touch||p.x<0||p.y<0||p.x>state.width||p.y>state.depth)return undefined;
  return state.furniture.map(f=>({f,distance:Math.hypot(p.x-clamp(p.x,f.x,f.x+f.w),p.y-clamp(p.y,f.y,f.y+f.d))*view.scale})).filter(v=>v.distance<=20).sort((a,b)=>a.distance-b.distance)[0]?.f;
}
const eventTime=e=>Number.isFinite(e.timeStamp)?e.timeStamp:Date.now();
function finishTouchTap(g,e){
  if(!['touch','pen'].includes(g.pointerType))return;
  const now=eventTime(e);if(g.dragged||g.moved||now-g.startedAt>500){lastTouchTap=null;return;}
  if(lastTouchTap&&lastTouchTap.id===g.id&&now-lastTouchTap.at>=0&&now-lastTouchTap.at<450&&Math.hypot(g.startX-lastTouchTap.x,g.startY-lastTouchTap.y)<28){lastTouchTap=null;openObjectEditor(g.id);}
  else lastTouchTap={id:g.id,at:now,x:g.startX,y:g.startY};
}
canvas.ondblclick=e=>{e.preventDefault?.();openObjectEditor(hitObject(point(e))?.id);};
canvas.onkeydown=e=>{
  if(gesture||drawing)return;const objects=[...state.furniture,...state.openings];
  if(['PageDown','PageUp'].includes(e.key)&&objects.length){e.preventDefault();const current=objects.findIndex(o=>o.id===selected),direction=e.key==='PageDown'?1:-1;select(objects[current<0?(direction===1?0:objects.length-1):(current+direction+objects.length)%objects.length].id);return;}
  if(e.key==='Enter'){e.preventDefault();openObjectEditor(selected||objects[0]?.id);return;}
  const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]},direction=directions[e.key],f=picked();
  if(direction&&f&&!('wall'in f)){e.preventDefault();const distance=e.shiftKey?10:state.snap?5:1,next={...f};positionFurniture(next,f.x+direction[0]*distance,f.y+direction[1]*distance);if(next.x!==f.x||next.y!==f.y){remember();Object.assign(f,{x:next.x,y:next.y});refresh();}}
};
canvas.onpointerdown=e=>{
  if(e.button!==0||gesture)return;e.preventDefault?.();const p=point(e);canvas.focus({preventScroll:true});
  if(drawing){if(state.furniture.length>=100){toast('Pro Layout sind bis zu 100 Möbel möglich.');return;}if(p.x<0||p.y<0||p.x>state.width||p.y>state.depth)return;const start={x:clamp(snap(p.x),0,state.width),y:clamp(snap(p.y),0,state.depth)};gesture={type:'draw',pointerId:e.pointerId,start,end:start};canvas.setPointerCapture(e.pointerId);return;}
  const hit=hitObject(p,e.pointerType);
  if(hit){select(hit.id);gesture={type:'wall'in hit?'tap':'move',pointerId:e.pointerId,pointerType:e.pointerType||'mouse',id:hit.id,dx:p.x-(hit.x||0),dy:p.y-(hit.y||0),startX:e.clientX,startY:e.clientY,startedAt:eventTime(e),before:JSON.stringify(state),moved:false,dragged:false};canvas.setPointerCapture(e.pointerId);canvas.style.cursor='wall'in hit?'default':'grabbing';return;}
  lastTouchTap=null;select(null);
};
canvas.onpointermove=e=>{if(!gesture||(e.pointerId!==undefined&&gesture.pointerId!==e.pointerId))return;const p=point(e);if(gesture.type==='draw'){gesture.end={x:clamp(snap(p.x),0,state.width),y:clamp(snap(p.y),0,state.depth)};scheduleDraw();return;}const threshold=['touch','pen'].includes(gesture.pointerType)?8:3;if(!gesture.dragged&&Math.hypot(e.clientX-gesture.startX,e.clientY-gesture.startY)<threshold)return;gesture.dragged=true;lastTouchTap=null;if(gesture.type==='tap')return;const f=picked();if(!f)return;const oldX=f.x,oldY=f.y;positionFurniture(f,p.x-gesture.dx,p.y-gesture.dy,true);if(f.x!==oldX||f.y!==oldY)gesture.moved=true;scheduleDraw();};
canvas.onpointerup=e=>{if(!gesture||(e.pointerId!==undefined&&gesture.pointerId!==e.pointerId))return;if(Number.isFinite(e.clientX)&&Number.isFinite(e.clientY))canvas.onpointermove(e);const g=gesture;gesture=null;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);if(g.type==='draw'){const r=drawRect(g.start,g.end);if(r.w>=5&&r.d>=5){remember();const f={...r,id:uid(),kind:'custom',name:'Eigenes Möbel',color:'#e6d7c3',rotation:0};state.furniture.push(f);selected=f.id;drawing=false;$('draw').classList.remove('active');$('draw-hint').hidden=true;toast('Eigenes Möbel angelegt. Antippen und „Bearbeiten“ wählen.');}else toast('Ziehe ein Rechteck mit mindestens 5 × 5 cm auf.');}else if(g.moved){history.push(g.before);if(history.length>40)history.shift();$('undo').disabled=false;}canvas.style.cursor=drawing?'crosshair':'default';refresh();flushDraw();if(g.type!=='draw')finishTouchTap(g,e);};
function cancelGesture(){if(gesture?.type==='move')state=JSON.parse(gesture.before);gesture=null;lastTouchTap=null;drawing=false;$('draw').classList.remove('active');$('draw-hint').hidden=true;canvas.style.cursor='default';refresh();}
canvas.onpointercancel=e=>{if(!gesture||e.pointerId===gesture.pointerId)cancelGesture();};
canvas.onlostpointercapture=e=>{if(gesture&&e.pointerId===gesture.pointerId)cancelGesture();};
document.addEventListener('keydown',e=>{if(['viewer3d','inspector','rooms-dialog','create-dialog','data-dialog','appearance-dialog'].some(id=>$(id)?.open))return;if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;if(e.key==='Escape'){cancelGesture();select(null);}if((e.key==='Delete'||e.key==='Backspace')&&selected){e.preventDefault();removeSelected();}if((e.ctrlKey||e.metaKey)&&e.key==='z'){e.preventDefault();$('undo').click();}});
new ResizeObserver(()=>{if(gesture)cancelGesture();draw();}).observe($('canvas-wrap'));
function updateVisualHeight(){document.documentElement?.style?.setProperty('--visual-height',`${window.visualViewport?.height||window.innerHeight||800}px`);}
window.visualViewport?.addEventListener('resize',updateVisualHeight);window.addEventListener?.('resize',updateVisualHeight);updateVisualHeight();
$('view-3d').onclick=()=>toast('Der 3D-Modus wurde noch nicht geladen. Bitte lade die Seite neu und versuche es erneut.');
window.roomPlanner={
  getState:()=>clone(state),
  getName:()=>`${activeRoom().name} · ${activeLayout().name}`,
  setAppearance(appearance){remember();state.appearance=clone(appearance);refresh();}
};
refresh();
