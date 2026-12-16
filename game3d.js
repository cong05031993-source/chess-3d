// game3d.js
// Hiển thị bàn cờ 3D bằng Three.js, tải model .glb, chuẩn hóa kích thước bằng Box3,
// tô màu 2 phe từ cùng bộ model, xử lý click / gợi ý nước đi / animation / góc nhìn.
// 6 mẫu bàn cờ nằm trong boardThemes.js; bộ óc của máy trong aiEngine.js (chạy qua aiWorker.js); âm thanh trong audio.js.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Chess, WHITE, BLACK, fileOf, rankOf, toIndex, squareName } from './chessEngine.js?v=5';
import { BOARD_THEMES, createBoard } from './boardThemes.js?v=4';
import { AudioManager } from './audio.js?v=4';
import { Learner } from './learn.js?v=5';

/* ================================================================== */
/* Cấu hình                                                            */
/* ================================================================== */

const MODEL_DIR = './assets/models/';
const MODEL_FILES = {
  k: 'king.glb', q: 'queen.glb', b: 'bishop.glb',
  n: 'knight.glb', r: 'rook.glb', p: 'pawn.glb',
};
const PIECE_TYPES = ['k', 'q', 'b', 'n', 'r', 'p'];

// Chiều cao quân theo đơn vị ô cờ (1 ô = 1 đơn vị). Vua = 100%.
const KING_HEIGHT = 1.65;
const HEIGHT_RATIO = { k: 1.0, q: 0.9, b: 0.78, n: 0.75, r: 0.7, p: 0.5 };

// Xoay thêm (radian) nếu model của bạn không quay mặt về phía đối phương.
// Ví dụ model Mã nhìn lệch 90°: n: Math.PI / 2
const FACING_OFFSET = { k: 0, q: 0, b: 0, n: 0, r: 0, p: 0 };

// Phần trăm chiều cao từ đó trở lên được mạ vàng (thánh giá của Vua, đỉnh vương miện của Hậu)
const GOLD_TIP = { k: 0.84, q: 0.93 };

// 6 màu quân (lấy từ ảnh mẫu). Mỗi phe chọn độc lập, không trùng màu phe kia.
const PIECE_COLORS = [
  { id: 'pink', name: 'Hồng', label: 'Hồng pastel', color: 0xf08fa6 },
  { id: 'navy', name: 'Xanh', label: 'Xanh dương đậm', color: 0x1f3078 },
  { id: 'ivory', name: 'Ngà', label: 'Trắng ngà', color: 0xeadfca },
  { id: 'mint', name: 'Ngọc', label: 'Xanh ngọc', color: 0x86cfc3 },
  { id: 'purple', name: 'Tím', label: 'Tím', color: 0x74399a },
  { id: 'black', name: 'Đen', label: 'Đen bóng', color: 0x23232a },
];

const TEAMS = {
  [WHITE]: { name: 'Hồng', color: 0xf08fa6 },
  [BLACK]: { name: 'Xanh', color: 0x1f3078 },
};
const CREAM = 0xfdf4ec;
const GOLD = 0xd8a63a;

const CAMERA_ELEVATION_DEG = 60; // góc nhìn mặc định
const ELEVATION_MIN = 5; // thấp nhất: gần như nhìn ngang mặt bàn
const ELEVATION_MAX = 88; // cao nhất: gần như nhìn thẳng từ trên xuống
const CAMERA_BASE_DISTANCE = 15;
const ZOOM_MIN = 8; // gần nhất
const ZOOM_MAX = 40; // xa nhất
const PAN_LIMIT = 3.5; // giới hạn dịch bàn cờ (chuột phải)
const DEFAULT_TARGET = new THREE.Vector3(0, 0.35, 0);

const PROMO_LABELS = { q: 'Hậu', r: 'Xe', b: 'Tượng', n: 'Mã' };
const PROMO_GLYPHS = { q: '♛', r: '♜', b: '♝', n: '♞' };

// Các cấp độ khi chơi với máy (độ mạnh là ước lượng, không phải điểm Elo đo thực tế)
const AI_LEVELS = [
  { id: 1, name: 'Mới tập', desc: 'Đi gần như ngẫu nhiên, hay bỏ quân. Hợp khi bạn vừa biết luật.' },
  { id: 2, name: 'Dễ', desc: 'Nhìn trước 1 nước, thỉnh thoảng đi sai.' },
  { id: 3, name: 'Trung bình', desc: 'Nhìn trước 2 nước, biết bảo vệ quân.' },
  { id: 4, name: 'Khá', desc: 'Nhìn trước 4 nước, trao đổi quân hợp lý.' },
  { id: 5, name: 'Mạnh', desc: 'Nhìn sâu hơn, nghĩ khoảng 2–3 giây mỗi nước. Khá khó với người chơi giải trí.' },
];

const PREF_KEY = 'chess3d.prefs.v2';
function loadPrefs() {
  const defaults = { colorW: 'pink', colorB: 'navy', board: BOARD_THEMES[0].id, lockView: false, autoTurn: false, exposure: 0.95, gloss: 1,
    aiLevel: 3, aiSide: 'w', learnDone: {}, learnLast: null, musicOn: true, musicVol: 0.35, sfxOn: true, sfxVol: 0.7, showHints: true };
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(PREF_KEY) || '{}') };
  } catch {
    return defaults;
  }
}

/* ================================================================== */
/* Tiện ích: tween, easing                                             */
/* ================================================================== */

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const tweens = new Set();

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

function tween(duration, onUpdate, ease = easeInOut) {
  const dur = reduceMotion ? duration * 0.35 : duration;
  return new Promise((resolve) => {
    tweens.add({ t0: performance.now(), dur, onUpdate, ease, resolve });
  });
}

function stepTweens() {
  const now = performance.now();
  for (const t of tweens) {
    const k = Math.min(1, (now - t.t0) / t.dur);
    t.onUpdate(t.ease(k), k);
    if (k >= 1) {
      tweens.delete(t);
      t.resolve();
    }
  }
}

const sqXZ = (sq) => [fileOf(sq) - 3.5, 3.5 - rankOf(sq)];
const $ = (id) => document.getElementById(id);
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

/* ================================================================== */
/* Môi trường ánh sáng kiểu studio (tạo các vệt sáng bóng trên quân)    */
/* ================================================================== */

function createStudioEnvironment() {
  const env = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.BoxGeometry(30, 18, 30),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3a4160).multiplyScalar(0.9), side: THREE.BackSide }),
  );
  room.position.y = 6;
  env.add(room);
  const panel = (w, h, x, y, z, intensity, color = 0xffffff) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 1, 0);
    env.add(m);
  };
  panel(10, 10, 0, 14, 0, 7, 0xfff4e6); // softbox lớn phía trên
  panel(4, 11, -12, 6, 5, 5, 0xfff0dd); // đèn trái (ấm)
  panel(3, 11, 12, 6, -3, 4.5, 0xd7e6ff); // đèn phải (lạnh)
  panel(12, 3.5, 0, 4, -14, 4); // đèn sau
  // Phía sau camera chỉ để một tấm sáng nhẹ: tấm sáng mạnh ở đây sẽ phản chiếu chói lên mặt quân đang quay về phía người chơi
  panel(14, 6, 0, 3, 14, 0.9, 0xffe9e0);
  return env;
}

/* ================================================================== */
/* Model quân cờ: chuẩn hóa bằng Box3                                  */
/* ================================================================== */

/**
 * Tìm "vòng cổ" (collar) của quân: chỗ tiết diện phình ra rồi thắt lại ngay bên dưới đầu quân.
 * Dùng để đặt dải viền kem + vàng giống ảnh mẫu. Trả về { y0, y1 } hoặc null nếu không thấy.
 */
