// boardThemes.js
// 6 mẫu bàn cờ cố định (vẽ texture bằng canvas, không cần file ảnh):
//   walnut  Gỗ óc chó + viền vàng + góc đồng      marble  Cẩm thạch trắng / xanh lục
//   neon    Kính cyan + carbon + viền phát sáng   pastel  Kem / tím lavender, viền đào bo tròn
//   leather Da cổ điển ép chỉ vàng               deco    Xà cừ / sơn mài xanh navy Art Deco
//
// createBoard(id) trả về { group, tilesGroup, theme, dispose }.
// Ô cờ nằm trên mặt phẳng y = 0, ô a1 ở (x = -3.5, z = +3.5).

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const TOP = 0.1; // mặt trên của viền
const INNER = 4; // nửa cạnh khu vực 8×8 ô

/* ================================================================== */
/* Công cụ vẽ canvas                                                   */
/* ================================================================== */

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeTex(paint, size, seed, repeat = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  paint(c.getContext('2d'), size, rng(seed));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat !== 1) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
  }
  return t;
}

function speckle(g, S, rnd, n, light, dark, alpha) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? light : dark},${alpha * (0.4 + rnd())})`;
    g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 1.6, 1 + rnd() * 1.6);
  }
}

function insetRect(g, S, inset, color, lw, dash) {
  g.save();
  g.strokeStyle = color;
  g.lineWidth = lw;
  if (dash) g.setLineDash(dash);
  g.strokeRect(inset, inset, S - 2 * inset, S - 2 * inset);
  g.restore();
}

function vignette(g, S, inner, outer) {
  const gr = g.createRadialGradient(S / 2, S / 2, S * 0.2, S / 2, S / 2, S * 0.75);
  gr.addColorStop(0, inner);
  gr.addColorStop(1, outer);
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
}

/** Vân gỗ: các đường lượn sóng tuần hoàn (ghép lặp không lộ đường nối ngang). */
function grain(g, S, rnd, { base, rgb, lines = 90, alpha = 0.14 }) {
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 6; i++) {
    const y = rnd() * S;
    const h = S * 0.22;
    const gr = g.createLinearGradient(0, y - h, 0, y + h);
    gr.addColorStop(0, `rgba(${rgb},0)`);
    gr.addColorStop(0.5, `rgba(${rgb},${0.05 + rnd() * 0.08})`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(0, y - h, S, h * 2);
  }
  for (let i = 0; i < lines; i++) {
    const y = rnd() * S;
    const k = 1 + ((rnd() * 3) | 0);
    const ph = rnd() * 6.28;
    const amp = 1 + rnd() * 4;
    g.strokeStyle = `rgba(${rgb},${alpha * (0.4 + rnd())})`;
    g.lineWidth = 0.5 + rnd() * 2;
    g.beginPath();
    for (let x = 0; x <= S; x += 8) {
      const yy = y + Math.sin((x / S) * Math.PI * 2 * k + ph) * amp;
      if (x) g.lineTo(x, yy);
      else g.moveTo(x, yy);
    }
    g.stroke();
  }
}

/** Cẩm thạch: nền loang + các đường vân ngẫu nhiên (nét mờ rộng + nét sắc mảnh). */
function marble(g, S, rnd, { base, veins, count }) {
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 16; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = S * (0.15 + rnd() * 0.3);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, rnd() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.12)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
  }
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let i = 0; i < count; i++) {
    const col = veins[(rnd() * veins.length) | 0];
    let x = rnd() * S;
    let y = rnd() * S;
    let a = rnd() * 6.28;
    const len = S * (0.4 + rnd() * 1.1);
    const pts = [[x, y]];
    for (let d = 0; d < len; d += 9) {
      a += (rnd() - 0.5) * 0.8;
      x += Math.cos(a) * 9;
      y += Math.sin(a) * 9;
      pts.push([x, y]);
    }
    const stroke = (w, al) => {
      g.strokeStyle = `rgba(${col},${al})`;
      g.lineWidth = w;
      g.beginPath();
      pts.forEach(([px, py], k) => (k ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.stroke();
    };
    stroke(3 + rnd() * 4, 0.06);
    stroke(0.6 + rnd() * 1.6, 0.35 + rnd() * 0.4);
  }
}

function carbon(g, S) {
  g.fillStyle = '#12161a';
  g.fillRect(0, 0, S, S);
  const n = 32;
  const c = S / n;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const horizontal = ((i + j) & 1) === 0;
      const gr = horizontal ? g.createLinearGradient(i * c, 0, (i + 1) * c, 0) : g.createLinearGradient(0, j * c, 0, (j + 1) * c);
      gr.addColorStop(0, '#0d1013');
      gr.addColorStop(0.5, '#2b3138');
      gr.addColorStop(1, '#0d1013');
      g.fillStyle = gr;
      g.fillRect(i * c, j * c, c, c);
    }
  }
  insetRect(g, S, 3, 'rgba(120,200,220,0.25)', 2);
}

function glass(g, S) {
  const gr = g.createLinearGradient(0, 0, S, S);
  gr.addColorStop(0, '#e6fcfd');
  gr.addColorStop(1, '#9fdde6');
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  g.fillStyle = 'rgba(255,255,255,0.28)';
  g.fillRect(S * 0.07, S * 0.07, S * 0.86, S * 0.86);
  insetRect(g, S, S * 0.07, 'rgba(255,255,255,0.85)', 3);
  insetRect(g, S, S * 0.035, 'rgba(50,140,165,0.55)', 2);
  g.fillStyle = 'rgba(255,255,255,0.24)';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(S * 0.75, 0);
  g.lineTo(0, S * 0.75);
  g.closePath();
  g.fill();
}

function flatTile(g, S, rnd, top, bottom, edgeLight, edgeDark) {
  const gr = g.createLinearGradient(0, 0, 0, S);
  gr.addColorStop(0, top);
  gr.addColorStop(1, bottom);
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  speckle(g, S, rnd, 1800, '255,255,255', '90,70,110', 0.06);
  insetRect(g, S, 3, edgeLight, 4);
  insetRect(g, S, 8, edgeDark, 2);
}

function parchment(g, S, rnd) {
  g.fillStyle = '#e0cfaa';
  g.fillRect(0, 0, S, S);
  vignette(g, S, 'rgba(255,248,225,0.35)', 'rgba(120,85,40,0.30)');
  speckle(g, S, rnd, 2500, '255,250,235', '120,90,50', 0.12);
  insetRect(g, S, S * 0.06, '#b98f35', 2.2);
  insetRect(g, S, S * 0.095, '#b98f35', 1.2, [2, 3]);
  g.fillStyle = '#b98f35';
  for (const [x, y] of [[0.06, 0.06], [0.94, 0.06], [0.06, 0.94], [0.94, 0.94]]) {
    g.beginPath();
    g.arc(x * S, y * S, 3, 0, 6.28);
    g.fill();
  }
}

function redLeather(g, S, rnd) {
  g.fillStyle = '#6d2a22';
  g.fillRect(0, 0, S, S);
  vignette(g, S, 'rgba(150,60,45,0.30)', 'rgba(20,0,0,0.38)');
  speckle(g, S, rnd, 4500, '200,100,80', '30,5,5', 0.18);
  const c = S / 2;
  const diamond = (rad, col, lw, off = 0) => {
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.beginPath();
    g.moveTo(c + off, c - rad + off);
    g.lineTo(c + rad + off, c + off);
    g.lineTo(c + off, c + rad + off);
    g.lineTo(c - rad + off, c + off);
    g.closePath();
    g.stroke();
  };
  for (const rad of [S * 0.3, S * 0.18]) {
    diamond(rad, 'rgba(20,0,0,0.45)', 3, 1.5);
    diamond(rad, 'rgba(215,125,105,0.35)', 2);
  }
  g.save();
  g.translate(c, c);
  g.rotate(Math.PI / 4);
  g.strokeStyle = 'rgba(215,125,105,0.28)';
  g.lineWidth = 2;
  g.strokeRect(-S * 0.21, -S * 0.21, S * 0.42, S * 0.42);
  g.restore();
  insetRect(g, S, S * 0.06, '#c19a45', 2);
  insetRect(g, S, S * 0.095, '#c19a45', 1.2, [2, 3]);
}

function pearl(g, S, rnd) {
  g.fillStyle = '#ecdfc2';
  g.fillRect(0, 0, S, S);
  const q = S / 2;
  const tones = [['#f8ebd5', '#e4d6b6'], ['#e9dcc0', '#f4e8d3'], ['#efe4d0', '#e2dcc4'], ['#f6e8d8', '#e7d9bd']];
  for (let qy = 0; qy < 2; qy++) {
    for (let qx = 0; qx < 2; qx++) {
      const [a, b] = tones[(rnd() * tones.length) | 0];
      const gr = g.createLinearGradient(qx * q, qy * q, (qx + 1) * q, (qy + 1) * q);
      gr.addColorStop(0, a);
      gr.addColorStop(1, b);
      g.fillStyle = gr;
      g.fillRect(qx * q, qy * q, q, q);
      for (let i = 0; i < 4; i++) {
        g.fillStyle = `rgba(${rnd() < 0.5 ? '255,205,205' : '195,235,235'},${0.1 + rnd() * 0.12})`;
        g.beginPath();
        g.ellipse(qx * q + rnd() * q, qy * q + rnd() * q, q * (0.2 + rnd() * 0.3), q * (0.1 + rnd() * 0.2), rnd() * 3, 0, 6.28);
        g.fill();
      }
    }
  }
  g.strokeStyle = 'rgba(190,150,70,0.45)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(q, 0); g.lineTo(q, S);
  g.moveTo(0, q); g.lineTo(S, q);
  g.stroke();
  insetRect(g, S, 7, 'rgba(200,160,70,0.85)', 3);
}

function lacquer(g, S) {
  const gr = g.createRadialGradient(S * 0.4, S * 0.35, S * 0.05, S / 2, S / 2, S * 0.78);
  gr.addColorStop(0, '#25387a');
  gr.addColorStop(1, '#0a1230');
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  const o = S * 0.045;
  const i = S * 0.21;
  g.fillStyle = 'rgba(0,0,10,0.28)';
  g.fillRect(i, i, S - 2 * i, S - 2 * i);
  g.strokeStyle = '#c9a24a';
  g.lineWidth = 3;
  g.strokeRect(o, o, S - 2 * o, S - 2 * o);
  g.strokeRect(i, i, S - 2 * i, S - 2 * i);
  g.beginPath();
  g.moveTo(o, o); g.lineTo(i, i);
  g.moveTo(S - o, o); g.lineTo(S - i, i);
  g.moveTo(o, S - o); g.lineTo(i, S - i);
  g.moveTo(S - o, S - o); g.lineTo(S - i, S - i);
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.10)';
  g.beginPath();
  g.moveTo(0, S * 0.45);
  g.lineTo(S * 0.45, 0);
  g.lineTo(S * 0.62, 0);
  g.lineTo(0, S * 0.62);
  g.closePath();
  g.fill();
}

function brushedMetal(g, S, rnd) {
  const gr = g.createLinearGradient(0, 0, S, S);
  gr.addColorStop(0, '#343b44');
  gr.addColorStop(1, '#20252b');
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},${0.02 + rnd() * 0.05})`;
    g.lineWidth = 1;
    const y = rnd() * S;
    g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke();
  }
}

