// RogueDungeon.jsx — Complete Roguelike Dungeon Crawler
// BSP generation | Shadowcast FOV | A* AI | Turn-based combat | Canvas rendering

// eslint-disable-next-line no-unused-vars
import React, { useReducer, useEffect, useRef } from 'react';

// ─────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────
const TS   = 16;          // tile size in pixels
const MW   = 60;          // map width  (tiles)
const MH   = 44;          // map height (tiles)
const VW   = 40;          // viewport width  (tiles)
const VH   = 27;          // viewport height (tiles)
const CW   = TS * VW;     // canvas pixel width  = 640
const CH   = TS * VH;     // canvas pixel height = 432
const FOV  = 9;           // fov radius
const MAX_INV = 10;       // max inventory slots

const T = { WALL:0, FLOOR:1, DOOR:2, DOWN:3, UP:4 };

// ─────────────────────────────────────────
// ITEM DEFINITIONS
// ─────────────────────────────────────────
const ITEM_DEFS = {
  DAGGER:       { name:'Dagger',          kind:'weapon', slot:'weapon', atk:3,  char:'/', color:'#78b4ff' },
  SHORT_SWORD:  { name:'Short Sword',     kind:'weapon', slot:'weapon', atk:7,  char:'/', color:'#78b4ff' },
  LONG_SWORD:   { name:'Long Sword',      kind:'weapon', slot:'weapon', atk:12, char:'/', color:'#78b4ff' },
  BATTLE_AXE:   { name:'Battle Axe',      kind:'weapon', slot:'weapon', atk:17, char:'/', color:'#78b4ff' },
  MAGIC_STAFF:  { name:'Magic Staff',     kind:'weapon', slot:'weapon', atk:9,  char:'/', color:'#c878ff', mpBonus:20 },
  LEATHER:      { name:'Leather Armor',   kind:'armor',  slot:'armor',  def:3,  char:'[', color:'#c8a050' },
  CHAIN:        { name:'Chain Mail',      kind:'armor',  slot:'armor',  def:7,  char:'[', color:'#a8a8a8' },
  PLATE:        { name:'Plate Armor',     kind:'armor',  slot:'armor',  def:13, char:'[', color:'#c8d8e8' },
  HP_POT:       { name:'Health Potion',   kind:'potion', effect:'heal',    val:20, char:'!', color:'#ff6888' },
  BIG_HP_POT:   { name:'Mega Health Pot', kind:'potion', effect:'heal',    val:50, char:'!', color:'#ff3060' },
  MP_POT:       { name:'Mana Potion',     kind:'potion', effect:'mana',    val:20, char:'!', color:'#6888ff' },
  STR_POT:      { name:'Str Potion',      kind:'potion', effect:'atkBuff', val:5, dur:15, char:'!', color:'#ff9040' },
  SC_FIREBALL:  { name:'Scroll:Fireball', kind:'scroll', effect:'fireball',  dmg:40, char:'?', color:'#78ff90' },
  SC_TELEPORT:  { name:'Scroll:Teleport', kind:'scroll', effect:'teleport',          char:'?', color:'#78ff90' },
  SC_MAP:       { name:'Scroll:Map',      kind:'scroll', effect:'revealMap',          char:'?', color:'#78ff90' },
  SC_IDENTIFY:  { name:'Scroll:Identify', kind:'scroll', effect:'identify',            char:'?', color:'#78ff90' },
  GOLD:         { name:'Gold',            kind:'gold',                              char:'$', color:'#ffd700' },
};

// ─────────────────────────────────────────
// ENEMY DEFINITIONS
// ─────────────────────────────────────────
const ENEMY_DEFS = {
  RAT:       { name:'Rat',       char:'r', color:'#a8a828', hp:6,   atk:2,  def:0,  exp:5,   behavior:'passive',    sight:4, range:0, regen:0, loot:[] },
  GOBLIN:    { name:'Goblin',    char:'g', color:'#28a828', hp:14,  atk:5,  def:1,  exp:15,  behavior:'aggressive', sight:6, range:0, regen:0, loot:['GOLD'] },
  ORC:       { name:'Orc',       char:'O', color:'#208020', hp:30,  atk:9,  def:3,  exp:30,  behavior:'aggressive', sight:5, range:0, regen:0, loot:['GOLD','HP_POT'] },
  ARCHER:    { name:'Archer',    char:'A', color:'#9828b8', hp:22,  atk:12, def:1,  exp:28,  behavior:'ranged',     sight:8, range:6, regen:0, loot:['GOLD'] },
  TROLL:     { name:'Troll',     char:'T', color:'#189870', hp:48,  atk:14, def:5,  exp:55,  behavior:'aggressive', sight:5, range:0, regen:2, loot:['GOLD','HP_POT','CHAIN'] },
  DARK_MAGE: { name:'Dark Mage', char:'M', color:'#6818c8', hp:26,  atk:17, def:2,  exp:45,  behavior:'ranged',     sight:8, range:7, regen:0, loot:['MP_POT','SC_FIREBALL'] },
  DRAGON:    { name:'DRAGON',    char:'D', color:'#ff1818', hp:180, atk:30, def:13, exp:999, behavior:'boss',       sight:12,range:5, regen:4, loot:[], isBoss:true },
};

// ─────────────────────────────────────────
// FLOOR CONFIG
// ─────────────────────────────────────────
const FLOOR_CFG = [
  { et:['RAT','GOBLIN'],              it:['DAGGER','LEATHER','HP_POT','GOLD'],                           ec:6,  ic:8 },
  { et:['GOBLIN','ORC','ARCHER'],     it:['SHORT_SWORD','CHAIN','HP_POT','MP_POT','GOLD','SC_TELEPORT'],  ec:9,  ic:8 },
  { et:['ORC','ARCHER','TROLL'],      it:['LONG_SWORD','CHAIN','BIG_HP_POT','SC_FIREBALL','STR_POT','GOLD'], ec:11, ic:7 },
  { et:['TROLL','DARK_MAGE','ORC'],   it:['BATTLE_AXE','PLATE','BIG_HP_POT','SC_FIREBALL','SC_MAP','GOLD','MAGIC_STAFF'], ec:12, ic:7 },
  { et:['DARK_MAGE','TROLL'],         it:['PLATE','BIG_HP_POT','SC_FIREBALL','SC_TELEPORT','GOLD'],        ec:8,  ic:6, boss:true },
];

let _id = 0;
const uid = () => ++_id;

