import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { randomInt, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = express();
const httpServer = createServer(app);
const port = Number(process.env.PORT || 4000);
const allowed = process.env.CLIENT_ORIGIN
  ? process.env.CLIENT_ORIGIN.split(',').map(origin => origin.trim())
  : (process.env.NODE_ENV === 'production' ? true : 'http://localhost:5173');
app.use(cors({ origin: allowed, credentials: true }));
app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'realtime-bingo' }));
const io = new Server(httpServer, { cors: { origin: allowed, methods: ['GET', 'POST'] } });

const rooms = new Map();
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeCode = () => Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
const cleanName = value => String(value || '').trim().replace(/[<>]/g, '').slice(0, 20);
const patterns = ['straight', 'four-corners', 'blackout', 'cross', 'x', 'postage-stamp', 'frame'];
const roomView = room => ({
  code: room.code, hostId: room.hostId, status: room.status, pattern: room.pattern,
  players: [...room.players.values()].map(({ id, name, card, markedNumbers, connected }) => ({ id, name, card, markedNumbers: [...markedNumbers], connected })),
  calledNumbers: room.calledNumbers, currentNumber: room.calledNumbers.at(-1) || null,
  drawing: room.drawing,
  winner: room.winner, messages: room.messages
});
const emitRoom = room => io.to(room.code).emit('room:update', roomView(room));
const makeCard = () => {
  const ranges = [[1,15],[16,30],[31,45],[46,60],[61,75]];
  const columns = ranges.map(([min,max]) => {
    const pool = Array.from({length:max-min+1},(_,i)=>min+i), out=[];
    while(out.length<5) out.push(pool.splice(randomInt(pool.length),1)[0]);
    return out;
  });
  const card=Array.from({length:5},(_,r)=>Array.from({length:5},(_,c)=>columns[c][r]));
  card[2][2]='FREE'; return card;
};
const hasBingo = (card, markedNumbers, pattern) => {
  const marked = new Set(markedNumbers);
  const isMarked = (r,c) => card[r][c] === 'FREE' || marked.has(card[r][c]);
  let cells=[];
  if(pattern==='four-corners') cells=[[0,0],[0,4],[4,0],[4,4]];
  else if(pattern==='blackout') cells=Array.from({length:25},(_,i)=>[Math.floor(i/5),i%5]);
  else if(pattern==='cross') cells=[...Array.from({length:5},(_,i)=>[2,i]),...Array.from({length:5},(_,i)=>[i,2])];
  else if(pattern==='x') cells=[...Array.from({length:5},(_,i)=>[i,i]),...Array.from({length:5},(_,i)=>[i,4-i])];
  else if(pattern==='postage-stamp') cells=[[0,0],[0,1],[1,0],[1,1]];
  else if(pattern==='frame') cells=Array.from({length:25},(_,i)=>[Math.floor(i/5),i%5]).filter(([r,c])=>r===0||r===4||c===0||c===4);
  if(cells.length) return cells.every(([r,c])=>isMarked(r,c));
  const lines=[];
  for(let i=0;i<5;i++){
    lines.push(Array.from({length:5},(_,j)=>[i,j]));
    lines.push(Array.from({length:5},(_,j)=>[j,i]));
  }
  lines.push(Array.from({length:5},(_,i)=>[i,i]),Array.from({length:5},(_,i)=>[i,4-i]));
  return lines.some(line=>line.every(([r,c])=>isMarked(r,c)));
};
const error=(socket,message)=>socket.emit('app:error',message);
const attachPlayer=(socket,room,player)=>{
  player.connected=true; player.socketId=socket.id; player.disconnectAt=null;
  socket.join(room.code); socket.data.roomCode=room.code; socket.data.playerId=player.id;
  socket.emit('room:joined',roomView(room)); emitRoom(room);
};
const removePlayer=(room,id)=>{
  room.players.delete(id);
  if(room.hostId===id && room.players.size) room.hostId=room.players.keys().next().value;
  if(!room.players.size) rooms.delete(room.code); else emitRoom(room);
};

