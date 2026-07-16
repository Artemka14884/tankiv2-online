const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(express.static('public'));

const players = {};
const obstacles = [];
const MATCH_DURATION = 10 * 60 * 1000; // 10 минут

// Генерация препятствий
for (let i = 0; i < 45; i++) {
  obstacles.push({
    x: 50 + Math.random() * 1550,
    y: 50 + Math.random() * 950,
    w: 40 + Math.random() * 160,
    h: 20 + Math.random() * 80
  });
}

io.on('connection', (socket) => {
  if (Object.keys(players).length >= 12) return socket.disconnect(true);

  players[socket.id] = {
    id: socket.id,
    x: 150 + Math.random() * 1300,
    y: 150 + Math.random() * 700,
    angle: 0,
    turretAngle: 0,
    colorBody: '#00aa00',
    colorTurret: '#006600',
    nickname: 'Tank' + Math.floor(100 + Math.random()*900),
    health: 100,
    kills: 0,
    deaths: 0
  };

  socket.emit('init', { 
    players, 
    obstacles, 
    myId: socket.id, 
    matchStart: Date.now() 
  });

  socket.broadcast.emit('newPlayer', players[socket.id]);

  socket.on('update', (data) => {
    if (players[socket.id]) {
      Object.assign(players[socket.id], data);
      socket.broadcast.emit('playerUpdate', players[socket.id]);
    }
  });

  socket.on('shoot', (data) => io.emit('shot', {...data, owner: socket.id}));

  socket.on('playerDied', (killerId) => {
    if (players[socket.id]) players[socket.id].deaths++;
    if (players[killerId]) players[killerId].kills++;
  });

  socket.on('disconnect', () => {
    delete players[socket.id];
    io.emit('playerLeft', socket.id);
  });
});

// Завершение матча
setTimeout(() => {
  const leaderboard = Object.values(players).sort((a,b) => b.kills - a.kills);
  io.emit('gameOver', leaderboard);
}, MATCH_DURATION);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Сервер запущен на порту ${PORT}`));
