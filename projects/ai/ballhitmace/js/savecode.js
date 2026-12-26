/* savecode.js — 存档码（保存/分享整套比赛配置与战绩）
 * 无外部依赖，仅用 BHM.U 做少量工具。可跑在浏览器，也可在 Node 沙箱里做单测。
 *
 * 存档码 = 版本头 + 紧凑 JSON 的 base64url。字段用定序数组编码以缩短长度。
 * URL 形态：任意页面地址 + ?SVW=<码>（也兼容 ?savecode=<码>）。
 * 载入方式：跳到带 ?SVW= 的同页地址，boot 完成后由 Lobby 应用，扩展开关走 localStorage 一并生效。 */
(function () {
  'use strict';

  /* localStorage 键（与三大扩展保持一致，载入时写回） */
  var LS = {
    flash: 'bhm_ext_flashlight',
    code: 'bhm_ext_code_on',
    pixel: 'bhm_ext_pixel_on',
    coin: 'bhm_ext_pixel_coin',
    builds: 'bhm_ext_code_builds',
    history: 'bhm_history',
  };

  /* 赛道字段的固定顺序，必须与 ui.js renderTrackForm 的 defs 一致 */
  var TRACK_KEYS = [
    'trackName', 'layers', 'bricksPerLayer', 'totalHp', 'hpGrowth', 'brickH', 'brickGap',
    'trackW', 'laneGap', 'topPad', 'spawnGap', 'finishPad', 'gravity', 'damping', 'elasticity',
    'timeLimit', 'simSpeed', 'countdown', 'lineupTime', 'endWait', 'seed', 'vectorScale',
  ];
  /* 规则布尔开关顺序，必须与 ui.js RULE_DEFS 逐字对齐（contactDmg 单独存数值） */
  var RULE_KEYS = [
    'ballDamage', 'ballCollision', 'combo', 'crit', 'powerups',
    'movingBricks', 'respawn', 'shrinkOnHit', 'speedOnHit', 'aimAssist',
    'showVectors', 'overtime',
  ];
  /* 球字段固定顺序：name,plugin,dmg,speed,radius,angle,color,hp,crit,power,team */
  var BALL_KEYS = ['name', 'pluginId', 'dmg', 'speed', 'radius', 'angle', 'color', 'hp', 'crit', 'skillPower', 'team'];

  var VERSION = 1;

  /* ---------- base64url（UTF-8 安全） ---------- */
  function utf8ToB64url(str) {
    var TE = (typeof TextEncoder !== 'undefined') ? TextEncoder : null;
    if (TE) {
      var bytes = new TE().encode(str);
      var bin = '';
      for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    /* 兜底：先转义再 btoa */
    return btoa(unescape(encodeURIComponent(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64urlToUtf8(s) {
    var t = s.replace(/-/g, '+').replace(/_/g, '/');
    while (t.length % 4) t += '=';
    var bin = atob(t);
    var TE = (typeof TextDecoder !== 'undefined');
    if (TE) {
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    }
    return decodeURIComponent(escape(bin));
  }

  /* ---------- 规范化数值 ---------- */
  function num(v, dflt) {
    var n = typeof v === 'number' ? v : parseFloat(v);
    return (isFinite(n)) ? n : dflt;
  }
  function round(v, dp) {
    var f = Math.pow(10, dp || 0);
    return Math.round(num(v, 0) * f) / f;
  }

  /* ---------- 收集当前配置 → 紧凑对象 ---------- */
  function pack(state) {
    var cam = state.cameraMode || 'best';
    var rec = !!state.record ? 1 : 0;
    var snd = !!state.sound ? 1 : 0;

    var bd = (state.balls || []).map(function (b) {
      return [
        b.name || '',
        b.pluginId || '',
        round(b.dmg, 2), round(b.speed, 2), round(b.radius, 2), round(b.angle, 2),
        b.color || '#ffffff',
        round(b.hp, 2), round(b.crit, 2), round(b.skillPower, 3),
        (typeof b.team === 'number') ? b.team : null,
      ];
    });

    var tk = TRACK_KEYS.map(function (k) {
      var v = state.track[k];
      if (typeof v === 'number') return round(v, 4);
      return v == null ? '' : v;
    });

    var mask = 0;
    RULE_KEYS.forEach(function (k, i) { if (state.track.rules && state.track.rules[k]) mask |= (1 << i); });
    var cd = round(state.track.rules ? state.track.rules.contactDmg : 0, 2);

    var ex = {
      fl: lsRead(LS.flash),
      co: lsRead(LS.code),
      px: lsRead(LS.pixel),
      coin: lsReadNum(LS.coin),
      builds: lsReadNum(LS.builds),
    };

    var out = { v: VERSION, cam: cam, rec: rec, snd: snd, bd: bd, tk: tk, rb: mask, cd: cd, ex: ex };
    if (state.includeHistory) out.hs = readHistory().slice(0, 30);
    return out;
  }

  /* ---------- 紧凑对象 → Lobby 可用状态 ---------- */
  function unpack(o) {
    if (!o || o.v !== VERSION) {
      throw new Error(o && o.v ? ('存档码版本 ' + o.v + ' 与当前 ' + VERSION + ' 不兼容') : '存档码缺少版本号');
    }
    var balls = (o.bd || []).map(function (a) {
      var b = {};
      BALL_KEYS.forEach(function (k, i) {
        if (k === 'team') { if (a[i] !== null && a[i] !== undefined) b.team = a[i]; }
        else b[k] = a[i];
      });
      return b;
    });
    var track = {};
    TRACK_KEYS.forEach(function (k, i) {
      var v = (o.tk || [])[i];
      if (k === 'trackName') track[k] = (v === '' || v == null) ? '导入赛道' : v;
      else track[k] = num(v, 0);
    });
    track.rules = {};
    RULE_KEYS.forEach(function (k, i) { track.rules[k] = !!(o.rb & (1 << i)); });
    track.rules.contactDmg = num(o.cd, 0);

    return {
      cameraMode: o.cam || 'best',
      record: !!o.rec,
      sound: !!o.snd,
      balls: balls,
      track: track,
      ext: o.ex || null,
      history: o.hs || null,
    };
  }

  /* FNV-1a：对编码正文做校验，任意一位改动都能被发现 */
  function hash36(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36);
  }

  /* ---------- 编解码 ---------- */
  function encode(state) {
    var json = JSON.stringify(pack(state));
    var b64 = utf8ToB64url(json);
    return 'v' + VERSION + '-' + hash36(b64) + '-' + b64;
  }

  function decode(code) {
    if (typeof code !== 'string') return { ok: false, error: '存档码为空' };
    var c = code.trim();
    /* 容错：用户可能粘贴整条链接 */
    var m = c.match(/[?&](?:SVW|savecode)=([^&\s#]+)/i);
    if (m) c = m[1];
    if (/^[?&]/.test(c)) return { ok: false, error: '看起来只复制了链接的一部分，请粘贴完整链接或纯存档码' };

    var parts = c.split('-');
    if (parts.length < 3 || !/^v\d+$/i.test(parts[0])) {
      return { ok: false, error: '存档码格式不正确（应以 v1- 开头）' };
    }
    var ver = parseInt(parts[0].slice(1), 10);
    if (ver !== VERSION) return { ok: false, error: '存档码版本 v' + ver + ' 暂不支持' };
    try {
      var json = b64urlToUtf8(parts.slice(2).join('-'));
      var o = JSON.parse(json);
      var chk = (json.length & 0xffff).toString(36);
      if (chk !== parts[1]) return { ok: false, error: '存档码可能在复制时被截断或改动（校验不符）' };
      return { ok: true, state: unpack(o) };
    } catch (err) {
      return { ok: false, error: '存档码无法解析：' + (err && err.message ? err.message : '内容损坏') };
    }
  }

  /* ---------- localStorage 助手（无痕模式安全） ---------- */
  function lsGet(k) {
    try { return (typeof localStorage !== 'undefined') ? localStorage.getItem(k) : null; } catch (e) { return null; }
  }
  function lsSet(k, v) {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(k, v); } catch (e) { /* 忽略 */ }
  }
  function lsRead(k) { return lsGet(k) === '1' ? 1 : 0; }
  function lsReadNum(k) {
    var n = parseInt(lsGet(k) || '0', 10);
    return isFinite(n) && n > 0 ? n : 0;
  }

  /* ---------- 战绩记录 ---------- */
  function readHistory() {
    try {
      var a = JSON.parse(lsGet(LS.history) || '[]');
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }
  function addResult(entry) {
    if (!entry) return;
    var a = readHistory();
    a.unshift(entry);
    if (a.length > 50) a = a.slice(0, 50);
    lsSet(LS.history, JSON.stringify(a));
  }
  function clearHistory() { lsSet(LS.history, '[]'); }

  /* ---------- 把解码结果写回扩展 localStorage ---------- */
  function applyExtToStorage(ex) {
    if (!ex) return;
    lsSet(LS.flash, ex.fl ? '1' : '0');
    lsSet(LS.code, ex.co ? '1' : '0');
    lsSet(LS.pixel, ex.px ? '1' : '0');
    lsSet(LS.coin, String(ex.coin || 0));
    lsSet(LS.builds, String(ex.builds || 0));
  }

  /* ---------- URL 参数 ---------- */
  function readUrlCode() {
    try {
      if (typeof location === 'undefined' || !location.search) return null;
      var m = location.search.match(/[?&](?:SVW|savecode)=([^&]+)/i);
      return m ? decodeURIComponent(m[1]) : null;
    } catch (e) { return null; }
  }
  function buildShareUrl(code) {
    var base = '';
    try { base = (typeof location !== 'undefined') ? (location.origin + location.pathname) : ''; } catch (e) { base = ''; }
    return base + '?SVW=' + code;
  }

  /* ---------- 应用入口 ---------- */
  /* 把解码后的状态写回 Lobby（依赖 ui.js 已有的渲染方法） */
  function applyToLobby(Lobby, st) {
    if (!Lobby || !st) return false;
    if (st.ext) applyExtToStorage(st.ext);
    Lobby.track = st.track;
    if (Array.isArray(st.balls) && st.balls.length >= 2) Lobby.balls = st.balls;
    Lobby.cameraMode = st.cameraMode || 'best';
    Lobby.record = !!st.record;
    Lobby.sound = !!st.sound;
    if (typeof Lobby.syncBallCountUI === 'function') Lobby.syncBallCountUI();
    if (typeof Lobby.renderBallSlots === 'function') Lobby.renderBallSlots();
    if (typeof Lobby.renderTrackForm === 'function') Lobby.renderTrackForm();
    if (typeof Lobby.renderRules === 'function') Lobby.renderRules();
    if (typeof Lobby.updateSummary === 'function') Lobby.updateSummary();
    /* 视角/录制/音效三项在大厅是静态控件，直接回写 */
    if (typeof document !== 'undefined' && document.getElementById) {
      var g = function (id) { return document.getElementById(id); };
      var radios = document.querySelectorAll('input[name=camera]');
      for (var i = 0; i < radios.length; i++) radios[i].checked = (radios[i].value === Lobby.cameraMode);
      var rec = g('opt-record');
      if (rec) { rec.checked = Lobby.record; var rn = g('record-note'); if (rn) rn.style.display = Lobby.record ? 'block' : 'none'; }
      var snd = g('opt-sound');
      if (snd) {
        snd.checked = Lobby.sound;
        try { if (window.BHM && window.BHM.Sound && window.BHM.Sound.setEnabled) window.BHM.Sound.setEnabled(Lobby.sound); } catch (e) { /* 忽略 */ }
      }
    }
    return true;
  }

  /* 页面启动时检查 URL 上有没有 ?SVW=，有就解码（返回 {ok,state} 或 null） */
  function consumeUrl() {
    var raw = readUrlCode();
    if (!raw) return null;
    var res = decode(raw);
    if (!res.ok) { this._urlError = res.error; return null; }
    /* 必须在插件加载之前写回：三大扩展的开关与进度都在 onBoot/onLobby 时读 localStorage */
    applyExtToStorage(res.state.ext);
    /* 战绩随码恢复（配置由 applyToLobby 负责） */
    if (res.state.history) lsSet(LS.history, JSON.stringify(res.state.history));
    return res;
  }

  window.BHM = window.BHM || {};
  window.BHM.SaveCode = {
    VERSION: VERSION,
    LS: LS,
    TRACK_KEYS: TRACK_KEYS,
    RULE_KEYS: RULE_KEYS,
    pack: pack, unpack: unpack,
    encode: encode, decode: decode,
    readHistory: readHistory, addResult: addResult, clearHistory: clearHistory,
    applyExtToStorage: applyExtToStorage,
    readUrlCode: readUrlCode, buildShareUrl: buildShareUrl,
    applyToLobby: applyToLobby, consumeUrl: consumeUrl,
  };
})();