io.on('connection',socket=>{
  socket.on('room:create',({name,playerToken}={})=>{
    const playerName=cleanName(name);
    if(!playerName) return error(socket,'Enter a display name first.');
    const id=String(playerToken||randomUUID());
    let code; do{code=makeCode();}while(rooms.has(code));
    const player={id,name:playerName,card:makeCard(),markedNumbers:new Set(),connected:true,socketId:socket.id};
    const room={code,hostId:id,status:'lobby',pattern:'straight',players:new Map([[id,player]]),calledNumbers:[],winner:null,messages:[],typingPlayers:new Set(),drawing:false,drawTimer:null};
    rooms.set(code,room); attachPlayer(socket,room,player);
  });

  socket.on('room:join',({code,name,playerToken}={})=>{
    const roomCode=String(code||'').trim().toUpperCase(), playerName=cleanName(name), room=rooms.get(roomCode);
    if(!playerName) return error(socket,'Enter a display name first.');
    if(!room) return error(socket,'Room not found. Check the code and try again.');
    if(room.status!=='lobby') return error(socket,'This game has already started.');
    if(room.players.size>=30) return error(socket,'This room is full (30 players max).');
    if([...room.players.values()].some(p=>p.name.toLowerCase()===playerName.toLowerCase() && p.id!==playerToken)) return error(socket,'That display name is already in use in this room.');
    const id=String(playerToken||randomUUID());
    const player={id,name:playerName,card:makeCard(),markedNumbers:new Set(),connected:true,socketId:socket.id};
    room.players.set(id,player); attachPlayer(socket,room,player);
  });

  socket.on('room:reconnect',({code,playerToken,name}={})=>{
    const room=rooms.get(String(code||'').toUpperCase()), player=room?.players.get(String(playerToken||''));
    if(!room||!player) return error(socket,'Your previous game session is no longer available. Join the room again.');
    if(room.typingPlayers.delete(player.id))io.to(room.code).emit('chat:typing',{playerId:player.id,typing:false});
    const previousSocketId=player.socketId; player.socketId=null; if(previousSocketId && previousSocketId!==socket.id) io.sockets.sockets.get(previousSocketId)?.disconnect(true);
    if(name) player.name=cleanName(name)||player.name;
    attachPlayer(socket,room,player);
  });

  socket.on('room:leave',()=>{
    const room=rooms.get(socket.data.roomCode), id=socket.data.playerId;
    if(room&&id){
      if(room.typingPlayers.delete(id))io.to(room.code).emit('chat:typing',{playerId:id,typing:false});
      socket.leave(room.code);removePlayer(room,id);
    }
    socket.data.roomCode=null;socket.data.playerId=null;
  });

  socket.on('game:card-change',()=>{
    const room=rooms.get(socket.data.roomCode), player=room?.players.get(socket.data.playerId);
    if(!room||!player)return;
    if(room.status!=='lobby')return error(socket,'You can only change your card before the game starts.');
    player.card=makeCard();player.markedNumbers=new Set();emitRoom(room);
  });

  socket.on('game:pattern',({pattern}={})=>{
    const room=rooms.get(socket.data.roomCode);
    if(!room||room.hostId!==socket.data.playerId) return error(socket,'Only the host can change the winning pattern.');
    if(room.status!=='lobby'||!patterns.includes(pattern)) return;
    room.pattern=pattern; emitRoom(room);
  });

  socket.on('game:start',()=>{
    const room=rooms.get(socket.data.roomCode);
    if(!room||room.hostId!==socket.data.playerId) return error(socket,'Only the host can start the game.');
    if(room.status!=='lobby') return;
    room.status='playing'; emitRoom(room);
  });

  socket.on('game:draw',()=>{
    const room=rooms.get(socket.data.roomCode);
    if(!room||room.hostId!==socket.data.playerId) return error(socket,'Only the host can draw numbers.');
    if(room.status!=='playing'||room.calledNumbers.length>=75||room.winner||room.drawing)return;
    const delay=randomInt(3000,5001);
    room.drawing=true;
    io.to(room.code).emit('game:drawing',{durationMs:delay});
    emitRoom(room);
    room.drawTimer=setTimeout(()=>{
      room.drawTimer=null;
      if(rooms.get(room.code)!==room||!room.drawing)return;
      room.drawing=false;
      if(room.status!=='playing'||room.calledNumbers.length>=75||room.winner){emitRoom(room);return;}
      const remaining=Array.from({length:75},(_,i)=>i+1).filter(n=>!room.calledNumbers.includes(n));
      room.calledNumbers.push(remaining[randomInt(remaining.length)]); emitRoom(room);
    },delay);
  });

  socket.on('game:mark',({number,marked}={})=>{
    const room=rooms.get(socket.data.roomCode), player=room?.players.get(socket.data.playerId);
    if(!room||!player||room.status!=='playing'||!Number.isInteger(number)||!room.calledNumbers.includes(number))return;
    if(marked)player.markedNumbers.add(number);else player.markedNumbers.delete(number);
    emitRoom(room);
  });

  socket.on('game:claim',()=>{
    const room=rooms.get(socket.data.roomCode), player=room?.players.get(socket.data.playerId);
    if(!room||!player||room.status!=='playing')return error(socket,'You cannot claim BINGO right now.');
    if(!hasBingo(player.card,player.markedNumbers,room.pattern))return error(socket,'Not yet! Your card does not match the selected winning pattern.');
    room.winner={id:player.id,name:player.name};room.status='finished';emitRoom(room);
  });

  socket.on('game:play-again',()=>{
    const room=rooms.get(socket.data.roomCode);
    if(!room||room.hostId!==socket.data.playerId)return error(socket,'Only the host can start a new round.');
    if(room.drawTimer)clearTimeout(room.drawTimer);
    room.drawTimer=null;room.drawing=false;
    room.status='lobby';room.calledNumbers=[];room.winner=null;
    for(const p of room.players.values()){p.card=makeCard();p.markedNumbers=new Set();}
    emitRoom(room);
  });

  socket.on('chat:send',({message}={})=>{
    const room=rooms.get(socket.data.roomCode), player=room?.players.get(socket.data.playerId);
    const body=String(message||'').trim().replace(/[<>]/g,'').slice(0,240);
    if(!room||!player||!body)return;
    if(room.typingPlayers.delete(player.id))io.to(room.code).emit('chat:typing',{playerId:player.id,typing:false});
    room.messages.push({id:randomUUID(),playerId:player.id,name:player.name,message:body,at:Date.now()});
    room.messages=room.messages.slice(-100);emitRoom(room);
  });

  socket.on('chat:typing',({typing}={})=>{
    const room=rooms.get(socket.data.roomCode), player=room?.players.get(socket.data.playerId);
    if(!room||!player)return;
    const isTyping=Boolean(typing), wasTyping=room.typingPlayers.has(player.id);
    if(isTyping===wasTyping)return;
    if(isTyping)room.typingPlayers.add(player.id);
    else room.typingPlayers.delete(player.id);
    socket.to(room.code).emit('chat:typing',{playerId:player.id,name:player.name,typing:isTyping});
  });

  socket.on('disconnect',()=>{
    const room=rooms.get(socket.data.roomCode),player=room?.players.get(socket.data.playerId);
    if(!room||!player||player.socketId!==socket.id)return;
    if(room.typingPlayers.delete(player.id))io.to(room.code).emit('chat:typing',{playerId:player.id,typing:false});
    player.connected=false;player.socketId=null;player.disconnectAt=Date.now();
    const disconnectedAt=player.disconnectAt;
    emitRoom(room);
    // Retain disconnected player/card for 30 minutes so a browser refresh or network drop can recover.
    setTimeout(()=>{const current=rooms.get(room.code),p=current?.players.get(player.id);if(p&&!p.connected&&p.disconnectAt===disconnectedAt)removePlayer(current,player.id);},30*60*1000);
  });
});

if (process.env.NODE_ENV === 'production') {
  const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..', 'client/dist');
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

httpServer.listen(port,()=>console.log(`Bingo server listening on http://localhost:${port}`));