function leatherFrame(g, S, rnd) {
  g.fillStyle = '#4a2a1b';
  g.fillRect(0, 0, S, S);
  speckle(g, S, rnd, 9000, '150,95,60', '10,0,0', 0.2);
}

function blackLacquer(g, S) {
  const gr = g.createLinearGradient(0, 0, S, S);
  gr.addColorStop(0, '#1a1a22');
  gr.addColorStop(1, '#07070b');
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
}

/* ================================================================== */
/* Mô tả 6 mẫu                                                         */
/* ================================================================== */

const GLOSS_STONE = { roughness: 0.16, clearcoat: 0.8, clearcoatRoughness: 0.08, envMapIntensity: 0.9 };

export const BOARD_THEMES = [
  {
    id: 'walnut', label: 'Gỗ óc chó', chip: ['#d9a869', '#5c3a28', '#4a2b1c'],
    light: { paint: (g, S, r) => grain(g, S, r, { base: '#d9a869', rgb: '110,62,20', lines: 110, alpha: 0.16 }), mat: { roughness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.25, envMapIntensity: 0.8 } },
    dark: { paint: (g, S, r) => grain(g, S, r, { base: '#5c3a28', rgb: '15,5,0', lines: 120, alpha: 0.24 }), mat: { roughness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.25, envMapIntensity: 0.8 } },
    gap: 0, tileRadius: 0, bed: { color: '#2a1a10' },
    frame: { paint: (g, S, r) => grain(g, S, r, { base: '#4a2b1c', rgb: '15,5,0', lines: 150, alpha: 0.22 }), outer: 4.6, radius: 0.05, bevel: 0, repeat: 0.25, mat: { roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.2, envMapIntensity: 1.1 } },
    lines: [{ pos: 4.04, w: 0.045, m: 'gold' }, { pos: 4.14, w: 0.02, m: 'gold' }],
    corners: 'brass', beads: { pos: 4.52, r: 0.042, step: 0.125, color: '#6d4430' },
    label: '#e8c565', labelShadow: 'rgba(40,22,8,0.55)',
  },
  {
    id: 'marble', label: 'Cẩm thạch xanh', chip: ['#e8e6df', '#2c3d35', '#2a3a33'],
    light: { paint: (g, S, r) => marble(g, S, r, { base: '#e9e7e0', veins: ['190,150,90', '120,120,115', '215,195,150'], count: 16 }), mat: GLOSS_STONE },
    dark: { paint: (g, S, r) => marble(g, S, r, { base: '#2c3d35', veins: ['220,235,225', '120,170,140', '70,100,85'], count: 26 }), mat: GLOSS_STONE },
    gap: 0, tileRadius: 0, bed: { color: '#18211c' },
    frame: { paint: (g, S, r) => marble(g, S, r, { base: '#2a3a33', veins: ['220,235,225', '130,175,150'], count: 30 }), outer: 4.6, radius: 0.05, bevel: 0, repeat: 0.3, mat: GLOSS_STONE },
    lines: [{ pos: 4.03, w: 0.05, m: 'gold' }, { pos: 4.55, w: 0.03, m: 'gold' }],
    corners: 'goldSquare',
    label: '#e8c565', labelShadow: 'rgba(0,10,5,0.6)',
  },
  {
    id: 'neon', label: 'Kính công nghệ', chip: ['#bfeef2', '#1d2227', '#2c3239'],
    light: { paint: (g, S) => glass(g, S), mat: { roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.0 } },
    dark: { paint: (g, S) => carbon(g, S), mat: { roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.2, envMapIntensity: 1.2 } },
    gap: 0.035, tileRadius: 0.03, bed: { color: '#06080b' },
    frame: { paint: (g, S, r) => brushedMetal(g, S, r), outer: 4.62, radius: 0.12, bevel: 0.04, repeat: 0.3, mat: { metalness: 0.85, roughness: 0.32, clearcoat: 0.3, envMapIntensity: 1.3 } },
    lines: [{ pos: 4.06, w: 0.03, m: 'cyan' }, { pos: 4.5, w: 0.025, m: 'cyan' }],
    corners: 'cap',
    label: '#7be8ff', labelShadow: 'rgba(0,25,35,0.7)',
  },
  {
    id: 'pastel', label: 'Pastel kem – tím', chip: ['#e4d9b8', '#7a66a3', '#f1aa8a'],
    light: { paint: (g, S, r) => flatTile(g, S, r, '#cfbf94', '#c1ae82', 'rgba(255,255,255,0.3)', 'rgba(110,90,50,0.25)'), mat: { roughness: 0.65, clearcoat: 0.1, clearcoatRoughness: 0.6, envMapIntensity: 0.5 } },
    dark: { paint: (g, S, r) => flatTile(g, S, r, '#5a467f', '#4d3a70', 'rgba(255,255,255,0.2)', 'rgba(25,10,55,0.35)'), mat: { roughness: 0.65, clearcoat: 0.1, clearcoatRoughness: 0.6, envMapIntensity: 0.5 } },
    gap: 0.03, tileRadius: 0.035, bed: { color: '#d9c4af' },
    frame: { paint: (g, S, r) => grain(g, S, r, { base: '#f2ad8c', rgb: '205,115,80', lines: 70, alpha: 0.1 }), outer: 4.7, radius: 0.42, bevel: 0.06, repeat: 0.3, mat: { roughness: 0.45, clearcoat: 0.55, clearcoatRoughness: 0.3 } },
    lines: [],
    corners: null,
    label: '#7a4636', labelShadow: 'rgba(255,225,205,0.5)',
  },
  {
    id: 'leather', label: 'Da cổ điển', chip: ['#e0cfaa', '#6d2a22', '#4a2a1b'],
    light: { paint: (g, S, r) => parchment(g, S, r), mat: { roughness: 0.6, clearcoat: 0.22, clearcoatRoughness: 0.5 } },
    dark: { paint: (g, S, r) => redLeather(g, S, r), mat: { roughness: 0.6, clearcoat: 0.22, clearcoatRoughness: 0.5 } },
    gap: 0.02, tileRadius: 0, bed: { color: '#2b1a12' },
    frame: { paint: (g, S, r) => leatherFrame(g, S, r), outer: 4.6, radius: 0.06, bevel: 0, repeat: 0.3, mat: { roughness: 0.62, clearcoat: 0.22, clearcoatRoughness: 0.45 } },
    lines: [{ pos: 4.05, w: 0.03, m: 'gold' }, { pos: 4.5, w: 0.02, m: 'gold' }],
    corners: 'brass', rivets: true,
    label: '#dcb75e', labelShadow: 'rgba(20,8,0,0.6)',
  },
  {
    id: 'deco', label: 'Xà cừ Art Deco', chip: ['#ecdfc2', '#12204a', '#0c0c11'],
    light: { paint: (g, S, r) => pearl(g, S, r), mat: { roughness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.1, envMapIntensity: 0.9 } },
    dark: { paint: (g, S) => lacquer(g, S), mat: { roughness: 0.14, clearcoat: 0.9, clearcoatRoughness: 0.06, envMapIntensity: 1.0 } },
    gap: 0.035, tileRadius: 0.02, bed: { color: '#b8944a', metalness: 1, roughness: 0.3 },
    frame: { paint: (g, S) => blackLacquer(g, S), outer: 4.6, radius: 0.03, bevel: 0, repeat: 0.3, mat: { roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.2 } },
    lines: [{ pos: 4.04, w: 0.05, m: 'gold' }, { pos: 4.16, w: 0.02, m: 'gold' }, { pos: 4.52, w: 0.06, m: 'gold' }],
    corners: 'goldSquare',
    label: '#e8c565', labelShadow: 'rgba(0,0,0,0.6)',
  },
];

