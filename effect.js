'use strict';
// 提取自壁纸「龙娘 · 有限时间奇点 | 涡量」main.js 的 makeProbe。
// 桌面版差别：坐标来自主进程推送的全局光标位置（窗口点击穿透，收不到 DOM 事件），
// 并去掉了与壁纸场景耦合的掌心加速和插画遮罩。
const canvas = document.getElementById('wake');
const ctx = canvas.getContext('2d');

// gain  = 流线强度（原壁纸默认 0.9）
// scale = 整体尺寸倍率，作用在尾迹长度、摆幅、线宽、涟漪半径上
const settings = {gain: 0.9, scale: 1, enabled: true, clickwave: true};
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const TAU = 2 * Math.PI;
const {sin, hypot} = Math;

let W = 0, H = 0, dpr = 1;
function resize() {
  dpr = window.devicePixelRatio || 1;
  W = canvas.width = Math.max(1, Math.round(innerWidth * dpr));
  H = canvas.height = Math.max(1, Math.round(innerHeight * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', resize);
resize();

// 主进程用 Date.now() 打时间戳，这里换算到本页面时钟，保证采样间隔真实
const clockOffset = performance.now() * 0.001 - Date.now() * 0.001;
const stamp = ms => ms * 0.001 + clockOffset;
const now = () => performance.now() * 0.001;

const points = [];
const waves = [];
let last = null;

function onCursor(p) {
  if (!settings.enabled) return;
  const np = {x: p.x, y: p.y, t: stamp(p.t)};
  const q = points[points.length - 1];
  if (q) {
    const d = hypot(np.x - q.x, np.y - q.y);
    if (d < .15) return;
    // 防止指针瞬移或跨屏跳变产生拉线
    if (np.t - q.t > .16 || d > 94) points.length = 0;
    else if (points.length > 1 && np.t - points[points.length - 2].t < .009 && d < 2) points.pop();
  }
  points.push(np);
  last = np;
  if (points.length > 56) points.shift();
}

function onPress(p) {
  if (!settings.enabled || !settings.clickwave) return;
  const np = {x: p.x, y: p.y, t: stamp(p.t)};
  last = np;
  if (waves.length === 3) waves.shift();
  waves.push(np);
}

// 对比色底描，让细流线在深色和浅色桌面上都清晰
function filament(path, width, opacity, ink, base = '#5840bd') {
  if (opacity < .003) return;
  const S = settings.scale;
  width *= S;
  ctx.globalAlpha = Math.min(1, .36 * opacity);
  ctx.strokeStyle = base; ctx.lineWidth = width + .84 * S; ctx.stroke(path);
  ctx.globalAlpha = Math.min(1, opacity);
  ctx.strokeStyle = ink; ctx.lineWidth = width; ctx.stroke(path);
}

// 移动尾迹：沿平滑脊线画 3 条正弦摆动的流线，光标处附 2 圈椭圆流线
function wake(t, gain) {
  const end = points.length - 1;
  if (end < 1) return;
  const S = settings.scale;
  const a = points[end], age = t - a.t;
  const fade = (1 - smooth((age - .045) / .46)) * gain;
  if (fade < .01) return;

  const spine = [{x: a.x, y: a.y, d: 0}];
  let dist = 0;
  for (let j = end - 1; j >= 0 && dist < 106 * S; j--) {
    const p = points[j];
    if (t - p.t > .50) break;
    const q = spine[spine.length - 1];
    const d = hypot(p.x - q.x, p.y - q.y);
    if (d < 1.4 && j > 0) continue;
    dist += d;
    spine.push({x: p.x, y: p.y, d: dist});
  }
  if (dist < 1.5) return;

  const length = Math.min(106 * S, dist), speed = smooth(dist / (56 * S));
  const alpha = fade * smooth(dist / 14);
  let idx = 1;
  const line = [];
  for (let j = 0; j <= 32; j++) {
    const d = length * j / 32;
    while (idx < spine.length - 1 && spine[idx].d < d) idx++;
    const p = spine[idx - 1], q = spine[idx], s = (d - p.d) / Math.max(.0001, q.d - p.d);
    line.push({x: p.x + (q.x - p.x) * s, y: p.y + (q.y - p.y) * s});
  }

  const color = ['#b4edff', '#f5f3ff', '#baaaff'];
  for (let m = -1; m <= 1; m++) {
    const path = new Path2D();
    let lx = 0, ly = 0;
    for (let i = 0; i <= 32; i++) {
      const p = line[i], before = line[Math.max(i - 4, 0)], after = line[Math.min(i + 4, 32)];
      const dx = after.x - before.x, dy = after.y - before.y;
      const u = i / 32;
      const w = sin(Math.PI * Math.pow(u, .67));
      const z = w * (4 + speed * 4 + age * 8) * S * sin(u * 5.7 + age * 7 + m * 2.09);
      const q = z / Math.max(4, hypot(dx, dy));
      const x = p.x + dy * q, y = p.y - dx * q;
      if (!i) path.moveTo(x, y);
      else path.quadraticCurveTo(lx, ly, (lx + x) / 2, (ly + y) / 2);
      lx = x; ly = y;
    }
    const tail = line[32], endDist = hypot(a.x - tail.x, a.y - tail.y);
    const ex = endDist < 1 ? a.x + 1 : tail.x;
    const ink = ctx.createLinearGradient(a.x, a.y, ex, tail.y);
    const shadow = ctx.createLinearGradient(a.x, a.y, ex, tail.y);
    shadow.addColorStop(0, '#4231b6'); shadow.addColorStop(.55, '#5c45c4'); shadow.addColorStop(1, 'rgba(93,72,196,0)');
    ink.addColorStop(0, '#f6ffff'); ink.addColorStop(.33, color[m + 1]); ink.addColorStop(1, 'rgba(146,125,255,0)');
    filament(path, m === 0 ? .68 : .40, alpha * (m === 0 ? .93 : .68), ink, shadow);
  }

  ctx.save();
  ctx.translate(a.x, a.y); ctx.rotate(-.29);
  for (let k = 0; k < 2; k++) {
    const r = (5.1 + k * 3.9 + speed * 2 + age * 12) * S;
    const th = t * 4 + k * Math.PI;
    const arc = new Path2D();
    arc.ellipse(0, 0, r, .46 * r, 0, th, th + 4.63);
    filament(arc, .46, .75 * alpha, k ? color[0] : color[1]);
  }
  ctx.restore();
}

// 点击涟漪：3 圈错时扩散的椭圆波纹，每圈带 2 段旋转高光弧
function ripple(p, t, gain) {
  const S = settings.scale;
  ctx.save();
  ctx.translate(p.x, p.y); ctx.rotate(-.27);
  for (let i = 0; i < 3; i++) {
    const age = (t - p.t - .083 * i) / .78;
    if (age < 0 || age >= 1) continue;
    const r = (3.2 + 47 * (1 - (1 - age) ** 2)) * S;
    const alpha = gain * (1 - age) ** 1.65 * (1 - .17 * i);
    const arc = new Path2D();
    arc.ellipse(0, 0, r, .57 * r, 0, 0, TAU);
    filament(arc, .49, alpha * .72, i === 1 ? '#8beaff' : '#e2dbff');
    for (let k = 0; k < 2; k++) {
      const angle = age * 4.6 + i * 1.1 + k * Math.PI;
      const sub = new Path2D();
      sub.ellipse(0, 0, r, .57 * r, 0, angle, angle + .84);
      filament(sub, .84, alpha, k ? '#ffffff' : '#adeaff');
    }
  }
  ctx.restore();
}

function frame() {
  requestAnimationFrame(frame);
  const t = now(), gain = settings.gain;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  if (points.length && t - points[points.length - 1].t > .51) points.length = 0;
  while (waves.length && t - waves[0].t > .96) waves.shift();
  if (!gain || (points.length < 2 && !waves.length)) return;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.globalCompositeOperation = 'source-over';
  wake(t, gain);
  for (const p of waves) ripple(p, t, gain);
}
requestAnimationFrame(frame);

window.overlay.onCursor(onCursor);
window.overlay.onPress(onPress);
window.overlay.onConfig(cfg => {
  Object.assign(settings, cfg);
  if (!settings.enabled) { points.length = 0; waves.length = 0; last = null; }
});
window.overlay.ready();
