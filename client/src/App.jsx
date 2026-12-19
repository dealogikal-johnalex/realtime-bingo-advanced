import React, { useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { Copy, Users, Trophy, Sparkles, Radio, LogOut, Volume2, VolumeX, Send, MessageCircle, X, ChevronDown, RefreshCw } from 'lucide-react';
import { getWinningCells } from './winningPattern.js';

const SERVER = import.meta.env.VITE_SERVER_URL || (import.meta.env.PROD ? window.location.origin : 'http://localhost:4000');
const socket = io(SERVER, { autoConnect: true });
const letters = ['B','I','N','G','O'];
const patterns = [['straight','Straight line (row, column or diagonal)'],['four-corners','Four corners'],['blackout','Blackout (cover all numbers)'],['cross','Cross (+)'],['x','X pattern'],['postage-stamp','Postage stamp (top-left 2×2)'],['frame','Outside frame']];
const getToken=()=>{let token=localStorage.getItem('bingo_player_token');if(!token){token=crypto.randomUUID();localStorage.setItem('bingo_player_token',token);}return token;};
let sharedAudioContext;
const getAudioContext=()=>{const AudioContextClass=window.AudioContext||window.webkitAudioContext;if(!AudioContextClass)return null;sharedAudioContext ||= new AudioContextClass();return sharedAudioContext;};
const unlockAudio=()=>{try{const context=getAudioContext();if(context?.state==='suspended')context.resume().catch(()=>{});}catch{}};
const playTone=(kind='tap')=>{try{const ctx=getAudioContext();if(!ctx)return;if(ctx.state==='suspended')ctx.resume().catch(()=>{});const osc=ctx.createOscillator(),gain=ctx.createGain();osc.connect(gain);gain.connect(ctx.destination);const now=ctx.currentTime,seq=kind==='win'?[660,880,1100]:kind==='draw'?[520,720]:[440];seq.forEach((f,i)=>osc.frequency.setValueAtTime(f,now+i*.11));gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.12,now+.02);gain.gain.exponentialRampToValueAtTime(.0001,now+seq.length*.12);osc.start(now);osc.stop(now+seq.length*.12+.02);osc.onended=()=>{osc.disconnect();gain.disconnect();};}catch{}};
const playShakeSound=(durationMs=4000)=>{try{const ctx=getAudioContext();if(!ctx)return;if(ctx.state==='suspended')ctx.resume().catch(()=>{});const duration=Math.min(5,Math.max(3,Number(durationMs)/1000||4)),length=Math.ceil(ctx.sampleRate*duration),buffer=ctx.createBuffer(1,length,ctx.sampleRate),samples=buffer.getChannelData(0);for(let i=0;i<length;i++)samples[i]=Math.random()*2-1;const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain(),start=ctx.currentTime;source.buffer=buffer;filter.type='bandpass';filter.frequency.value=950;filter.Q.value=.8;source.connect(filter);filter.connect(gain);gain.connect(ctx.destination);for(let time=.01;time<duration-.06;time+=.055+Math.random()*.065){const pulse=start+time;gain.gain.setValueAtTime(.0001,pulse);gain.gain.exponentialRampToValueAtTime(.32+Math.random()*.16,pulse+.006);gain.gain.exponentialRampToValueAtTime(.0001,pulse+.035+Math.random()*.025);}source.start(start);source.stop(start+duration);source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();};}catch{}};

