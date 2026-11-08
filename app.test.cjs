const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
const source=fs.readFileSync('app.js','utf8');
function boot(storage=new Map()){
  const nodes=new Map();
  const documentEvents=new Map();
  let frameId=0;const frames=new Map();
  class Element {
    constructor(){this.value='';this.children=[];this.style={};this.dataset={};this.firstChild={textContent:''};this.classList={add(){},remove(){},toggle(){}};}
    append(...children){this.children.push(...children);}
    click(){this.clicked=(this.clicked||0)+1;this.onclick?.();} remove(){this.removed=true;}
    replaceChildren(...children){this.children=children;}
    setAttribute(){} focus(options){this.focusOptions=options;} close(){this.open=false;} showModal(){this.open=true;}
    setPointerCapture(){} hasPointerCapture(){return true;} releasePointerCapture(){}
    addEventListener(name,handler){(this.events||=new Map()).set(name,handler);}
    getBoundingClientRect(){return this.rect||{width:1000,height:700,left:0,top:0};}
    getContext(){return new Proxy({},{get:()=>()=>{}});}
  }
  for(const match of html.matchAll(/id="([^"]+)"/g)){assert(!nodes.has(match[1]),'Duplicate ID '+match[1]);nodes.set(match[1],new Element());}
  const sandbox={AbortController,document:{getElementById(id){assert(nodes.has(id),'Missing HTML element '+id);return nodes.get(id);},querySelectorAll(){return[];},querySelector(){return{value:'oak'};},createElement(){return new Element();},createTextNode(text){return {textContent:text};},addEventListener(name,handler){documentEvents.set(name,handler);}},window:{devicePixelRatio:1,addEventListener(){}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},ResizeObserver:class{observe(){}},requestAnimationFrame(fn){frames.set(++frameId,fn);return frameId;},cancelAnimationFrame(id){frames.delete(id);},setTimeout(){return 0;},clearTimeout(){},console:{...console,error(){}}};
  const context=vm.createContext(sandbox);vm.runInContext(source,context);
  return {run:code=>vm.runInContext(code,context),loadViewer(){vm.runInContext(fs.readFileSync('viewer3d.bundle.js','utf8'),context);},nodes,storage,frames,documentEvents,flushFrame(){const work=[...frames.values()];frames.clear();work.forEach(fn=>fn());},set(values){for(const[id,v]of Object.entries(values))nodes.get(id).value=String(v);},submit(id){nodes.get(id).onsubmit({preventDefault(){}});}};
}
test('old single-room plan is migrated without changing positions',()=>{
  const old={width:600,depth:350,furniture:[],openings:[{id:'old',kind:'window',name:'Fenster',wall:'top',offset:70,w:110}],snap:true};
  const app=boot(new Map([['raumplaner-v1',JSON.stringify(old)]]));
  assert.equal(app.run('state.width'),600);assert.equal(app.run('state.openings[0].offset'),70);assert.equal(app.run('referenceDistance(state.openings[0])'),70);
  assert.equal(app.run('roomLibrary.rooms.length'),1);assert(app.storage.has('raumplaner-library-v1'));
});
test('both corners work on every wall; inspector displays chosen distance',()=>{
  for(const wall of ['top','bottom','left','right'])for(const corner of ['start','end']){
    const app=boot();app.set({'opening-type':'window','opening-wall':wall,'opening-corner':corner,'opening-width':100,'opening-offset':35});app.submit('opening-form');
    assert.equal(app.run('state.openings.length'),1);
    const length=['top','bottom'].includes(wall)?500:400;
    assert.equal(app.run('state.openings[0].offset'),corner==='end'?length-135:35);
    assert.equal(app.nodes.get('object-depth').value,35);
    assert.equal(app.nodes.get('object-corner').value,corner);
  }
});
test('editing corner and width recalculates physical position; invalid distance rejected',()=>{
  const app=boot();app.set({'opening-type':'door','opening-wall':'right','opening-corner':'end','opening-width':90,'opening-offset':20});app.submit('opening-form');
  app.set({'object-corner':'start','object-width':100,'object-depth':45});app.submit('object-form');assert.equal(app.run('state.openings[0].offset'),45);
  app.set({'object-corner':'end','object-depth':350});app.submit('object-form');assert.equal(app.run('state.openings[0].offset'),45);assert(app.nodes.get('object-error').textContent);
});
test('room resizing retains distance from selected end corner',()=>{
  const app=boot();app.set({'opening-type':'window','opening-wall':'top','opening-corner':'end','opening-width':100,'opening-offset':25});app.submit('opening-form');
  app.set({'room-width':6,'room-depth':4});app.submit('room-form');assert.equal(app.run('state.openings[0].offset'),475);assert.equal(app.run('referenceDistance(state.openings[0])'),25);
});
test('new rooms, independent variants, switching and reload retain all layouts',()=>{
  const app=boot();app.run('state.width=700;save();');const original=app.run('roomLibrary.activeId');
  app.run('showCreate(true)');app.set({'create-layout-name':'Variante B'});app.submit('create-form');const variant=app.run('roomLibrary.activeId');
  assert.notEqual(variant,original);assert.equal(app.run('state.width'),700);
  app.run('state.width=800;save();');app.run(`openLayout(${JSON.stringify(original)})`);assert.equal(app.run('state.width'),700);
  app.run('showCreate(false)');app.set({'create-room-name':'Küche','create-layout-name':'Erster Entwurf'});app.submit('create-form');assert.equal(app.run('state.width'),500);assert.equal(app.run('roomLibrary.rooms.length'),2);
  app.run('renderRooms()');assert.equal(app.nodes.get('room-count').textContent,'2 Räume · 3 Layouts');
  const reload=boot(app.storage);assert.equal(reload.run('activeRoom().name'),'Küche');reload.run(`openLayout(${JSON.stringify(variant)})`);assert.equal(reload.run('state.width'),800);assert.equal(reload.run('activeLayout().name'),'Variante B');assert.equal(reload.run('history.length'),0);
});
test('failed persistence prevents switching away from current plan',()=>{
  const app=boot();const id=app.run('roomLibrary.activeId');app.run("state.width=600;localStorage.setItem=()=>{throw Error('quota')};showCreate(false)");assert.equal(app.run('roomLibrary.activeId'),id);assert(!app.nodes.get('create-dialog').open);assert.equal(app.run('roomLibrary.rooms.length'),1);
});
test('matching room names create independent layouts in one group',()=>{
  const app=boot();app.set({'room-name':'Schlafzimmer'});app.submit('room-form');app.run('state.width=650;save();');
  app.run('showCreate(false)');app.set({'create-room-name':'  SCHLAFZIMMER  ','create-layout-name':'Layout 1'});app.submit('create-form');
  assert.equal(app.run('roomLibrary.rooms.length'),1);assert.equal(app.run('activeRoom().layouts.length'),2);
  assert.equal(app.run('activeLayout().name'),'Layout 1 (2)');assert.equal(app.run('activeRoom().layouts[0].state.width'),650);assert.equal(app.run('state.width'),500);
});
test('existing duplicate rooms merge on load without losing active selection or layouts',()=>{
  const layout=(id,width)=>({id,name:'Entwurf',state:{width,depth:400,furniture:[],openings:[],snap:true}});
  const lib={activeId:'b',rooms:[{id:'r1',name:'Büro',layouts:[layout('a',500)]},{id:'r2',name:' büro ',layouts:[layout('b',600)]}]};
  const app=boot(new Map([['raumplaner-library-v1',JSON.stringify(lib)]]));
  assert.equal(app.run('roomLibrary.rooms.length'),1);assert.equal(app.run('activeRoom().layouts.length'),2);assert.equal(app.run('state.width'),600);assert.equal(app.run('activeLayout().name'),'Entwurf (2)');
});
test('renaming to an existing room keeps every layout and the active geometry',()=>{
  const app=boot();app.run('showCreate(false)');app.set({'create-room-name':'Büro','create-layout-name':'Layout 1'});app.submit('create-form');
  app.set({'room-name':'Mein Raum','room-width':6});app.submit('room-form');
  assert.equal(app.run('roomLibrary.rooms.length'),1);assert.equal(app.run('activeRoom().layouts.length'),2);assert.equal(app.run('state.width'),600);assert.equal(app.run('activeLayout().state.width'),600);
});
test('deleting an active room selects another room and can restore all its layouts',()=>{
  const app=boot();app.run('showCreate(true)');app.set({'create-layout-name':'Variante'});app.submit('create-form');const first=app.run('activeRoom().id');
  app.run('showCreate(false)');app.set({'create-room-name':'Küche','create-layout-name':'Entwurf'});app.submit('create-form');const second=app.run('activeRoom().id');
  app.run(`deleteRoom(${JSON.stringify(second)})`);assert.equal(app.run('activeRoom().id'),first);assert.equal(app.run('activeRoom().layouts.length'),2);
  app.run('restoreRoom()');assert.equal(app.run('roomLibrary.rooms.length'),2);assert.equal(app.run('activeRoom().id'),first);assert.equal(app.run('deletedRoom'),null);
});
test('deleting the last room persists an empty library and never resurrects legacy data',()=>{
  const app=boot();app.run('state.width=777;save();deleteRoom(activeRoom().id)');assert.equal(app.run('roomLibrary.rooms.length'),0);assert.equal(app.run('state.width'),500);
  app.run('renderRooms()');assert.equal(app.nodes.get('room-count').textContent,'0 Räume · 0 Layouts');assert.equal(app.nodes.get('empty-library').hidden,false);
  const reloaded=boot(new Map(app.storage));assert.equal(reloaded.run('roomLibrary.rooms.length'),0);
  app.run('restoreRoom()');assert.equal(app.run('state.width'),777);assert.equal(app.run('roomLibrary.rooms.length'),1);
  app.run('deleteRoom(activeRoom().id)');app.set({'room-name':'Neuanfang'});app.submit('room-form');assert.equal(app.run('roomLibrary.rooms.length'),1);assert.equal(app.run('activeRoom().name'),'Neuanfang');
});
test('storage errors leave rooms intact on deletion and restoration',()=>{
  const app=boot();app.run('const originalWrite=localStorage.setItem;localStorage.setItem=()=>{throw Error("quota")};deleteRoom(activeRoom().id)');
  assert.equal(app.run('roomLibrary.rooms.length'),1);assert.equal(app.run('deletedRoom'),null);
  app.run('localStorage.setItem=originalWrite;deleteRoom(activeRoom().id);localStorage.setItem=()=>{throw Error("quota")};restoreRoom()');
  assert.equal(app.run('roomLibrary.rooms.length'),0);assert(app.run('deletedRoom'));
});
test('dragging stops flush at all four interior walls at any zoom or snap setting',()=>{
  for(const zoom of [.4,1,3])for(const snap of [true,false]){
    const app=boot();app.run(`state.width=503;state.depth=407;state.snap=${snap};zoom=${zoom};state.furniture=[{id:'f',name:'Tisch',kind:'custom',x:100,y:100,w:123,d:67}];draw();`);
    for(const [x,y,expectedX,expectedY]of [[-500,-500,0,0],[2000,2000,380,340],[-500,2000,0,340],[2000,-500,380,0]]){
      app.run(`{const f=state.furniture[0];canvas.onpointerdown({button:0,pointerId:1,clientX:view.ox+(f.x+10)*view.scale,clientY:view.oy+(f.y+10)*view.scale});canvas.onpointermove({clientX:view.ox+${x}*view.scale,clientY:view.oy+${y}*view.scale});canvas.onpointerup({pointerId:1});}`);
      assert.equal(app.run('state.furniture[0].x'),expectedX);assert.equal(app.run('state.furniture[0].y'),expectedY);assert.equal(app.run('validState(state)'),true);
    }
  }
});
test('manual positions stop at walls, while oversized furniture is rejected',()=>{
  const app=boot();app.run("state.furniture=[{id:'f',name:'Regal',kind:'shelf',x:100,y:100,w:100,d:40}];select('f')");
  app.set({'object-x':600,'object-y':-80});app.submit('object-form');assert.equal(app.run('state.furniture[0].x'),400);assert.equal(app.run('state.furniture[0].y'),0);
  app.set({'object-width':800});app.submit('object-form');assert.equal(app.run('state.furniture[0].w'),100);assert(app.nodes.get('object-error').textContent);
});
test('rapid dragging batches frames, preserves the view and commits the release position',()=>{
  const app=boot();app.run("state.furniture=[{id:'f',name:'Tisch',kind:'custom',x:100,y:100,w:100,d:60}];draw();canvas.onpointerdown({button:0,pointerId:1,clientX:view.ox+110*view.scale,clientY:view.oy+110*view.scale});");
  const viewBefore=app.run('JSON.stringify(view)');let writes=0;const originalSet=app.storage.set.bind(app.storage);app.storage.set=(k,v)=>{writes++;return originalSet(k,v);};
  app.run('for(let i=0;i<1000;i++)canvas.onpointermove({clientX:view.ox+(100+i%200)*view.scale,clientY:view.oy+(100+i%150)*view.scale});');
  assert.equal(app.frames.size,1);assert.equal(writes,0);assert.equal(app.run('JSON.stringify(view)'),viewBefore);assert.equal(app.nodes.get('plan').focusOptions.preventScroll,true);
  app.flushFrame();assert.equal(app.frames.size,0);assert.equal(app.run('JSON.stringify(view)'),viewBefore);
  app.run('canvas.onpointerup({pointerId:1,clientX:view.ox+360*view.scale,clientY:view.oy+260*view.scale});');
  assert.equal(app.run('state.furniture[0].x'),350);assert.equal(app.run('state.furniture[0].y'),250);assert.equal(app.frames.size,0);assert.equal(writes,1);assert.equal(app.run('history.length'),1);
});
test('automatic ideas keep object identities and sizes, avoid overlaps and leave openings clear',()=>{
  const app=boot();app.run(`state.furniture=catalog.map((f,i)=>({...f,id:'f'+i,x:0,y:0,rotation:0}));state.openings=[{id:'door',name:'Tür',kind:'door',wall:'bottom',w:90,offset:50},{id:'window',name:'Fenster',kind:'window',wall:'top',w:140,offset:160}];`);
  const sizes=app.run('JSON.stringify(state.furniture.map(f=>[f.id,[f.w,f.d].sort((a,b)=>a-b)]))');
  let previous=app.run('arrangementSignature(state.furniture)');
  for(let i=0;i<5;i++){
    app.run('arrangeFurniture()');assert.equal(app.run('ideaNumber'),i+1);assert.equal(app.run('validState(state)'),true);
    assert.equal(app.run('JSON.stringify(state.furniture.map(f=>[f.id,[f.w,f.d].sort((a,b)=>a-b)]))'),sizes);
    assert.equal(app.run('state.furniture.every((f,i)=>arrangementFits(f,state.furniture.filter((_,j)=>j!==i)))'),true);
    const current=app.run('arrangementSignature(state.furniture)');assert.notEqual(current,previous);previous=current;
  }
});
test('an automatic idea is one undo step and persists in its own layout',()=>{
  const app=boot();app.run("state.furniture=[{id:'f',name:'Eigenes Möbel',kind:'custom',x:100,y:100,w:123,d:67}];save();");
  const before=app.run('JSON.stringify(state)');app.run('arrangeFurniture()');const after=app.run('JSON.stringify(state)');assert.notEqual(after,before);assert.equal(app.run('history.length'),1);
  const reloaded=boot(app.storage);assert.equal(reloaded.run('JSON.stringify(state)'),after);
  app.nodes.get('undo').onclick();assert.equal(app.run('JSON.stringify(state)'),before);
});
test('empty and impossible arrangements leave the plan and undo history unchanged',()=>{
  const app=boot();app.run('arrangeFurniture()');assert.equal(app.run('history.length'),0);
  app.run("state.width=100;state.depth=100;state.furniture=[{id:'f',name:'Bett',kind:'bed',x:0,y:0,w:90,d:90}];state.openings=[{id:'d',name:'Tür',kind:'door',wall:'top',w:100,offset:0}];");
  const before=app.run('JSON.stringify(state)');app.run('arrangeFurniture()');assert.equal(app.run('JSON.stringify(state)'),before);assert.equal(app.run('history.length'),0);assert.equal(app.run('ideaNumber'),0);
});
test('single clicks select without editing or moving; double-click opens furniture editor',()=>{
  const app=boot();app.run("state.furniture=[{id:'f',name:'Regal',kind:'shelf',x:103,y:107,w:80,d:35}];draw();");
  app.run('canvas.onpointerdown({button:0,pointerId:1,clientX:view.ox+110*view.scale,clientY:view.oy+115*view.scale});canvas.onpointerup({pointerId:1,clientX:view.ox+110*view.scale,clientY:view.oy+115*view.scale});');
  assert.equal(app.run('selected'),'f');assert(!app.nodes.get('inspector').open);assert.equal(app.run('state.furniture[0].x'),103);assert.equal(app.run('history.length'),0);
  app.run('canvas.ondblclick({clientX:view.ox+110*view.scale,clientY:view.oy+115*view.scale});');
  assert.equal(app.nodes.get('inspector').open,true);assert.equal(app.nodes.get('object-name').value,'Regal');
  app.set({'object-width':90});app.submit('object-form');assert.equal(app.run('state.furniture[0].w'),90);assert.equal(app.nodes.get('inspector').open,false);
});
test('double-click opens openings above adjacent furniture and keeps invalid edits open',()=>{
  const app=boot();app.run("state.furniture=[{id:'f',name:'Regal',kind:'shelf',x:0,y:0,w:200,d:50}];state.openings=[{id:'o',name:'Fenster',kind:'window',wall:'top',corner:'start',offset:50,w:100}];draw();canvas.ondblclick({clientX:view.ox+75*view.scale,clientY:view.oy});");
  assert.equal(app.run('selected'),'o');assert.equal(app.nodes.get('inspector').open,true);assert.equal(app.nodes.get('object-opening-fields').hidden,false);
  app.set({'object-width':900});app.submit('object-form');assert.equal(app.nodes.get('inspector').open,true);assert.equal(app.run('state.openings[0].w'),100);
  app.nodes.get('deselect').onclick();assert.equal(app.nodes.get('inspector').open,false);assert.equal(app.run('selected'),null);
});
test('empty-space double-click does not open an editor; selected objects support Enter',()=>{
  const app=boot();app.run('canvas.ondblclick({clientX:view.ox+50*view.scale,clientY:view.oy+50*view.scale});');assert(!app.nodes.get('inspector').open);
  app.run("state.furniture=[{id:'f',name:'Tisch',kind:'table',x:20,y:20,w:100,d:50}];select('f');canvas.onkeydown({key:'Enter',preventDefault(){}})");assert.equal(app.nodes.get('inspector').open,true);
  app.nodes.get('inspector').oncancel();assert.equal(app.nodes.get('inspector').open,false);
});
test('damaged saved data survives startup and explicit backup recovery keeps the original',()=>{
  const raw='{damaged';const app=boot(new Map([['raumplaner-library-v1',raw]]));assert.equal(app.storage.get('raumplaner-library-v1'),raw);assert.equal(app.nodes.get('storage-notice').hidden,false);
  const other=boot();other.run('state.width=640;save()');const backup=other.run('JSON.stringify(libraryBackup())');
  app.run(`importData(JSON.parse(${JSON.stringify(backup)}))`);assert.equal(app.run('state.width'),640);assert.equal(app.storage.get('raumplaner-library-v1-recovery'),raw);assert.equal(app.nodes.get('storage-notice').hidden,true);
});
test('backups include unsaved live changes and restore materials and all layouts',()=>{
  const app=boot();app.run("state.appearance={wallColor:'#b6c6d1',floor:'walnut',height:3};state.width=620;save();showCreate(true)");app.set({'create-layout-name':'Zweite Idee'});app.submit('create-form');app.run('state.width=650;');
  const backup=app.run('JSON.stringify(libraryBackup())');const target=boot();target.run(`importData(JSON.parse(${JSON.stringify(backup)}))`);assert.equal(target.run('activeRoom().layouts.length'),3);assert.equal(target.run('activeRoom().layouts.at(-1).state.width'),650);assert.equal(target.run('activeRoom().layouts.at(-1).state.appearance.floor'),'walnut');
  assert.equal(target.run('validLibrary(roomLibrary)'),true);
});
test('imports reject invalid and oversized geometry, duplicate IDs and unsupported versions',()=>{
  const app=boot(),before=app.storage.get('raumplaner-library-v1');
  for(const code of ["importData({format:'raumplaner-backup',version:2,library:roomLibrary})","importData({...state,width:Infinity})","importData({...state,furniture:[{id:'a',name:'a',x:0,y:0,w:20,d:20,rotation:45}]})","importData({...state,furniture:[{id:'a',name:'a',x:0,y:0,w:20,d:20},{id:'a',name:'b',x:0,y:0,w:20,d:20}]})"]){assert.throws(()=>app.run(code));assert.equal(app.storage.get('raumplaner-library-v1'),before);}
});
test('legacy single-layout exports import with fresh IDs and no lost existing data',()=>{
  const app=boot();app.run("importData({roomName:'Büro',layoutName:'Altbestand',width:400,depth:300,snap:true,furniture:[{id:'old',name:'Tisch',kind:'table',x:0,y:0,w:120,d:80}],openings:[]})");assert.equal(app.run('roomLibrary.rooms.length'),2);assert.equal(app.run('activeRoom().name'),'Büro');assert.notEqual(app.run('state.furniture[0].id'),'old');assert.equal(app.run('state.furniture[0].w'),120);
});
test('storage failure rolls an import back without changing the current plan',()=>{
  const app=boot();const before=app.run('JSON.stringify(roomLibrary)');app.run("localStorage.setItem=()=>{throw Error('quota')}");assert.throws(()=>app.run("importData({...state,roomName:'Neu'})"));assert.equal(app.run('JSON.stringify(roomLibrary)'),before);assert.equal(app.run('activeRoom().name'),'Mein Raum');
});
test('opening a second tab causes no write, while conflicting edits cannot overwrite data',()=>{
  const shared=new Map();const a=boot(shared),before=shared.get('raumplaner-library-v1');const b=boot(shared);assert.equal(shared.get('raumplaner-library-v1'),before);
  a.run('state.width=630;save()');const saved=shared.get('raumplaner-library-v1');b.run('state.width=740');assert.equal(b.run('save()'),false);assert.equal(shared.get('raumplaner-library-v1'),saved);assert.equal(b.nodes.get('storage-notice').hidden,false);assert.equal(b.run('libraryBackup().library.rooms[0].layouts[0].state.width'),740);
});
test('the delivered 3D script initializes and displays a recoverable error without WebGL',()=>{
  const app=boot();app.loadViewer();app.nodes.get('view-3d').onclick();assert.equal(app.nodes.get('appearance-dialog').open,true);
  app.submit('appearance-form');assert.equal(app.nodes.get('viewer3d').open,true);assert.equal(app.nodes.get('three-error').hidden,false);assert.match(app.nodes.get('three-error-message').textContent,/WebGL/);
  assert.doesNotThrow(()=>app.nodes.get('mode-walk').onclick());assert.doesNotThrow(()=>app.nodes.get('three-retry').onclick());app.nodes.get('close-3d').onclick();assert.equal(app.nodes.get('viewer3d').open,false);assert.equal(app.run('validState(state)'),true);
});
test('keyboard selection and movement work without crossing walls',()=>{
  const app=boot();app.run("state.furniture=[{id:'f',kind:'custom',name:'Tisch',x:0,y:0,w:100,d:50}];state.openings=[{id:'w',name:'Fenster',kind:'window',wall:'top',offset:200,w:100}];canvas.onkeydown({key:'PageDown',preventDefault(){}})");
  assert.equal(app.run('selected'),'f');app.run("canvas.onkeydown({key:'ArrowRight',preventDefault(){}})");assert.equal(app.run('state.furniture[0].x'),5);
  app.run("canvas.onkeydown({key:'ArrowLeft',shiftKey:true,preventDefault(){}})");assert.equal(app.run('state.furniture[0].x'),0);
  app.run("canvas.onkeydown({key:'PageDown',preventDefault(){}});canvas.onkeydown({key:'Enter',preventDefault(){}})");assert.equal(app.run('selected'),'w');assert.equal(app.nodes.get('inspector').open,true);
});
test('a second touch cannot move, finish or cancel another pointer drag',()=>{
  const app=boot();app.run("state.furniture=[{id:'f',kind:'custom',name:'Tisch',x:100,y:100,w:100,d:50}];draw();canvas.onpointerdown({button:0,pointerId:1,clientX:view.ox+110*view.scale,clientY:view.oy+110*view.scale});canvas.onpointermove({pointerId:2,clientX:10000,clientY:10000});canvas.onpointerup({pointerId:2});canvas.onpointercancel({pointerId:2});");
  assert.equal(app.run('state.furniture[0].x'),100);assert.equal(app.run('gesture.pointerId'),1);app.run('canvas.onpointercancel({pointerId:1})');assert.equal(app.run('gesture'),null);
});
test('global delete shortcuts do not change the plan while a different dialog is open',()=>{
  const app=boot();app.run("state.furniture=[{id:'f',kind:'custom',name:'Tisch',x:0,y:0,w:100,d:50}];select('f')");app.nodes.get('data-dialog').showModal();app.documentEvents.get('keydown')({key:'Delete',target:{tagName:'BUTTON'},preventDefault(){}});assert.equal(app.run('state.furniture.length'),1);
});
test('oversized import files are rejected before reading their contents',async()=>{
  const app=boot();let read=false;await app.nodes.get('import-file').onchange({target:{files:[{size:3*1024*1024,text(){read=true;return Promise.resolve('{}');}}],value:'backup.json'}});assert.equal(read,false);assert.match(app.nodes.get('data-error').textContent,/2 MB/);assert.equal(app.nodes.get('choose-import').disabled,false);
});
function touch(app,kind,id,x,y,time){app.run(`canvas.onpointer${kind}({button:0,pointerId:${id},pointerType:'touch',timeStamp:${time},clientX:${x},clientY:${y},preventDefault(){}})`);}
test('single touch exposes an edit button; a real touch double-tap opens furniture details',()=>{
  const app=boot();app.run("state.furniture=[{id:'f',kind:'bed',name:'Bett',x:100,y:100,w:140,d:200}];draw()");const x=app.run('view.ox+150*view.scale'),y=app.run('view.oy+150*view.scale');
  touch(app,'down',1,x,y,0);touch(app,'up',1,x+2,y+2,60);assert.equal(app.nodes.get('selection-actions').hidden,false);assert(!app.nodes.get('inspector').open);assert.equal(app.run('history.length'),0);
  touch(app,'down',2,x,y,170);touch(app,'up',2,x+1,y+1,220);assert.equal(app.nodes.get('inspector').open,true);assert.equal(app.nodes.get('object-name').value,'Bett');assert.equal(app.run('state.furniture[0].x'),100);
});
test('touch editing works for window and door hit areas on narrow screens',()=>{
  for(const kind of ['window','door']){
    const app=boot();app.nodes.get('plan').rect={width:320,height:460,left:0,top:0};app.run(`state.openings=[{id:'o',kind:'${kind}',name:'Öffnung',wall:'top',offset:100,w:100}];draw()`);const x=app.run('view.ox+150*view.scale'),y=app.run('view.oy+18');
    touch(app,'down',1,x,y,0);touch(app,'up',1,x,y,60);assert.equal(app.run('selected'),'o');app.nodes.get('edit-selection').onclick();assert.equal(app.nodes.get('inspector').open,true);assert.equal(app.nodes.get('object-opening-fields').hidden,false);
  }
});
test('touch jitter does not drag an object and a deliberate drag does not become a double-tap',()=>{
  const app=boot();app.run("state.furniture=[{id:'f',kind:'table',name:'Tisch',x:100,y:100,w:120,d:80}];draw()");const x=app.run('view.ox+120*view.scale'),y=app.run('view.oy+120*view.scale');
  touch(app,'down',1,x,y,0);touch(app,'move',1,x+4,y+3,20);touch(app,'up',1,x+4,y+3,70);assert.equal(app.run('state.furniture[0].x'),100);
  touch(app,'down',2,x,y,150);touch(app,'move',2,x+70,y+20,200);touch(app,'up',2,x+70,y+20,250);assert(!app.nodes.get('inspector').open);assert(app.run('state.furniture[0].x')>100);assert.equal(app.run('history.length'),1);
});
test('double-tapping openings uses touch events without a native dblclick',()=>{
  const app=boot();app.run("state.openings=[{id:'o',kind:'window',name:'Fenster',wall:'left',offset:100,w:100}];draw()");const x=app.run('view.ox+5'),y=app.run('view.oy+150*view.scale');
  touch(app,'down',1,x,y,0);touch(app,'up',1,x,y,60);touch(app,'down',2,x,y,170);touch(app,'up',2,x,y,230);assert.equal(app.nodes.get('inspector').open,true);assert.equal(app.run('state.openings[0].offset'),100);assert.equal(app.run('history.length'),0);
});
test('phone and tablet canvas sizes retain uniform scale and touch wall limits',()=>{
  for(const [width,height]of [[320,460],[390,600],[768,650],[1024,500]]){
    const app=boot();app.nodes.get('plan').rect={width,height,left:0,top:0};app.run("state.width=400;state.depth=200;state.furniture=[{id:'f',name:'Tisch',kind:'table',x:100,y:50,w:100,d:50}];draw()");const x=app.run('view.ox+130*view.scale'),y=app.run('view.oy+70*view.scale');
    assert(app.run('view.scale')>0);touch(app,'down',1,x,y,0);touch(app,'move',1,10000,10000,100);touch(app,'up',1,10000,10000,150);assert.equal(app.run('state.furniture[0].x'),300);assert.equal(app.run('state.furniture[0].y'),150);assert.equal(app.run('validState(state)'),true);
  }
});
test('room import is directly available from the header and room library',()=>{
  const app=boot();app.nodes.get('import-room').onclick();assert.equal(app.nodes.get('data-dialog').open,true);assert.equal(app.nodes.get('import-file').clicked,1);app.nodes.get('data-dialog').close();app.nodes.get('rooms-dialog').showModal();app.nodes.get('library-import').onclick();assert.equal(app.nodes.get('rooms-dialog').open,false);assert.equal(app.nodes.get('data-dialog').open,true);assert.equal(app.nodes.get('import-file').clicked,2);
});
test('mobile file selection imports a single room and clears the selected file afterward',async()=>{
  const app=boot(),fileInput={value:'raum.json',files:[{size:400,text:async()=>JSON.stringify({roomName:'Vom iPad',layoutName:'Idee',width:450,depth:300,furniture:[],openings:[],snap:true})}]};await app.nodes.get('import-file').onchange({target:fileInput});assert.equal(app.run('activeRoom().name'),'Vom iPad');assert.equal(app.run('state.width'),450);assert.equal(fileInput.value,'');assert.equal(app.nodes.get('data-error').textContent,'');
});