function detectCollar(group, H) {
  const bins = 120;
  const r = new Float32Array(bins);
  for (const mesh of group.children) {
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const b = Math.min(bins - 1, Math.max(0, Math.floor((pos.getY(i) / H) * bins)));
      const d = Math.hypot(pos.getX(i), pos.getZ(i));
      if (d > r[b]) r[b] = d;
    }
  }
  // Model ít đỉnh có thể để trống một số khoảng độ cao: nội suy tuyến tính cho liền mạch
  const filled = [];
  for (let i = 0; i < bins; i++) if (r[i] > 0) filled.push(i);
  if (filled.length < 4) return null;
  for (let i = 0; i < bins; i++) {
    if (r[i] > 0) continue;
    const prev = filled.filter((j) => j < i).pop();
    const next = filled.find((j) => j > i);
    if (prev === undefined) r[i] = r[next];
    else if (next === undefined) r[i] = r[prev];
    else r[i] = r[prev] + ((r[next] - r[prev]) * (i - prev)) / (next - prev);
  }
  const s = new Float32Array(bins);
  for (let i = 0; i < bins; i++) {
    let a = 0;
    let n = 0;
    for (let k = -2; k <= 2; k++) {
      const j = i + k;
      if (j >= 0 && j < bins) { a += r[j]; n++; }
    }
    s[i] = a / n;
  }
  const lo = Math.floor(bins * 0.28);
  const hi = Math.floor(bins * 0.8);
  const w = 4;
  let found = -1;
  for (let i = lo; i <= hi && found < 0; i++) {
    let isPeak = s[i] > 0;
    for (let k = -w; k <= w && isPeak; k++) {
      if (i + k >= 0 && i + k < bins && s[i + k] > s[i]) isPeak = false;
    }
    if (!isPeak) continue;
    const before = Math.min(...s.slice(Math.max(0, i - 18), i));
    const after = s.slice(i + 1, Math.min(bins, i + 22));
    if (!after.length) continue;
    const neck = Math.min(...after);
    const neckIdx = i + 1 + after.indexOf(neck);
    const head = Math.max(...s.slice(neckIdx, Math.min(bins, neckIdx + 24)));
    if (before <= 0.88 * s[i] && neck <= 0.86 * s[i] && neck >= 0.4 * s[i] && head >= 1.1 * neck) found = i;
  }
  if (found < 0) return null;
  let a = found;
  let b = found;
  while (a > 0 && s[a - 1] >= 0.9 * s[found]) a--;
  while (b < bins - 1 && s[b + 1] >= 0.9 * s[found]) b++;
  const mid = (((a + b + 1) / 2) / bins) * H;
  const t = Math.min(Math.max(((b + 1 - a) / bins) * H, 0.03), 0.1 * H);
  return { y0: mid - t / 2, y1: mid + t / 2 };
}

/**
 * Gộp mọi mesh của `sourceRoot` về một Group "phẳng", rồi bằng THREE.Box3:
 *  - co giãn đồng đều để chiều cao = targetHeight,
 *  - căn tâm theo x/z,
 *  - đặt đáy sát y = 0.
 * Hình học được "nướng" thẳng vào mesh nên tọa độ y của đỉnh chính là độ cao so với đáy
 * (shader viền kem / vàng kim dùng điều này).
 */
function buildTemplate(sourceRoot, targetHeight, { clampFootprint = null } = {}) {
  sourceRoot.updateMatrixWorld(true);
  const group = new THREE.Group();
  sourceRoot.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const geo = o.geometry.clone();
    geo.applyMatrix4(o.matrixWorld);
    geo.deleteAttribute('color');
    if (!geo.attributes.normal) geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo));
  });
  if (!group.children.length) throw new Error('Model không có mesh nào');

  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  if (!(size.y > 0)) throw new Error('Model có chiều cao bằng 0');

  const s = targetHeight / size.y;
  const m = new THREE.Matrix4()
    .makeTranslation(-center.x * s, -box.min.y * s, -center.z * s)
    .multiply(new THREE.Matrix4().makeScale(s, s, s));
  group.children.forEach((mesh) => mesh.geometry.applyMatrix4(m));

  if (clampFootprint) {
    const b = new THREE.Box3().setFromObject(group);
    const sz = b.getSize(new THREE.Vector3());
    const fp = Math.max(sz.x, sz.z);
    if (fp > clampFootprint) {
      const k = clampFootprint / fp;
      group.children.forEach((mesh) => mesh.geometry.scale(k, 1, k));
    }
  }

  group.updateMatrixWorld(true);
  const finalBox = new THREE.Box3().setFromObject(group);
  const finalSize = finalBox.getSize(new THREE.Vector3());
  if (Math.max(finalSize.x, finalSize.z) > 0.92) {
    console.warn(`Quân cờ khá rộng (${Math.max(finalSize.x, finalSize.z).toFixed(2)} ô), có thể chạm quân bên cạnh.`);
  }
  const height = finalBox.max.y;
  return { group, height, collar: detectCollar(group, height) };
}

/* ---------- Quân dựng sẵn (dự phòng khi thiếu file .glb) ---------- */

function lathe(points) {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 48);
}

function fallbackPiece(type) {
  const g = new THREE.Group();
  const add = (geo, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  const base = [[0, 0], [0.42, 0], [0.42, 0.07], [0.36, 0.12], [0.3, 0.16]];

  switch (type) {
    case 'p':
      add(lathe([...base, [0.17, 0.26], [0.12, 0.46], [0.2, 0.52], [0.2, 0.56], [0.1, 0.6], [0, 0.6]]));
      add(new THREE.SphereGeometry(0.17, 32, 24), 0, 0.72, 0);
      break;
    case 'r':
      add(lathe([...base, [0.24, 0.26], [0.22, 0.7], [0.32, 0.76], [0.32, 0.92], [0.36, 0.92], [0.36, 1.04], [0.27, 1.04], [0.27, 0.96], [0, 0.96]]));
      break;
    case 'b':
      add(lathe([...base, [0.2, 0.26], [0.1, 0.6], [0.22, 0.66], [0.22, 0.72], [0.1, 0.76], [0, 0.76]]));
      add(new THREE.SphereGeometry(0.17, 32, 24), 0, 0.92, 0).scale.y = 1.35;
      add(new THREE.SphereGeometry(0.05, 16, 12), 0, 1.17, 0);
      break;
    case 'q':
      add(lathe([...base, [0.22, 0.26], [0.12, 0.7], [0.26, 0.8], [0.3, 0.9], [0.2, 0.92], [0, 0.92]]));
      add(new THREE.TorusGeometry(0.2, 0.03, 12, 32), 0, 0.92, 0).rotation.x = Math.PI / 2;
      add(new THREE.SphereGeometry(0.1, 24, 18), 0, 1.0, 0);
      break;
    case 'k':
      add(lathe([...base, [0.24, 0.26], [0.13, 0.72], [0.28, 0.82], [0.3, 0.92], [0.2, 0.94], [0, 0.94]]));
      add(new THREE.BoxGeometry(0.08, 0.3, 0.08), 0, 1.08, 0);
      add(new THREE.BoxGeometry(0.24, 0.08, 0.08), 0, 1.12, 0);
      break;
    case 'n': {
      add(lathe([...base, [0.2, 0.26], [0.18, 0.34], [0, 0.34]]));
      const shape = new THREE.Shape();
      const pts = [[-0.22, 0.3], [0.22, 0.3], [0.2, 0.5], [0.38, 0.72], [0.34, 0.82], [0.18, 0.84], [0.1, 1.04], [0, 0.86], [-0.12, 0.8], [-0.26, 0.55]];
      shape.moveTo(...pts[0]);
      pts.slice(1).forEach((p) => shape.lineTo(...p));
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.26, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 });
      geo.translate(0, 0, -0.13);
      add(geo).rotation.y = Math.PI / 2; // mũi ngựa hướng về -z (phía đối phương của phe trắng)
      break;
    }
    default:
      break;
  }
  return g;
}

/* ---------- Vật liệu phe: sơn bóng + viền kem + vàng kim theo ảnh mẫu ---------- */

/**
 * Các dải viền (tính theo độ cao y của đỉnh, đơn vị ô cờ), từ dưới lên như ảnh mẫu:
 *   vành vàng sát đáy -> chân quân màu phe -> vòng kem -> vòng vàng
 *   rồi (nếu tìm thấy cổ quân) vòng kem + vòng vàng quanh cổ, và đỉnh mạ vàng (thánh giá / vương miện).
 */
