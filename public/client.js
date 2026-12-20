let THREE=null;
try { THREE=await import("https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js"); }
catch(firstError) {
  try { THREE=await import("https://unpkg.com/three@0.160.0/build/three.module.js"); }
  catch(secondError) { console.error("Three.js CDN indisponível",firstError,secondError); }
}

const $ = id => document.getElementById(id);
const screens=["menu","customizeMenu","playMenu","multiMenu","createMenu","settingsMenu","lobby","game"];
const show=id=>screens.forEach(s=>$(s).classList.toggle("hidden",s!==id));
$("playBtn").onclick=()=>show("playMenu"); $("settingsBtn").onclick=()=>show("settingsMenu"); $("customizeBtn").onclick=()=>show("customizeMenu");
$("soloBtn").onclick=()=>startGame(true); $("multiBtn").onclick=()=>show("multiMenu");
document.querySelectorAll("[data-back]").forEach(b=>b.onclick=()=>show(b.dataset.back));

const customizationDefaults={avatarStyle:"explorer",skinTone:"#c98a6b",shirtColor:"#4f8a4b",pantsColor:"#6b4532",accessoryStyle:"cap",accessoryColor:"#d39b3a"};
let customization={...customizationDefaults};
try{customization={...customizationDefaults,...JSON.parse(localStorage.getItem("boreassico-character")||"{}")};}catch{}
function renderAvatarPreview(){
 const el=$("avatarPreview");if(!el)return;
 for(const key of Object.keys(customization)){const control=$(key);if(control)control.value=customization[key];}
 el.style.setProperty("--skin",customization.skinTone);el.style.setProperty("--shirt",customization.shirtColor);
 el.style.setProperty("--pants",customization.pantsColor);el.style.setProperty("--accessory",customization.accessoryColor);
 el.dataset.style=customization.avatarStyle;el.dataset.accessory=customization.accessoryStyle;
}
["avatarStyle","skinTone","shirtColor","pantsColor","accessoryStyle","accessoryColor"].forEach(id=>{
 $(id).addEventListener("change",()=>{customization[id]=$(id).value;renderAvatarPreview();});
});
$("saveCustomization").onclick=()=>{
 try{localStorage.setItem("boreassico-character",JSON.stringify(customization));$("customizeStatus").textContent="Personagem guardado! As escolhas ficam neste dispositivo.";}
 catch{$("customizeStatus").textContent="Não foi possível guardar neste navegador.";}
};
renderAvatarPreview();

$("createBtn").onclick=()=>show("createMenu");

