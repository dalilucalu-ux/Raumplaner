import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { appearanceFor,buildRoomScene,findSpawn,moveWalker } from './scene3d.mjs';

const $=id=>document.getElementById(id),viewer=$('viewer3d'),setup=$('appearance-dialog'),stage=$('three-stage');
const coarsePointer=window.matchMedia?.('(pointer: coarse)')?.matches===true;
let renderer=null,controls=null,world=null,camera=null,snapshot=null,frame=0,mode='overview',yaw=0,pitch=0,lastTime=0,drag=null,keys=new Set(),resize=null;
let canvasEvents=null;
let lastRender=0;
const setText=(id,text)=>$(id).textContent=text;
function configure(){const a=appearanceFor(window.roomPlanner.getState());$('wall-color').value=a.wallColor;$('room-height').value=a.height;document.querySelectorAll('[name="floor-material"]').forEach(r=>r.checked=r.value===a.floor);setup.showModal();}
$('view-3d').onclick=configure;$('close-appearance').onclick=()=>setup.close();
document.querySelectorAll('[data-wall-color]').forEach(b=>b.onclick=()=>{$('wall-color').value=b.dataset.wallColor;});
$('appearance-form').onsubmit=e=>{e.preventDefault();const appearance={wallColor:$('wall-color').value,floor:document.querySelector('[name="floor-material"]:checked').value,height:Number($('room-height').value)};window.roomPlanner.setAppearance(appearance);setup.close();openViewer();};
function floorMaterial(appearance,w,d){
  const c=document.createElement('canvas');c.width=c.height=1024;const g=c.getContext('2d');
  let seed=33;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const floor=appearance.floor;
  if(floor==='oak'||floor==='walnut'){
    const base=floor==='oak'?[181,145,99]:[101,73,53];
    for(let row=0;row<8;row++){const y=row*128,shift=row%2?180:0;for(let x=-shift;x<1024;x+=512){const shade=(random()-.5)*24;g.fillStyle=`rgb(${base.map(v=>v+shade).join(',')})`;g.fillRect(x,y,510,126);g.strokeStyle='rgba(53,34,14,.12)';g.strokeRect(x,y,512,128);for(let i=0;i<38;i++){g.strokeStyle=`rgba(60,30,10,${random()*.09})`;g.beginPath();const gy=y+random()*126;g.moveTo(x,gy);g.bezierCurveTo(x+150,gy-5,x+300,gy+5,x+512,gy);g.stroke();}}}
  }else if(floor==='tile'){
    g.fillStyle='#b6b8af';g.fillRect(0,0,1024,1024);for(let y=0;y<4;y++)for(let x=0;x<4;x++){const v=213+Math.floor(random()*10);g.fillStyle=`rgb(${v},${v},${v-7})`;g.fillRect(x*256+3,y*256+3,250,250);}
  }else {g.fillStyle='#aeb0a8';g.fillRect(0,0,1024,1024);for(let i=0;i<40000;i++){const v=Math.floor(random()*70)+110;g.fillStyle=`rgba(${v},${v},${v},.10)`;g.fillRect(random()*1024,random()*1024,2,2);}}
  const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(w/2,d/2);texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return new THREE.MeshStandardMaterial({map:texture,roughness:floor==='tile'?.55:.85});
}
function disposeWorld(){if(!world)return;const geometries=new Set(),materials=new Set(),textures=new Set();world.scene.traverse(o=>{if(o.isLight)o.dispose?.();if(o.geometry)geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){materials.add(m);for(const v of Object.values(m))if(v?.isTexture)textures.add(v);}});geometries.forEach(g=>g.dispose());textures.forEach(t=>t.dispose());materials.forEach(m=>m.dispose());world=null;}
function openViewer(){
  cancelAnimationFrame(frame);keys.clear();drag=null;
  if(!viewer.open)viewer.showModal();$('three-error').hidden=true;setText('three-room-name',window.roomPlanner.getName());snapshot=window.roomPlanner.getState();
  try{
    if(!renderer){renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,coarsePointer?1.5:2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;stage.append(renderer.domElement);renderer.domElement.tabIndex=0;renderer.domElement.setAttribute('aria-label','3D-Raum. Mit der Maus drehen. Im Gehmodus mit WASD bewegen.');bindCanvas();}
    controls?.dispose();disposeWorld();const a=appearanceFor(snapshot);world=buildRoomScene(snapshot,{floorMaterial:floorMaterial(a,snapshot.width/100,snapshot.depth/100),shadowSize:coarsePointer?1024:2048});
    const ceiling=new THREE.Mesh(new THREE.PlaneGeometry(world.width,world.depth),new THREE.MeshStandardMaterial({color:a.wallColor,side:THREE.DoubleSide}));ceiling.rotation.x=Math.PI/2;ceiling.position.set(world.width/2,world.height,world.depth/2);ceiling.name='ceiling';world.scene.add(ceiling);world.ceiling=ceiling;
    camera=new THREE.PerspectiveCamera(58,1,.025,250);camera.rotation.order='YXZ';controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.minDistance=.6;controls.maxDistance=Math.max(world.width,world.depth)*4+4;controls.maxPolarAngle=Math.PI*.48;controls.target.set(world.width/2,.65,world.depth/2);setMode('overview');resizeView();
    resize?.disconnect();resize=new ResizeObserver(resizeView);resize.observe(stage);lastTime=performance.now();cancelAnimationFrame(frame);frame=requestAnimationFrame(animate);
  }catch(error){cancelAnimationFrame(frame);controls?.dispose();controls=null;disposeWorld();console.error(error);setText('three-error-message','Die 3D-Ansicht konnte nicht gestartet werden. Prüfe, ob WebGL 2 und Hardwarebeschleunigung in deinem Browser verfügbar sind. Dein 2D-Plan bleibt erhalten.');$('three-error').hidden=false;}
}
function resizeView(){if(!renderer||!camera)return;const r=stage.getBoundingClientRect();if(!r.width||!r.height)return;renderer.setSize(r.width,r.height,false);camera.aspect=r.width/r.height;camera.updateProjectionMatrix();}
function setMode(next){
  if(!world||!camera||!controls)return;keys.clear();drag=null;document.exitPointerLock?.();mode=next;controls.enabled=next==='overview';world.ceiling.visible=next==='walk';
  if(next==='overview'){const size=Math.max(world.width,world.depth);camera.position.set(world.width/2+size*.95,size*.95+1,world.depth/2+size*.95);controls.target.set(world.width/2,.55,world.depth/2);controls.update();setText('three-help',coarsePointer?'Ein Finger: drehen · Zwei Finger: zoomen und verschieben':'Ziehen: drehen · Mausrad: zoomen · Rechte Maustaste: verschieben');}
  else{const spawn=findSpawn(snapshot);if(!spawn){setMode('overview');setText('three-help','Zum Begehen fehlt ein freier Startplatz. Verschiebe zuerst einige Möbel.');return;}camera.position.set(spawn.x,Math.min(1.65,world.height-.2),spawn.z);yaw=Math.PI;pitch=0;camera.rotation.set(pitch,yaw,0,'YXZ');setText('three-help',coarsePointer?'Pfeiltasten gedrückt halten: gehen · Finger ziehen: umsehen':'WASD / Pfeiltasten: gehen · Ziehen: umsehen · Esc: Maus freigeben');}
  $('mode-overview').setAttribute('aria-pressed',String(mode==='overview'));$('mode-walk').setAttribute('aria-pressed',String(mode==='walk'));$('walk-pad').hidden=mode!=='walk';$('walk-look').hidden=mode!=='walk'||coarsePointer||!renderer?.domElement.requestPointerLock;
}
function animate(now){
  if(!viewer.open||!world||!renderer||!controls)return;if(document.hidden||(coarsePointer&&now-lastRender<32)){frame=requestAnimationFrame(animate);return;}lastRender=now;const dt=Math.min((now-lastTime)/1000,.04);lastTime=now;
  if(mode==='overview'){controls.update();for(const wall of world.walls){const side=wall.name.slice(5);wall.visible=side==='top'?camera.position.z>=world.depth/2:side==='bottom'?camera.position.z<world.depth/2:side==='left'?camera.position.x>=world.width/2:camera.position.x<world.width/2;}}
  else{
    world.walls.forEach(w=>w.visible=true);let forward=Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown')),right=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));const len=Math.hypot(forward,right)||1;forward/=len;right/=len;const speed=(keys.has('ShiftLeft')?2.3:1.4)*dt;
    const p=moveWalker(snapshot,{x:camera.position.x,z:camera.position.z},(-Math.sin(yaw)*forward+Math.cos(yaw)*right)*speed,(-Math.cos(yaw)*forward-Math.sin(yaw)*right)*speed);camera.position.x=p.x;camera.position.z=p.z;camera.rotation.set(pitch,yaw,0,'YXZ');
  }
  renderer.render(world.scene,camera);frame=requestAnimationFrame(animate);
}
function look(dx,dy){yaw-=dx*.004;pitch=THREE.MathUtils.clamp(pitch-dy*.004,-1.2,1.2);}
function bindCanvas(){const c=renderer.domElement;canvasEvents?.abort();canvasEvents=new AbortController();const signal=canvasEvents.signal;
  c.addEventListener('pointerdown',e=>{if(mode!=='walk'||drag)return;c.focus({preventScroll:true});drag={x:e.clientX,y:e.clientY,pointerId:e.pointerId};c.setPointerCapture(e.pointerId);});
  c.addEventListener('pointermove',e=>{if(mode==='walk'&&drag&&e.pointerId===drag.pointerId&&document.pointerLockElement!==c){look(e.clientX-drag.x,e.clientY-drag.y);drag={x:e.clientX,y:e.clientY,pointerId:e.pointerId};}});
  const releaseLook=e=>{if(drag?.pointerId===e.pointerId)drag=null;};c.addEventListener('pointerup',releaseLook);c.addEventListener('pointercancel',releaseLook);c.addEventListener('lostpointercapture',releaseLook);
  c.addEventListener('webglcontextlost',e=>{e.preventDefault();cancelAnimationFrame(frame);keys.clear();drag=null;controls?.dispose();controls=null;disposeWorld();setText('three-error-message','Die Grafikverbindung wurde unterbrochen. Schließe die 3D-Ansicht und öffne sie erneut.');$('three-error').hidden=false;renderer?.dispose();renderer=null;stage.replaceChildren();});
  document.addEventListener('mousemove',e=>{if(viewer.open&&mode==='walk'&&document.pointerLockElement===c)look(e.movementX,e.movementY);},{signal});
}
document.addEventListener('keydown',e=>{if(!viewer.open||mode!=='walk'||['INPUT','SELECT'].includes(e.target.tagName))return;if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft'].includes(e.code)){e.preventDefault();keys.add(e.code);}});
document.addEventListener('keyup',e=>keys.delete(e.code));window.addEventListener('blur',()=>{keys.clear();drag=null;});
document.addEventListener('visibilitychange',()=>{if(document.hidden){keys.clear();drag=null;}});
document.querySelectorAll('[data-move]').forEach(b=>{b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(b.dataset.move);};const stop=()=>keys.delete(b.dataset.move);b.onpointerup=stop;b.onpointercancel=stop;b.onlostpointercapture=stop;});
document.querySelectorAll('[data-turn]').forEach(b=>b.onclick=()=>{yaw+=Number(b.dataset.turn);});
$('walk-look').onclick=async()=>{if(mode!=='walk'||!renderer)return;try{if(!renderer.domElement.requestPointerLock)throw Error('unavailable');await renderer.domElement.requestPointerLock();}catch{setText('three-help','Maussteuerung nicht verfügbar. Halte die Maustaste zum Umsehen gedrückt.');}};
$('mode-overview').onclick=()=>setMode('overview');$('mode-walk').onclick=()=>setMode('walk');$('three-reset').onclick=()=>setMode(mode);
function cleanup(){cancelAnimationFrame(frame);keys.clear();drag=null;document.exitPointerLock?.();resize?.disconnect();controls?.dispose();controls=null;disposeWorld();}
$('close-3d').onclick=()=>viewer.close();viewer.addEventListener('close',cleanup);
viewer.addEventListener('cancel',e=>{if(document.pointerLockElement){e.preventDefault();document.exitPointerLock();}});
$('three-materials').onclick=()=>{viewer.close();configure();};$('three-retry').onclick=openViewer;