// ─────────────────────────────────────────
// BSP DUNGEON GENERATION
// ─────────────────────────────────────────
function bspSplit(node, depth) {
  if (depth > 5 || node.w < 10 || node.h < 10) return;
  const horiz = node.h > node.w ? true : node.w > node.h ? false : Math.random() < 0.5;
  if (horiz) {
    const sy = node.y + Math.floor(node.h * 0.3 + Math.random() * node.h * 0.4);
    node.left  = { x:node.x, y:node.y, w:node.w, h:sy-node.y };
    node.right = { x:node.x, y:sy,     w:node.w, h:node.y+node.h-sy };
  } else {
    const sx = node.x + Math.floor(node.w * 0.3 + Math.random() * node.w * 0.4);
    node.left  = { x:node.x, y:node.y, w:sx-node.x,       h:node.h };
    node.right = { x:sx,     y:node.y, w:node.x+node.w-sx, h:node.h };
  }
  bspSplit(node.left,  depth+1);
  bspSplit(node.right, depth+1);
}

function bspRooms(node) {
  if (!node.left && !node.right) {
    const mg=2, minS=4;
    const maxW = node.w - mg*2, maxH = node.h - mg*2;
    if (maxW < minS || maxH < minS) return;
    const rw = minS + Math.floor(Math.random() * (maxW - minS + 1));
    const rh = minS + Math.floor(Math.random() * (maxH - minS + 1));
    const rx = node.x + mg + Math.floor(Math.random() * (maxW - rw + 1));
    const ry = node.y + mg + Math.floor(Math.random() * (maxH - rh + 1));
    node.room = { x:rx, y:ry, w:rw, h:rh, cx:rx+Math.floor(rw/2), cy:ry+Math.floor(rh/2) };
    return;
  }
  if (node.left)  bspRooms(node.left);
  if (node.right) bspRooms(node.right);
}

function collectRooms(node, arr=[]) {
  if (node.room) arr.push(node.room);
  if (node.left)  collectRooms(node.left,  arr);
  if (node.right) collectRooms(node.right, arr);
  return arr;
}

function carveLine(map, x1,y1,x2,y2) {
  let cx=x1, cy=y1;
  const setFloor = (x,y) => { if(x>=0&&x<MW&&y>=0&&y<MH&&map[y][x]===T.WALL) map[y][x]=T.FLOOR; };
  if (Math.random()<0.5) {
    while(cx!==x2){ setFloor(cx,cy); cx+=cx<x2?1:-1; }
    while(cy!==y2){ setFloor(cx,cy); cy+=cy<y2?1:-1; }
  } else {
    while(cy!==y2){ setFloor(cx,cy); cy+=cy<y2?1:-1; }
    while(cx!==x2){ setFloor(cx,cy); cx+=cx<x2?1:-1; }
  }
  setFloor(cx,cy);
}

function connectBSP(node, map) {
  if (!node.left || !node.right) return;
  connectBSP(node.left, map);
  connectBSP(node.right, map);
  const lr = collectRooms(node.left);
  const rr = collectRooms(node.right);
  if (!lr.length || !rr.length) return;
  let best = [lr[0], rr[0]]; let minD = Infinity;
  for (const a of lr) for (const b of rr) {
    const d = Math.abs(a.cx-b.cx)+Math.abs(a.cy-b.cy);
    if (d < minD) { minD=d; best=[a,b]; }
  }
  carveLine(map, best[0].cx, best[0].cy, best[1].cx, best[1].cy);
}

function generateFloor(floorNum) {
  const map = Array.from({length:MH}, ()=>Array(MW).fill(T.WALL));
  const root = { x:1, y:1, w:MW-2, h:MH-2 };
  bspSplit(root, 0);
  bspRooms(root);
  const rooms = collectRooms(root);

  for (const r of rooms)
    for (let y=r.y; y<r.y+r.h; y++)
      for (let x=r.x; x<r.x+r.w; x++)
        map[y][x] = T.FLOOR;

  connectBSP(root, map);

  const shuffled = [...rooms].sort(()=>Math.random()-0.5);
  const playerRoom = shuffled[0];
  const stairsRoom = shuffled[shuffled.length-1];
  map[stairsRoom.cy][stairsRoom.cx] = T.DOWN;
  if (floorNum > 1) {
    const upRoom = shuffled[1] || shuffled[0];
    map[upRoom.cy][upRoom.cx] = T.UP;
  }
  return { map, rooms, start:{ x:playerRoom.cx, y:playerRoom.cy } };
}

// ─────────────────────────────────────────
// FOV — Shadow-casting (8 octants)
// ─────────────────────────────────────────
function computeFOV(map, px, py, r) {
  const vis = new Set();
  vis.add(`${px},${py}`);
  // Simpler raycasting approach — reliable for roguelikes
  const steps = 360;
  for (let i=0; i<steps; i++) {
    const angle = (i/steps)*Math.PI*2;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    let rx = px+0.5, ry = py+0.5;
    for (let s=0; s<r*2; s++) {
      const tx = Math.floor(rx), ty = Math.floor(ry);
      if (tx<0||tx>=MW||ty<0||ty>=MH) break;
      vis.add(`${tx},${ty}`);
      if (map[ty][tx]===T.WALL) break;
      rx+=dx*0.5; ry+=dy*0.5;
    }
  }
  return vis;
}

// ─────────────────────────────────────────
// A* PATHFINDING
// ─────────────────────────────────────────
function astar(map, sx, sy, gx, gy, enemySet) {
  const key = (x,y)=>`${x},${y}`;
  if (sx===gx&&sy===gy) return [];

  const open = new Map();   // key -> {x,y,f,g}
  const cameFrom = new Map();
  const gScore = new Map();

  const h = (x,y)=>Math.abs(x-gx)+Math.abs(y-gy);
  const sk = key(sx,sy);
  gScore.set(sk,0);
  open.set(sk,{x:sx,y:sy,f:h(sx,sy),g:0});

  let iter=0;
  while(open.size>0&&iter++<400){
    let ck=null, bestF=Infinity;
    for(const[k,v] of open){ if(v.f<bestF){bestF=v.f;ck=k;} }
    const cur = open.get(ck);
    open.delete(ck);
    if(cur.x===gx&&cur.y===gy){
      const path=[{x:cur.x,y:cur.y}];
      let k=ck;
      while(cameFrom.has(k)){
        k=cameFrom.get(k);
        const[px,py]=k.split(',').map(Number);
        path.unshift({x:px,y:py});
      }
      return path;
    }
    const dirs=[[-1,0],[1,0],[0,-1],[0,1]];
    for(const[ddx,ddy] of dirs){
      const nx=cur.x+ddx, ny=cur.y+ddy;
      const nk=key(nx,ny);
      if(nx<0||nx>=MW||ny<0||ny>=MH) continue;
      if(map[ny][nx]===T.WALL) continue;
      if(enemySet.has(nk)&&!(nx===gx&&ny===gy)) continue;
      const ng=(gScore.get(ck)||0)+1;
      if(ng<(gScore.get(nk)||Infinity)){
        cameFrom.set(nk,ck);
        gScore.set(nk,ng);
        open.set(nk,{x:nx,y:ny,f:ng+h(nx,ny),g:ng});
      }
    }
  }
  return [];
}

