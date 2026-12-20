const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true }, maxHttpBufferSize: 1e6 });
const PORT = process.env.PORT || 3000;
const rooms = new Map();

app.use(express.static(path.join(__dirname, "public")));
app.get("/healthz", (_req, res) => res.json({ ok: true, rooms: rooms.size }));
app.get("/api/rooms", (_req, res) => {
  res.json([...rooms.values()].filter(r => !r.started && r.players.size < r.maxPlayers).map(r => ({
    code:r.code, players:r.players.size, maxPlayers:r.maxPlayers, difficulty:r.difficulty,
    pvp:r.pvp, mode:r.mode, host:r.hostName
  })));
});

const cleanName = v => String(v || "Explorador").replace(/[^\p{L}\p{N} _-]/gu, "").slice(0,18) || "Explorador";
const publicRoom = r => ({
  code:r.code, hostId:r.hostId, hostName:r.hostName, maxPlayers:r.maxPlayers,
  difficulty:r.difficulty, pvp:r.pvp, mode:r.mode, started:r.started,
  players:[...r.players.values()].map(p => ({id:p.id,name:p.name,ready:p.ready,role:p.role}))
});
function emitRoom(r) { io.to(r.code).emit("roomUpdate", publicRoom(r)); }
function leave(socket) {
  const code = socket.data.roomCode;
  if (!code) return;
  const r = rooms.get(code);
  socket.leave(code);
  socket.data.roomCode = null;
  if (!r) return;
  r.players.delete(socket.id);
  if (!r.players.size) rooms.delete(code);
  else {
    io.to(r.code).emit("playerLeft", socket.id);
    if (r.hostId === socket.id) {
      const next = r.players.values().next().value;
      r.hostId = next.id; r.hostName = next.name;
    }
    emitRoom(r);
  }
}
function makeCode() { let c; do { c=crypto.randomBytes(3).toString("hex").toUpperCase(); } while(rooms.has(c)); return c; }

io.on("connection", socket => {
  socket.emit("connected", { id:socket.id });
  socket.on("createRoom", (data={}, ack=()=>{}) => {
    leave(socket);
    const code = makeCode();
    const p = {id:socket.id,name:cleanName(data.name),ready:false,role:"human",x:0,y:0,z:0,yaw:0,hp:100};
    const r = {code,hostId:socket.id,hostName:p.name,maxPlayers:Math.max(2,Math.min(9,Number(data.maxPlayers)||9)),
      difficulty:["easy","normal","hard","extreme"].includes(data.difficulty)?data.difficulty:"normal",
      pvp:!!data.pvp,mode:data.mode==="oneDino"?"oneDino":"humans",players:new Map([[socket.id,p]]),
      started:false,worldSeed:crypto.randomBytes(4).readUInt32BE(0),created:Date.now()};
    rooms.set(code,r); socket.join(code); socket.data.roomCode=code;
    ack({ok:true,room:publicRoom(r)}); emitRoom(r);
  });
  socket.on("joinRoom", ({code,name}={}, ack=()=>{}) => {
    leave(socket);
    const r=rooms.get(String(code||"").toUpperCase());
    if(!r) return ack({ok:false,error:"Sala não encontrada."});
    if(r.started) return ack({ok:false,error:"A partida já começou."});
    if(r.players.size>=r.maxPlayers) return ack({ok:false,error:"Sala cheia."});
    const p={id:socket.id,name:cleanName(name),ready:false,role:"human",x:Math.random()*5,y:0,z:Math.random()*5,yaw:0,hp:100};
    r.players.set(socket.id,p); socket.join(r.code); socket.data.roomCode=r.code;
    ack({ok:true,room:publicRoom(r)}); emitRoom(r);
  });
  socket.on("setReady", (ready, ack=()=>{}) => {
    const r=rooms.get(socket.data.roomCode); if(!r || r.started) return;
    const p=r.players.get(socket.id); if(!p) return;
    p.ready=!!ready; emitRoom(r); ack({ok:true});
  });
  socket.on("startGame", (_data, ack=()=>{}) => {
    const r=rooms.get(socket.data.roomCode);
    if(!r || r.hostId!==socket.id) return ack({ok:false,error:"Só o anfitrião pode iniciar."});
    if(r.players.size<2) return ack({ok:false,error:"É preciso pelo menos mais um jogador real."});
    if([...r.players.values()].some(p=>!p.ready)) return ack({ok:false,error:"Todos têm de carregar em PRONTO."});
    r.started=true;
    const players=[...r.players.values()];
    if(r.mode==="oneDino") {
      const chosen=players[Math.floor(Math.random()*players.length)];
      chosen.role="dinosaur"; chosen.hp=250;
    }
    emitRoom(r);
    io.to(r.code).emit("gameStarted",{room:publicRoom(r),seed:r.worldSeed});
    ack({ok:true});
  });
  socket.on("playerState", state => {
    const r=rooms.get(socket.data.roomCode); if(!r || !r.started) return;
    const p=r.players.get(socket.id); if(!p) return;
    for(const k of ["x","y","z","yaw","hp"]) {
      const n=Number(state?.[k]);
      if(Number.isFinite(n)) p[k]=Math.max(k==="hp"?0:-500,Math.min(k==="hp"?500:500,n));
    }
    socket.to(r.code).emit("playerMoved",{id:socket.id,x:p.x,y:p.y,z:p.z,yaw:p.yaw,hp:p.hp});
  });
  socket.on("leaveRoom",()=>leave(socket));
  socket.on("disconnect",()=>leave(socket));
});

server.listen(PORT,"0.0.0.0",()=>console.log("Boreássico server on "+PORT));