export default function App() {
  const [name,setName] = useState(localStorage.getItem('bingo_name') || '');
  const [code,setCode] = useState(localStorage.getItem('bingo_room') || '');
  const [room,setRoom] = useState(null);
  const [error,setError] = useState('');
  const [copied,setCopied] = useState(false);
  const [markMode,setMarkMode] = useState(localStorage.getItem('bingo_mark_mode') || 'manual');
  const [soundOn,setSoundOn] = useState(localStorage.getItem('bingo_sound') !== 'off');
  const [chatText,setChatText] = useState('');
  const [typingPlayers,setTypingPlayers] = useState(()=>new Map());
  const [mobileChatOpen,setMobileChatOpen] = useState(false);
  const [aboutOpen,setAboutOpen] = useState(false);
  const [winnerOpen,setWinnerOpen] = useState(false);
  const chatEndRef=useRef(null);
  const typingTimerRef=useRef(null);
  const outgoingTypingRef=useRef(false);
  const lastWinnerRef=useRef(null);
  const [connected,setConnected] = useState(socket.connected);

  useEffect(() => {
    const onConnect=()=>{setConnected(true);const savedRoom=localStorage.getItem('bingo_room'),token=localStorage.getItem('bingo_player_token');if(savedRoom&&token)socket.emit('room:reconnect',{code:savedRoom,playerToken:token,name:localStorage.getItem('bingo_name')||name});};
    const onDisconnect=()=>{setConnected(false);if(typingTimerRef.current)clearTimeout(typingTimerRef.current);typingTimerRef.current=null;outgoingTypingRef.current=false;setTypingPlayers(new Map());};
    const onJoined=data=>{setRoom(data);setCode(data.code);setTypingPlayers(new Map());localStorage.setItem('bingo_room',data.code);setError('');};
    const onUpdate=data=>{setRoom(previous=>{if(soundOn&&data.calledNumbers?.length>(previous?.calledNumbers?.length||0))playTone('draw');if(soundOn&&data.winner&&data.winner.id!==lastWinnerRef.current)playTone('win');lastWinnerRef.current=data.winner?.id||null;return data;});};
    const onDrawing=({durationMs}={})=>{if(soundOn)playShakeSound(durationMs);};
    const onError=message=>setError(message);
    const onTyping=({playerId,name,typing}={})=>{if(!playerId)return;setTypingPlayers(current=>{const next=new Map(current);if(typing)next.set(playerId,name||'A player');else next.delete(playerId);return next;});};
    socket.on('connect',onConnect);socket.on('disconnect',onDisconnect);socket.on('room:joined',onJoined);socket.on('room:update',onUpdate);socket.on('game:drawing',onDrawing);socket.on('app:error',onError);socket.on('chat:typing',onTyping);
    if(socket.connected)onConnect();
    return ()=>{socket.off('connect',onConnect);socket.off('disconnect',onDisconnect);socket.off('room:joined',onJoined);socket.off('room:update',onUpdate);socket.off('game:drawing',onDrawing);socket.off('app:error',onError);socket.off('chat:typing',onTyping);};
  },[soundOn,name]);
  const playerToken=localStorage.getItem('bingo_player_token');
  const me = room?.players.find(p=>p.id===playerToken);
  const playerColorIndexes = useMemo(()=>new Map((room?.players||[]).map((player,index)=>[player.id,index])),[room?.players]);
  const getPlayerChatHue=playerId=>`${((playerColorIndexes.get(playerId)??0)*360/Math.max(room?.players.length||1,1)).toFixed(1)}deg`;
  const typingNames = [...typingPlayers.entries()].filter(([id])=>id!==playerToken&&room?.players.some(player=>player.id===id)).map(([,playerName])=>playerName);
  const typingLabel=typingNames.length===1?`${typingNames[0]} is typing…`:typingNames.length===2?`${typingNames[0]} and ${typingNames[1]} are typing…`:typingNames.length?'Several players are typing…':'';
  const winningPlayer = room?.players.find(player=>player.id===room.winner?.id);
  const winningCells = useMemo(
    ()=>winningPlayer?getWinningCells(winningPlayer.card,winningPlayer.markedNumbers,room?.pattern):[],
    [winningPlayer,room?.pattern]
  );
  const winningCellSet = new Set(winningCells.map(([r,c])=>`${r}-${c}`));
  const winningPattern = patterns.find(([value])=>value===room?.pattern)?.[1]||'Straight line (row, column or diagonal)';
  const isHost = room?.hostId===playerToken;
  const called = useMemo(()=>new Set(room?.calledNumbers || []),[room?.calledNumbers]);
  const marked = useMemo(()=>new Set(me?.markedNumbers || []),[me?.markedNumbers]);
  useEffect(() => {
    if (!room || room.status !== 'playing' || markMode !== 'auto' || !me) return;
    (room.calledNumbers || []).forEach(number => {
      if (!marked.has(number)) socket.emit('game:mark', { number, marked: true });
    });
  }, [room?.calledNumbers, room?.status, markMode, me?.id, me?.markedNumbers]);
  const setMode = mode => { setMarkMode(mode); localStorage.setItem('bingo_mark_mode', mode); };
  const toggleMark = value => {
    if (value === 'FREE' || !called.has(value) || room?.status !== 'playing' || markMode === 'auto') return;
    socket.emit('game:mark', { number: value, marked: !marked.has(value) });
  };
  const saveName = value => {setName(value);localStorage.setItem('bingo_name',value);};
  const create = () => {setError('');socket.emit('room:create',{name,playerToken:getToken()});};
  const join = () => {setError('');socket.emit('room:join',{name,code,playerToken:getToken()});};
  const stopTyping=()=>{if(typingTimerRef.current)clearTimeout(typingTimerRef.current);typingTimerRef.current=null;if(outgoingTypingRef.current){outgoingTypingRef.current=false;if(socket.connected)socket.emit('chat:typing',{typing:false});}};
  const updateChatText=event=>{const value=event.target.value;setChatText(value);if(typingTimerRef.current)clearTimeout(typingTimerRef.current);if(value.trim()){if(!outgoingTypingRef.current&&socket.connected){outgoingTypingRef.current=true;socket.emit('chat:typing',{typing:true});}typingTimerRef.current=setTimeout(()=>{typingTimerRef.current=null;stopTyping();},1000);}else stopTyping();};
  const leave = () => {stopTyping();socket.emit('room:leave');setRoom(null);setTypingPlayers(new Map());localStorage.removeItem('bingo_room');localStorage.removeItem('bingo_player_token');localStorage.removeItem('bingo_mark_mode');setMarkMode('manual');};
  const copyCode = async () => {try {await navigator.clipboard.writeText(room.code);setCopied(true);setTimeout(()=>setCopied(false),1400);} catch {setError('Could not copy automatically. Select the room code to copy it.');}};
  const markCell = value => value==='FREE' || marked.has(value);
  const toggleSound=()=>{const next=!soundOn;setSoundOn(next);localStorage.setItem('bingo_sound',next?'on':'off');if(next)playTone('tap');};
  const sendChat=e=>{e.preventDefault();stopTyping();if(!chatText.trim())return;socket.emit('chat:send',{message:chatText});setChatText('');};
  const choosePattern=value=>socket.emit('game:pattern',{pattern:value});
  useEffect(()=>{chatEndRef.current?.scrollIntoView({behavior:'smooth'});},[room?.messages?.length]);
  useEffect(()=>{
    if(!mobileChatOpen)return;
    const closeOnEscape=event=>{if(event.key==='Escape')setMobileChatOpen(false);};
    window.addEventListener('keydown',closeOnEscape);
    return ()=>window.removeEventListener('keydown',closeOnEscape);
  },[mobileChatOpen]);
  useEffect(()=>{
    if(!aboutOpen)return;
    const closeOnEscape=event=>{if(event.key==='Escape')setAboutOpen(false);};
    window.addEventListener('keydown',closeOnEscape);
    return ()=>window.removeEventListener('keydown',closeOnEscape);
  },[aboutOpen]);
  useEffect(()=>{
    if(room?.status==='finished'&&room.winner)setWinnerOpen(true);
    else setWinnerOpen(false);
  },[room?.status,room?.winner?.id]);
  useEffect(()=>{
    if(!winnerOpen)return;
    const closeOnEscape=event=>{if(event.key==='Escape')setWinnerOpen(false);};
    window.addEventListener('keydown',closeOnEscape);
    return ()=>window.removeEventListener('keydown',closeOnEscape);
  },[winnerOpen]);

  return <main className="shell" onPointerDownCapture={unlockAudio} onKeyDownCapture={unlockAudio}>
    <header className="topbar"><a className="brand" href="#"><span className="brand-icon">B</span><span>Bingo<span className="brand-light">Together</span></span></a><div className="status"><i className={connected?'online':'offline'}/>{connected?'Connected':'Reconnecting…'}</div></header>
    {!room ? <section className="landing">
      <div className="hero"><div className="eyebrow"><Sparkles size={15}/> MULTIPLAYER BINGO</div><h1>Good times.<br/><span>One number at a time.</span></h1><p>Create a room, invite your friends, and play bingo together in real time — wherever everyone is.</p>
        <div className="join-card"><label>Your display name</label><input value={name} onChange={e=>saveName(e.target.value)} placeholder="e.g. Alex" maxLength={20}/><div className="card-divider"/><button className="primary" disabled={!name.trim()||!connected} onClick={create}>Create a room <span>→</span></button><div className="or"><span/>OR<span/></div><label>Have a room code?</label><div className="join-row"><input value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="ENTER CODE" maxLength={6}/><button className="secondary" disabled={!name.trim()||code.trim().length!==6||!connected} onClick={join}>Join</button></div>{error&&<div className="error">{error}</div>}</div>
        <div className="feature-row"><span><Radio size={16}/> Live number calling</span><span><Users size={16}/> Up to 30 players</span><span><Trophy size={16}/> First to BINGO</span></div>
      </div><div className="preview"><div className="preview-glow"/><div className="mini-card"><div className="mini-head">{letters.map(l=><b key={l}>{l}</b>)}</div>{Array.from({length:25},(_,i)=><div key={i} className={`mini-cell ${[1,7,12,18,23].includes(i)?'hit':''} ${i===12?'free':''}`}>{i===12?'★':[8,21,4,13,11,2,6,9,1,14,3,10,5,12,7,15,2,4,8,13,6,9,1,11,3][i]}</div>)}</div><div className="float-tag tag-one">✦ LET'S PLAY!</div><div className="float-tag tag-two">BINGO! 🏆</div></div>
    </section> : <section className="game">
      <div className="game-head"><div><div className="eyebrow">ROOM CODE</div><div className="room-code" onClick={copyCode}>{room.code}<button title="Copy room code"><Copy size={15}/></button>{copied&&<small>Copied!</small>}</div></div><div className="head-actions"><button className="sound-toggle" onClick={toggleSound} title={soundOn?"Mute sounds":"Enable sounds"}>{soundOn?<Volume2 size={16}/>:<VolumeX size={16}/>}</button><span className="player-count"><Users size={16}/>{room.players.length} players</span><button className="leave" onClick={leave}><LogOut size={15}/> Leave</button></div></div>
      <div className="game-layout"><div className="board-panel"><div className="section-title"><div><h2>Your bingo card</h2><p>{markMode==='manual'?'Click a called number on your card to mark or unmark it.':'Called numbers are marked automatically.'}</p></div><span className={`game-state ${room.status}`}>{room.status==='lobby'?'WAITING':room.status==='playing'?'LIVE':'FINISHED'}</span></div>
        {room.status==='lobby'&&<div className="lobby-card-tools"><span>Want a different card?</span><button type="button" disabled={!connected} onClick={()=>socket.emit('game:card-change')}><RefreshCw size={14}/> Change card</button></div>}
        {isHost&&room.status==='lobby'&&<div className="pattern-picker"><label htmlFor="winning-pattern">Winning pattern</label><div className="pattern-select"><select id="winning-pattern" value={room.pattern||'straight'} onChange={e=>choosePattern(e.target.value)}>{patterns.map(([value,label])=><option value={value} key={value}>{label}</option>)}</select><ChevronDown size={16} aria-hidden="true"/></div></div>}
        {!isHost&&<div className="pattern-note">Winning pattern: <b>{patterns.find(([v])=>v===room.pattern)?.[1]||'Straight line'}</b></div>}
        <div className="mark-mode"><span>Marking mode</span><div><button className={markMode==='manual'?'selected':''} onClick={()=>setMode('manual')}>Manual <small>DEFAULT</small></button><button className={markMode==='auto'?'selected':''} onClick={()=>setMode('auto')}>Automatic</button></div></div>
        {me&&<div className="bingo-card"><div className="bingo-head">{letters.map(l=><div key={l}>{l}</div>)}</div><div className="bingo-grid">{me.card.flatMap((row,r)=>row.map((value,c)=><button type="button" key={`${r}-${c}`} onClick={()=>toggleMark(value)} disabled={value==='FREE'||!called.has(value)||room.status!=='playing'||markMode==='auto'} className={`bingo-cell ${markCell(value)?'marked':''} ${value==='FREE'?'free':''} ${called.has(value)&&!marked.has(value)&&markMode==='manual'&&room.status==='playing'?'markable':''}`} title={value==='FREE'?'Free space':called.has(value)?(marked.has(value)?'Click to unmark':'Click to mark'):'Waiting for this number'}><span>{value==='FREE'?'★':value}</span></button>))}</div></div>}
        {room.status==='lobby'&&<div className="waiting"><div className="avatar-stack">{room.players.slice(0,5).map((p,i)=><span key={p.id} style={{zIndex:5-i}}>{p.name[0]?.toUpperCase()}</span>)}</div><div><b>Waiting for everyone</b><p>Share the room code to invite players.</p></div>{isHost&&<button className="primary start" onClick={()=>socket.emit('game:start')}>Start game →</button>}</div>}
        {room.status==='playing'&&<div className="claim-wrap"><button className="claim" onClick={()=>socket.emit('game:claim')}>✦ &nbsp; CLAIM BINGO!</button><small>Complete the selected pattern: {patterns.find(([v])=>v===room.pattern)?.[1]||"Straight line"}.</small></div>}
        {room.status==='finished'&&<div className="winner"><Trophy size={25}/><div><b>{room.winner?.name} wins!</b><p>Congratulations! That’s a BINGO.</p></div>{isHost&&<button className="primary" onClick={()=>socket.emit('game:play-again')}>Play again</button>}</div>}
      </div><aside className="sidebar"><div className="draw-panel"><div className="section-title"><div><h3>Number caller</h3><p>{room.status==='lobby'?'Ready when you are':room.status==='finished'?'Game complete':'Numbers called'}</p></div><Radio size={19}/></div><div className={`current-ball ${room.drawing?'shaking':''}`}>{room.currentNumber?<><small>{'BINGO'[Math.ceil(room.currentNumber/15)-1]}</small><strong>{room.currentNumber}</strong></>:<span>—</span>}</div>{isHost&&room.status==='playing'&&<button className="primary draw" disabled={room.drawing||room.calledNumbers.length>=75} onClick={()=>socket.emit('game:draw')}>{room.drawing?'Shaking the balls…':'Draw next number'}</button>}{!isHost&&room.status==='playing'&&<div className="host-note">{room.drawing?'The host is shaking the balls…':'The host is calling the numbers.'}</div>}<div className="called-count">{room.calledNumbers.length} of 75 numbers called</div></div>
        <div className="players-panel"><h3>Players <span>{room.players.length}</span></h3>{room.players.map((p,i)=><div className="player" key={p.id}><span className="player-avatar" style={{'--chat-hue':getPlayerChatHue(p.id)}}>{p.name[0]?.toUpperCase()}</span><span>{p.name}{p.id===room.hostId&&<small>HOST</small>}{p.connected===false&&<small className="offline-label">RECONNECTING</small>}</span>{p.id===playerToken&&<em>You</em>}</div>)}</div>
      </aside></div>
      <div className={`chat-panel ${mobileChatOpen?'mobile-chat-open':'mobile-chat-closed'}`}><div className="section-title"><div><h3><MessageCircle size={16}/> Room chat</h3><p>Messages are shared with everyone in this room</p></div><div className="chat-heading-actions"><span>{room.messages?.length||0}</span><button className="mobile-chat-close" type="button" onClick={()=>setMobileChatOpen(false)} aria-label="Close room chat"><X size={17}/></button></div></div><div className="chat-messages">{(room.messages||[]).map(msg=><div className={`chat-message ${msg.playerId===me?.id?'mine':''}`} key={msg.id} style={{'--chat-hue':getPlayerChatHue(msg.playerId)}}><b>{msg.name}</b><p>{msg.message}</p></div>)}{!(room.messages||[]).length&&<div className="chat-empty">Say hello to the room 👋</div>}<div ref={chatEndRef}/></div>{typingLabel&&<div className="typing-indicator" aria-live="polite"><span className="typing-dots" aria-hidden="true"><i/><i/><i/></span><span>{typingLabel}</span></div>}<form className="chat-form" onSubmit={sendChat}><input value={chatText} onChange={updateChatText} onBlur={stopTyping} placeholder="Write a message…" maxLength={240}/><button type="submit" disabled={!chatText.trim()}><Send size={16}/></button></form></div>
      <button className="mobile-chat-launcher" type="button" onClick={()=>setMobileChatOpen(open=>!open)} aria-label={mobileChatOpen?'Close room chat':'Open room chat'} title="Room chat"><MessageCircle size={22}/></button>
      <div className="called-panel"><div className="section-title"><div><h3>Called numbers</h3><p>Mark called numbers by clicking them on your card</p></div><b>{room.calledNumbers.length}/75</b></div><div className="number-grid">{Array.from({length:75},(_,i)=>i+1).map(n=><span key={n} className={called.has(n)?'called':''}>{n}</span>)}</div></div>
      {error&&<div className="toast" onClick={()=>setError('')}>{error} <b>×</b></div>}
    </section>}
    <footer><button className="about-trigger" onClick={()=>setAboutOpen(true)}>Made with ❤️</button><span>•</span> Bingo Together © {new Date().getFullYear()} by <a className="footer-credit-link" href="https://johnalexladra.com" target="_blank" rel="noopener noreferrer">John Alex Ladra</a></footer>
    {aboutOpen&&<div className="about-backdrop" onClick={()=>setAboutOpen(false)}>
      <section className="about-dialog" role="dialog" aria-modal="true" aria-labelledby="about-title" onClick={event=>event.stopPropagation()}>
        <button className="about-close" onClick={()=>setAboutOpen(false)} aria-label="Close About us dialog" autoFocus><X size={18}/></button>
        <div className="eyebrow"><Sparkles size={15}/> OUR STORY</div>
        <h2 id="about-title">About us</h2>
        <p>Bingo Together was made to bring friends closer, one number at a time. Create a room, invite your people, and enjoy game night wherever everyone is.</p>
        <div className="about-credit"><span>Developed with care by</span><strong>Marjorie & John Alex Ladra</strong></div>
        <div className="about-thanks"><h3>With many thanks to our friends</h3><ul>{['Ranne Aiko & special someone','Hg Villaver','Marie Jane & Fred Elivera','Nheille & Apple Pasaje','Romelyn'].map(friend=><li key={friend}>{friend}</li>)}</ul></div>
      </section>
    </div>}
    {winnerOpen&&room?.winner&&winningPlayer&&<div className="winner-backdrop" onClick={()=>setWinnerOpen(false)}>
      <div className="confetti-layer" aria-hidden="true">{Array.from({length:36},(_,index)=><span className="confetti-piece" key={index} style={{'--confetti-left':`${(index*43)%100}%`,'--confetti-delay':`${(index%9)*0.08}s`,'--confetti-duration':`${2.8+(index%5)*0.22}s`,'--confetti-hue':`${(index*47)%360}`,'--confetti-drift':`${((index%7)-3)*35}px`}} />)}</div>
      <section className="winner-dialog" role="dialog" aria-modal="true" aria-labelledby="winner-title" onClick={event=>event.stopPropagation()}>
        <button className="about-close" onClick={()=>setWinnerOpen(false)} aria-label="Close winner dialog" autoFocus><X size={18}/></button>
        <div className="eyebrow"><Trophy size={15}/> BINGO!</div>
        <h2 id="winner-title">{room.winner.name} wins!</h2>
        <p className="winner-pattern">Winning pattern: <strong>{winningPattern}</strong></p>
        <div className="winner-card" aria-label={`${room.winner.name}'s winning bingo card`}>
          <div className="winner-card-head">{letters.map(letter=><span key={letter}>{letter}</span>)}</div>
          <div className="winner-card-grid">{winningPlayer.card.flatMap((row,r)=>row.map((value,c)=>{
            const isWinningCell=winningCellSet.has(`${r}-${c}`);
            const isMarked=value==='FREE'||winningPlayer.markedNumbers.includes(value);
            return <span key={`${r}-${c}`} className={`winner-card-cell ${isMarked?'is-marked':''} ${isWinningCell?'is-winning':''}`}>{value==='FREE'?'★':value}</span>;
          }))}</div>
        </div>
        <p className="winner-caption">The highlighted cells complete the winning pattern.</p>
        <div className="winner-actions">
          {isHost&&<button className="primary" onClick={()=>{setWinnerOpen(false);socket.emit('game:play-again');}}>Play again</button>}
          <button className="winner-close" onClick={()=>setWinnerOpen(false)}>Close</button>
        </div>
      </section>
    </div>}
  </main>;
}