// ─────────────────────────────────────────
// COMBAT HELPERS
// ─────────────────────────────────────────
function rollDmg(atk, def) {
  const base = Math.max(1, atk - def);
  const variance = Math.max(1, Math.floor(base*0.4));
  const raw = base - Math.floor(variance/2) + Math.floor(Math.random()*variance);
  const crit = Math.random() < 0.12;
  return { dmg: Math.max(1, crit ? raw*2 : raw), crit };
}
function hitChance(atk, def) { return Math.min(0.94, Math.max(0.18, 0.65+(atk-def)*0.025)); }

// ─────────────────────────────────────────
// SPAWNING
// ─────────────────────────────────────────
function spawnEnemies(rooms, map, floorNum, start) {
  const cfg = FLOOR_CFG[Math.min(floorNum-1, FLOOR_CFG.length-1)];
  const occ = new Set([`${start.x},${start.y}`]);
  const scale = 1 + (floorNum-1)*0.28;
  const enemies = [];

  for (let i=0; i<cfg.ec; i++) {
    const typeKey = cfg.et[Math.floor(Math.random()*cfg.et.length)];
    const def = ENEMY_DEFS[typeKey];
    if (!def||def.isBoss) continue;
    for (let t=0; t<60; t++) {
      const room = rooms[Math.floor(Math.random()*rooms.length)];
      const x = room.x+1+Math.floor(Math.random()*(room.w-2));
      const y = room.y+1+Math.floor(Math.random()*(room.h-2));
      if (map[y]?.[x]===T.FLOOR && !occ.has(`${x},${y}`)) {
        occ.add(`${x},${y}`);
        enemies.push({
          id:uid(), x, y, key:typeKey,
          name:def.name, char:def.char, color:def.color,
          hp:Math.floor(def.hp*scale), maxHp:Math.floor(def.hp*scale),
          atk:Math.floor(def.atk*scale), def:Math.floor(def.def*scale),
          exp:def.exp, behavior:def.behavior,
          sight:def.sight, range:def.range, regen:def.regen, loot:def.loot,
          alerted:false, lastSeen:null,
        });
        break;
      }
    }
  }

  if (cfg.boss) {
    const bd = ENEMY_DEFS.DRAGON;
    const farRooms = rooms.filter(r=>Math.abs(r.cx-start.x)+Math.abs(r.cy-start.y)>15);
    const br = (farRooms.length?farRooms:rooms)[Math.floor(Math.random()*(farRooms.length||rooms.length))];
    enemies.push({
      id:uid(), x:br.cx, y:br.cy, key:'DRAGON',
      name:bd.name, char:bd.char, color:bd.color,
      hp:bd.hp, maxHp:bd.hp, atk:bd.atk, def:bd.def,
      exp:bd.exp, behavior:bd.behavior,
      sight:bd.sight, range:bd.range, regen:bd.regen, loot:bd.loot,
      alerted:false, lastSeen:null, isBoss:true,
    });
  }
  return enemies;
}

function spawnItems(rooms, map, floorNum) {
  const cfg = FLOOR_CFG[Math.min(floorNum-1, FLOOR_CFG.length-1)];
  const occ = new Set();
  const items = [];
  for (let i=0; i<cfg.ic; i++) {
    const key = cfg.it[Math.floor(Math.random()*cfg.it.length)];
    const def = ITEM_DEFS[key];
    if (!def) continue;
    for (let t=0; t<60; t++) {
      const room = rooms[Math.floor(Math.random()*rooms.length)];
      const x = room.x+1+Math.floor(Math.random()*(room.w-2));
      const y = room.y+1+Math.floor(Math.random()*(room.h-2));
      if (map[y]?.[x]===T.FLOOR && !occ.has(`${x},${y}`)) {
        occ.add(`${x},${y}`);
        items.push({ id:uid(), x, y, key, ...def, qty: key==='GOLD'?5+Math.floor(Math.random()*20):1 });
        break;
      }
    }
  }
  return items;
}

// ─────────────────────────────────────────
// INITIAL STATE
// ─────────────────────────────────────────
function makePlayer(start) {
  return {
    x:start.x, y:start.y,
    hp:30, maxHp:30, mp:20, maxMp:20,
    atk:8, def:2,
    level:1, exp:0, expNext:50, gold:0,
    inventory:[], equip:{ weapon:null, armor:null },
    buffs:[], statPts:0,
  };
}

function initState() {
  const { map, rooms, start } = generateFloor(1);
  const player = makePlayer(start);
  const enemies = spawnEnemies(rooms, map, 1, start);
  const items   = spawnItems(rooms, map, 1);
  const vis     = computeFOV(map, start.x, start.y, FOV);
  const explored= new Set(vis);
  return {
    player, map, rooms, enemies, items,
    visible:vis, explored,
    floor:1, savedFloors:{},
    msgs:['Welcome to the dungeon! Descend 5 floors and slay the Dragon.'],
    phase:'playing',   // playing | dead | won | levelup
    turn:0,
    anims:[],          // floating damage numbers
  };
}

// ─────────────────────────────────────────
// PURE HELPERS USED BY REDUCER
// ─────────────────────────────────────────
function msg(msgs, text) { return [...msgs.slice(-24), text]; }

function fov(state) {
  const vis = computeFOV(state.map, state.player.x, state.player.y, FOV);
  const explored = new Set(state.explored);
  vis.forEach(k=>explored.add(k));
  return { ...state, visible:vis, explored };
}

function floatNum(anims, x, y, text, color) {
  return [...anims, { id:uid(), x, y, text, color, life:28, maxLife:28, oy:0 }];
}

function giveExp(player, xp) {
  let { exp, level, expNext, maxHp, maxMp, hp, mp, statPts } = player;
  exp += xp;
  let leveled = false;
  while (exp >= expNext) {
    exp -= expNext;
    level++;
    expNext = Math.floor(expNext * 1.6);
    maxHp += 5; maxMp += 3;
    hp = Math.min(hp+8, maxHp);
    statPts += 3;
    leveled = true;
  }
  return { ...player, exp, level, expNext, maxHp, maxMp, hp, mp, statPts, leveled };
}

