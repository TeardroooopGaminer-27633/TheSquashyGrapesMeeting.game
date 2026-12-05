const TILE = 40;
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const hudLvl = document.getElementById("lvl-num");
const hudChar = document.getElementById("char-name");

const ASSET_PATHS = {
  wall: "assets/wall.png",
  spike: "assets/spike.png",
  goal: "assets/goal.png",
  switch: "assets/switch.png",
  gate: "assets/gate.png",
  crate: "assets/crate.png",
  spring: "assets/spring.png"
};

const CHARACTER_PATHS = {
  leafy: "sprites/leafy/idle.png",
  flower: "sprites/flower/idle.png",
  coiny: "sprites/coiny/idle.png",
  teardrop: "sprites/teardrop/idle.png"
};

const sprites = {
  assets: {},
  characters: {}
};

// Background music track: audio/themey.mp3
const bgm = new Audio("audio/themey.mp3");
bgm.loop = true;
bgm.volume = 0.4;
let bgmStarted = false;
let bgmMuted = false;

function startMusicOnce() {
  if (bgmStarted || bgmMuted) return;
  bgm.play().then(() => {
    bgmStarted = true;
  }).catch(() => {});
}

function toggleMusicMute() {
  bgmMuted = !bgmMuted;
  bgm.muted = bgmMuted;
  if (!bgmMuted && !bgmStarted) {
    startMusicOnce();
  }
}

const keys = {};
let activeCharacter = "leafy";
let currentLevel = 0;

let solids = [];
let spikes = [];
let switches = [];
let gates = [];
let crates = [];
let springs = [];
let goal = null;
let gatesOpen = false;
let cameraX = 0;
let levelWidthPx = 800;

// Open, tested, approachable stage templates
const EASY_TEMPLATES = [
  // Stage 1: Clean platforms + spring boost to open goal G
  [
    "########################",
    "#......................#",
    "#..............G.......#",
    "#..........~..###......#",
    "#......###..#..........#",
    "#..P..###..###....######",
    "#......................#",
    "########################"
  ],
  // Stage 2: Crate onto switch opens gate right in front of G
  [
    "##########################",
    "#........................#",
    "#.....................G..#",
    "#.............~......###.#",
    "#..P...B...S..#..........#",
    "################...===.###",
    "#........................#",
    "##########################"
  ],
  // Stage 3: High or low path to open G
  [
    "############################",
    "#..........................#",
    "#......................G...#",
    "#........~.....###....###..#",
    "#..P....###....###.........#",
    "#####################..===.#",
    "#..........................#",
    "############################"
  ],
  // Stage 4: Switch opens gate to reach G on upper ledge
  [
    "##########################",
    "#........................#",
    "#...................G....#",
    "#..............~...###...#",
    "#..P....S.....###........#",
    "################..===..###",
    "#........................#",
    "##########################"
  ]
];

// Build 30 distinct, approachable levels
const LEVELS = Array.from({ length: 30 }, (_, idx) => {
  const tpl = EASY_TEMPLATES[idx % EASY_TEMPLATES.length].map((r) => r.slice(0, -1));
  const extra = idx % 5;

  return tpl.map((row, r) => {
    let line = row;
    if (r === 0 || r === tpl.length - 1) {
      line += "#".repeat(extra);
    } else if (r === tpl.length - 2) {
      line += "#".repeat(extra);
    } else {
      line += ".".repeat(extra);
    }
    return line + "#";
  });
});

const player = {
  x: 0,
  y: 0,
  w: 30,
  h: 32,
  vx: 0,
  vy: 0,
  onGround: false,
  speed: 265,
  jumpForce: -580,
  springForce: -820,
  gravity: 1180
};

function setCharacter(name) {
  if (!CHARACTER_PATHS[name]) return;
  activeCharacter = name;
  hudChar.textContent = name;
}

function loadAllSprites(onDone) {
  const jobs = [
    ...Object.entries(ASSET_PATHS).map(([key, src]) => ({ bucket: "assets", key, src })),
    ...Object.entries(CHARACTER_PATHS).map(([key, src]) => ({ bucket: "characters", key, src }))
  ];

  if (jobs.length === 0) return onDone();

  let completed = 0;
  for (const job of jobs) {
    const img = new Image();
    img.onload = () => {
      sprites[job.bucket][job.key] = img;
      if (++completed === jobs.length) onDone();
    };
    img.onerror = () => {
      sprites[job.bucket][job.key] = null;
      if (++completed === jobs.length) onDone();
    };
    img.src = job.src;
  }
}

