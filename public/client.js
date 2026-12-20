import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

const $ = id => document.getElementById(id);
const screens = ["menu","playMenu","multiMenu","createMenu","settingsMenu","lobby","game"];
function show(id){ screens.forEach(s=>$(s).classList.toggle("hidden",s!==id)); }
$("playBtn").onclick=()=>show("playMenu");
$("settingsBtn").onclick=()=>show("settingsMenu");
$("soloBtn").onclick=()=>startGame(true);
$("multiBtn").onclick=()=>show("multiMenu");
document.querySelectorAll("[data-back]").forEach(b=>b.onclick=()=>show(b.dataset.back));
$("createBtn").onclick=()=>show("createMenu");

const socket = io({transports:["websocket","polling"]});
let myId=null, currentRoom=null, isHost=false, ready=false, solo=false, started=false;
let scene,camera,renderer,clock,worldBuilt=false,keys={},yaw=0,pitch=0,health=100,stamina=100;
let player={x:0,y:1.7,z:5}, remoteMeshes=new Map(), moveStick={x:0,y:0}, sprint=false;
const voxel = new THREE.BoxGeometry(1,1,1);
const mat = (color,roughness=1)=>new THREE.MeshStandardMaterial({color,roughness,flatShading:true});
const mats={grass:mat(0x536b42),darkGrass:mat(0x354b32),soil:mat(0x69543c),bark:mat(0x59432c),leaf:mat(0x294a32),leaf2:mat(0x49623b),stone:mat(0x73796b),water: new THREE.MeshStandardMaterial({color:0x416b75,roughness:.3,transparent:true,opacity:.8}),bone:mat(0xb7ad8a),dino:mat(0x56624a),dinoDark:mat(0x333e32)};
function cube(parent,x,y,z,sx,sy,sz,material){const m=new THREE.Mesh(voxel,material);m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
function buildTree(x,z,scale=1){cube(scene,x,.8*scale,z,.45*scale,1.7*scale,.45*scale,mats.bark);for(let i=0;i<4;i++)cube(scene,x,(1.4+i*.48)*scale,z,.95*scale,(1.2-i*.12)*scale,.95*scale,i%2?mats.leaf:mats.leaf2);}
function buildDino(group,material=mats.dino){cube(group,0,.8,0,1.2,.65,.55,material);cube(group,.78,1.1,0,.45,.45,.4,material);cube(group,1.1,1.13,0,.3,.2,.3,mats.dinoDark);cube(group,-.8,.65,0,.85,.18,.2,material);for(const x of [-.35,.45])for(const z of [-.18,.18])cube(group,x,.28,z,.2,.55,.2,material);}
function initWorld(){
 if(worldBuilt)return;worldBuilt=true;
 scene=new THREE.Scene();scene.background=new THREE.Color(0x9ba991);scene.fog=new THREE.FogExp2(0x9ba991,.018);
 camera=new THREE.PerspectiveCamera(76,innerWidth/innerHeight,.1,180);camera.position.set(0,1.7,5);
 const quality=Number($("quality").value||.75);
 renderer=new THREE.WebGLRenderer({canvas:$("world"),antialias:false,powerPreference:"high-performance"});
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.5)*quality);renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=false;
 scene.add(new THREE.HemisphereLight(0xdde8c8,0x354331,2));
 const sun=new THREE.DirectionalLight(0xffe6bd,2.1);sun.position.set(-20,35,10);scene.add(sun);
 // Terrain assembled from chunky voxel tiles.
 for(let x=-32;x<=32;x+=2)for(let z=-32;z<=32;z+=2){const h=Math.sin(x*.13)*.22+Math.cos(z*.11)*.2;cube(scene,x,-.25+h,z,2,.5,2,(Math.random()>.13)?mats.grass:mats.darkGrass);}
 for(let i=0;i<125;i++){let x=(Math.random()-.5)*60,z=(Math.random()-.5)*60;if(Math.abs(x)<5&&Math.abs(z)<7)continue;buildTree(x,z,.65+Math.random()*.7);}
 // Ruined river channel and wetland reeds.
 for(let i=0;i<12;i++){cube(scene,10+i*.9,-.08,-7,.9,.13,12,mats.water);cube(scene,10+i*.9,.2,-12,.18,.5,.18,mats.leaf);}
 for(let i=0;i<24;i++){let x=(Math.random()-.5)*45,z=(Math.random()-.5)*45;cube(scene,x,.1,z,.35,.3,.35,mats.stone);}
 const dino=new THREE.Group();buildDino(dino,mats.dino);dino.position.set(-7,0,-8);dino.scale.set(1.7,1.7,1.7);scene.add(dino);dino.userData.wild=true;
 const sea=new THREE.Mesh(new THREE.PlaneGeometry(200,200),mats.water);sea.rotation.x=-Math.PI/2;sea.position.set(70,-.5,0);scene.add(sea);
 clock=new THREE.Clock();animate();
}
function animate(){
 requestAnimationFrame(animate);if(!renderer||!scene)return;
 const dt=Math.min(clock.getDelta(),.05);
 if(started){
  let f=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0)-moveStick.y;
  let s=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0)+moveStick.x;
  const len=Math.hypot(f,s)||1;f/=len;s/=len;
  const running=sprint||keys.ShiftLeft;
  const speed=running&&stamina>0?7:3.5;
  player.x+= (Math.sin(yaw)*f+Math.cos(yaw)*s)*speed*dt;
  player.z+= (-Math.cos(yaw)*f+Math.sin(yaw)*s)*speed*dt;
  stamina=Math.max(0,Math.min(100,stamina+(running&&f? -22:12)*dt));
  camera.position.set(player.x,player.y,player.z);camera.rotation.order="YXZ";camera.rotation.y=yaw;camera.rotation.x=pitch;
  $("stamina").textContent=Math.round(stamina);$("health").textContent=health;
  if(!solo&&socket.connected)socket.emit("playerState",{...player,yaw,hp:health});
 }
 renderer.render(scene,camera);
}
function startGame(isSolo=false){
 solo=isSolo;started=true;currentRoom=isSolo?null:currentRoom;
 $("game").classList.remove("hidden");screens.forEach(s=>$(s).classList.add("hidden"));
 initWorld();camera.position.set(player.x,player.y,player.z);
 $("roleLabel").textContent=isSolo?"SOBREVIVENTE":(currentRoom?.players?.find(p=>p.id===myId)?.role==="dinosaur"?"DINOSSAURO":"SOBREVIVENTE");
 $("toast").textContent=isSolo?"Sobrevive. O ecossistema não está à tua espera.":"Expedição iniciada.";
 $("weather").textContent="ESTAÇÃO SECA • INCÊNDIOS POSSÍVEIS";
 if(!isSolo){for(const p of currentRoom.players)if(p.id!==myId)addRemote(p.id,p.role,p);}
 requestLandscape();
}
function requestLandscape(){
 if(innerWidth<innerHeight){document.documentElement.requestFullscreen?.().then(()=>screen.orientation?.lock?.("landscape")).catch(()=>{});}
 else document.documentElement.requestFullscreen?.().catch(()=>{});
}
function addRemote(id,role="human"){
 if(remoteMeshes.has(id)||!scene)return;
 const g=new THREE.Group();buildDino(g,role==="dinosaur"?mat(0x8c4430):mat(0x526c83));scene.add(g);remoteMeshes.set(id,g);
}
function updateRoom(room){
 currentRoom=room;isHost=room.hostId===myId;
 $("lobbyCode").textContent=room.code;
 $("lobbyStatus").textContent=room.players.length+" / "+room.maxPlayers+" jogadores • "+(room.started?"A PARTIDA COMEÇOU":"À espera de exploradores...");
 $("players").innerHTML=room.players.map(p=>'<div class="player">'+escapeHtml(p.name)+(p.id===room.hostId?' ★':'')+'<em>'+(p.ready?'✓ PRONTO':'A PREPARAR')+(p.role==="dinosaur"?' • DINOSSAURO':'')+'</em></div>').join("");
 $("startBtn").classList.toggle("hidden",!isHost);
 $("readyBtn").classList.remove("hidden");
 $("startBtn").disabled=room.players.length<2||room.players.some(p=>!p.ready);
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
socket.on("connected",d=>myId=d.id);
socket.on("roomUpdate",updateRoom);
socket.on("gameStarted",({room})=>{currentRoom=room;startGame(false);});
socket.on("playerMoved",p=>{if(!remoteMeshes.has(p.id))addRemote(p.id,"human",p);const m=remoteMeshes.get(p.id);m.position.set(p.x,0,p.z);m.rotation.y=p.yaw;});
socket.on("disconnect",()=>{if(currentRoom&&!solo)toast("Ligação ao servidor perdida.");});
function toast(t){$("toast").textContent=t;setTimeout(()=>{$("toast").textContent="";},2800);}
function createRoom(){
 socket.emit("createRoom",{name:$("playerName").value,maxPlayers:$("maxPlayers").value,difficulty:$("difficulty").value,pvp:$("pvp").value==="true",mode:$("mode").value},r=>{
  if(!r.ok)return toast(r.error);currentRoom=r.room;ready=false;show("lobby");updateRoom(r.room);
 });
}
$("confirmCreate").onclick=createRoom;
function join(code){
 socket.emit("joinRoom",{code,name:$("playerName").value},r=>{
  if(!r.ok)return toast(r.error);currentRoom=r.room;ready=false;show("lobby");updateRoom(r.room);
 });
}
$("joinCodeBtn").onclick=()=>join($("roomCode").value.trim().toUpperCase());
$("browseBtn").onclick=async()=>{
 const list=$("roomList");list.textContent="A procurar salas...";
 try{const rooms=await fetch("/api/rooms").then(r=>r.json());list.innerHTML=rooms.length?rooms.map(r=>'<div class="roomCard"><span><b>'+r.code+'</b><br>'+r.players+'/'+r.maxPlayers+' • '+r.difficulty+' • '+(r.mode==="oneDino"?"1 dinossauro":"humanos")+'</span><button data-code="'+r.code+'">ENTRAR</button></div>').join(""):"Nenhuma sala aberta. Cria uma e chama os teus amigos.";
 list.querySelectorAll("button").forEach(b=>b.onclick=()=>join(b.dataset.code));}catch(e){list.textContent="Não foi possível contactar o servidor.";}
};
$("readyBtn").onclick=()=>{ready=!ready;socket.emit("setReady",ready);$("readyBtn").textContent=ready?"CANCELAR PRONTO":"PRONTO";};
$("startBtn").onclick=()=>socket.emit("startGame",{},r=>{if(!r.ok)toast(r.error);});
$("leaveLobby").onclick=()=>{socket.emit("leaveRoom");currentRoom=null;show("multiMenu");};
$("copyCode").onclick=()=>navigator.clipboard?.writeText($("lobbyCode").textContent).then(()=>toast("Código copiado!"));
$("exitGame").onclick=()=>{started=false;solo=false;document.exitFullscreen?.();if(currentRoom)socket.emit("leaveRoom");currentRoom=null;remoteMeshes.clear();show("menu");};
$("modsBtn").onclick=()=>$("modsModal").classList.remove("hidden");
$("closeMods").onclick=()=>$("modsModal").classList.add("hidden");
$("modFiles").onchange=async e=>{
 const files=[...e.target.files];let ok=0;
 for(const file of files){if(!file.name.endsWith(".js"))continue;
  try{const source=await file.text();const blob=new Blob([source],{type:"text/javascript"});const url=URL.createObjectURL(blob);const mod=await import(url);if(typeof mod.activate==="function")await mod.activate({THREE,scene,camera,toast});ok++;URL.revokeObjectURL(url);}catch(err){console.error(err);toast("Erro ao carregar "+file.name);}
 }
 $("modStatus").textContent=ok+" mod(s) carregado(s) nesta sessão. Mods são código executável: usa apenas fontes de confiança.";
};
addEventListener("keydown",e=>{keys[e.code]=true;if(["Space","ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.code))e.preventDefault();});
addEventListener("keyup",e=>keys[e.code]=false);
$("world").addEventListener("click",()=>{if(!matchMedia("(pointer:coarse)").matches)$("world").requestPointerLock?.();});
addEventListener("mousemove",e=>{if(document.pointerLockElement===$("world")){yaw-=e.movementX*.002*Number($("sensitivity").value);pitch=Math.max(-1.35,Math.min(1.35,pitch-e.movementY*.002*Number($("sensitivity").value)));}});
let lookTouch=null;
$("world").addEventListener("touchstart",e=>{if(e.touches[0].clientX>innerWidth*.42)lookTouch={x:e.touches[0].clientX,y:e.touches[0].clientY};},{passive:true});
$("world").addEventListener("touchmove",e=>{if(!lookTouch)return;const t=[...e.touches].find(t=>t.clientX>innerWidth*.42);if(!t)return;yaw-=(t.clientX-lookTouch.x)*.006;pitch=Math.max(-1.2,Math.min(1.2,pitch-(t.clientY-lookTouch.y)*.006));lookTouch={x:t.clientX,y:t.clientY};},{passive:true});
$("world").addEventListener("touchend",()=>lookTouch=null);
const stick=$("stick"),knob=$("stickKnob");
stick.addEventListener("pointerdown",e=>{stick.setPointerCapture(e.pointerId);});
stick.addEventListener("pointermove",e=>{if(!stick.hasPointerCapture(e.pointerId))return;const r=stick.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),len=Math.min(34,Math.hypot(dx,dy)),a=Math.atan2(dy,dx);moveStick={x:Math.cos(a)*len/34,y:-Math.sin(a)*len/34};knob.style.transform='translate('+Math.cos(a)*len+'px,'+Math.sin(a)*len+'px)';});
function resetStick(){moveStick={x:0,y:0};knob.style.transform="translate(0,0)";}
stick.addEventListener("pointerup",resetStick);stick.addEventListener("pointercancel",resetStick);
$("sprintBtn").onpointerdown=()=>sprint=true;$("sprintBtn").onpointerup=()=>sprint=false;$("sprintBtn").onpointercancel=()=>sprint=false;
$("jumpBtn").onclick=()=>{if(player.y<=1.71)player.y=2.8;setTimeout(()=>player.y=1.7,300);};
addEventListener("resize",()=>{if(camera&&renderer){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);}});
const mobile=matchMedia("(pointer:coarse)").matches;
$("mobileControls").style.display=mobile?"flex":"none";
if(mobile)$("lookHint").textContent="TOCA E ARRASTA PARA OLHAR";