function makeTeamMaterial(teamColor, height, tipFraction, collar) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: teamColor,
    roughness: 0.28,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    envMapIntensity: 0.9,
  });
  const goldHeight = collar ? Math.min(Math.max(0.04 * height, 0.03), 0.07) : 0;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uH = { value: height };
    shader.uniforms.uTip = { value: tipFraction };
    shader.uniforms.uCream = { value: new THREE.Color(CREAM) };
    shader.uniforms.uGold = { value: new THREE.Color(GOLD) };
    shader.uniforms.uColl = {
      value: new THREE.Vector4(
        collar ? collar.y0 : 0,
        collar ? collar.y1 : 0,
        collar ? Math.min(collar.y1 + goldHeight, height * 0.95) : 0,
        collar ? 1 : 0,
      ),
    };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vPieceY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPieceY = position.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vPieceY;
        uniform float uH;
        uniform float uTip;
        uniform vec3 uCream;
        uniform vec3 uGold;
        uniform vec4 uColl;
        float goldMask;
        float pBand(float y, float a, float b) {
          float e = 0.004;
          return smoothstep(a - e, a + e, y) * (1.0 - smoothstep(b - e, b + e, y));
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float gMask = pBand(vPieceY, -0.02, 0.028) + pBand(vPieceY, 0.128, 0.165);
        float cMask = pBand(vPieceY, 0.062, 0.128);
        if (uColl.w > 0.5) {
          cMask += pBand(vPieceY, uColl.x, uColl.y);
          gMask += pBand(vPieceY, uColl.y, uColl.z);
        }
        if (uTip > 0.0) gMask += smoothstep(uH * uTip - 0.006, uH * uTip, vPieceY);
        gMask = clamp(gMask, 0.0, 1.0);
        cMask = clamp(cMask, 0.0, 1.0) * (1.0 - gMask);
        goldMask = gMask;
        diffuseColor.rgb = mix(diffuseColor.rgb, uCream, cMask);
        diffuseColor.rgb = mix(diffuseColor.rgb, uGold, gMask);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.95, goldMask);
        roughnessFactor = mix(roughnessFactor, 0.26, goldMask);`,
      );
  };
  mat.customProgramCacheKey = () => 'team-piece-v2';
  return mat;
}

/* ================================================================== */
/* Game3D                                                              */
/* ================================================================== */

class Game3D {
  constructor(container) {
    this.container = container;
    this.chess = new Chess();
    this.selected = null; // ô đang chọn
    this.targets = []; // nước đi hợp lệ của quân đang chọn
    this.selectedObj = null;
    this.busy = false; // đang chạy animation
    this.gameOver = false;
    this.gameStatus = null;
    this.promoPending = null;
    this.viewBusy = false;
    this.prefs = loadPrefs();
    this.pieceAt = Array(64).fill(null);
    this.templates = {};
    this.mats = { [WHITE]: {}, [BLACK]: {} };
    this.board = null;
    this.ray = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.clock = new THREE.Clock();
    this.down = null;
    this.mode = 'pvp'; // 'pvp' (2 người) hoặc 'ai' (chơi với máy)
    this.humanColor = WHITE;
    this.aiThinking = false;
    this.aiToken = 0;
    this.hint = null;
    this.hintBusy = false;
    this.lessonMarks = [];
    this.menuOpen = false;
    this.menuSel = { level: this.prefs.aiLevel, side: this.prefs.aiSide };
    this.audio = new AudioManager(this.prefs);

    this.initRenderer();
    this.initLights();
    this.buildBoard();
    this.initMarkers();
    this.initInput();
    this.initUI();
    this.learner = new Learner(this);
    this.initAI();
    this.initMenu();
    this.initSettings();
  }

  /* ---------------- Renderer, camera, ánh sáng ---------------- */

  initRenderer() {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = this.prefs.exposure;
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.container.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(createStudioEnvironment(), 0.03).texture;

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(35, w / h, 0.1, 100);

    const polar = THREE.MathUtils.degToRad(90 - CAMERA_ELEVATION_DEG); // góc so với phương thẳng đứng
    const controls = (this.controls = new OrbitControls(this.camera, r.domElement));
    controls.target.copy(DEFAULT_TARGET);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = true; // chuột phải / hai ngón tay để dịch bàn cờ
    controls.screenSpacePanning = false; // dịch theo mặt bàn, không bị trôi lên xuống
    controls.panSpeed = 0.9;
    controls.rotateSpeed = 1.15;
    controls.zoomSpeed = 1.1;
    controls.minDistance = ZOOM_MIN;
    controls.maxDistance = ZOOM_MAX;
    controls.minPolarAngle = THREE.MathUtils.degToRad(90 - ELEVATION_MAX);
    controls.maxPolarAngle = THREE.MathUtils.degToRad(90 - ELEVATION_MIN);
    controls.addEventListener('change', () => this.onCameraChange());

    this.lastFit = this.fitFactor(w / h);
    this.camera.position
      .setFromSphericalCoords(CAMERA_BASE_DISTANCE * this.lastFit, polar, 0) // đứng sau phe đi trước (+z)
      .add(controls.target);
    controls.update();

    new ResizeObserver(() => this.resize()).observe(this.container);
    this.resize();
  }

  fitFactor(aspect) {
    return 1 / Math.min(1, aspect * 1.1);
  }

  resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const fit = this.fitFactor(w / h);
    if (this.lastFit && fit !== this.lastFit) {
      const offset = this.camera.position.clone().sub(this.controls.target).multiplyScalar(fit / this.lastFit);
      this.camera.position.copy(this.controls.target).add(offset);
    }
    this.lastFit = fit;
  }

  initLights() {
    this.scene.add(new THREE.HemisphereLight(0xfff1de, 0x44506e, 0.3));

    const key = new THREE.DirectionalLight(0xfff3e0, 1.35);
    key.position.set(-5, 11, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = -7; sc.right = 7; sc.top = 7; sc.bottom = -7; sc.near = 1; sc.far = 32;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.025;
    key.shadow.radius = 3;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xaecbff, 0.45);
    fill.position.set(8, 6, -6);
    this.scene.add(fill);
  }

  /* ---------------- Bàn cờ ---------------- */

  buildBoard() {
    // Mặt nhận bóng đổ bên dưới bàn cờ
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.4 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.405;
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.piecesGroup = new THREE.Group();
    this.scene.add(this.piecesGroup);

    this.applyBoardTheme();
  }

  applyBoardTheme(id = this.prefs.board) {
    const next = createBoard(id);
    if (this.board) {
      this.scene.remove(this.board.group);
      this.board.dispose();
    }
    this.board = next;
    this.tilesGroup = next.tilesGroup;
    this.scene.add(next.group);
    this.prefs.board = next.theme.id;
  }

  /* ---------------- Màu quân ---------------- */

  applyPieceColors() {
    const find = (id) => PIECE_COLORS.find((c) => c.id === id);
    const w = find(this.prefs.colorW) || PIECE_COLORS[0];
    let b = find(this.prefs.colorB) || PIECE_COLORS[1];
    if (b.id === w.id) b = PIECE_COLORS.find((c) => c.id !== w.id);
    this.prefs.colorW = w.id;
    this.prefs.colorB = b.id;

    TEAMS[WHITE].name = w.name;
    TEAMS[WHITE].color = w.color;
    TEAMS[BLACK].name = b.name;
    TEAMS[BLACK].color = b.color;

    const css = document.documentElement.style;
    css.setProperty('--team-w', hex(w.color));
    css.setProperty('--team-b', hex(b.color));
    for (const color of [WHITE, BLACK]) {
      for (const mat of Object.values(this.mats[color])) mat.color.setHex(TEAMS[color].color);
    }
    this.syncColorChips();
    if (this.gameStatus) this.renderTurn();
  }

  pickColor(side, id) {
    const key = side === WHITE ? 'colorW' : 'colorB';
    const otherKey = side === WHITE ? 'colorB' : 'colorW';
    if (this.prefs[otherKey] === id) return; // phe kia đang dùng màu này
    this.prefs[key] = id;
    this.applyPieceColors();
    this.savePrefs();
  }

  buildColorChips(boxId, side) {
    const box = $(boxId);
    box.innerHTML = '';
    for (const c of PIECE_COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip color';
      btn.dataset.id = c.id;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-label', c.label);
      btn.style.background = `radial-gradient(circle at 32% 28%, rgba(255,255,255,0.85), rgba(255,255,255,0) 38%), ${hex(c.color)}`;
      btn.addEventListener('click', () => this.pickColor(side, c.id));
      box.appendChild(btn);
    }
  }

  syncColorChips() {
    const rows = [['colorW', 'colorB'], ['colorB', 'colorW']];
    const boxes = [$('colorW'), $('colorB')];
    rows.forEach(([own, other], i) => {
      for (const btn of boxes[i].children) {
        const id = btn.dataset.id;
        const taken = this.prefs[other] === id;
        const label = PIECE_COLORS.find((c) => c.id === id).label;
        btn.setAttribute('aria-checked', String(this.prefs[own] === id));
        btn.disabled = taken;
        btn.title = taken ? `${label} (phe kia đang dùng)` : label;
      }
    });
  }

  buildBoardChips() {
    const box = $('boardThemes');
    box.innerHTML = '';
    for (const t of BOARD_THEMES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip board';
      btn.dataset.id = t.id;
      btn.title = t.label;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-label', t.label);
      btn.setAttribute('aria-checked', String(t.id === this.prefs.board));
      const [light, dark, frame] = t.chip;
      btn.style.background = `conic-gradient(${light} 0 25%, ${dark} 0 50%, ${light} 0 75%, ${dark} 0)`;
      btn.style.borderColor = frame;
      btn.addEventListener('click', () => {
        this.applyBoardTheme(t.id);
        this.savePrefs();
        for (const c of box.children) c.setAttribute('aria-checked', String(c === btn));
      });
      box.appendChild(btn);
    }
  }

  savePrefs() {
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(this.prefs));
    } catch { /* bỏ qua nếu trình duyệt chặn lưu trữ */ }
  }

  /* ---------------- Đánh dấu ô (chọn, gợi ý, nước vừa đi, chiếu) ---------------- */

  initMarkers() {
    const mat = (color, opacity) => new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, depthWrite: false, toneMapped: false,
    });
    this.mk = {
      plane: new THREE.PlaneGeometry(0.96, 0.96),
      dot: new THREE.CircleGeometry(0.16, 32),
      ring: new THREE.RingGeometry(0.34, 0.46, 40),
      glow: new THREE.CircleGeometry(0.52, 40),
      sel: mat(0xffd54a, 0.6),
      last: mat(0xfff2a8, 0.38),
      move: mat(0x22b59a, 0.9),
      capture: mat(0xff5470, 0.9),
      check: mat(0xff3347, 0.6),
      hint: mat(0x4cc9ff, 0.6),
      zone: mat(0x5aa9ff, 0.34),
      good: mat(0x3ddc84, 0.5),
      warn: mat(0xff5470, 0.42),
    };
    this.markers = new THREE.Group();
    this.scene.add(this.markers);
  }

  addMarker(geo, material, sq, y) {
    const m = new THREE.Mesh(geo, material);
    m.rotation.x = -Math.PI / 2;
    const [x, z] = sqXZ(sq);
    m.position.set(x, y, z);
    m.renderOrder = 2;
    this.markers.add(m);
  }

  refreshMarkers() {
    this.markers.clear();
    for (const m of this.lessonMarks) {
      const mat = m.kind === 'zone' ? this.mk.zone : m.kind === 'good' ? this.mk.good : m.kind === 'bad' ? this.mk.warn : this.mk.sel;
      this.addMarker(this.mk.plane, mat, m.sq, 0.003);
    }
    const last = this.chess.lastMove;
    if (last) {
      this.addMarker(this.mk.plane, this.mk.last, last.from, 0.004);
      this.addMarker(this.mk.plane, this.mk.last, last.to, 0.004);
    }
    if (this.gameStatus && this.gameStatus.check) {
      this.addMarker(this.mk.glow, this.mk.check, this.chess.kingSquare(this.chess.turn), 0.005);
    }
    if (this.hint) {
      this.addMarker(this.mk.plane, this.mk.hint, this.hint.from, 0.007);
      this.addMarker(this.mk.plane, this.mk.hint, this.hint.to, 0.007);
      this.addMarker(this.mk.ring, this.mk.hint, this.hint.to, 0.009);
    }
    if (this.selected !== null) {
      this.addMarker(this.mk.plane, this.mk.sel, this.selected, 0.006);
      const seen = new Set();
      for (const m of this.prefs.showHints || this.mode === 'learn' ? this.targets : []) {
        if (seen.has(m.to)) continue;
        seen.add(m.to);
        if (m.captured) this.addMarker(this.mk.ring, this.mk.capture, m.to, 0.008);
        else this.addMarker(this.mk.dot, this.mk.move, m.to, 0.008);
      }
    }
  }

  /* ---------------- Tải model ---------------- */

  async loadModels(onProgress) {
    const loader = new GLTFLoader();
    const missing = [];
    let done = 0;
    await Promise.all(PIECE_TYPES.map(async (t) => {
      const targetH = KING_HEIGHT * HEIGHT_RATIO[t];
      try {
        const gltf = await loader.loadAsync(MODEL_DIR + MODEL_FILES[t]);
        this.templates[t] = buildTemplate(gltf.scene, targetH);
      } catch (err) {
        console.warn(`Không tải được ${MODEL_FILES[t]}, dùng quân dựng sẵn.`, err);
        missing.push(MODEL_FILES[t]);
        this.templates[t] = buildTemplate(fallbackPiece(t), targetH, { clampFootprint: 0.78 });
      }
      const c = this.templates[t].collar;
      console.info(`[viền] ${t}: ${c ? `cổ quân y = ${c.y0.toFixed(2)}–${c.y1.toFixed(2)}` : 'không tìm thấy cổ quân'}`);
      onProgress(++done, PIECE_TYPES.length);
    }));
    for (const color of [WHITE, BLACK]) {
      for (const t of PIECE_TYPES) {
        const tpl = this.templates[t];
        this.mats[color][t] = makeTeamMaterial(TEAMS[color].color, tpl.height, GOLD_TIP[t] || 0, tpl.collar);
      }
    }
    return missing;
  }

  createPiece(type, color, sq) {
    const body = this.templates[type].group.clone(true);
    body.traverse((o) => {
      if (o.isMesh) {
        o.material = this.mats[color][type];
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    const root = new THREE.Group();
    root.add(body);
    root.rotation.y = (color === BLACK ? Math.PI : 0) + (FACING_OFFSET[type] || 0);
    root.userData = { isPiece: true, type, color, sq, moving: false };
    const [x, z] = sqXZ(sq);
    root.position.set(x, 0, z);
    this.piecesGroup.add(root);
    this.pieceAt[sq] = root;
    return root;
  }

  buildPieces() {
    this.piecesGroup.clear();
    this.pieceAt.fill(null);
    this.chess.board.forEach((p, sq) => {
      if (p) this.createPiece(p.type, p.color, sq);
    });
  }

  /* ---------------- Nhập liệu ---------------- */

  initInput() {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', (e) => { this.down = { x: e.clientX, y: e.clientY, b: e.button }; });
    dom.addEventListener('pointerup', (e) => {
      if (!this.down || this.down.b !== 0) return;
      const moved = Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y);
      this.down = null;
      if (moved > 6) return; // người dùng đang xoay camera
      const sq = this.pick(e);
      if (sq === null) this.deselect();
      else this.onSquareClick(sq);
    });
    dom.addEventListener('pointermove', (e) => {
      if (e.buttons) return;
      const sq = this.pick(e);
      let cursor = 'default';
      if (sq !== null && this.canHumanAct()) {
        const p = this.chess.board[sq];
        if ((p && p.color === this.chess.turn) || (this.selected !== null && this.targets.some((m) => m.to === sq))) {
          cursor = 'pointer';
        }
      }
      dom.style.cursor = cursor;
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!$('settings').hidden) $('settings').hidden = true;
        else if (this.promoPending) this.closePromotion();
        else this.deselect();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        this.undo();
      } else if (e.target instanceof HTMLInputElement && e.target.type === 'range') {
        // đang chỉnh thanh trượt: để phím mũi tên điều khiển thanh trượt
      } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) && !this.promoPending) {
        e.preventDefault();
        if (e.key === 'ArrowLeft') this.turnView(-1);
        else if (e.key === 'ArrowRight') this.turnView(1);
        else this.tiltView(e.key === 'ArrowUp' ? 1 : -1);
      } else if ((e.key === '+' || e.key === '=') && !e.ctrlKey && !e.metaKey) {
        this.zoomView(1);
      } else if (e.key === '-' && !e.ctrlKey && !e.metaKey) {
        this.zoomView(-1);
      } else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        this.resetView();
      }
    });
  }

  pick(ev) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    const hits = this.ray.intersectObjects([this.piecesGroup, this.tilesGroup], true);
    for (const hit of hits) {
      let o = hit.object;
      while (o) {
        if (o.userData.isPiece) return o.userData.sq;
        if (o.userData.tileSq !== undefined) return o.userData.tileSq;
        o = o.parent;
      }
    }
    return null;
  }

  onSquareClick(sq) {
    if (!this.canHumanAct()) return;
    if (this.mode === 'learn' && this.learner.onSquare(sq)) return;
    if (this.selected !== null) {
      const candidates = this.targets.filter((m) => m.to === sq);
      if (candidates.length) {
        if (candidates[0].promotion) this.askPromotion(this.selected, sq);
        else this.userMove(this.selected, sq);
        return;
      }
    }
    const piece = this.chess.board[sq];
    if (piece && piece.color === this.chess.turn) this.select(sq);
    else this.deselect();
  }

  select(sq) {
    this.audio.play('select');
    this.hint = null;
    this.selected = sq;
    this.targets = this.chess.legalMoves(sq);
    this.selectedObj = this.pieceAt[sq];
    this.refreshMarkers();
  }

  deselect(refresh = true) {
    this.selected = null;
    this.targets = [];
    this.selectedObj = null;
    if (refresh) this.refreshMarkers();
  }

  /* ---------------- Thực hiện nước đi + animation ---------------- */

  async play(from, to, promotion = 'q') {
    const mv = this.chess.move(from, to, promotion);
    if (!mv) return;
    this.hint = null;
    this.gameStatus = null;
    this.deselect(false);
    this.refreshMarkers();
    this.busy = true;
    this.syncButtons();
    await this.animateMove(mv);
    this.busy = false;
    this.refreshAll();
    if (this.mode === 'learn') return;
    if (this.gameStatus.over) setTimeout(() => this.showResult(), 700);
    else if (this.gameStatus.check) setTimeout(() => this.audio.play('check'), 150);
  }

  moveObject(obj, toSq, lift, duration) {
    const x0 = obj.position.x;
    const z0 = obj.position.z;
    const y0 = obj.position.y;
    const [x1, z1] = sqXZ(toSq);
    obj.userData.moving = true;
    return tween(duration, (e, k) => {
      obj.position.x = x0 + (x1 - x0) * e;
      obj.position.z = z0 + (z1 - z0) * e;
      obj.position.y = y0 * (1 - e) + Math.sin(Math.PI * k) * lift;
    }).then(() => {
      obj.position.set(x1, 0, z1);
      obj.userData.moving = false;
      obj.userData.sq = toSq;
    });
  }

  async animateMove(mv) {
    const piece = this.pieceAt[mv.from];
    this.pieceAt[mv.from] = null;

    let captured = null;
    if (mv.captured) {
      const capSq = mv.enPassant ? toIndex(fileOf(mv.to), rankOf(mv.from)) : mv.to;
      captured = this.pieceAt[capSq];
      this.pieceAt[capSq] = null;
    }

    const dist = Math.max(Math.abs(fileOf(mv.to) - fileOf(mv.from)), Math.abs(rankOf(mv.to) - rankOf(mv.from)));
    const lift = mv.piece === 'n' ? 0.85 : 0.2 + Math.min(dist, 4) * 0.06;
    const duration = 380 + dist * 70;
    const jobs = [this.moveObject(piece, mv.to, lift, duration)];

    if (mv.castle) {
      const base = rankOf(mv.from) * 8;
      const rookFrom = base + (mv.castle === 'K' ? 7 : 0);
      const rookTo = base + (mv.castle === 'K' ? 5 : 3);
      const rook = this.pieceAt[rookFrom];
      this.pieceAt[rookFrom] = null;
      this.pieceAt[rookTo] = rook;
      jobs.push(this.moveObject(rook, rookTo, 0.3, duration));
    }
    this.pieceAt[mv.to] = piece;
    await Promise.all(jobs);
    this.audio.play(mv.castle ? 'castle' : mv.captured ? 'capture' : 'move');

    if (captured) {
      const y0 = captured.position.y;
      await tween(280, (e) => {
        captured.scale.setScalar(1 - e);
        captured.position.y = y0 + e * 0.4;
        captured.rotation.y += 0.15;
      });
      this.piecesGroup.remove(captured);
    }

    if (mv.promotion) {
      this.piecesGroup.remove(piece);
      const promoted = this.createPiece(mv.promotion, mv.color, mv.to);
      promoted.scale.setScalar(0.01);
      await tween(380, (e) => promoted.scale.setScalar(Math.max(0.01, e)), easeOutBack);
      promoted.scale.setScalar(1);
      this.audio.play('promote');
    }
  }

  /* ---------------- Phong cấp ---------------- */

  askPromotion(from, to) {
    this.promoPending = { from, to };
    const color = this.chess.turn;
    const box = $('promoOptions');
    box.innerHTML = '';
    for (const t of ['q', 'r', 'b', 'n']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `team-${color}`;
      btn.setAttribute('aria-label', PROMO_LABELS[t]);
      btn.innerHTML = `<span class="glyph" aria-hidden="true">${PROMO_GLYPHS[t]}</span><span>${PROMO_LABELS[t]}</span>`;
      btn.addEventListener('click', () => {
        const { from: f, to: to2 } = this.promoPending;
        this.closePromotion();
        this.userMove(f, to2, t);
      });
      box.appendChild(btn);
    }
    $('promo').hidden = false;
    box.querySelector('button').focus();
  }

  closePromotion() {
    this.promoPending = null;
    $('promo').hidden = true;
  }

  /* ---------------- Giao diện ---------------- */

  initUI() {
    $('undoBtn').addEventListener('click', () => this.undo());
    $('resetBtn').addEventListener('click', () => this.reset());
    $('hintBtn').addEventListener('click', () => this.showHint());
    $('menuBtn').addEventListener('click', () => this.openMenu());
    $('flipBtn').addEventListener('click', () => this.flipView());
    $('promoCancel').addEventListener('click', () => this.closePromotion());
    $('resultAgain').addEventListener('click', () => this.reset());
    $('resultMenu').addEventListener('click', () => { $('result').hidden = true; this.openMenu(); });
    $('resultClose').addEventListener('click', () => { $('result').hidden = true; });
    $('noticeClose').addEventListener('click', () => { $('notice').hidden = true; });
    this.initCustomUI();
  }

  syncButtons() {
    $('undoBtn').disabled = this.busy || this.chess.history.length === 0;
    $('resetBtn').disabled = this.busy;
    $('hintBtn').disabled = !this.canHumanAct() || this.hintBusy;
  }

  undo() {
    if (this.busy || this.promoPending || this.chess.history.length === 0) return;
    this.cancelAI();
    this.hint = null;
    if (this.mode === 'ai') {
      // lùi cả nước của máy để quay về đúng lượt của bạn
      do { this.chess.undo(); } while (this.chess.turn !== this.humanColor && this.chess.history.length);
    } else this.chess.undo();
    $('result').hidden = true;
    this.deselect(false);
    this.buildPieces();
    this.refreshAll();
  }

  reset() {
    if (this.busy) return;
    this.cancelAI();
    this.hint = null;
    this.chess.reset();
    this.closePromotion();
    $('result').hidden = true;
    this.deselect(false);
    this.buildPieces();
    this.refreshAll();
  }

  /* ---------------- Góc nhìn: xoay, đặt lại, khóa, tự xoay theo lượt ---------------- */

  /**
   * Di chuyển camera mượt quanh bàn cờ.
   * dTheta: xoay thêm một góc (rad); hoặc theta: góc đích tuyệt đối (đi đường ngắn nhất).
   * phi / radius: góc nghiêng và khoảng cách đích (tùy chọn).
   */
  animateCamera({ dTheta, theta, phi, radius, focus = false } = {}, duration = 700) {
    if (this.viewBusy) return Promise.resolve();
    this.viewBusy = true;
    const target = this.controls.target;
    const t0 = target.clone();
    const s0 = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(target));
    const endPhi = phi ?? s0.phi;
    const endRadius = radius ?? s0.radius;
    let delta = dTheta;
    if (delta === undefined) {
      const d = (theta ?? s0.theta) - s0.theta;
      delta = Math.atan2(Math.sin(d), Math.cos(d));
    }
    const sp = new THREE.Spherical();
    return tween(duration, (e) => {
      if (focus) target.lerpVectors(t0, DEFAULT_TARGET, e); // đưa bàn cờ về giữa màn hình
      sp.set(s0.radius + (endRadius - s0.radius) * e, s0.phi + (endPhi - s0.phi) * e, s0.theta + delta * e);
      this.camera.position.setFromSpherical(sp).add(target);
      this.camera.lookAt(target);
    }).then(() => { this.viewBusy = false; });
  }

  turnTheta() {
    return this.chess.turn === BLACK ? Math.PI : 0;
  }

  currentSpherical() {
    return new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));
  }

  /** Nghiêng camera lên (dir = 1) hoặc xuống (dir = -1) 8° mỗi lần. */
  tiltView(dir) {
    if (this.prefs.lockView) return;
    const elev = 90 - THREE.MathUtils.radToDeg(this.currentSpherical().phi);
    const next = THREE.MathUtils.clamp(elev + dir * 8, ELEVATION_MIN, ELEVATION_MAX);
    this.animateCamera({ phi: THREE.MathUtils.degToRad(90 - next) }, 300);
  }

  /** Phóng to (dir = 1) hoặc thu nhỏ (dir = -1). */
  zoomView(dir) {
    if (this.prefs.lockView) return;
    const r = this.currentSpherical().radius * (dir > 0 ? 0.85 : 1.18);
    this.animateCamera({ radius: THREE.MathUtils.clamp(r, ZOOM_MIN, ZOOM_MAX) }, 250);
  }

  /** Góc nhìn nhanh theo độ cao camera (độ so với mặt bàn). */
  presetElevation(deg) {
    if (this.prefs.lockView) return;
    this.animateCamera({ phi: THREE.MathUtils.degToRad(90 - deg) }, 600);
  }

  /** Giữ bàn cờ trong tầm nhìn khi dịch, và cập nhật các thanh trượt theo camera. */
  onCameraChange() {
    const t = this.controls.target;
    const cx = THREE.MathUtils.clamp(t.x, -PAN_LIMIT, PAN_LIMIT);
    const cz = THREE.MathUtils.clamp(t.z, -PAN_LIMIT, PAN_LIMIT);
    if (cx !== t.x || cz !== t.z) {
      this.camera.position.x += cx - t.x;
      this.camera.position.z += cz - t.z;
      t.x = cx;
      t.z = cz;
    }
    this.syncViewControls();
  }

  setSlider(id, value, text) {
    const el = $(id);
    if (!el) return;
    if (document.activeElement !== el) el.value = value; // không giật thanh trượt đang kéo
    $(`${id}Val`).textContent = text;
  }

  syncViewControls() {
    const s = this.currentSpherical();
    const yaw = Math.round(THREE.MathUtils.radToDeg(s.theta));
    const tilt = Math.round(90 - THREE.MathUtils.radToDeg(s.phi));
    const zoom = Math.round(ZOOM_MAX + ZOOM_MIN - s.radius);
    this.setSlider('viewYaw', yaw, `${yaw}°`);
    this.setSlider('viewTilt', tilt, `${tilt}°`);
    this.setSlider('viewZoom', zoom, `${THREE.MathUtils.clamp(Math.round(((zoom - ZOOM_MIN) / (ZOOM_MAX - ZOOM_MIN)) * 100), 0, 100)}%`);
  }

  applyExposure() {
    this.renderer.toneMappingExposure = this.prefs.exposure;
    $('exposureVal').textContent = this.prefs.exposure.toFixed(2);
  }

  applyGloss() {
    for (const color of [WHITE, BLACK]) {
      for (const mat of Object.values(this.mats[color])) mat.envMapIntensity = 0.9 * this.prefs.gloss;
    }
    $('glossVal').textContent = `${Math.round(this.prefs.gloss * 100)}%`;
  }

  /** Xoay 45° mỗi lần: dir = 1 (⟳) hoặc -1 (⟲). */
  turnView(dir) {
    if (this.prefs.lockView) return;
    this.animateCamera({ dTheta: dir * (Math.PI / 4) }, 450);
  }

  flipView() {
    if (this.prefs.lockView) return;
    this.animateCamera({ dTheta: Math.PI }, 900);
  }

  resetView() {
    if (this.prefs.lockView) return;
    this.animateCamera({
      theta: this.homeTheta(),
      phi: THREE.MathUtils.degToRad(90 - CAMERA_ELEVATION_DEG),
      radius: CAMERA_BASE_DISTANCE * this.lastFit,
      focus: true,
    }, 800);
  }

  applyLock() {
    const locked = this.prefs.lockView;
    this.controls.enabled = !locked;
    for (const id of ['rotLeft', 'rotRight', 'viewReset', 'flipBtn', 'viewTop', 'viewSide', 'viewYaw', 'viewTilt', 'viewZoom']) $(id).disabled = locked;
    this.renderer.domElement.style.touchAction = locked ? 'pan-y' : 'none';
  }

  initCustomUI() {
    this.buildColorChips('colorW', WHITE);
    this.buildColorChips('colorB', BLACK);
    this.buildBoardChips();
    this.applyPieceColors();

    $('rotLeft').addEventListener('click', () => this.turnView(-1));
    $('rotRight').addEventListener('click', () => this.turnView(1));
    $('viewReset').addEventListener('click', () => this.resetView());
    $('viewTop').addEventListener('click', () => this.presetElevation(85));
    $('viewSide').addEventListener('click', () => this.presetElevation(18));

    // Thanh trượt góc nhìn: đặt camera trực tiếp theo giá trị kéo
    const setView = (fn) => {
      if (this.prefs.lockView || this.viewBusy) return;
      const s = this.currentSpherical();
      fn(s);
      s.phi = THREE.MathUtils.clamp(s.phi, THREE.MathUtils.degToRad(90 - ELEVATION_MAX), THREE.MathUtils.degToRad(90 - ELEVATION_MIN));
      s.radius = THREE.MathUtils.clamp(s.radius, ZOOM_MIN, ZOOM_MAX);
      this.camera.position.setFromSpherical(s).add(this.controls.target);
      this.camera.lookAt(this.controls.target);
    };
    $('viewYaw').addEventListener('input', (e) => setView((s) => { s.theta = THREE.MathUtils.degToRad(Number(e.target.value)); }));
    $('viewTilt').addEventListener('input', (e) => setView((s) => { s.phi = THREE.MathUtils.degToRad(90 - Number(e.target.value)); }));
    $('viewZoom').addEventListener('input', (e) => setView((s) => { s.radius = ZOOM_MAX + ZOOM_MIN - Number(e.target.value); }));

    // Độ sáng / độ bóng: chỉnh nếu thấy chói hoặc tối
    const exposure = $('exposure');
    const gloss = $('gloss');
    exposure.value = this.prefs.exposure;
    gloss.value = this.prefs.gloss;
    exposure.addEventListener('input', () => { this.prefs.exposure = Number(exposure.value); this.applyExposure(); });
    exposure.addEventListener('change', () => this.savePrefs());
    gloss.addEventListener('input', () => { this.prefs.gloss = Number(gloss.value); this.applyGloss(); });
    gloss.addEventListener('change', () => this.savePrefs());
    this.applyExposure();
    this.applyGloss();
    this.syncViewControls();

    const lock = $('lockView');
    const auto = $('autoTurn');
    lock.checked = this.prefs.lockView;
    auto.checked = this.prefs.autoTurn;
    lock.addEventListener('change', () => {
      this.prefs.lockView = lock.checked;
      this.applyLock();
      this.savePrefs();
    });
    auto.addEventListener('change', () => {
      this.prefs.autoTurn = auto.checked;
      this.savePrefs();
      if (auto.checked && !this.gameOver) this.animateCamera({ theta: this.turnTheta() }, 800);
    });
    this.applyLock();

    // Màn hình hẹp: thu gọn cả hai mục, và chỉ cho mở một mục một lúc
    const narrow = () => window.matchMedia('(max-width: 820px)').matches;
    const panels = ['custom', 'viewbox'];
    if (narrow()) panels.forEach((id) => { $(id).open = false; });
    panels.forEach((id) => $(id).addEventListener('toggle', () => {
      if (narrow() && $(id).open) panels.filter((o) => o !== id).forEach((o) => { $(o).open = false; });
    }));
  }

  refreshAll() {
    if (this.mode === 'learn') {
      // Bài học tự quản lý kết quả; chỉ cần vẽ lại dấu ô (kể cả ô Vua bị chiếu)
      this.gameStatus = { over: false, check: this.chess.inCheck() };
      this.gameOver = false;
      this.refreshMarkers();
      this.syncButtons();
      return;
    }
    this.gameStatus = this.chess.status();
    this.gameOver = this.gameStatus.over;
    this.renderMoves();
    this.renderTurn();
    this.refreshMarkers();
    this.syncButtons();
    if (this.mode === 'pvp' && this.prefs.autoTurn && !this.gameOver) this.animateCamera({ theta: this.turnTheta() }, 800);
    this.maybeAIMove();
  }

  renderMoves() {
    const list = $('moves');
    const h = this.chess.history;
    list.innerHTML = '';
    for (let i = 0; i < h.length; i += 2) {
      const li = document.createElement('li');
      li.innerHTML = `<span class="no">${i / 2 + 1}.</span><span class="san">${h[i]}</span><span class="san">${h[i + 1] || ''}</span>`;
      list.appendChild(li);
    }
    list.scrollTop = list.scrollHeight;
  }

  renderTurn() {
    const s = this.gameStatus;
    const turn = this.chess.turn;
    const name = TEAMS[turn].name;
    $('turnSwatch').className = `swatch ${turn}`;
    const ai = this.mode === 'ai';
    const role = ai ? (turn === this.humanColor ? ' (bạn)' : ' (máy)') : '';
    $('turnText').textContent = s.over ? 'Ván cờ kết thúc' : this.aiThinking ? `Máy (${name}) đang suy nghĩ…` : `Đến lượt ${name}${role}`;
    const who = (c) => (ai ? (c === this.humanColor ? 'Bạn' : 'Máy') : TEAMS[c].name);
    const el = $('status');
    el.classList.toggle('alert', s.check);
    if (this.aiThinking && !s.over) el.textContent = 'Máy đang suy nghĩ… bạn chờ một chút nhé.';
    else if (s.result === 'checkmate') el.textContent = `Chiếu hết! ${who(s.winner)} thắng.`;
    else if (s.result === 'stalemate') el.textContent = 'Hòa: bên đi không còn nước hợp lệ và không bị chiếu (bí).';
    else if (s.result === 'draw') {
      el.textContent = {
        insufficient: 'Hòa: không đủ quân để chiếu hết.',
        fifty: 'Hòa theo luật 50 nước.',
        threefold: 'Hòa do lặp lại thế cờ 3 lần.',
      }[s.reason];
    } else if (s.check) {
      el.textContent = ai
        ? (turn === this.humanColor ? 'Chiếu! Bạn phải thoát chiếu.' : 'Chiếu! Quân của máy đang bị chiếu.')
        : `Chiếu! ${name} phải thoát chiếu.`;
    }
    else el.textContent = this.chess.history.length ? 'Chọn một quân để đi tiếp.' : 'Chọn một quân để bắt đầu.';
  }

  showResult() {
    const s = this.gameStatus;
    if (!s || !s.over) return;
    const ai = this.mode === 'ai';
    const humanWon = ai && s.winner === this.humanColor;
    $('resultTitle').textContent = s.result === 'checkmate'
      ? (ai ? (humanWon ? 'Bạn đã thắng!' : 'Máy đã thắng') : 'Chiếu hết!')
      : 'Hòa cờ';
    this.audio.play(s.result === 'checkmate' ? (ai && !humanWon ? 'lose' : 'win') : 'draw');
    $('resultText').textContent = $('status').textContent;
    $('result').hidden = false;
    $('resultAgain').focus();
  }

  /* ---------------- Chế độ học cờ ---------------- */

  /** Bấm vào một nước đi: tùy chế độ mà chơi thật hoặc để bài học chấm. */
  userMove(from, to, promo = 'q') {
    return this.mode === 'learn' ? this.learner.handleMove(from, to, promo) : this.play(from, to, promo);
  }

  teamName(color) { return TEAMS[color].name; }

  setLessonMarks(list) {
    this.lessonMarks = list;
    this.refreshMarkers();
  }

  /** Nạp một thế cờ bất kỳ (bài học). */
  loadPosition(fen) {
    this.cancelAI();
    this.chess.load(fen);
    this.closePromotion();
    this.deselect(false);
    this.hint = null;
    this.buildPieces();
    this.refreshAll();
  }

  /** Hiện các ô đi được của quân tại `sq` (để minh họa, không cần bấm). */
  demoSelect(sq) {
    this.selected = sq;
    this.targets = this.chess.legalMoves(sq);
    this.selectedObj = this.pieceAt[sq];
    this.refreshMarkers();
  }

  /** Đặt thêm một quân lên bàn với hiệu ứng "nảy" (bài xếp quân). */
  async spawnPiece(type, color, sq) {
    const p = this.createPiece(type, color, sq);
    p.scale.setScalar(0.01);
    this.audio.play('move');
    await tween(320, (e) => p.scale.setScalar(Math.max(0.01, e)), easeOutBack);
    p.scale.setScalar(1);
  }

  startLearn(lessonId) {
    this.cancelAI();
    this.mode = 'learn';
    this.humanColor = WHITE;
    this.gameOver = false;
    this.closeMenu();
    $('lessons').hidden = true;
    $('result').hidden = true;
    this.closePromotion();
    $('gameUI').hidden = true;
    $('lessonPanel').hidden = false;
    document.querySelector('.turn').hidden = true;
    document.body.classList.add('learn');
    $('modeBadge').textContent = 'Học cờ';
    this.learner.startLesson(lessonId);
  }

  leaveLearn() {
    if (this.mode !== 'learn') return;
    this.learner.stop();
    $('lessons').hidden = true;
    $('gameUI').hidden = false;
    $('lessonPanel').hidden = true;
    document.querySelector('.turn').hidden = false;
    document.body.classList.remove('learn');
    this.lessonMarks = [];
    this.hint = null;
  }

  /** Ẩn menu nhưng vẫn khóa bàn cờ (dùng khi mở danh sách bài). */
  closeMenuView() { $('menu').hidden = true; }

  /* ---------------- Chế độ chơi: 2 người / với máy ---------------- */

  /** Người chơi có được thao tác trên bàn cờ lúc này không. */
  canHumanAct() {
    if (this.busy || this.gameOver || this.promoPending || this.aiThinking || this.menuOpen) return false;
    if (this.mode === 'learn') return this.learner.boardActive();
    return this.mode !== 'ai' || this.chess.turn === this.humanColor;
  }

  /** Góc quay camera "mặc định" theo chế độ: nhìn từ phía quân của bạn. */
  homeTheta() {
    if (this.mode === 'ai') return this.humanColor === BLACK ? Math.PI : 0;
    return this.prefs.autoTurn ? this.turnTheta() : 0;
  }

  updateModeBadge() {
    const lv = AI_LEVELS.find((l) => l.id === this.prefs.aiLevel);
    $('modeBadge').textContent = this.mode === 'ai' ? `Chơi với máy · ${lv ? lv.name : ''}` : 'Chơi 2 người';
  }

  startGame({ mode, level, side }) {
    this.leaveLearn();
    this.cancelAI();
    this.mode = mode;
    if (mode === 'ai') {
      this.prefs.aiLevel = level;
      this.prefs.aiSide = side;
      this.humanColor = side === 'random' ? (Math.random() < 0.5 ? WHITE : BLACK) : side;
    } else this.humanColor = WHITE;
    this.savePrefs();
    this.chess.reset();
    this.closePromotion();
    $('result').hidden = true;
    this.deselect(false);
    this.hint = null;
    this.buildPieces();
    this.closeMenu();
    this.updateModeBadge();
    this.refreshAll();
    this.animateCamera({ theta: this.homeTheta() }, 900);
  }

  /* ---------- Bộ óc của máy (chạy trong Worker, dự phòng chạy ở luồng chính) ---------- */

  initAI() {
    this.aiPending = new Map();
    this.aiReqId = 0;
    this.worker = null;
    try {
      const w = new Worker(new URL('./aiWorker.js?v=4', import.meta.url), { type: 'module' });
      w.onmessage = (e) => {
        const { id, ...res } = e.data;
        const p = this.aiPending.get(id);
        if (p) { this.aiPending.delete(id); p.resolve(res); }
      };
      w.onerror = (e) => {
        console.warn('Worker của máy gặp lỗi, chuyển sang chạy ở luồng chính.', e.message || e);
        this.dropWorker();
      };
      this.worker = w;
    } catch (err) {
      console.warn('Không tạo được Worker, máy sẽ chạy ở luồng chính.', err);
    }
  }

  dropWorker() {
    if (this.worker) { this.worker.terminate(); this.worker = null; }
    for (const [id, p] of this.aiPending) {
      this.aiPending.delete(id);
      this.runAIInline(p.job).then(p.resolve);
    }
  }

  runAIInline(job) {
    return import('./aiEngine.js?v=4').then((m) => m.chooseMove(job) || { none: true }).catch(() => ({ error: true }));
  }

  askAI(job) {
    const id = ++this.aiReqId;
    return new Promise((resolve) => {
      if (this.worker) {
        this.aiPending.set(id, { resolve, job });
        this.worker.postMessage({ id, ...job });
      } else setTimeout(() => this.runAIInline(job).then(resolve), 30);
    });
  }

  cancelAI() {
    this.aiToken++;
    this.aiThinking = false;
  }

  maybeAIMove() {
    if (this.mode !== 'ai' || this.gameOver || this.busy || this.aiThinking || this.menuOpen) return;
    if (this.chess.turn === this.humanColor) return;
    this.requestAIMove();
  }

  async requestAIMove() {
    const token = ++this.aiToken;
    this.aiThinking = true;
    this.renderTurn();
    this.syncButtons();
    const t0 = performance.now();
    let res = await this.askAI({ fen: this.chess.fen(), level: this.prefs.aiLevel, history: this.chess.positionKeys() });
    const wait = Math.max(0, 550 - (performance.now() - t0)); // đi quá nhanh nhìn không tự nhiên
    if (wait) await new Promise((r) => setTimeout(r, wait));
    if (token !== this.aiToken) return; // đã hủy (hoàn tác / chơi lại / đổi chế độ)
    this.aiThinking = false;
    if (!res || res.from === undefined) {
      // Phòng khi bộ óc gặp sự cố: đi một nước hợp lệ bất kỳ để ván cờ không bị kẹt
      const all = this.chess.allLegalMoves();
      if (!all.length) { this.refreshAll(); return; }
      const m = all[Math.floor(Math.random() * all.length)];
      res = { from: m.from, to: m.to, promotion: m.promotion || 'q' };
    }
    await this.play(res.from, res.to, res.promotion || 'q');
  }

  /** Nút "Gợi ý": nhờ máy (cấp mạnh nhất, nghĩ khoảng 1 giây) chỉ nước đi tốt. */
  async showHint() {
    if (!this.canHumanAct() || this.hintBusy) return;
    this.hintBusy = true;
    this.hint = null;
    this.refreshMarkers();
    $('hintBtn').textContent = 'Đang nghĩ…';
    this.syncButtons();
    const len = this.chess.history.length;
    const res = await this.askAI({ fen: this.chess.fen(), level: 5, timeMs: 1200, history: this.chess.positionKeys() });
    this.hintBusy = false;
    $('hintBtn').textContent = 'Gợi ý';
    if (len === this.chess.history.length && res && res.from !== undefined) {
      this.hint = { from: res.from, to: res.to };
      $('status').textContent = `Gợi ý: thử đi ${squareName(res.from)} → ${squareName(res.to)}.`;
    }
    this.refreshMarkers();
    this.syncButtons();
  }

  /* ---------- Menu chọn chế độ ---------- */

  openMenu() {
    this.menuOpen = true;
    $('menu').hidden = false;
    $('menuMain').hidden = false;
    $('menuAiCfg').hidden = true;
    $('menuResume').hidden = this.mode === 'learn' ? false : this.chess.history.length === 0 || this.gameOver;
    $('menuResume').textContent = this.mode === 'learn' ? 'Tiếp tục bài đang học' : 'Tiếp tục ván đang chơi';
    ($('menuResume').hidden ? $('menuPvp') : $('menuResume')).focus();
  }

  closeMenu() {
    this.menuOpen = false;
    $('menu').hidden = true;
  }

  buildMenuChoices() {
    const sides = [
      [WHITE, `Phe đi trước (${TEAMS[WHITE].name})`],
      [BLACK, `Phe đi sau (${TEAMS[BLACK].name})`],
      ['random', 'Ngẫu nhiên'],
    ];
    const mark = (box, current) => { for (const b of box.children) b.setAttribute('aria-checked', String(b.dataset.id === String(current))); };
    const sbox = $('aiSides');
    sbox.innerHTML = '';
    for (const [id, label] of sides) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg-btn';
      b.dataset.id = id;
      b.setAttribute('role', 'radio');
      b.textContent = label;
      b.addEventListener('click', () => { this.menuSel.side = id; mark(sbox, id); });
      sbox.appendChild(b);
    }
    mark(sbox, this.menuSel.side);
    const lbox = $('aiLevels');
    lbox.innerHTML = '';
    for (const lv of AI_LEVELS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'level';
      b.dataset.id = lv.id;
      b.setAttribute('role', 'radio');
      b.innerHTML = `<span class="lv-no">${lv.id}</span><span class="lv-text"><b>${lv.name}</b><small>${lv.desc}</small></span>`;
      b.addEventListener('click', () => { this.menuSel.level = lv.id; mark(lbox, lv.id); });
      lbox.appendChild(b);
    }
    mark(lbox, this.menuSel.level);
  }

  initMenu() {
    // Lần bấm đầu tiên của người dùng: mở khóa âm thanh (trình duyệt yêu cầu)
    const unlock = () => this.audio.unlock();
    document.addEventListener('pointerdown', unlock, { once: true });
    document.addEventListener('keydown', unlock, { once: true });
    // Tiếng "tách" nhẹ khi bấm các nút
    document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('button')) this.audio.play('ui'); });

    $('menuPvp').addEventListener('click', () => this.startGame({ mode: 'pvp' }));
    $('menuAi').addEventListener('click', () => {
      this.menuSel = { level: this.prefs.aiLevel, side: this.prefs.aiSide };
      this.buildMenuChoices();
      $('menuMain').hidden = true;
      $('menuAiCfg').hidden = false;
      $('aiStart').focus();
    });
    $('aiBack').addEventListener('click', () => { $('menuAiCfg').hidden = true; $('menuMain').hidden = false; });
    $('aiStart').addEventListener('click', () => this.startGame({ mode: 'ai', level: this.menuSel.level, side: this.menuSel.side }));
    $('menuResume').addEventListener('click', () => { this.closeMenu(); this.maybeAIMove(); });
    $('menuSettings').addEventListener('click', () => this.openSettings());
    $('menuLearn').addEventListener('click', () => this.learner.openList());
  }

  /* ---------- Cài đặt (âm thanh, gợi ý) ---------- */

  openSettings() {
    $('settings').hidden = false;
    $('settingsClose').focus();
  }

  initSettings() {
    const p = this.prefs;
    const pct = (v) => `${Math.round(v * 100)}%`;
    const on = (id, fn) => $(id).addEventListener('change', fn);
    const syncLabels = () => {
      $('setMusicVolVal').textContent = pct(p.musicVol);
      $('setSfxVolVal').textContent = pct(p.sfxVol);
    };
    $('setMusicOn').checked = p.musicOn;
    $('setMusicVol').value = p.musicVol;
    $('setSfxOn').checked = p.sfxOn;
    $('setSfxVol').value = p.sfxVol;
    $('setHints').checked = p.showHints;
    syncLabels();

    on('setMusicOn', () => { p.musicOn = $('setMusicOn').checked; this.audio.unlock(); this.audio.apply(); this.savePrefs(); });
    on('setSfxOn', () => { p.sfxOn = $('setSfxOn').checked; this.audio.apply(); this.savePrefs(); });
    on('setHints', () => { p.showHints = $('setHints').checked; this.refreshMarkers(); this.savePrefs(); });
    $('setMusicVol').addEventListener('input', () => { p.musicVol = Number($('setMusicVol').value); syncLabels(); this.audio.apply(); });
    $('setMusicVol').addEventListener('change', () => this.savePrefs());
    $('setSfxVol').addEventListener('input', () => { p.sfxVol = Number($('setSfxVol').value); syncLabels(); this.audio.apply(); });
    $('setSfxVol').addEventListener('change', () => { this.savePrefs(); this.audio.unlock(); this.audio.play('capture'); });

    $('settingsBtn').addEventListener('click', () => this.openSettings());
    $('settingsClose').addEventListener('click', () => { $('settings').hidden = true; });
  }

  /* ---------------- Khởi động ---------------- */

  async start() {
    this.renderer.setAnimationLoop(() => {
      const dt = Math.min(0.05, this.clock.getDelta());
      stepTweens();
      // Quân đang chọn nhấc nhẹ lên, thả xuống khi bỏ chọn
      for (const p of this.pieceAt) {
        if (!p || p.userData.moving) continue;
        const target = p === this.selectedObj ? 0.18 : 0;
        p.position.y += (target - p.position.y) * Math.min(1, dt * 14);
      }
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    });

    const missing = await this.loadModels((done, total) => {
      $('loadingText').textContent = `Đang tải quân cờ ${done}/${total}…`;
    });
    this.applyPieceColors(); // áp màu đã lưu lên vật liệu vừa tạo
    this.applyGloss();
    this.buildPieces();
    this.refreshAll();

    const loading = $('loading');
    loading.classList.add('done');
    setTimeout(() => { loading.hidden = true; }, 450);
    this.updateModeBadge();
    this.openMenu();

    if (missing.length) {
      $('noticeText').textContent =
        `Chưa thấy ${missing.join(', ')} trong assets/models/ nên đang dùng quân dựng sẵn. ` +
        'Thêm file .glb vào thư mục đó rồi tải lại trang.';
      $('notice').hidden = false;
    }
  }
}

try {
  new Game3D($('stage')).start().catch(showFatal);
} catch (err) {
  showFatal(err);
}

function showFatal(err) {
  console.error(err);
  const msg = err && err.message ? err.message : String(err);
  $('loadingText').textContent = `Không khởi động được: ${msg}`;
  document.querySelector('#loading .ring')?.remove();
}
