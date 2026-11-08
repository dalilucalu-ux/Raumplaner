import * as THREE from 'three';

export const DEFAULT_APPEARANCE={wallColor:'#e9e5dc',floor:'oak',height:2.6};
export function appearanceFor(state){const a=state.appearance||{};return {wallColor:/^#[0-9a-f]{6}$/i.test(a.wallColor)?a.wallColor:DEFAULT_APPEARANCE.wallColor,floor:['oak','walnut','tile','concrete'].includes(a.floor)?a.floor:'oak',height:Number.isFinite(a.height)&&a.height>=2.2&&a.height<=4?a.height:2.6};}
export function openingHeight(o,height){return o.kind==='door'?{bottom:0,top:Math.min(2.1,height-.1)}:{bottom:.9,top:Math.min(2.15,height-.15)};}
export function wallSegments(length,openings,height){
  const pieces=[];let cursor=0;
  for(const o of [...openings].sort((a,b)=>a.offset-b.offset)){
    const start=o.offset/100,end=start+o.w/100,{bottom,top}=openingHeight(o,height);
    if(start>cursor)pieces.push({start:cursor,end:start,bottom:0,top:height});
    if(bottom>0)pieces.push({start,end,bottom:0,top:bottom});
    if(top<height)pieces.push({start,end,bottom:top,top:height});cursor=end;
  }
  if(cursor<length)pieces.push({start:cursor,end:length,bottom:0,top:height});return pieces;
}
const mat=(color,extra={})=>new THREE.MeshStandardMaterial({color,roughness:.8,...extra});
function box(parent,w,h,d,x,y,z,material){const mesh=new THREE.Mesh(new THREE.BoxGeometry(Math.max(.001,w),Math.max(.001,h),Math.max(.001,d)),material);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
function rounded(parent,w,h,d,x,y,z,material){const shape=new THREE.Shape(),r=Math.min(w,d)*.12;shape.moveTo(-w/2+r,-d/2);shape.lineTo(w/2-r,-d/2);shape.quadraticCurveTo(w/2,-d/2,w/2,-d/2+r);shape.lineTo(w/2,d/2-r);shape.quadraticCurveTo(w/2,d/2,w/2-r,d/2);shape.lineTo(-w/2+r,d/2);shape.quadraticCurveTo(-w/2,d/2,-w/2,d/2-r);shape.lineTo(-w/2,-d/2+r);shape.quadraticCurveTo(-w/2,-d/2,-w/2+r,-d/2);const geo=new THREE.ExtrudeGeometry(shape,{depth:h,bevelEnabled:false,curveSegments:4});geo.rotateX(-Math.PI/2);const mesh=new THREE.Mesh(geo,material);mesh.position.set(x,y-h/2,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
export function furnitureModel(f){
  const group=new THREE.Group(),rotation=f.rotation||0,turned=rotation%180!==0,w=(turned?f.d:f.w)/100,d=(turned?f.w:f.d)/100;
  group.name=f.name;group.userData={furnitureId:f.id};group.position.set((f.x+f.w/2)/100,0,(f.y+f.d/2)/100);group.rotation.y=-rotation*Math.PI/180;
  const wood=mat('#b58b62'),dark=mat('#615347'),white=mat('#f0eee6'),fabric=mat(f.color||'#b1bda8'),metal=mat('#4f5951',{metalness:.4,roughness:.45});
  const add=(ww,hh,dd,x,y,z,m)=>box(group,ww,hh,dd,x,y,z,m);
  const legs=(top,leg=.045)=>{for(const x of [-w*.41,w*.41])for(const z of [-d*.38,d*.38])add(leg,top,leg,x,top/2,z,wood);};
  switch(f.kind){
    case 'bed':{
      legs(.22,.06);add(w,.22,d,0,.3,0,wood);rounded(group,w*.96,.2,d*.96,0,.5,0,white);rounded(group,w*.97,.055,d*.62,0,.62,d*.15,fabric);add(w,.85,Math.min(.065,d*.08),0,.47,-d/2+.035,wood);
      const count=w>1.1?2:1;for(let i=0;i<count;i++)rounded(group,w*.78/count,.10,d*.16,(i-(count-1)/2)*w*.47,.65,-d*.30,white);break;
    }
    case 'desk':legs(.72);add(w,.05,d,0,.745,0,wood);add(w*.27,.55,d*.85,w*.33,.45,0,white);for(const y of [.28,.46,.64]){add(w*.24,.008,.006,w*.33,y,d*.43,wood);add(w*.07,.012,.018,w*.33,y+.06,d*.44,metal);}break;
    case 'table':legs(.72,.065);rounded(group,w,.055,d,0,.75,0,wood);break;
    case 'sofa':legs(.13,.06);add(w*.96,.25,d*.85,0,.27,0,dark);rounded(group,w*.78,.18,d*.67,0,.47,d*.07,fabric);rounded(group,w,.57,d*.16,0,.63,-d*.4,fabric);for(const x of [-w*.44,w*.44])rounded(group,w*.12,.40,d*.9,x,.5,0,fabric);for(const x of [-w*.2,w*.2])rounded(group,w*.36,.09,d*.48,x,.58,d*.1,fabric);break;
    case 'shelf':{
      const thick=Math.min(.035,w/10,d/5),h=1.8;for(const x of [-w/2+thick/2,w/2-thick/2])add(thick,h,d,x,h/2,0,wood);add(w,h,.018,0,h/2,-d/2+.009,wood);for(let i=0;i<6;i++)add(w,thick,d,0,.04+i*.35,0,wood);
      for(let row=0;row<4;row++)for(let i=0;i<Math.min(5,Math.floor(w/.09));i++){const book=mat(['#758770','#bf9a77','#e0d7bc','#7c9399','#ae7966'][i]);add(Math.min(.045,w/10),.20+(i%2)*.045,d*.65,-w*.32+i*.055,.04+row*.35+.13,0,book);}break;
    }
    case 'wardrobe':add(w,2.05,d,0,1.025,0,wood);for(const x of [-w*.25,w*.25]){add(w*.49,1.99,.025,x,1.035,d/2+.002,white);add(.015,.23,.025,x+(x<0?w*.18:-w*.18),1.1,d/2+.025,metal);}break;
    default:legs(.12,.05);add(w,.63,d,0,.435,0,fabric);
  }
  // Normalize the footprint so decorative handles and cushions never change plan dimensions.
  group.position.set(0,0,0);group.rotation.y=0;group.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(group),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
  for(const child of group.children){child.position.x-=center.x;child.position.z-=center.z;}
  group.scale.set(w/size.x,1,d/size.z);group.position.set((f.x+f.w/2)/100,0,(f.y+f.d/2)/100);group.rotation.y=-rotation*Math.PI/180;
  return group;
}
export function buildRoomScene(state,options={}){
  const W=state.width/100,D=state.depth/100,a=appearanceFor(state),H=a.height,scene=new THREE.Scene();scene.background=new THREE.Color('#e9eee9');
  const room=new THREE.Group();scene.add(room);const walls=[],wallMaterial=mat(a.wallColor),trim=mat('#f5f2e9');
  const floor=box(room,W,.12,D,W/2,-.06,D/2,options.floorMaterial||mat('#ba9a75'));floor.name='floor';
  const ground=box(scene,Math.max(W+10,25),.08,Math.max(D+10,25),W/2,-.18,D/2,mat('#d8dfd5'));ground.receiveShadow=true;
  for(const wall of ['top','right','bottom','left']){
    const horizontal=['top','bottom'].includes(wall),length=horizontal?W:D,g=new THREE.Group();g.name='wall-'+wall;
    g.position.set(wall==='left'?-.06:wall==='right'?W+.06:0,0,wall==='top'?-.06:wall==='bottom'?D+.06:0);if(!horizontal)g.rotation.y=-Math.PI/2;
    room.add(g);walls.push(g);const openings=state.openings.filter(o=>o.wall===wall);
    for(const p of wallSegments(length,openings,H)){box(g,p.end-p.start,p.top-p.bottom,.12,(p.start+p.end)/2,(p.bottom+p.top)/2,0,wallMaterial);if(p.bottom===0)box(g,p.end-p.start,.075,.145,(p.start+p.end)/2,.0375,0,trim);}
    for(const o of openings){
      const start=o.offset/100,width=o.w/100,{bottom,top}=openingHeight(o,H),center=start+width/2;
      for(const x of [start+.023,start+width-.023])box(g,.045,top-bottom,.17,x,(top+bottom)/2,0,trim);box(g,width,.05,.17,center,top-.025,0,trim);
      if(o.kind==='window'){
        box(g,width,.045,.23,center,bottom,0,trim);box(g,.035,top-bottom,.09,center,(top+bottom)/2,0,trim);box(g,width,.025,.09,center,(top+bottom)/2,0,trim);
        const glass=mat('#b7dae1',{transparent:true,opacity:.27,metalness:.1,roughness:.15,depthWrite:false});box(g,width-.08,top-bottom-.08,.012,center,(top+bottom)/2,0,glass);
        const latch=mat('#63746d',{metalness:.7,roughness:.3});box(g,.018,.12,.045,center+.065,(top+bottom)/2,-.07,latch);
      }else{
        const leaf=new THREE.Group();leaf.position.set(start+.025,0,0);leaf.rotation.y=(wall==='top'||wall==='right'?-1:1)*Math.PI/2;g.add(leaf);box(leaf,width-.05,top-.05,.04,(width-.05)/2,(top-.05)/2,0,mat('#c7ab86'));box(leaf,.12,.018,.07,width-.16,1,0,mat('#6e7467',{metalness:.6}));
      }
    }
  }
  const furniture=state.furniture.map(furnitureModel);furniture.forEach(g=>room.add(g));
  const ambient=new THREE.HemisphereLight('#fff7e6','#87977c',2.5);scene.add(ambient);
  const sun=new THREE.DirectionalLight('#fff4de',3);sun.position.set(W/2+3,7,D/2-4);sun.castShadow=true;sun.shadow.mapSize.set(options.shadowSize||2048,options.shadowSize||2048);sun.shadow.camera.left=-Math.max(W,D);sun.shadow.camera.right=Math.max(W,D);sun.shadow.camera.top=Math.max(W,D);sun.shadow.camera.bottom=-Math.max(W,D);sun.shadow.camera.far=40;sun.shadow.bias=-.0004;sun.shadow.normalBias=.025;sun.target.position.set(W/2,0,D/2);scene.add(sun,sun.target);
  const fill=new THREE.PointLight('#fff9ee',25,Math.max(W,D)*2);fill.position.set(W/2,H-.3,D/2);scene.add(fill);
  return {scene,room,walls,furniture,width:W,depth:D,height:H};
}
export function canStand(state,x,z,radius=.18){
  const w=state.width/100,d=state.depth/100;if(x<radius||z<radius||x>w-radius||z>d-radius)return false;
  const obstacles=state.furniture.map(f=>({left:f.x/100,right:(f.x+f.w)/100,top:f.y/100,bottom:(f.y+f.d)/100}));
  for(const o of state.openings.filter(o=>o.kind==='door')){const start=o.offset/100,width=o.w/100;if(o.wall==='top')obstacles.push({left:start-.02,right:start+.05,top:0,bottom:width});if(o.wall==='bottom')obstacles.push({left:start-.02,right:start+.05,top:d-width,bottom:d});if(o.wall==='left')obstacles.push({left:0,right:width,top:start-.02,bottom:start+.05});if(o.wall==='right')obstacles.push({left:w-width,right:w,top:start-.02,bottom:start+.05});}
  return !obstacles.some(f=>{const dx=x-Math.max(f.left,Math.min(x,f.right)),dz=z-Math.max(f.top,Math.min(z,f.bottom));return dx*dx+dz*dz<radius*radius;});
}
export function findSpawn(state){
  const w=state.width/100,d=state.depth/100,candidates=[{x:w/2,z:d/2}];
  for(let z=.25;z<d;z+=.25)for(let x=.25;x<w;x+=.25)candidates.push({x,z});
  return candidates.find(p=>canStand(state,p.x,p.z))||null;
}
export function moveWalker(state,position,dx,dz){
  let {x,z}=position;const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.06));
  for(let i=0;i<steps;i++){if(canStand(state,x+dx/steps,z))x+=dx/steps;if(canStand(state,x,z+dz/steps))z+=dz/steps;}
  return {x,z};
}