/* ================================================================== */
/* Hình học                                                            */
/* ================================================================== */

function roundedRect(path, x, y, w, h, r) {
  const k = Math.max(r, 0.001);
  path.moveTo(x + k, y);
  path.lineTo(x + w - k, y);
  path.quadraticCurveTo(x + w, y, x + w, y + k);
  path.lineTo(x + w, y + h - k);
  path.quadraticCurveTo(x + w, y + h, x + w - k, y + h);
  path.lineTo(x + k, y + h);
  path.quadraticCurveTo(x, y + h, x, y + h - k);
  path.lineTo(x, y + k);
  path.quadraticCurveTo(x, y, x + k, y);
}

/** Khung viền dạng vòng (có lỗ vuông ở giữa), mặt trên ở y = TOP. */
function ringGeometry(outer, inner, radius, depth, bevel) {
  const o = outer - bevel;
  const i = inner + bevel;
  const shape = new THREE.Shape();
  roundedRect(shape, -o, -o, o * 2, o * 2, Math.max(radius - bevel, 0.001));
  const hole = new THREE.Path();
  hole.moveTo(-i, -i);
  hole.lineTo(-i, i);
  hole.lineTo(i, i);
  hole.lineTo(i, -i);
  hole.closePath();
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 14,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function brassCornerGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(0.95, 0);
  s.lineTo(0.95, 0.09);
  s.quadraticCurveTo(0.35, 0.12, 0.09, 0.95);
  s.lineTo(0, 0.95);
  s.lineTo(0, 0);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function labelTexture(text, color, shadow) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 84px Georgia, "Times New Roman", serif';
  g.fillStyle = shadow;
  g.fillText(text, 65, 68);
  g.fillStyle = color;
  g.fillText(text, 64, 66);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/* ================================================================== */
/* Dựng bàn cờ                                                         */
/* ================================================================== */

export function createBoard(themeId) {
  const th = BOARD_THEMES.find((t) => t.id === themeId) || BOARD_THEMES[0];
  const disposables = [];
  const track = (o) => { disposables.push(o); return o; };
  const group = new THREE.Group();

  const lineMats = {
    gold: track(new THREE.MeshStandardMaterial({ color: 0xd9a92f, metalness: 1, roughness: 0.27, envMapIntensity: 1.5 })),
    cyan: track(new THREE.MeshBasicMaterial({ color: 0x7be8ff, toneMapped: false })),
  };

  // Nền dưới các ô: lộ ra thành rãnh giữa các ô (vàng với Art Deco)
  const bedMat = track(new THREE.MeshStandardMaterial({
    color: th.bed.color, metalness: th.bed.metalness || 0, roughness: th.bed.roughness ?? 0.6, envMapIntensity: 1.2,
  }));
  const bed = new THREE.Mesh(track(new THREE.BoxGeometry(INNER * 2 + 0.04, 0.38, INNER * 2 + 0.04)), bedMat);
  bed.position.y = -0.21;
  bed.receiveShadow = true;
  group.add(bed);

  // Ô cờ
  const size = 1 - th.gap;
  const tileGeo = track(th.tileRadius
    ? new RoundedBoxGeometry(size, 0.2, size, 3, th.tileRadius)
    : new THREE.BoxGeometry(size, 0.2, size));
  const tileMats = (spec, seeds) => seeds.map((seed) => track(new THREE.MeshPhysicalMaterial({
    map: track(makeTex(spec.paint, 256, seed)), ...spec.mat,
  })));
  const lightMats = tileMats(th.light, [11, 12]);
  const darkMats = tileMats(th.dark, [21, 22]);
  const tilesGroup = new THREE.Group();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const isLight = ((f + r) & 1) === 1; // a1 là ô tối
      const mats = isLight ? lightMats : darkMats;
      const tile = new THREE.Mesh(tileGeo, mats[(f * 5 + r * 3) % 2]);
      tile.position.set(f - 3.5, -0.1, 3.5 - r);
      tile.receiveShadow = true;
      tile.userData.tileSq = r * 8 + f;
      tilesGroup.add(tile);
    }
  }
  group.add(tilesGroup);

  // Khung viền
  const depth = 0.5;
  const bevel = th.frame.bevel || 0;
  const frame = new THREE.Mesh(
    track(ringGeometry(th.frame.outer, INNER, th.frame.radius, depth, bevel)),
    track(new THREE.MeshPhysicalMaterial({ map: track(makeTex(th.frame.paint, 512, 77, th.frame.repeat)), ...th.frame.mat })),
  );
  frame.position.y = TOP - (depth + bevel);
  frame.castShadow = true;
  frame.receiveShadow = true;
  group.add(frame);

  // Đường chỉ nạm (vàng / phát sáng)
  const lineH = 0.016;
  for (const { pos, w, m } of th.lines) {
    const mat = lineMats[m];
    const long = pos * 2 + w;
    for (const s of [-1, 1]) {
      const a = new THREE.Mesh(track(new THREE.BoxGeometry(long, lineH, w)), mat);
      a.position.set(0, TOP + lineH / 2, s * pos);
      const b = new THREE.Mesh(track(new THREE.BoxGeometry(w, lineH, pos * 2 - w)), mat);
      b.position.set(s * pos, TOP + lineH / 2, 0);
      a.castShadow = b.castShadow = m !== 'cyan';
      group.add(a, b);
    }
  }

  // Trang trí góc
  const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  if (th.corners === 'brass') {
    const geo = track(brassCornerGeometry());
    const mat = track(new THREE.MeshStandardMaterial({ color: 0xb8923a, metalness: 1, roughness: 0.34, envMapIntensity: 1.4 }));
    for (const [sx, sz] of corners) {
      const m = new THREE.Mesh(geo, mat);
      m.scale.set(-sx, 1, sz); // hướng vào trong bàn cờ
      m.position.set(sx * th.frame.outer, TOP + 0.002, sz * th.frame.outer);
      m.castShadow = true;
      group.add(m);
    }
  } else if (th.corners === 'goldSquare') {
    const geo = track(new THREE.BoxGeometry(0.3, 0.02, 0.3));
    for (const [sx, sz] of corners) {
      const m = new THREE.Mesh(geo, lineMats.gold);
      m.position.set(sx * 4.3, TOP + 0.01, sz * 4.3);
      group.add(m);
    }
  } else if (th.corners === 'cap') {
    const capGeo = track(new THREE.BoxGeometry(0.62, 0.1, 0.62));
    const capMat = track(new THREE.MeshStandardMaterial({ color: 0x1c2127, metalness: 0.85, roughness: 0.3, envMapIntensity: 1.3 }));
    const glowGeo = track(new THREE.BoxGeometry(0.34, 0.012, 0.05));
    for (const [sx, sz] of corners) {
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(sx * 4.3, TOP + 0.05, sz * 4.3);
      cap.castShadow = true;
      const glow = new THREE.Mesh(glowGeo, lineMats.cyan);
      glow.position.set(sx * 4.3, TOP + 0.106, sz * 4.3);
      group.add(cap, glow);
    }
  }

  // Hàng hạt trang trí (óc chó) và đinh tán (da)
  if (th.beads) {
    const { pos, r, step, color } = th.beads;
    const pts = [];
    for (let v = -pos + step / 2; v < pos; v += step) {
      pts.push([v, pos], [v, -pos], [pos, v], [-pos, v]);
    }
    const mesh = new THREE.InstancedMesh(
      track(new THREE.SphereGeometry(r, 10, 8)),
      track(new THREE.MeshStandardMaterial({ color, roughness: 0.35, envMapIntensity: 1 })),
      pts.length,
    );
    const m4 = new THREE.Matrix4();
    pts.forEach(([x, z], i) => { m4.makeTranslation(x, TOP + 0.005, z); mesh.setMatrixAt(i, m4); });
    mesh.castShadow = true;
    group.add(mesh);
  }
  if (th.rivets) {
    const geo = track(new THREE.SphereGeometry(0.035, 12, 8));
    for (const [sx, sz] of corners) {
      for (const k of [0.3, 0.6]) {
        for (const [dx, dz] of [[k, 0.07], [0.07, k]]) {
          const m = new THREE.Mesh(geo, lineMats.gold);
          m.position.set(sx * (th.frame.outer - dx), TOP + 0.03, sz * (th.frame.outer - dz));
          group.add(m);
        }
      }
    }
  }

  // Tọa độ a–h, 1–8 (đọc được từ cả hai phía)
  const labelGeo = track(new THREE.PlaneGeometry(0.42, 0.42));
  const addLabel = (text, x, z, flip) => {
    const m = new THREE.Mesh(labelGeo, track(new THREE.MeshBasicMaterial({
      map: track(labelTexture(text, th.label, th.labelShadow)), transparent: true, depthWrite: false, toneMapped: false,
    })));
    m.rotation.set(-Math.PI / 2, 0, flip ? Math.PI : 0);
    m.position.set(x, TOP + 0.024, z);
    group.add(m);
  };
  for (let i = 0; i < 8; i++) {
    const fileChar = 'abcdefgh'[i];
    const rankChar = String(i + 1);
    addLabel(fileChar, i - 3.5, 4.32, false);
    addLabel(fileChar, i - 3.5, -4.32, true);
    addLabel(rankChar, -4.32, 3.5 - i, false);
    addLabel(rankChar, 4.32, 3.5 - i, true);
  }

  return {
    group,
    tilesGroup,
    theme: th,
    dispose() {
      for (const o of disposables) if (o && o.dispose) o.dispose();
    },
  };
}