function enemiesActing(state) {
  const { map, player } = state;
  let enemies  = state.enemies.map(e=>({...e}));
  let pl       = { ...player };
  let msgs2    = state.msgs;
  let anims    = state.anims;
  let phase    = state.phase;
  const eSet   = new Set(enemies.map(e=>`${e.x},${e.y}`));

  for (let i=0; i<enemies.length; i++) {
    let e = enemies[i];
    if (e.regen>0) e.hp = Math.min(e.maxHp, e.hp+e.regen);

    const dist = Math.abs(e.x-pl.x)+Math.abs(e.y-pl.y);

    // sight / alert
    if (dist<=e.sight) { e.alerted=true; e.lastSeen={x:pl.x,y:pl.y}; }
    if (!e.alerted) { enemies[i]=e; continue; }

    // passive only retaliates when adjacent
    if (e.behavior==='passive' && dist>1.5) { enemies[i]=e; continue; }

    // ranged/boss: shoot if in range
    if ((e.behavior==='ranged'||e.behavior==='boss') && dist<=e.range) {
      if (Math.random()<hitChance(e.atk, pl.def)) {
        const {dmg,crit} = rollDmg(e.atk, pl.def);
        pl.hp -= dmg;
        anims = floatNum(anims, pl.x, pl.y, crit?`${dmg}!!`:`${dmg}`, '#ff4040');
        msgs2 = msg(msgs2, `${e.name} shoots you for ${dmg}${crit?' (CRIT)':''}!`);
        if (pl.hp<=0) phase='dead';
      } else {
        msgs2 = msg(msgs2, `${e.name} shoots at you but misses!`);
      }
      // back off if too close
      if (e.behavior==='ranged' && dist<3) {
        const ax = e.x+(e.x>pl.x?1:-1), ay = e.y+(e.y>pl.y?1:-1);
        if (ax>=0&&ax<MW&&ay>=0&&ay<MH&&map[ay][ax]!==T.WALL&&!eSet.has(`${ax},${ay}`)) {
          eSet.delete(`${e.x},${e.y}`);
          e.x=ax; e.y=ay;
          eSet.add(`${ax},${ay}`);
        }
      }
      enemies[i]=e; continue;
    }

    // melee / move
    if (dist<=1.5) {
      if (Math.random()<hitChance(e.atk, pl.def)) {
        const {dmg,crit} = rollDmg(e.atk, pl.def);
        pl.hp -= dmg;
        anims = floatNum(anims, pl.x, pl.y, crit?`${dmg}!!`:`${dmg}`, '#ff4040');
        msgs2 = msg(msgs2, `${e.name} hits you for ${dmg}${crit?' (CRIT)':''}!`);
        if (pl.hp<=0) phase='dead';
      } else {
        msgs2 = msg(msgs2, `${e.name} misses you!`);
      }
    } else {
      const target = e.lastSeen||{x:pl.x,y:pl.y};
      const path = astar(map, e.x, e.y, target.x, target.y, eSet);
      if (path.length>1) {
        const nxt=path[1];
        if (!eSet.has(`${nxt.x},${nxt.y}`)||( nxt.x===pl.x&&nxt.y===pl.y)) {
          if (!(nxt.x===pl.x&&nxt.y===pl.y)) {
            eSet.delete(`${e.x},${e.y}`);
            e.x=nxt.x; e.y=nxt.y;
            eSet.add(`${nxt.x},${nxt.y}`);
          }
        }
      }
    }
    enemies[i]=e;
  }

  return { ...state, enemies, player:pl, msgs:msgs2, anims, phase };
}

function tickBuffs(state) {
  let player = { ...state.player };
  let msgs2 = state.msgs;
  if (!player.buffs||!player.buffs.length) return state;
  const newBuffs = [];
  for (const b of player.buffs) {
    if (b.dur-1<=0) {
      if (b.type==='atk') player.atk -= b.val;
      msgs2 = msg(msgs2, `Your ${b.type} buff fades.`);
    } else newBuffs.push({...b,dur:b.dur-1});
  }
  player.buffs=newBuffs;
  return {...state, player, msgs:msgs2};
}

// ─────────────────────────────────────────
// PLAYER ACTIONS
// ─────────────────────────────────────────
function doMove(state, dx, dy) {
  const { player, map, enemies, items } = state;
  const nx=player.x+dx, ny=player.y+dy;
  if (nx<0||nx>=MW||ny<0||ny>=MH) return state;
  const tile=map[ny][nx];
  if (tile===T.WALL) return state;

  const enemy = enemies.find(e=>e.x===nx&&e.y===ny);
  if (enemy) return doAttack(state, enemy.id);

  if (tile===T.DOWN) return doDescend(state);
  if (tile===T.UP)   return doAscend(state);

  let ns = { ...state, player:{...player,x:nx,y:ny} };
  ns = fov(ns);

  // auto-pickup
  const itm = ns.items.find(i=>i.x===nx&&i.y===ny);
  if (itm) ns = doPickup(ns, itm.id);

  ns = enemiesActing(ns);
  ns = tickBuffs(ns);
  return { ...ns, turn:ns.turn+1 };
}

function doAttack(state, eid) {
  let enemy = state.enemies.find(e=>e.id===eid);
  if (!enemy) return state;

  let player  = { ...state.player };
  let enemies = [...state.enemies];
  let items   = [...state.items]; // eslint-disable-line no-unused-vars
  let msgs2   = state.msgs;
  let anims   = state.anims;
  let phase   = state.phase;

  if (Math.random()<hitChance(player.atk, enemy.def)) {
    const {dmg,crit} = rollDmg(player.atk, enemy.def);
    enemy = {...enemy, hp:enemy.hp-dmg};
    anims = floatNum(anims, enemy.x, enemy.y, crit?`${dmg}!!`:`${dmg}`, crit?'#ffe000':'#ffffff');
    msgs2 = msg(msgs2, `You hit ${enemy.name} for ${dmg}${crit?' (CRIT!)':''}!`);

    if (enemy.hp<=0) {
      msgs2 = msg(msgs2, `${enemy.name} is slain!`);
      anims = floatNum(anims, enemy.x, enemy.y, '†DEAD†', '#ff4444');

      // drop loot
      for (const lk of enemy.loot) {
        if (Math.random()<0.5) {
          const ld = ITEM_DEFS[lk];
          if (ld) items.push({ id:uid(),x:enemy.x,y:enemy.y,key:lk,...ld,qty:lk==='GOLD'?4+Math.floor(Math.random()*16):1 });
        }
      }

      const updated = giveExp(player, enemy.exp);
      if (updated.leveled) {
        msgs2 = msg(msgs2, `★ LEVEL UP! Now level ${updated.level}! (${updated.statPts} stat pts)`);
        anims = floatNum(anims, player.x, player.y, 'LEVEL UP!', '#ffff40');
        phase = 'levelup';
      }
      player = { ...updated, leveled:undefined };
      if (enemy.isBoss) { phase='won'; msgs2=msg(msgs2,'★ YOU DEFEATED THE DRAGON! VICTORY! ★'); }

      enemies = enemies.filter(e=>e.id!==eid);
    } else {
      enemies = enemies.map(e=>e.id===eid?enemy:e);
    }
  } else {
    msgs2 = msg(msgs2, `You miss ${enemy.name}!`);
  }

  let ns = { ...state, player, enemies, items, msgs:msgs2, anims, phase };
  if (phase==='playing'||phase==='levelup') {
    ns = enemiesActing(ns);
    ns = tickBuffs(ns);
  }
  return { ...ns, turn:ns.turn+1 };
}

