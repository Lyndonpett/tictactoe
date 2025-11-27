const socket = new WebSocket("wss://tictactoewhoa.online/ws/");

let pc;
let dataChannel;
let isHost = false;
let board = Array(9).fill(null);
let roomId = null;
let playerId = null;

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const roomInput = document.getElementById("roomInput"); // input for joining room

console.log("app.js loaded!");

// STUN/TURN servers
const iceServers = [
  {
    urls: ["stun:3.20.221.122:3478", "turn:3.20.221.122:3478"],
    username: "tictactoe",
    credential: "1qaz2wsx!QAZ@WSX"
  }
];

socket.onopen = () => {
  statusEl.textContent = "Connected to signaling server";
};

socket.onmessage = async (event) => {
  let msg;

  // Handle Blob messages (Firefox)
  if (event.data instanceof Blob) {
    try { msg = await event.data.text().then(JSON.parse); } 
    catch (e) { console.warn("Invalid JSON received from Blob:", e); return; }
  } else {
    try { msg = JSON.parse(event.data); } 
    catch (e) { console.warn("Invalid JSON received:", event.data); return; }
  }

  console.log("Received signaling message:", msg);

  // Host receives roomId from server
  if (msg.roomId && !isHost && !roomId) {
    roomId = msg.roomId;
    isHost = true;
    statusEl.textContent = `Hosting room: ${roomId}. Waiting for player...`;
    return;
  }

  // Player joined notification for host
  if (msg.ready && isHost) {
    await initPeerConnection(true);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.send(JSON.stringify({ offer, roomId }));
    statusEl.textContent = "Player joined! Sending offer...";
    return;
  }

  // Host offer received by joiner
  if (msg.offer && !isHost) {
    if (!pc) await initPeerConnection(false); // Ensure pc exists
    await pc.setRemoteDescription(new RTCSessionDescription(msg.offer));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket.send(JSON.stringify({ answer, roomId }));
    statusEl.textContent = "Received offer, sending answer...";
    return;
  }

  // Host receives answer from joiner
  if (msg.answer && isHost) {
    await pc.setRemoteDescription(new RTCSessionDescription(msg.answer));
    statusEl.textContent = "Connection established!";
    return;
  }

  // ICE candidates
  if (msg.ice) {
    if (pc) {
      try { await pc.addIceCandidate(msg.ice); } 
      catch (err) { console.error("ICE error:", err); }
    } else {
      console.warn("ICE candidate received before pc exists", msg.ice);
    }
    return;
  }

  if (msg.hostLeft) {
    alert("Host left the game. Room closed.");
    location.reload();
  }
};

async function initPeerConnection(hosting=false) {
  isHost = hosting;
  pc = new RTCPeerConnection({ iceServers });

  if (isHost) {
    dataChannel = pc.createDataChannel("tictactoe");
    setupDataChannel();
  } else {
    pc.ondatachannel = (event) => {
      dataChannel = event.channel;
      setupDataChannel();
    };
  }

  pc.onicecandidate = (event) => {
    if (event.candidate) socket.send(JSON.stringify({ ice: event.candidate, roomId }));
  };
}

function setupDataChannel() {
  dataChannel.onopen = () => statusEl.textContent = "Data channel open!";
  dataChannel.onmessage = (event) => {
    const idx = parseInt(event.data);
    board[idx] = isHost ? "O" : "X";
    renderBoard();
    checkWin();
  };
}

async function hostGame() {
  socket.send(JSON.stringify({ role: "host" }));
}

function joinGame() {
  const joinRoomId = roomInput.value.trim();
  if (!joinRoomId) return alert("Enter a room ID to join!");
  roomId = joinRoomId;
  if (!pc) initPeerConnection(false); // Initialize peer connection for joiner
  socket.send(JSON.stringify({ join: true, roomId }));
  statusEl.textContent = `Joining room: ${roomId}...`;
}

// ===== Board Rendering =====
function renderBoard() {
  boardEl.innerHTML = "";
  board.forEach((cell, idx) => {
    const cellEl = document.createElement("div");
    cellEl.className = "cell";
    cellEl.textContent = cell || "";
    cellEl.onclick = () => makeMove(idx);
    boardEl.appendChild(cellEl);
  });
}

function makeMove(idx) {
  if (board[idx] || !dataChannel || dataChannel.readyState !== "open") return;
  board[idx] = isHost ? "X" : "O";
  dataChannel.send(idx.toString());
  renderBoard();
  checkWin();
}

function checkWin() {
  const wins = [
    [0,1,2],[3,4,5],[6,7,8],
    [0,3,6],[1,4,7],[2,5,8],
    [0,4,8],[2,4,6]
  ];
  for (const [a,b,c] of wins) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      statusEl.textContent = `Player ${board[a]} wins!`;
      return;
    }
  }
  if (!board.includes(null)) statusEl.textContent = "Draw!";
}

renderBoard();

// ===== Button Hooks =====
document.getElementById("hostBtn").onclick = hostGame;
document.getElementById("joinBtn").onclick = joinGame;
