// server.js
const http = require("http");
const WebSocket = require("ws");
const { v4: uuidv4 } = require("uuid");
const express = require("express");
const path = require("path");

const PORT = 3001;

// Express app to serve static files
const app = express();
app.use(express.static(path.join(__dirname, "public"))); // public/ contains index.html, app.js, style.css

// Create HTTP server
const server = http.createServer(app);

// WebSocket server attached to /ws/ path for Nginx
const wss = new WebSocket.Server({ server, path: "/ws/" });
console.log("WebSocket signaling server running on /ws/");

// rooms = { roomId: { host: ws, players: [ws, ws, ...] } }
const rooms = {};

wss.on("connection", (ws) => {
  ws.id = uuidv4();
  ws.roomId = null;

  console.log(`Client connected: ${ws.id}`);

  ws.on("message", (message) => {
    let msg;
    try {
      msg = JSON.parse(message);
    } catch (e) {
      console.warn("Invalid JSON received:", message);
      return;
    }

    // Host creates a room
    if (msg.role === "host") {
      const roomId = uuidv4();
      rooms[roomId] = { host: ws, players: [] };
      ws.roomId = roomId;
      ws.send(JSON.stringify({ roomId }));
      console.log(`Host ${ws.id} created room ${roomId}`);
      return;
    }

    // Player joins a room
    if (msg.join && msg.roomId) {
      const room = rooms[msg.roomId];
      if (!room) {
        ws.send(JSON.stringify({ error: "Room not found" }));
        return;
      }
      ws.roomId = msg.roomId;
      room.players.push(ws);
      console.log(`Player ${ws.id} joined room ${ws.roomId}`);

      // Notify host that a player joined
      if (room.host.readyState === WebSocket.OPEN) {
        room.host.send(JSON.stringify({ ready: true, playerId: ws.id }));
      }
      return;
    }

    // Relay offer/answer/ICE messages
    const room = ws.roomId ? rooms[ws.roomId] : null;
    if (!room) return;

    if (ws === room.host) {
      // Host -> all players
      room.players.forEach((p) => {
        if (p.readyState === WebSocket.OPEN) p.send(message);
      });
    } else {
      // Player -> host
      if (room.host.readyState === WebSocket.OPEN) room.host.send(message);
    }
  });

  ws.on("close", () => {
    console.log(`Client disconnected: ${ws.id}`);
    const room = ws.roomId ? rooms[ws.roomId] : null;
    if (!room) return;

    if (ws === room.host) {
      // Close room for everyone
      room.players.forEach((p) => {
        if (p.readyState === WebSocket.OPEN) p.send(JSON.stringify({ hostLeft: true }));
        p.close();
      });
      delete rooms[ws.roomId];
    } else {
      // Remove player from room
      room.players = room.players.filter((p) => p !== ws);
    }
  });
});

// Start HTTP server
server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});