function doPickup(state, iid) {
  const itm = state.items.find(i=>i.id===iid);
  if (!itm) return state;
  let player = { ...state.player };
  let msgs2 = state.msgs;

  if (itm.kind==='gold') {
    player.gold += itm.qty;
    msgs2 = msg(msgs2, `You pick up ${itm.qty} gold.`);
  } else {
    if (player.inventory.length>=MAX_INV) {
      msgs2 = msg(msgs2, 'Inventory full! Drop something first.');
      return { ...state, msgs:msgs2 };
    }
    player.inventory = [...player.inventory, {...itm}];
    msgs2 = msg(msgs2, `Picked up: ${itm.name}`);
  }
  return { ...state, player, items:state.items.filter(i=>i.id!==iid), msgs:msgs2 };
}

function doUseItem(state, iid) {
  const itm = state.player.inventory.find(i=>i.id===iid);
  if (!itm) return state;

  let player  = { ...state.player, inventory:state.player.inventory.filter(i=>i.id!==iid) };
  let enemies = [...state.enemies];
  let msgs2   = state.msgs;
  let anims   = state.anims;
  let explored= state.explored;

  if (itm.kind==='weapon'||itm.kind==='armor') {
    const slot=itm.slot;
    const old=player.equip[slot];
    if (old) {
      player.inventory=[...player.inventory, old];
      if (old.kind==='weapon') player.atk-=old.atk||0;
      else                     player.def-=old.def||0;
    }
    if (itm.kind==='weapon') { player.atk+=itm.atk||0; if(itm.mpBonus) player.maxMp+=itm.mpBonus; }
    else                       player.def+=itm.def||0;
    player.equip={...player.equip,[slot]:{...itm}};
    msgs2=msg(msgs2,`You equip ${itm.name}.`);
  } else if (itm.kind==='potion') {
    if (itm.effect==='heal') {
      const gained=Math.min(itm.val,player.maxHp-player.hp);
      player.hp=Math.min(player.maxHp,player.hp+itm.val);
      anims=floatNum(anims,player.x,player.y,`+${gained}HP`,'#40ff80');
      msgs2=msg(msgs2,`You drink ${itm.name} and recover ${gained} HP.`);
    } else if (itm.effect==='mana') {
      const gained=Math.min(itm.val,player.maxMp-player.mp);
      player.mp=Math.min(player.maxMp,player.mp+itm.val);
      anims=floatNum(anims,player.x,player.y,`+${gained}MP`,'#4088ff');
      msgs2=msg(msgs2,`You drink ${itm.name} and restore ${gained} MP.`);
    } else if (itm.effect==='atkBuff') {
      player.atk+=itm.val;
      player.buffs=[...(player.buffs||[]),{type:'atk',val:itm.val,dur:itm.dur}];
      anims=floatNum(anims,player.x,player.y,'STR UP!','#ff8040');
      msgs2=msg(msgs2,`You drink ${itm.name}. Strength surges for ${itm.dur} turns!`);
    }
  } else if (itm.kind==='scroll') {
    if (itm.effect==='fireball') {
      let killed=0;
      enemies=enemies.map(e=>{
        if (state.visible.has(`${e.x},${e.y}`)) {
          anims=floatNum(anims,e.x,e.y,`${itm.dmg}`,'#ff8800');
          const ne={...e,hp:e.hp-itm.dmg};
          if(ne.hp<=0)killed++;
          return ne;
        }
        return e;
      }).filter(e=>e.hp>0);
      msgs2=msg(msgs2,`FIREBALL! ${killed?`${killed} enemies burned!`:'Scorches the dungeon!'}`);
    } else if (itm.effect==='teleport') {
      const floors=[];
      for(let y=0;y<MH;y++) for(let x=0;x<MW;x++) if(state.map[y][x]===T.FLOOR) floors.push({x,y});
      if(floors.length){const t=floors[Math.floor(Math.random()*floors.length)];player.x=t.x;player.y=t.y;}
      msgs2=msg(msgs2,'You teleport to a random location!');
    } else if (itm.effect==='revealMap') {
      explored=new Set();
      for(let y=0;y<MH;y++) for(let x=0;x<MW;x++) explored.add(`${x},${y}`);
      msgs2=msg(msgs2,'The scroll reveals the entire floor!');
    } else if (itm.effect==='identify') {
      msgs2=msg(msgs2,'(Identify: all items are now known.)');
    }
  }

  let ns = { ...state, player, enemies, msgs:msgs2, anims, explored };
  return fov(ns);
}

function doDescend(state) {
  const { floor, player, map, rooms, enemies, items, explored } = state;
  if (floor>=5) return { ...state, msgs:msg(state.msgs,'This is the deepest floor.') };

  const saved = { ...state.savedFloors, [floor]:{ map, rooms, enemies, items, explored } };
  const nf = floor+1;

  if (saved[nf]) {
    const s=saved[nf];
    let px=player.x,py=player.y;
    for(let y=0;y<MH;y++) for(let x=0;x<MW;x++) if(s.map[y][x]===T.UP){px=x;py=y;break;}
    const vis=computeFOV(s.map,px,py,FOV);
    const exp2=new Set(s.explored); vis.forEach(k=>exp2.add(k));
    return {...state,floor:nf,map:s.map,rooms:s.rooms,enemies:s.enemies,items:s.items,
      explored:exp2,visible:vis,player:{...player,x:px,y:py},savedFloors:saved,
      msgs:msg(state.msgs,`You descend to floor ${nf}.`)};
  }

  const {map:nm,rooms:nr,start} = generateFloor(nf);
  const ne=spawnEnemies(nr,nm,nf,start);
  const ni=spawnItems(nr,nm,nf);
  const vis=computeFOV(nm,start.x,start.y,FOV);
  const exp2=new Set(vis);
  return {...state,floor:nf,map:nm,rooms:nr,enemies:ne,items:ni,
    explored:exp2,visible:vis,player:{...player,x:start.x,y:start.y},savedFloors:saved,
    msgs:msg(state.msgs,`You descend to floor ${nf}.`)};
}

function doAscend(state) {
  const { floor, player, savedFloors } = state;
  if (floor<=1) return { ...state, msgs:msg(state.msgs,'You cannot go higher.') };
  const s = savedFloors[floor-1];
  if (!s) return state;
  let px=player.x,py=player.y;
  for(let y=0;y<MH;y++) for(let x=0;x<MW;x++) if(s.map[y][x]===T.DOWN){px=x;py=y;break;}
  const vis=computeFOV(s.map,px,py,FOV);
  const exp2=new Set(s.explored); vis.forEach(k=>exp2.add(k));
  return {...state,floor:floor-1,map:s.map,rooms:s.rooms,enemies:s.enemies,items:s.items,
    explored:exp2,visible:vis,player:{...player,x:px,y:py},
    msgs:msg(state.msgs,`You ascend to floor ${floor-1}.`)};
}

