const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: true });
const socket = io();

let myId = null;
let players = {};
let obstacles = [];
let bullets = [];
let keys = {};
let mousePos = {x:600, y:400};
let camera = {x:0, y:0};
let matchStart = Date.now();

const TANK_SPEED = 1.6;
const BULLET_SPEED = 11;
const VISIBILITY_RADIUS = 280;

socket.on('init', (data) => {
  players = data.players;
  obstacles = data.obstacles;
  myId = data.myId;
  matchStart = data.matchStart;
  document.getElementById('menu').style.display = 'block';
  if ('ontouchstart' in window) document.getElementById('mobile-controls').style.display = 'block';
});

socket.on('newPlayer', p => players[p.id] = p);
socket.on('playerUpdate', p => { if (players[p.id]) Object.assign(players[p.id], p); });
socket.on('playerLeft', id => delete players[id]);
socket.on('shot', b => bullets.push(b));
socket.on('gameOver', showGameOver);

function startGame() {
  const me = players[myId];
  if (me) {
    me.nickname = document.getElementById('nickname').value.trim() || 'Tankist';
    me.colorBody = document.getElementById('colorBody').value;
    me.colorTurret = document.getElementById('colorTurret').value;
  }
  document.getElementById('menu').style.display = 'none';
  requestAnimationFrame(gameLoop);
}

function setKey(k, v) { keys[k] = v; }

function isVisible(x, y) {
  if (!players[myId]) return false;
  return Math.hypot(x - players[myId].x, y - players[myId].y) < VISIBILITY_RADIUS;
}

function drawTank(p) {
  const sx = p.x - camera.x;
  const sy = p.y - camera.y;
  if (!isVisible(p.x, p.y) && p.id !== myId) return;

  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(p.angle);

  ctx.fillStyle = p.colorBody || '#00aa00';
  ctx.fillRect(-16, -11, 32, 22);
  ctx.fillStyle = '#222';
  ctx.fillRect(-18, -13, 6, 26);

  ctx.restore();

  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(p.turretAngle);
  ctx.fillStyle = p.colorTurret || '#006600';
  ctx.fillRect(-8, -9, 28, 18);
  ctx.fillStyle = '#111';
  ctx.fillRect(15, -4, 16, 8);
  ctx.restore();

  if (isVisible(p.x, p.y)) {
    ctx.fillStyle = 'white';
    ctx.font = 'bold 13px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(p.nickname, sx, sy - 32);

    const hpW = 40;
    ctx.fillStyle = 'black';
    ctx.fillRect(sx - hpW/2, sy - 26, hpW, 6);
    ctx.fillStyle = p.health > 40 ? '#0f0' : '#f00';
    ctx.fillRect(sx - hpW/2, sy - 26, (p.health/100)*hpW, 6);
  }
}

function gameLoop() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const me = players[myId];
  if (!me) return requestAnimationFrame(gameLoop);

  // Camera
  camera.x = me.x - canvas.width/2;
  camera.y = me.y - canvas.height/2;

  // Background
  ctx.fillStyle = '#0a2a0a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Movement
  let dx = 0, dy = 0;
  if (keys['w'] || keys['ArrowUp']) dy -= 1;
  if (keys['s'] || keys['ArrowDown']) dy += 1;
  if (keys['a'] || keys['ArrowLeft']) dx -= 1;
  if (keys['d'] || keys['ArrowRight']) dx += 1;

  if (dx || dy) {
    const len = Math.hypot(dx, dy);
    dx = (dx / len) * TANK_SPEED;
    dy = (dy / len) * TANK_SPEED;
    const nx = me.x + dx, ny = me.y + dy;
    let collision = false;
    for (let o of obstacles) {
      if (nx + 18 > o.x && nx - 18 < o.x + o.w && ny + 18 > o.y && ny - 18 < o.y + o.h) {
        collision = true;
        break;
      }
    }
    if (!collision) {
      me.x = nx;
      me.y = ny;
    }
    if (dx || dy) me.angle = Math.atan2(dy, dx);
  }

  // Turret + shoot
  const rect = canvas.getBoundingClientRect();
  const worldMx = mousePos.x - rect.left + camera.x;
  const worldMy = mousePos.y - rect.top + camera.y;
  me.turretAngle = Math.atan2(worldMy - me.y, worldMx - me.x);

  socket.emit('update', {
    x: me.x, y: me.y, angle: me.angle, turretAngle: me.turretAngle,
    colorBody: me.colorBody, colorTurret: me.colorTurret, health: me.health
  });

  // Draw
  for (let id in players) drawTank(players[id]);

  // Obstacles
  ctx.fillStyle = '#555';
  for (let o of obstacles) {
    ctx.fillRect(o.x - camera.x, o.y - camera.y, o.w, o.h);
  }

  // Bullets
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.x += Math.cos(b.angle) * BULLET_SPEED;
    b.y += Math.sin(b.angle) * BULLET_SPEED;

    if (isVisible(b.x, b.y)) {
      ctx.fillStyle = '#ff0';
      ctx.beginPath();
      ctx.arc(b.x - camera.x, b.y - camera.y, 4.5, 0, Math.PI*2);
      ctx.fill();
    }

    // Collision with players
    for (let id in players) {
      const p = players[id];
      if (Math.hypot(b.x - p.x, b.y - p.y) < 20 && b.owner !== id) {
        p.health -= 20;
        bullets.splice(i, 1);
        if (p.health <= 0) {
          socket.emit('playerDied', b.owner);
          if (id === myId) {
            setTimeout(() => {
              p.x = 200 + Math.random() * 1200;
              p.y = 150 + Math.random() * 700;
              p.health = 100;
            }, 3000);
          }
        }
        break;
      }
    }
  }

  // HUD
  const timeLeft = Math.max(0, Math.floor((matchStart + MATCH_DURATION - Date.now()) / 1000));
  document.getElementById('hud').innerHTML = `Время: ${Math.floor(timeLeft/60)}:${(timeLeft%60).toString().padStart(2,'0')} | K:${me.kills} D:${me.deaths} | Игроков: ${Object.keys(players).length}`;

  requestAnimationFrame(gameLoop);
}

canvas.addEventListener('mousemove', e => mousePos = {x: e.clientX, y: e.clientY});
canvas.addEventListener('click', () => {
  if (!players[myId] || players[myId].health <= 0) return;
  const me = players[myId];
  const a = me.turretAngle;
  const bx = me.x + Math.cos(a) * 25;
  const by = me.y + Math.sin(a) * 25;
  bullets.push({x: bx, y: by, angle: a});
  socket.emit('shoot', {x: bx, y: by, angle: a});
});

function showGameOver(board) {
  let html = "<h2>Игра окончена!</h2><ol>";
  board.forEach(p => html += `<li>${p.nickname} — ${p.kills} киллов</li>`);
  html += "</ol>";
  const div = document.createElement('div');
  div.id = 'gameOver';
  div.innerHTML = html;
  document.body.appendChild(div);
}

requestAnimationFrame(gameLoop);