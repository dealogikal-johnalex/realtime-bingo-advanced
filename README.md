# Real-time Bingo

A browser-based multiplayer 75-ball bingo app. Players create a room, share its six-character code, join from another browser/device, and play together in real time.

## Requirements
- Node.js 20+
- npm

## Run locally
```bash
npm install
npm run dev
```
Open the Vite URL (normally http://localhost:5173) in multiple browser windows. The API/socket server runs on http://localhost:4000.

## How to play
1. Create a room and choose a display name.
2. Share the room code with other players.
3. The host starts the game.
4. The host draws numbers one at a time. Every connected player sees the same called number.
5. Manual marking is the default: players click a called number on their own card to mark or unmark it. Players can switch to automatic marking at any time.
6. The host chooses a winning pattern before starting: straight line, four corners, blackout, cross, X, postage stamp, or outside frame.
7. Players can chat in the room. Sound effects play for number draws and a winner (each player can mute them).
8. If a player refreshes or temporarily loses connection, their card and marks are retained for up to 30 minutes and restored using a browser session token.

## Storage and realtime behavior
- `localStorage` stores the player's display name, last-used room code, and preferred marking mode (manual by default) on that browser.
- Socket.IO carries live room/player/game/chat events.
- A player token in localStorage lets the server restore the same card and marks after a refresh or temporary disconnect (while the in-memory room still exists).
- The server keeps active rooms in memory. Rooms disappear when the server restarts and are not shared between separate server instances. Disconnected players are retained for up to 30 minutes.
- For persistent rooms, reconnect recovery, or horizontal scaling, add Redis or a database and a Socket.IO adapter. Browser localStorage alone cannot synchronize different users/devices.

## Configuration
Client API/socket URL defaults to `http://localhost:4000`. Set `VITE_SERVER_URL` in `client/.env` when hosting the frontend and backend on different origins.

## Production
Build with `npm run build`, then serve `client/dist` from a static host and run the Node server. Configure `VITE_SERVER_URL` at build time and allow the frontend origin in `server` CORS settings (`CLIENT_ORIGIN`). Use HTTPS/WSS in production.

## Winning patterns
The host selects a pattern in the lobby. Supported patterns are straight line (horizontal, vertical, or diagonal), four corners, blackout, cross (+), X, postage stamp (top-left 2×2), and outside frame. The server validates the player's manually or automatically marked cells against the selected pattern.

## Chat, sound and reconnect
Room chat is broadcast to everyone in the room and the latest 100 messages are retained for that active room. Sound effects use the browser Web Audio API and can be muted per browser. Reconnect recovery uses a local browser token; cards, marks, and room state are restored while the Node server remains running and the 30-minute disconnected-player retention window has not elapsed. This is session recovery, not durable database persistence.