// ─────────────────────────────────────────
// MAIN REDUCER
// ─────────────────────────────────────────
function reducer(state, action) {
  switch(action.type) {
    case 'MOVE':    return doMove(state, action.dx, action.dy);
    case 'WAIT': {
      let ns=enemiesActing(state); ns=tickBuffs(ns);
      return {...ns,turn:ns.turn+1};
    }
    case 'USE_ITEM': return doUseItem(state, action.id);
    case 'DROP_ITEM': {
      const itm=state.player.inventory.find(i=>i.id===action.id);
      if(!itm) return state;
      let p={...state.player};
      if(p.equip.weapon?.id===itm.id){p.atk-=itm.atk||0;p.equip={...p.equip,weapon:null};}
      if(p.equip.armor?.id===itm.id){p.def-=itm.def||0;p.equip={...p.equip,armor:null};}
      p.inventory=p.inventory.filter(i=>i.id!==action.id);
      return {...state,player:p,items:[...state.items,{...itm,x:p.x,y:p.y}],
        msgs:msg(state.msgs,`Dropped ${itm.name}.`)};
    }
    case 'ALLOC_STAT': {
      if(state.player.statPts<=0) return state;
      let p={...state.player,statPts:state.player.statPts-1};
      if(action.stat==='atk') p.atk+=2;
      if(action.stat==='def') p.def+=1;
      if(action.stat==='hp')  {p.maxHp+=6;p.hp=Math.min(p.hp+6,p.maxHp);}
      if(action.stat==='mp')  {p.maxMp+=6;p.mp=Math.min(p.mp+6,p.maxMp);}
      const phase=p.statPts<=0?'playing':'levelup';
      return {...state,player:p,phase};
    }
    case 'TICK_ANIMS': {
      const a=state.anims.map(a=>({...a,life:a.life-1,oy:a.oy-1.8})).filter(a=>a.life>0);
      return {...state,anims:a};
    }
    case 'NEW_GAME': return initState();
    default: return state;
  }
}

// ─────────────────────────────────────────
// CANVAS RENDERING
// ─────────────────────────────────────────
function renderCanvas(ctx, state) {
  const {map,player,enemies,items,visible,explored,anims,floor} = state;

  ctx.fillStyle='#080810';
  ctx.fillRect(0,0,CW,CH);

  const camX=Math.max(0,Math.min(MW-VW,player.x-Math.floor(VW/2)));
  const camY=Math.max(0,Math.min(MH-VH,player.y-Math.floor(VH/2)));

  // ── Tiles ──
  for(let ty=camY;ty<Math.min(MH,camY+VH);ty++) {
    for(let tx=camX;tx<Math.min(MW,camX+VW);tx++) {
      const k=`${tx},${ty}`;
      const vis=visible.has(k), exp=explored.has(k);
      if(!exp) continue;
      const sx=(tx-camX)*TS, sy=(ty-camY)*TS;
      const t=map[ty][tx];

      // background
      let bg;
      if(vis) {
        if(t===T.WALL) bg='#252545'; else if(t===T.DOWN) bg='#3d1818'; else if(t===T.UP) bg='#183d2e'; else bg='#1a1c38';
      } else {
        if(t===T.WALL) bg='#111120'; else bg='#0c0e1e';
      }
      ctx.fillStyle=bg; ctx.fillRect(sx,sy,TS,TS);

      // subtle grid on floor
      if(vis&&t!==T.WALL){ctx.strokeStyle='rgba(255,255,255,0.03)';ctx.strokeRect(sx+0.5,sy+0.5,TS-1,TS-1);}

      // glyph
      if(exp){
        ctx.font=`${TS-2}px monospace`;
        ctx.textAlign='center'; ctx.textBaseline='middle';
        const cx2=sx+TS/2, cy2=sy+TS/2;
        if(t===T.WALL) { ctx.fillStyle=vis?'#2e2e56':'#18182e'; ctx.fillText('#',cx2,cy2); }
        else if(t===T.DOWN){ ctx.fillStyle=vis?'#ff6060':'#a03030'; ctx.fillText('>',cx2,cy2); }
        else if(t===T.UP){   ctx.fillStyle=vis?'#60ffb0':'#309060'; ctx.fillText('<',cx2,cy2); }
        else if(t===T.DOOR){ ctx.fillStyle=vis?'#c89020':'#806010'; ctx.fillText('+',cx2,cy2); }
      }
    }
  }

  // ── Items ──
  for(const itm of items){
    if(!visible.has(`${itm.x},${itm.y}`)) continue;
    const sx=(itm.x-camX)*TS, sy=(itm.y-camY)*TS;
    if(sx<0||sx>=CW||sy<0||sy>=CH) continue;
    ctx.font=`${TS-2}px monospace`;
    ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillStyle=itm.color||'#fff';
    ctx.fillText(itm.char||'?',sx+TS/2,sy+TS/2);
  }

  // ── Enemies ──
  for(const e of enemies){
    if(!visible.has(`${e.x},${e.y}`)) continue;
    const sx=(e.x-camX)*TS, sy=(e.y-camY)*TS;
    if(sx<0||sx>=CW||sy<0||sy>=CH) continue;

    // low-hp flash
    if(e.hp<e.maxHp*0.3){ctx.fillStyle='rgba(220,0,0,0.18)';ctx.fillRect(sx,sy,TS,TS);}

    ctx.font=`bold ${TS-1}px monospace`;
    ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillStyle=e.color;
    ctx.fillText(e.char,sx+TS/2,sy+TS/2);

    // HP bar
    if(e.hp<e.maxHp){
      const bw=TS-2, ratio=e.hp/e.maxHp;
      ctx.fillStyle='#3a0000'; ctx.fillRect(sx+1,sy,bw,2);
      ctx.fillStyle=ratio>0.5?'#00cc44':ratio>0.25?'#cccc00':'#cc4400';
      ctx.fillRect(sx+1,sy,Math.ceil(bw*ratio),2);
    }
  }

  // ── Player ──
  {
    const sx=(player.x-camX)*TS, sy=(player.y-camY)*TS;
    ctx.font=`bold ${TS}px monospace`;
    ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillStyle='#ffe060';
    ctx.fillText('@',sx+TS/2,sy+TS/2);
  }

  // ── Floating damage numbers ──
  for(const a of anims){
    const sx=(a.x-camX)*TS+TS/2;
    const sy=(a.y-camY)*TS+a.oy;
    if(sx<-30||sx>CW+30||sy<-30||sy>CH+30) continue;
    const alpha=a.life/a.maxLife;
    ctx.globalAlpha=alpha;
    ctx.font=`bold 11px "Press Start 2P",monospace`;
    ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.strokeStyle='#000'; ctx.lineWidth=2;
    ctx.strokeText(a.text,sx,sy);
    ctx.fillStyle=a.color; ctx.fillText(a.text,sx,sy);
    ctx.globalAlpha=1;
  }

  // ── Floor indicator ──
  ctx.font='8px "Press Start 2P",monospace';
  ctx.fillStyle='rgba(180,180,220,0.6)';
  ctx.textAlign='left'; ctx.textBaseline='top';
  ctx.fillText(`Floor ${floor}/5`,4,4);
}