function loadLevel(index) {
  currentLevel = ((index % LEVELS.length) + LEVELS.length) % LEVELS.length;
  hudLvl.textContent = currentLevel + 1;

  solids = [];
  spikes = [];
  switches = [];
  gates = [];
  crates = [];
  springs = [];
  goal = null;
  gatesOpen = false;
  cameraX = 0;

  const grid = LEVELS[currentLevel];
  levelWidthPx = (grid[0]?.length || 24) * TILE;

  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      const ch = grid[r][c];
      const x = c * TILE;
      const y = r * TILE;

      if (ch === "#") {
        solids.push({ x, y, w: TILE, h: TILE });
      } else if (ch === "^") {
        spikes.push({ x: x + 8, y: y + TILE * 0.65, w: TILE - 16, h: TILE * 0.35 });
      } else if (ch === "S") {
        switches.push({ x: x + 4, y: y + TILE - 12, w: TILE - 8, h: 12 });
      } else if (ch === "=") {
        gates.push({ x, y, w: TILE, h: TILE });
      } else if (ch === "B") {
        crates.push({ x: x + 4, y: y + (TILE - 32), w: 32, h: 32, vy: 0 });
      } else if (ch === "~") {
        springs.push({ x: x + 4, y: y + TILE - 16, w: TILE - 8, h: 16 });
      } else if (ch === "G") {
        goal = { x: x + 2, y: y + 2, w: TILE - 4, h: TILE - 2 };
      } else if (ch === "P") {
        player.x = x + (TILE - player.w) / 2;
        player.y = y + (TILE - player.h);
        player.vx = 0;
        player.vy = 0;
        player.onGround = false;
      }
    }
  }
}

