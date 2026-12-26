/* utils.js — 通用工具函数（无依赖，最先加载） */
(function () {
  const U = {};

  U.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  U.lerp = (a, b, t) => a + (b - a) * t;
  U.rand = (a, b) => a + Math.random() * (b - a);
  U.randInt = (a, b) => Math.floor(U.rand(a, b + 1));
  U.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  U.now = () => performance.now();

  /* 大数缩写：1234 -> 1.23K，1e30 -> 1.0e30 */
  const UNITS = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
  U.fmt = function (n) {
    if (!isFinite(n)) return 'Inf';
    if (n < 0) return '-' + U.fmt(-n);
    if (n < 1000) return n < 10 ? (Math.round(n * 10) / 10).toString() : Math.round(n).toString();
    let tier = Math.floor(Math.log10(n) / 3);
    if (tier >= UNITS.length) return n.toExponential(2).replace('e+', 'e');
    const scaled = n / Math.pow(1000, tier);
    return (scaled < 10 ? scaled.toFixed(2) : scaled < 100 ? scaled.toFixed(1) : Math.round(scaled)) + UNITS[tier];
  };

  U.pct = function (a, b) {
    if (!b || b <= 0) return '0%';
    const p = (a / b) * 100;
    return (p < 10 ? p.toFixed(1) : Math.round(p)) + '%';
  };

  /* 血量比例 -> 颜色（白 -> 青 -> 黄 -> 红） */
  U.hpColor = function (ratio) {
    if (ratio > 0.66) return '#ffffff';
    if (ratio > 0.45) return '#7ff0ea';
    if (ratio > 0.25) return '#f4f2a0';
    if (ratio > 0.1) return '#f0a3a3';
    return '#e05a5a';
  };

  U.hexToRgba = function (hex, a) {
    hex = (hex || '#ffffff').replace('#', '');
    if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
    const n = parseInt(hex, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  };

  U.shade = function (hex, amt) {
    hex = (hex || '#ffffff').replace('#', '');
    if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
    const n = parseInt(hex, 16);
    const r = U.clamp(((n >> 16) & 255) + amt, 0, 255);
    const g = U.clamp(((n >> 8) & 255) + amt, 0, 255);
    const b = U.clamp((n & 255) + amt, 0, 255);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  };

  U.el = function (tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };

  U.on = function (target, type, fn) {
    target.addEventListener(type, fn);
    return () => target.removeEventListener(type, fn);
  };

  U.download = function (blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
  };

  U.timestamp = function () {
    const d = new Date();
    const p = (x) => String(x).padStart(2, '0');
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  };

  U.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  };

  /* 圆与矩形碰撞：返回 {nx, ny, depth, inside} 或 null
   * inside=true 表示圆心已落入矩形内部（属于穿模产物）。
   * 此时「最浅轴」可能指向砖块底面，直接把球从下面推出去就是穿墙，
   * 调用方必须改用球的来向决定退出面。 */
  U.circleRect = function (cx, cy, r, rx, ry, rw, rh) {
    const nearX = U.clamp(cx, rx, rx + rw);
    const nearY = U.clamp(cy, ry, ry + rh);
    const dx = cx - nearX;
    const dy = cy - nearY;
    const d2 = dx * dx + dy * dy;
    if (d2 > r * r) return null;
    const d = Math.sqrt(d2);
    if (d > 0.0001) {
      return { nx: dx / d, ny: dy / d, depth: r - d, inside: false };
    }
    /* 圆心在矩形内部：先给一个最浅轴候选，由调用方按来向校正 */
    const left = cx - rx, right = rx + rw - cx, top = cy - ry, bottom = ry + rh - cy;
    const m = Math.min(left, right, top, bottom);
    if (m === left) return { nx: -1, ny: 0, depth: left + r, inside: true };
    if (m === right) return { nx: 1, ny: 0, depth: right + r, inside: true };
    if (m === top) return { nx: 0, ny: -1, depth: top + r, inside: true };
    return { nx: 0, ny: 1, depth: bottom + r, inside: true };
  };

  window.BHM = window.BHM || {};
  window.BHM.U = U;
})();