function renderMinimap(ctx, state) {
  const {map,player,enemies,explored,visible} = state;
  const S=2;
  ctx.fillStyle='#050510'; ctx.fillRect(0,0,MW*S,MH*S);
  for(let y=0;y<MH;y++) for(let x=0;x<MW;x++){
    const k=`${x},${y}`;
    if(!explored.has(k)) continue;
    const t=map[y][x], v=visible.has(k);
    let c;
    if(t===T.WALL) c=v?'#333355':'#181828';
    else if(t===T.DOWN) c='#dd4040';
    else if(t===T.UP)   c='#40ddaa';
    else c=v?'#3a3a70':'#20203a';
    ctx.fillStyle=c; ctx.fillRect(x*S,y*S,S,S);
  }
  for(const e of enemies){
    if(!visible.has(`${e.x},${e.y}`)) continue;
    ctx.fillStyle=e.isBoss?'#ff1010':'#ff7030';
    ctx.fillRect(e.x*S,e.y*S,S,S);
  }
  ctx.fillStyle='#ffe060';
  ctx.fillRect(player.x*S,player.y*S,S,S);
}

// ─────────────────────────────────────────
// BAR COMPONENT
// ─────────────────────────────────────────
function Bar({label, cur, max, color, bgColor}) {
  const pct = Math.max(0,Math.min(100,(cur/max)*100));
  return (
    <div style={{marginBottom:4}}>
      <div style={{color:'#9090b0',marginBottom:1,fontSize:8}}>{label}: {cur}/{max}</div>
      <div style={{background:bgColor||'#1a1a2a',height:7,borderRadius:2}}>
        <div style={{background:color,height:'100%',width:`${pct}%`,borderRadius:2,transition:'width 0.15s'}}/>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────
// MAIN COMPONENT
// ─────────────────────────────────────────
export default function RogueDungeon() {
  const [state, dispatch] = useReducer(reducer, null, initState);
  const mainRef  = useRef(null);
  const mmRef    = useRef(null);
  const rafRef   = useRef(null);

  // render canvas whenever state changes
  useEffect(()=>{
    if(!mainRef.current) return;
    renderCanvas(mainRef.current.getContext('2d'), state);
  },[state]);

  useEffect(()=>{
    if(!mmRef.current) return;
    renderMinimap(mmRef.current.getContext('2d'), state);
  },[state]);

  // animation tick (20fps independent of game turns)
  useEffect(()=>{
    let last=0;
    const loop=(ts)=>{
      if(ts-last>=50){ dispatch({type:'TICK_ANIMS'}); last=ts; }
      rafRef.current=requestAnimationFrame(loop);
    };
    rafRef.current=requestAnimationFrame(loop);
    return()=>cancelAnimationFrame(rafRef.current);
  },[]);

  // keyboard input
  useEffect(()=>{
    const onKey=(e)=>{
      const {phase} = state;
      if(phase==='dead'||phase==='won'){
        if(e.key==='Enter'||e.key===' ') dispatch({type:'NEW_GAME'});
        return;
      }
      if(phase==='levelup'){
        const map2={'1':'atk','2':'def','3':'hp','4':'mp'};
        if(map2[e.key]) dispatch({type:'ALLOC_STAT',stat:map2[e.key]});
        return;
      }
      // inventory number keys
      if(e.key>='1'&&e.key<='9'&&!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){
        const idx=parseInt(e.key)-1;
        const itm=state.player.inventory[idx];
        if(itm){ dispatch({type:'USE_ITEM',id:itm.id}); e.preventDefault(); }
        return;
      }
      switch(e.key){
        case 'ArrowUp':   case 'w': case 'W': dispatch({type:'MOVE',dx:0,dy:-1}); e.preventDefault(); break;
        case 'ArrowDown': case 's': case 'S': dispatch({type:'MOVE',dx:0,dy:1});  e.preventDefault(); break;
        case 'ArrowLeft': case 'a': case 'A': dispatch({type:'MOVE',dx:-1,dy:0}); e.preventDefault(); break;
        case 'ArrowRight':case 'd': case 'D': dispatch({type:'MOVE',dx:1,dy:0});  e.preventDefault(); break;
        case '.': dispatch({type:'WAIT'}); break;
        default: break;
      }
    };
    window.addEventListener('keydown',onKey);
    return()=>window.removeEventListener('keydown',onKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[state.phase,state.player.inventory]);

  const {player,msgs,floor,phase} = state;
  const inv = player.inventory;

  const sideStyle = {
    width:220,
    background:'#0a0a14',
    borderLeft:'2px solid #25255a',
    display:'flex',
    flexDirection:'column',
    padding:'8px 8px',
    gap:4,
    overflowY:'auto',
    fontFamily:'"Press Start 2P",monospace',
    fontSize:9,
    color:'#b0b0d0',
    flexShrink:0,
  };

  return (
    <div style={{
      display:'flex',flexDirection:'column',
      background:'#080810',height:'100vh',overflow:'hidden',
      userSelect:'none',
      fontFamily:'"Press Start 2P",monospace',
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap');
        * { box-sizing:border-box; margin:0; padding:0; }
        body { background:#080810; }
        ::-webkit-scrollbar{width:6px;} ::-webkit-scrollbar-track{background:#0a0a18;}
        ::-webkit-scrollbar-thumb{background:#2a2a5a;border-radius:3px;}
        button:hover{filter:brightness(1.3);}
      `}</style>

      <div style={{display:'flex',flex:1,overflow:'hidden',minHeight:0}}>
        {/* ── GAME CANVAS ── */}
        <div style={{position:'relative',flexShrink:0}}>
          <canvas ref={mainRef} width={CW} height={CH}
            style={{display:'block',imageRendering:'pixelated'}}/>

          {/* MINIMAP */}
          <div style={{position:'absolute',bottom:6,right:6,border:'1px solid #2a2a5a',lineHeight:0}}>
            <canvas ref={mmRef} width={MW*2} height={MH*2} style={{display:'block'}}/>
          </div>

          {/* ── DEAD SCREEN ── */}
          {phase==='dead'&&(
            <div style={{position:'absolute',inset:0,background:'rgba(0,0,0,0.82)',
              display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:12}}>
              <div style={{color:'#ff3030',fontSize:28,letterSpacing:4}}>YOU DIED</div>
              <div style={{color:'#909090',fontSize:9}}>Floor: {floor} | Level: {player.level} | Gold: {player.gold}</div>
              <div style={{color:'#606060',fontSize:8,marginTop:8}}>Press ENTER or SPACE to restart</div>
            </div>
          )}

          {/* ── WIN SCREEN ── */}
          {phase==='won'&&(
            <div style={{position:'absolute',inset:0,background:'rgba(0,0,0,0.82)',
              display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:12}}>
              <div style={{color:'#ffe060',fontSize:22,letterSpacing:2}}>VICTORY!</div>
              <div style={{color:'#c0c080',fontSize:9}}>The Dragon is slain!</div>
              <div style={{color:'#909090',fontSize:9}}>Level: {player.level} | Gold: {player.gold}</div>
              <div style={{color:'#606060',fontSize:8,marginTop:8}}>Press ENTER or SPACE to play again</div>
            </div>
          )}

          {/* ── LEVEL UP SCREEN ── */}
          {phase==='levelup'&&(
            <div style={{position:'absolute',inset:0,background:'rgba(0,0,0,0.80)',
              display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:10}}>
              <div style={{color:'#ffe060',fontSize:18}}>LEVEL UP!</div>
              <div style={{color:'#b0b0d0',fontSize:9}}>Level {player.level} — Points: {player.statPts}</div>
              <div style={{fontSize:8,color:'#707090',marginBottom:4}}>Press number to allocate</div>
              {[
                {k:'1',stat:'atk',label:'+2 ATK'},
                {k:'2',stat:'def',label:'+1 DEF'},
                {k:'3',stat:'hp', label:'+6 Max HP'},
                {k:'4',stat:'mp', label:'+6 Max MP'},
              ].map(({k,stat,label})=>(
                <button key={stat}
                  onClick={()=>dispatch({type:'ALLOC_STAT',stat})}
                  style={{background:'#181838',border:'1px solid #4a4a9a',color:'#c0c0e0',
                    fontFamily:'"Press Start 2P",monospace',fontSize:9,padding:'6px 20px',cursor:'pointer',
                    borderRadius:2,minWidth:180}}>
                  [{k}] {label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ── SIDEBAR ── */}
        <div style={sideStyle}>
          <div style={{color:'#ffe060',fontSize:11,marginBottom:2}}>DUNGEON CRAWLER</div>
          <div style={{color:'#505080',fontSize:8}}>Floor {floor} / 5 | Turn {state.turn}</div>

          <hr style={{border:'none',borderTop:'1px solid #252560',margin:'4px 0'}}/>

          {/* Character */}
          <div style={{color:'#d0d0ff',fontSize:10}}>Lv.{player.level} Adventurer</div>

          <Bar label="HP" cur={player.hp} max={player.maxHp} color="#c03030" bgColor="#3a0808"/>
          <Bar label="MP" cur={player.mp} max={player.maxMp} color="#2850c0" bgColor="#08103a"/>
          <Bar label="XP" cur={player.exp} max={player.expNext} color="#28a028" bgColor="#081808"/>

          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:2,marginTop:2}}>
            <div>ATK: <span style={{color:'#ff8060'}}>{player.atk}</span></div>
            <div>DEF: <span style={{color:'#60a0ff'}}>{player.def}</span></div>
            <div style={{color:'#ffd700'}}>Gold: {player.gold}</div>
          </div>

          <hr style={{border:'none',borderTop:'1px solid #252560',margin:'4px 0'}}/>

          {/* Equipment */}
          <div style={{color:'#7070b0',fontSize:8,marginBottom:3}}>EQUIPMENT</div>
          <div style={{color:'#78b4ff',fontSize:8,marginBottom:2}}>
            ⚔ {player.equip.weapon?.name||<span style={{color:'#404060'}}>(none)</span>}
          </div>
          <div style={{color:'#c8a050',fontSize:8}}>
            🛡 {player.equip.armor?.name||<span style={{color:'#404060'}}>(none)</span>}
          </div>

          <hr style={{border:'none',borderTop:'1px solid #252560',margin:'4px 0'}}/>

          {/* Inventory */}
          <div style={{color:'#7070b0',fontSize:8,marginBottom:3}}>
            INVENTORY ({inv.length}/{MAX_INV})
          </div>
          {inv.length===0&&<div style={{color:'#303050',fontSize:8}}>Empty</div>}
          {inv.map((itm,i)=>(
            <div key={itm.id}
              onClick={()=>dispatch({type:'USE_ITEM',id:itm.id})}
              style={{display:'flex',justifyContent:'space-between',alignItems:'center',
                color:itm.color,fontSize:8,cursor:'pointer',padding:'2px 3px',
                borderRadius:2,border:'1px solid transparent',
                transition:'background 0.1s',background:'transparent'}}
              onMouseEnter={e=>e.currentTarget.style.background='#1a1a38'}
              onMouseLeave={e=>e.currentTarget.style.background='transparent'}>
              <span>[{i+1}] {itm.name}</span>
              <button onClick={(e)=>{e.stopPropagation();dispatch({type:'DROP_ITEM',id:itm.id});}}
                style={{background:'none',border:'none',color:'#504050',fontSize:8,cursor:'pointer',padding:'0 2px'}}>✕</button>
            </div>
          ))}

          <hr style={{border:'none',borderTop:'1px solid #252560',margin:'4px 0'}}/>

          {/* Nearby enemies */}
          <div style={{color:'#7070b0',fontSize:8,marginBottom:3}}>NEARBY ENEMIES</div>
          {state.enemies
            .filter(e=>state.visible.has(`${e.x},${e.y}`))
            .slice(0,4)
            .map(e=>(
              <div key={e.id} style={{fontSize:8,marginBottom:2}}>
                <span style={{color:e.color}}>{e.char} {e.name}</span>
                <div style={{background:'#3a0000',height:4,borderRadius:1,marginTop:1}}>
                  <div style={{background:e.isBoss?'#ff2020':'#cc4020',height:'100%',
                    width:`${(e.hp/e.maxHp)*100}%`,borderRadius:1}}/>
                </div>
              </div>
            ))}
          {state.enemies.filter(e=>state.visible.has(`${e.x},${e.y}`)).length===0&&
            <div style={{color:'#303050',fontSize:8}}>None visible</div>}

          <div style={{flex:1}}/>
          <hr style={{border:'none',borderTop:'1px solid #252560',margin:'4px 0'}}/>

          {/* Controls */}
          <div style={{color:'#303060',fontSize:7,lineHeight:1.8}}>
            <div>WASD / Arrows — Move</div>
            <div>Bump enemy — Attack</div>
            <div>1-9 — Use inventory item</div>
            <div>Click item — Use / ✕ Drop</div>
            <div>. — Wait a turn</div>
            <div>&gt; / &lt; — Stairs down/up</div>
          </div>
        </div>
      </div>

      {/* ── MESSAGE LOG ── */}
      <div style={{
        height:72,background:'#08080f',borderTop:'2px solid #25255a',
        padding:'5px 10px',overflow:'hidden',
        display:'flex',flexDirection:'column',justifyContent:'flex-end',gap:1,
        flexShrink:0,
      }}>
        {msgs.slice(-5).map((m,i,arr)=>(
          <div key={i} style={{
            fontFamily:'"Press Start 2P",monospace',
            fontSize: i===arr.length-1?9:7,
            color: i===arr.length-1?'#d8d8ff':'#505070',
            whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis',
          }}>{m}</div>
        ))}
      </div>
    </div>
  );
}