let socket;
try { socket=io({transports:["websocket","polling"],reconnection:true}); }
catch(e){ console.error(e); }
let myId=null,currentRoom=null,isHost=false,ready=false,solo=false,started=false;
let scene,camera,renderer,clock,worldBuilt=false,keys={},yaw=0,pitch=0,health=100,stamina=100,food=100,water=100;
let player={x:0,y:1.7,z:5},remoteMeshes=new Map(),moveStick={x:0,y:0},sprint=false,velocityY=0,onGround=true;
let myRole="human",elapsed=0,weatherTimer=0,weather="DRY",dayTime=0,damageTimer=0;
let wildDino,waterPatch, fallbackCtx, fallbackCanvas, lastState=0, fallbackMode=false;
const mat=(color,roughness=1)=>THREE?new THREE.MeshStandardMaterial({color,roughness,flatShading:true}):null;
const mats={grass:mat(0x536b42),darkGrass:mat(0x354b32),bark:mat(0x59432c),leaf:mat(0x294a32),leaf2:mat(0x49623b),stone:mat(0x73796b),water:THREE?new THREE.MeshStandardMaterial({color:0x416b75,roughness:.3,transparent:true,opacity:.8}):null,dino:mat(0x56624a),dinoDark:mat(0x333e32),feather:mat(0x7d8b63)};
const voxel=THREE?new THREE.BoxGeometry(1,1,1):null;
function cube(parent,x,y,z,sx,sy,sz,material){if(!THREE||!parent||!material)return null;const m=new THREE.Mesh(voxel,material);m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=true;parent.add(m);return m;}
function buildTree(x,z,scale=1){cube(scene,x,.8*scale,z,.45*scale,1.7*scale,.45*scale,mats.bark);for(let i=0;i<4;i++)cube(scene,x,(1.4+i*.48)*scale,z,.95*scale,(1.2-i*.12)*scale,.95*scale,i%2?mats.leaf:mats.leaf2);}
function buildLusovenator(group,material=mats.dino){
 cube(group,0,1.05,0,1.65,.85,.7,material);cube(group,.95,1.38,0,.8,.55,.5,material);
 cube(group,1.48,1.25,0,.35,.22,.38,mats.dinoDark);cube(group,-1.15,.85,0,1.5,.18,.2,material);
 for(const x of [-.65,.65])for(const z of [-.25,.25]){cube(group,x,.48,z,.32,.85,.3,material);cube(group,x,.12,z,.48,.18,.42,mats.dinoDark);}
 // Sparse proto-feather ridge along neck and tail.
 for(let i=0;i<7;i++)cube(group,-.5+i*.27,1.57+(i%2)*.12,0,.16,.28,.22,mats.feather);
}
function showGraphicsError(message){
 fallbackMode=true;
 fallbackCanvas=$("worldFallback");
 if(!fallbackCtx&&fallbackCanvas)fallbackCtx=fallbackCanvas.getContext("2d");
 if(fallbackCanvas){fallbackCanvas.width=Math.max(1,innerWidth);fallbackCanvas.height=Math.max(1,innerHeight);}
 $("gameError").textContent="Motor 3D indisponível. Modo gráfico alternativo ativo. "+message;
 $("gameError").classList.remove("hidden");
 $("world").classList.add("hidden"); $("worldFallback").classList.remove("hidden");
}
function initWorld(){
 if(worldBuilt)return;worldBuilt=true;
 fallbackCanvas=$("worldFallback");
 fallbackCtx=fallbackCanvas.getContext("2d");
 try{
  if(!THREE)throw new Error("Não foi possível carregar Three.js dos servidores CDN.");
  scene=new THREE.Scene();scene.background=new THREE.Color(0x9ba991);scene.fog=new THREE.FogExp2(0x9ba991,.018);
  camera=new THREE.PerspectiveCamera(76,innerWidth/innerHeight,.1,180);camera.position.set(0,1.7,5);
  renderer=new THREE.WebGLRenderer({canvas:$("world"),antialias:false,powerPreference:"default",failIfMajorPerformanceCaveat:false});
  renderer.domElement.addEventListener("webglcontextlost",e=>{e.preventDefault();renderer=null;showGraphicsError("O navegador perdeu o contexto WebGL.");},{once:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.25)*Number($("quality").value||.75));renderer.setSize(innerWidth,innerHeight);
  scene.add(new THREE.HemisphereLight(0xdde8c8,0x354331,2));
  const sun=new THREE.DirectionalLight(0xffe6bd,2);sun.position.set(-20,35,10);scene.add(sun);
  for(let x=-32;x<=32;x+=2)for(let z=-32;z<=32;z+=2){const h=Math.sin(x*.13)*.22+Math.cos(z*.11)*.2;cube(scene,x,-.25+h,z,2,.5,2,Math.random()>.13?mats.grass:mats.darkGrass);}
  for(let i=0;i<100;i++){let x=(Math.random()-.5)*60,z=(Math.random()-.5)*60;if(Math.abs(x)<5&&Math.abs(z)<7)continue;buildTree(x,z,.65+Math.random()*.7);}
  for(let i=0;i<12;i++)cube(scene,10+i*.9,-.08,-7,.9,.13,12,mats.water);
  waterPatch=new THREE.Mesh(new THREE.PlaneGeometry(12,12),mats.water);waterPatch.rotation.x=-Math.PI/2;waterPatch.position.set(15,-.02,-7);scene.add(waterPatch);
  for(let i=0;i<24;i++){let x=(Math.random()-.5)*45,z=(Math.random()-.5)*45;cube(scene,x,.1,z,.35,.3,.35,mats.stone);}
  wildDino=new THREE.Group();buildLusovenator(wildDino,mat(0x4d6045));wildDino.position.set(-9,0,-13);wildDino.scale.set(1.25,1.25,1.25);scene.add(wildDino);
  clock=new THREE.Clock();
 }catch(err){
  console.error("WebGL init failed",err);renderer=null;
  showGraphicsError(err?.message||"WebGL não suportado.");
 }
 requestAnimationFrame(animate);
}
function drawFallback(){
 if(!fallbackCtx)return;
 const c=fallbackCanvas,ctx=fallbackCtx,w=c.width=innerWidth,h=c.height=innerHeight;
 ctx.fillStyle=weather==="RAIN"?"#536a6a":"#9ba991";ctx.fillRect(0,0,w,h);
 ctx.fillStyle="#657b53";ctx.fillRect(0,h*.48,w,h*.52);
 ctx.fillStyle="#354b32";
 for(let i=0;i<18;i++){const x=((i*173+elapsed*4)% (w+120))-60;const y=h*.42+(i%4)*15;ctx.fillRect(x,y,18, h*.35);ctx.fillRect(x-18,y+12,54,24);ctx.fillRect(x-10,y-12,38,25);}
 ctx.fillStyle="#5b4b37";ctx.fillRect(w*.35,h*.55,w*.3,h*.45);
 ctx.fillStyle="#dce7b0";ctx.font="bold 16px monospace";ctx.fillText("BOREÁSSICO • MODO GRÁFICO DE EMERGÊNCIA",16,30);
 ctx.fillStyle="#1d291d";ctx.fillRect(w*.48,h*.46,8,35);ctx.fillRect(w*.45,h*.5,35,9);
 if(weather==="RAIN"){ctx.strokeStyle="#c7d9d9";for(let i=0;i<90;i++){let x=(i*67+elapsed*130)%w,y=(i*41+elapsed*240)%h;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-5,y+15);ctx.stroke();}}
}
function updateWeather(dt){
 weatherTimer+=dt;dayTime=(dayTime+dt/240)%1;
 if(weatherTimer>65){weatherTimer=0;weather=weather==="DRY"?"RAIN":"DRY";toast(weather==="RAIN"?"MONÇÃO: as planícies estão a inundar.":"A estação seca regressou. Atenção aos incêndios.");}
 $("weather").textContent=weather==="RAIN"?"MONÇÃO • CHUVA TORRENCIAL":"ESTAÇÃO SECA • RISCO DE INCÊNDIO";
 $("temp").textContent=Math.round(21-Math.sin(dayTime*Math.PI*2)*3)+"°C";
 if(waterPatch)waterPatch.position.y=weather==="RAIN"?.08:-.02;
 if(scene){const night=dayTime>.72||dayTime<.2;scene.background.set(night?0x283544:(weather==="RAIN"?0x71878a:0x9ba991));scene.fog.color.copy(scene.background);scene.fog.density=weather==="RAIN"?.027:.018;}
}
function survival(dt){
 food=Math.max(0,food-.12*dt);water=Math.max(0,water-.2*dt);
 if(food===0||water===0){damageTimer+=dt;if(damageTimer>3){health=Math.max(0,health-2);damageTimer=0;}}
 if(health<=0){toast("MORRESTE. A expedição terminou.");started=false;setTimeout(()=>{if(currentRoom)socket?.emit("leaveRoom");currentRoom=null;show("menu");},1800);}
 $("food").textContent=Math.round(food);$("water").textContent=Math.round(water);
}
function animate(){
 requestAnimationFrame(animate);if(!started)return;
 const dt=Math.min(clock?.getDelta?.()||.016,.05);elapsed+=dt;
 let f=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0)+moveStick.y;
 let s=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0)+moveStick.x;
 const len=Math.hypot(f,s)||1;f/=len;s/=len;
 const running=(sprint||keys.ShiftLeft)&&stamina>0;
 const speed=myRole==="dinosaur"?(running?9:5):(running?6.2:3.2);
 player.x+=(Math.sin(yaw)*f+Math.cos(yaw)*s)*speed*dt;
 player.z+=(-Math.cos(yaw)*f+Math.sin(yaw)*s)*speed*dt;
 if(!onGround){velocityY-=18*dt;player.y+=velocityY*dt;if(player.y<=1.7){player.y=1.7;velocityY=0;onGround=true;}}
 stamina=Math.max(0,Math.min(100,stamina+(running&&f? -18:10)*dt));
 survival(dt);updateWeather(dt);
 if(camera){camera.position.set(player.x,player.y,player.z);camera.rotation.order="YXZ";camera.rotation.y=yaw;camera.rotation.x=pitch;}
 if(wildDino){wildDino.rotation.y=Math.sin(elapsed*.3)*.25;const dx=player.x-wildDino.position.x,dz=player.z-wildDino.position.z;const dist=Math.hypot(dx,dz);if(dist<17&&dist>3){wildDino.position.x+=dx/dist*dt*.8;wildDino.position.z+=dz/dist*dt*.8;wildDino.rotation.y=Math.atan2(dx,dz);}if(dist<2.8&&myRole!=="dinosaur"){health=Math.max(0,health-8*dt);}}
 for(const [id,m] of remoteMeshes){if(m.userData.target)m.position.lerp(m.userData.target,.22);}
 $("stamina").textContent=Math.round(stamina);$("health").textContent=Math.round(health);
 if(!solo&&socket?.connected&&performance.now()-lastState>80){socket.emit("playerState",{...player,yaw,hp:health});lastState=performance.now();}
 if(renderer&&!fallbackMode){try{renderer.render(scene,camera);}catch(err){console.error("Render 3D falhou",err);try{renderer.dispose();}catch{}renderer=null;showGraphicsError("Falha ao desenhar o mundo 3D.");}}
 if(!renderer||fallbackMode)drawFallback();
}
function startGame(isSolo=false){
 solo=isSolo;started=true;health=100;stamina=100;food=100;water=100;damageTimer=0;velocityY=0;onGround=true;player={x:0,y:1.7,z:5};yaw=0;pitch=0;myRole=isSolo?"human":(currentRoom?.players?.find(p=>p.id===myId)?.role||"human");player.y=myRole==="dinosaur"?2.45:1.7;
 $("game").classList.remove("hidden");screens.forEach(s=>$(s).classList.add("hidden"));
 $("mobileControls").style.display=matchMedia("(pointer:coarse)").matches?"flex":"none";
 initWorld();$("roleLabel").textContent=myRole==="dinosaur"?"LUSOVENATOR BOREALIS":"SOBREVIVENTE";
 $("toast").textContent=isSolo?"Sobrevive. O ecossistema não está à tua espera.":"Expedição iniciada.";
 requestLandscape();
}
function requestLandscape(){
 if(matchMedia("(pointer:coarse)").matches&&innerWidth<innerHeight){
  $("game").requestFullscreen?.().then(()=>screen.orientation?.lock?.("landscape")).catch(()=>toast("Roda o telemóvel para horizontal para jogar."));
 }else if(!matchMedia("(pointer:coarse)").matches){$("game").requestFullscreen?.().catch(()=>{});}
}
function addRemote(p){
 if(remoteMeshes.has(p.id)||!scene)return;
 const g=new THREE.Group();buildLusovenator(g,mat(p.role==="dinosaur"?0x8c4430:0x526c83));scene.add(g);
 g.position.set(p.x||0,0,p.z||0);remoteMeshes.set(p.id,g);
}
function updateRoom(room){
 currentRoom=room;isHost=room.hostId===myId;$("lobbyCode").textContent=room.code;
 $("lobbyStatus").textContent=room.players.length+" / "+room.maxPlayers+" jogadores • À espera de exploradores...";
 $("players").innerHTML=room.players.map(p=>'<div class="player">'+escapeHtml(p.name)+(p.id===room.hostId?' ★':'')+'<em>'+(p.ready?'✓ PRONTO':'A PREPARAR')+(p.role==="dinosaur"?' • DINOSSAURO':'')+'</em></div>').join("");
 $("startBtn").classList.toggle("hidden",!isHost);$("readyBtn").classList.remove("hidden");
 $("startBtn").disabled=room.players.length<2||room.players.some(p=>!p.ready);
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
if(socket){
 socket.on("connected",d=>myId=d.id);socket.on("roomUpdate",updateRoom);
 socket.on("gameStarted",({room})=>{currentRoom=room;startGame(false);});
 socket.on("playerMoved",p=>{if(!remoteMeshes.has(p.id))addRemote(p);const m=remoteMeshes.get(p.id);if(m){m.userData.target=THREE?new THREE.Vector3(p.x,0,p.z):null;m.rotation.y=p.yaw;}});
 socket.on("playerLeft",id=>{const m=remoteMeshes.get(id);if(m){scene?.remove(m);remoteMeshes.delete(id);}});
 socket.on("disconnect",()=>{if(currentRoom&&!solo)toast("Ligação ao servidor perdida.");});
}
function toast(t){$("toast").textContent=t;setTimeout(()=>{$("toast").textContent="";},3200);}
function createRoom(){if(!socket?.connected)return toast("Servidor ainda não está ligado.");socket.emit("createRoom",{name:$("playerName").value,maxPlayers:$("maxPlayers").value,difficulty:$("difficulty").value,pvp:$("pvp").value==="true",mode:$("mode").value},r=>{if(!r.ok)return toast(r.error);currentRoom=r.room;ready=false;show("lobby");updateRoom(r.room);});}
$("confirmCreate").onclick=createRoom;
function join(code){if(!socket?.connected)return toast("Servidor ainda não está ligado.");socket.emit("joinRoom",{code,name:$("playerName").value},r=>{if(!r.ok)return toast(r.error);currentRoom=r.room;ready=false;show("lobby");updateRoom(r.room);});}
$("joinCodeBtn").onclick=()=>join($("roomCode").value.trim().toUpperCase());
$("browseBtn").onclick=async()=>{const list=$("roomList");list.textContent="A procurar salas...";try{const rooms=await fetch("/api/rooms").then(r=>r.json());list.innerHTML=rooms.length?rooms.map(r=>'<div class="roomCard"><span><b>'+r.code+'</b><br>'+r.players+'/'+r.maxPlayers+' • '+r.difficulty+' • '+(r.mode==="oneDino"?"1 dinossauro":"humanos")+'</span><button data-code="'+r.code+'">ENTRAR</button></div>').join(""):"Nenhuma sala aberta. Cria uma e chama os teus amigos.";list.querySelectorAll("button").forEach(b=>b.onclick=()=>join(b.dataset.code));}catch(e){list.textContent="Não foi possível contactar o servidor.";}}
$("readyBtn").onclick=()=>{ready=!ready;socket?.emit("setReady",ready);$("readyBtn").textContent=ready?"CANCELAR PRONTO":"PRONTO";};
$("startBtn").onclick=()=>socket?.emit("startGame",{},r=>{if(!r.ok)toast(r.error);});
$("leaveLobby").onclick=()=>{socket?.emit("leaveRoom");currentRoom=null;show("multiMenu");};
$("copyCode").onclick=()=>navigator.clipboard?.writeText($("lobbyCode").textContent).then(()=>toast("Código copiado!"));
$("exitGame").onclick=()=>{started=false;solo=false;document.exitFullscreen?.();if(currentRoom)socket?.emit("leaveRoom");currentRoom=null;remoteMeshes.clear();show("menu");};
$("eatBtn").onclick=()=>{food=Math.min(100,food+25);toast("Comeste sementes e fetos. Energia recuperada.");};
$("drinkBtn").onclick=()=>{if(Math.hypot(player.x-15,player.z+7)<12){water=Math.min(100,water+35);toast("Bebeste água do rio. Não parece muito limpa...");}else toast("Procura água no rio ou no delta.");};
$("modsBtn").onclick=()=>$("modsModal").classList.remove("hidden");$("closeMods").onclick=()=>$("modsModal").classList.add("hidden");
$("modFiles").onchange=async e=>{let ok=0;for(const file of [...e.target.files]){if(!file.name.endsWith(".js"))continue;try{const url=URL.createObjectURL(new Blob([await file.text()],{type:"text/javascript"}));const mod=await import(url);if(typeof mod.activate==="function")await mod.activate({THREE,scene,camera,toast});ok++;URL.revokeObjectURL(url);}catch(err){console.error(err);toast("Erro ao carregar "+file.name);}}$("modStatus").textContent=ok+" mod(s) carregado(s). Código JS pode executar ações na página: usa apenas mods de confiança.";};
addEventListener("keydown",e=>{keys[e.code]=true;if(["Space","ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.code))e.preventDefault();});
addEventListener("keyup",e=>keys[e.code]=false);
$("game").addEventListener("click",e=>{if(!matchMedia("(pointer:coarse)").matches&&!e.target.closest("button"))$("game").requestPointerLock?.();});
addEventListener("mousemove",e=>{if(document.pointerLockElement===$("game")){yaw-=e.movementX*.002*Number($("sensitivity").value);pitch=Math.max(-1.35,Math.min(1.35,pitch-e.movementY*.002*Number($("sensitivity").value)));}});
let lookTouch=null;
$("game").addEventListener("touchstart",e=>{const t=[...e.touches].find(t=>t.clientX>innerWidth*.42);if(t)lookTouch={x:t.clientX,y:t.clientY};},{passive:true});
$("game").addEventListener("touchmove",e=>{if(!lookTouch)return;const t=[...e.touches].find(t=>t.clientX>innerWidth*.42);if(!t)return;yaw-=(t.clientX-lookTouch.x)*.006;pitch=Math.max(-1.2,Math.min(1.2,pitch-(t.clientY-lookTouch.y)*.006));lookTouch={x:t.clientX,y:t.clientY};},{passive:true});
$("game").addEventListener("touchend",()=>lookTouch=null);
const stick=$("stick"),knob=$("stickKnob");
stick.addEventListener("pointerdown",e=>stick.setPointerCapture(e.pointerId));
stick.addEventListener("pointermove",e=>{if(!stick.hasPointerCapture(e.pointerId))return;const r=stick.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),len=Math.min(34,Math.hypot(dx,dy)),a=Math.atan2(dy,dx);moveStick={x:Math.cos(a)*len/34,y:-Math.sin(a)*len/34};knob.style.transform='translate('+Math.cos(a)*len+'px,'+Math.sin(a)*len+'px)';});
function resetStick(){moveStick={x:0,y:0};knob.style.transform="translate(0,0)";}
stick.addEventListener("pointerup",resetStick);stick.addEventListener("pointercancel",resetStick);
$("sprintBtn").onpointerdown=()=>sprint=true;$("sprintBtn").onpointerup=()=>sprint=false;$("sprintBtn").onpointercancel=()=>sprint=false;
$("jumpBtn").onclick=()=>{if(onGround){velocityY=7;onGround=false;}};
function resizeGame(){if(camera&&renderer){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);}if(fallbackCanvas&&fallbackCtx){fallbackCanvas.width=Math.max(1,innerWidth);fallbackCanvas.height=Math.max(1,innerHeight);}}
addEventListener("resize",resizeGame);
document.addEventListener("fullscreenchange",()=>setTimeout(resizeGame,80));
$("mobileControls").style.display=matchMedia("(pointer:coarse)").matches?"flex":"none";
if(matchMedia("(pointer:coarse)").matches)$("lookHint").textContent="ARRASTA PARA OLHAR";