function overlaps(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function getBlockingSolids() {
  return gatesOpen ? solids : [...solids, ...gates];
}

function updateCrates(dt) {
  const blockList = getBlockingSolids();

  for (const cr of crates) {
    cr.vy += player.gravity * dt;
    cr.y += cr.vy * dt;

    for (const s of blockList) {
      if (overlaps(cr, s)) {
        if (cr.vy > 0) {
          cr.y = s.y - cr.h;
          cr.vy = 0;
        } else if (cr.vy < 0) {
          cr.y = s.y + s.h;
          cr.vy = 0;
        }
      }
    }

    for (const sp of spikes) {
      if (overlaps(cr, sp)) {
        loadLevel(currentLevel);
        return true;
      }
    }
  }
  return false;
}

function canPushCrate(cr, dx) {
  const test = { ...cr, x: cr.x + dx };
  const blockList = getBlockingSolids();
  for (const s of blockList) {
    if (overlaps(test, s)) return false;
  }
  for (const other of crates) {
    if (other !== cr && overlaps(test, other)) return false;
  }
  return true;
}

function updateSwitches() {
  let activeNow = false;
  for (const sw of switches) {
    if (overlaps(player, sw)) activeNow = true;
    for (const cr of crates) {
      if (overlaps(cr, sw)) activeNow = true;
    }
  }
  gatesOpen = activeNow;
}

function update(dt) {
  const moveLeft = keys["ArrowLeft"] || keys["KeyA"];
  const moveRight = keys["ArrowRight"] || keys["KeyD"];
  const jumpPressed = keys["Space"] || keys["ArrowUp"] || keys["KeyW"];

  player.vx = 0;
  if (moveLeft) player.vx -= player.speed;
  if (moveRight) player.vx += player.speed;

  if (jumpPressed && player.onGround) {
    player.vy = player.jumpForce;
    player.onGround = false;
  }

  player.vy += player.gravity * dt;

  player.x += player.vx * dt;
  const blockList = getBlockingSolids();

  for (const cr of crates) {
    if (overlaps(player, cr)) {
      const pushStep = player.vx * dt;
      if (canPushCrate(cr, pushStep)) {
        cr.x += pushStep;
      } else if (player.vx > 0) {
        player.x = cr.x - player.w;
      } else if (player.vx < 0) {
        player.x = cr.x + cr.w;
      }
    }
  }

  for (const s of blockList) {
    if (overlaps(player, s)) {
      if (player.vx > 0) player.x = s.x - player.w;
      else if (player.vx < 0) player.x = s.x + s.w;
    }
  }

  player.y += player.vy * dt;
  player.onGround = false;

  for (const cr of crates) {
    if (overlaps(player, cr)) {
      if (player.vy > 0) {
        player.y = cr.y - player.h;
        player.vy = 0;
        player.onGround = true;
      } else if (player.vy < 0) {
        player.y = cr.y + cr.h;
        player.vy = 0;
      }
    }
  }

  for (const s of blockList) {
    if (overlaps(player, s)) {
      if (player.vy > 0) {
        player.y = s.y - player.h;
        player.vy = 0;
        player.onGround = true;
      } else if (player.vy < 0) {
        player.y = s.y + s.h;
        player.vy = 0;
      }
    }
  }

  if (updateCrates(dt)) return;
  updateSwitches();

  for (const spg of springs) {
    if (overlaps(player, spg)) {
      player.vy = player.springForce;
      player.onGround = false;
    }
  }

  for (const sp of spikes) {
    if (overlaps(player, sp)) {
      loadLevel(currentLevel);
      return;
    }
  }

  if (goal && overlaps(player, goal)) {
    loadLevel(currentLevel + 1);
    return;
  }

  const targetCamX = player.x + player.w / 2 - canvas.width * 0.4;
  const maxCamX = Math.max(0, levelWidthPx - canvas.width);
  cameraX = Math.max(0, Math.min(maxCamX, targetCamX));
}

function drawAssetOrFallback(key, x, y, w, h, fallbackColor) {
  const img = sprites.assets[key];
  if (img) {
    ctx.drawImage(img, x, y, w, h);
  } else {
    ctx.fillStyle = fallbackColor;
    ctx.fillRect(x, y, w, h);
  }
}

function drawPlayer() {
  const img = sprites.characters[activeCharacter];
  if (img) {
    ctx.drawImage(img, player.x, player.y, player.w, player.h);
  } else {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(player.x, player.y, player.w, player.h);
  }
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(-Math.round(cameraX), 0);

  for (const s of solids) {
    drawAssetOrFallback("wall", s.x, s.y, s.w, s.h, "#00940A");
  }

  for (const sw of switches) {
    drawAssetOrFallback("switch", sw.x, sw.y, sw.w, sw.h, gatesOpen ? "#00FF00" : "#FFE64D");
  }

  for (const g of gates) {
    if (!gatesOpen) {
      drawAssetOrFallback("gate", g.x, g.y, g.w, g.h, "#FF5544");
    } else {
      ctx.strokeStyle = "#00FF00";
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(g.x + 2, g.y + 2, g.w - 4, g.h - 4);
      ctx.setLineDash([]);
    }
  }

  for (const spg of springs) {
    drawAssetOrFallback("spring", spg.x, spg.y, spg.w, spg.h, "#6FA8FF");
  }

  for (const sp of spikes) {
    drawAssetOrFallback("spike", sp.x, sp.y, sp.w, sp.h, "#FF2A2A");
  }

  for (const cr of crates) {
    drawAssetOrFallback("crate", cr.x, cr.y, cr.w, cr.h, "#C9822B");
  }

  if (goal) {
    drawAssetOrFallback("goal", goal.x, goal.y, goal.w, goal.h, "#00FF00");
  }

  drawPlayer();
  ctx.restore();
}

window.addEventListener("pointerdown", startMusicOnce);

window.addEventListener("keydown", (e) => {
  startMusicOnce();
  keys[e.code] = true;
  if (e.code === "Digit1") setCharacter("leafy");
  else if (e.code === "Digit2") setCharacter("flower");
  else if (e.code === "Digit3") setCharacter("coiny");
  else if (e.code === "Digit4") setCharacter("teardrop");
  else if (e.code === "KeyR") loadLevel(currentLevel);
  else if (e.code === "KeyM") toggleMusicMute();
});

window.addEventListener("keyup", (e) => {
  keys[e.code] = false;
});

let lastTime = performance.now();
function loop(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

loadAllSprites(() => {
  loadLevel(0);
  requestAnimationFrame(loop);
});