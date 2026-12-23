// app.js - Motorola Timeport P7689 core (state, rendering, keys)
(function () {
  "use strict";

  var sc = new LcdScreen(document.getElementById("lcd"));
  var W = 96, H = 64;

  // ---------- persistent store ----------
  var STORE_KEY = "p7689_sim_v1";
  var store = {};
  try { store = JSON.parse(localStorage.getItem(STORE_KEY) || "{}") || {}; } catch (e) { store = {}; }
  function saveStore() { try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) {} if (window.__postPhoneDoc) { try { window.__postPhoneDoc(); } catch (e) {} } }

  store.settings = store.settings || {};
  if (store.network === "中国联通") store.network = "中国联嗵";
  if (store.network === "中国移动") store.network = "中国移㗢";
  if (store.network) st.network = store.network;
  store.phonebook = store.phonebook || [];
  store.inbox = store.inbox || [];
  store.outbox = store.outbox || [];
  store.sent = store.sent || [];
  store.dialed = store.dialed || [];
  store.events = store.events || [];
  store.clockOffset = store.clockOffset || 0;
  store.contrast = store.contrast == null ? 2 : store.contrast;
  store.bestScores = store.bestScores || {};
  if (!store.seeded && !store.inbox.length) {
    store.inbox.push({ from: "+8613800138000", text: "欢迎使用 P7689", time: Date.now() });
    store.seeded = true;
  }
  saveStore();

  // ---------- palette (幽蓝) ----------
  var PALETTES = [
    { bg: "#073c68", ink: "#021a30" },
    { bg: "#0a4f86", ink: "#031f3a" },
    { bg: "#0b5a99", ink: "#04243f" },
    { bg: "#0e67ac", ink: "#052a49" },
    { bg: "#1372bb", ink: "#062f52" }
  ];
  function applyPalette() {
    var p = PALETTES[Math.max(0, Math.min(PALETTES.length - 1, store.contrast))];
    sc.setColors(p.bg, p.ink);
    var frame = document.querySelector(".lcd-frame");
    if (frame) frame.style.background = p.bg;
    var cv = document.getElementById("lcd");
    if (cv) cv.style.background = p.bg;
  }
  applyPalette();

  // ---------- state ----------
  var st = { power: true, mode: "idle", dial: "", callNum: "", callStart: 0, toast: null, toastUntil: 0, bootUntil: 0, locked: false, network: "中国联嗵" };

  function now() { return new Date(Date.now() + store.clockOffset); }
  function pad2(n) { return n < 10 ? "0" + n : "" + n; }
  function clip(str, n) { str = String(str); return str.length > n ? str.slice(0, n) : str; }
  function clipPx(s, maxPx) {
    s = String(s); var w = 0, out = "";
    for (var i = 0; i < s.length; i++) {
      var cw = sc.charW(s.charAt(i));
      if (w + cw > maxPx) break;
      w += cw; out += s.charAt(i);
    }
    return out;
  }

  // ---------- drawing helpers ----------
  function drawTitle(text, right) {
    sc.fill(0, 0, W, 13);
    var rw = right ? sc.textW(right) : 0;
    var room = W - 4 - (right ? rw + 4 : 0);
    sc.text(clipPx(text, room), 2, 0, true);
    if (right) sc.text(right, W - rw - 2, 0, true);
  }
  function drawWide(str, y, adv, bold) {
    var w = str.length * adv - (adv - (bold ? 6 : 5));
    var x = Math.round((W - w) / 2);
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i) & 255;
      for (var col = 0; col < 5; col++) {
        var bits = window.GLCD_FONT[code * 5 + col];
        for (var row = 0; row < 8; row++) if (bits & (1 << row)) { sc.fill(x + col, y + row, 1, 1); if (bold) sc.fill(x + col + 1, y + row, 1, 1); }
      }
      x += adv;
    }
  }
  function drawHints(left, right) {
    if (left) sc.text(clipPx(left, 44), 2, 51);
    if (right) { var t = clipPx(right, 44); sc.text(t, W - sc.textW(t) - 2, 51); }
  }
  function wrapText(text, maxPx) {
    var lines = [], cur = "", cw = 0;
    text = String(text);
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      var w = sc.charW(ch);
      if (ch === "\n") { lines.push(cur); cur = ""; cw = 0; continue; }
      if (cw + w > maxPx) {
        if (ch === " ") { lines.push(cur); cur = ""; cw = 0; continue; }
        lines.push(cur); cur = ch; cw = w;
      } else { cur += ch; cw += w; }
    }
    if (cur || !lines.length) lines.push(cur);
    return lines;
  }
  function showToast(text, ms) {
    st.toast = text; st.toastUntil = Date.now() + (ms || 1300); render();
  }

  // ---------- idle ----------
  function renderIdle() {
    var d = now();
    var pct = batteryNow();
    sc.signal(2, 0, 4);
    sc.art("bell", 21, 1);
    sc.textSmall(pad2(d.getHours()) + ":" + pad2(d.getMinutes()), 41, 1);
    sc.battery(80, 1, pct / 100);
    sc.center(st.network || store.network || "中国联嗵", 22);
    if (store.charging) sc.center("充电中 " + Math.round(pct) + "%", 38);
    if (store.unread && Math.floor(Date.now() / 500) % 2 === 0) sc.center("新信息 " + store.unread, 48);
  }

  // ---------- dialling ----------
  function renderDial() {
    drawTitle("拨号", "");
    var shown = st.dial.length > 14 ? st.dial.slice(-14) : st.dial;
    sc.text(shown + "_", 3, 16);
    drawHints("清除", "呼叫");
  }
  function dialKey(k) {
    if (/^[0-9*#]$/.test(k)) { if (st.dial.length < 24) st.dial += k; return; }
    if (k === "C") { if (st.dial.length) st.dial = st.dial.slice(0, -1); else st.mode = "idle"; return; }
    if (k === "OK" || k === "M" || k === "ROCK_C") { if (st.dial) startCall(st.dial); return; }
  }
  function startCall(num) {
    st.callNum = num; st.mode = "calling"; st.callStart = Date.now();
    if (window.Actions && window.Actions.callTone) window.Actions.callTone(/4$/.test(num) ? "busy" : "ringback");
    if (store.dialed[store.dialed.length - 1] !== num) store.dialed.push(num);
    if (store.dialed.length > 10) store.dialed.shift();
    saveStore();
  }
  function renderCalling() {
    sc.center("正在呼叫", 14);
    sc.center(clipPx(st.callNum, 92), 30);
    drawHints("挂断", "");
  }
  function renderInCall() {
    var el = Math.floor((Date.now() - st.callStart) / 1000);
    sc.center("通话中", 8);
    sc.text(pad2(Math.floor(el / 60)) + ":" + pad2(el % 60), 36, 24);
    sc.center(clipPx(st.callNum, 92), 40);
    drawHints("挂断", "");
  }

  // ---------- volume ----------
  function volume(delta) {
    if (!st.power) return;
    var v = parseInt(store.settings["Phone Setup/Ring volume"] || "3", 10);
    if (isNaN(v)) v = 3;
    v = Math.max(1, Math.min(5, v + delta));
    store.settings["Phone Setup/Ring volume"] = String(v);
    saveStore();
    showToast("音量 " + v, 700);
  }

  // ---------- mode table ----------
  var MODES = {
    idle: {
      render: renderIdle,
      key: function (k) {
        if (/^[0-9*#]$/.test(k)) { st.dial = k; st.mode = "dial"; return; }
        if (k === "M" || k === "ROCK_C") { if (hooks.menu) hooks.menu(); return; }
        if (k === "OK" || k === "UP") { if (hooks.phonebook) hooks.phonebook(); return; }
        if (k === "MSG") { if (hooks.messages) hooks.messages(); return; }
        if (k === "ROCK_U") { if (hooks.menu) hooks.menu(); return; }
        if (k === "ROCK_D") { if (hooks.phonebook) hooks.phonebook(); return; }
        if (k === "ROCK_L") { volume(-1); return; }
        if (k === "ROCK_R") { volume(1); return; }
        if (k === "VOL_UP") { volume(1); return; }
        if (k === "VOL_DN") { volume(-1); return; }
        if (k === "SIDE") { if (hooks.voicenote) hooks.voicenote(); return; }
      }
    },
    dial: { render: renderDial, key: dialKey },
    calling: { render: renderCalling, key: function (k) { if (k === "C") { st.mode = "idle"; if (window.Actions) { window.Actions.stopCallTone(); window.Actions.callTone("hangup"); } } } },
    incall: {
      render: renderInCall,
      key: function (k) {
        if (k === "C" || k === "OK") {
          var el = Math.floor((Date.now() - st.callStart) / 1000);
          store.lastCallSec = el; store.totalCallSec = (store.totalCallSec || 0) + el;
          saveStore(); st.mode = "idle"; showToast("通话结束", 900); if (window.Actions && window.Actions.callTone) window.Actions.callTone("hangup");
        } else if (k === "VOL_UP" || k === "ROCK_R") { volume(1); }
        else if (k === "VOL_DN" || k === "ROCK_L") { volume(-1); }
      }
    },
    lock: {
      render: function () { sc.center("手机已锁", 12); sc.center("输入密码", 28); sc.center("按OK解锁", 44); },
      key: function (k) { if (k === "OK" || k === "M") { st.locked = false; st.mode = "idle"; } }
    },
    incoming: {
      render: function () {
        if (Math.floor(Date.now() / 400) % 2 === 0) sc.center("来电", 6);
        sc.center(st.incomingNum || "未知号码", 22);
        drawHints("接听", "挂断");
      },
      key: function (k) {
        if (k === "OK" || k === "M" || k === "ROCK_C" || k === "UP") { var n = st.incomingNum || ""; st.mode = "calling"; st.callNum = n; st.callStart = Date.now(); if (window.Actions && window.Actions.callTone) window.Actions.callTone("ringback"); return; }
        if (k === "C") { st.mode = "idle"; return; }
      }
    }
  };

  // ---------- render dispatcher ----------
  function render() {
    if (!st.power) {
      sc.ctx.fillStyle = "#06121c"; sc.ctx.fillRect(0, 0, W, H);
      var _low = (st.lowbatUntil && Date.now() < st.lowbatUntil) || (batteryNow() <= 0.5 && !store.charging);
      if (_low && Math.floor(Date.now() / 450) % 2 === 0) {
        var _ink = sc.ink, _bg = sc.bg;
        sc.ink = "#7fd3ff"; sc.bg = "#06121c";
        sc.center("电量不足", 20);
        sc.center("请充电", 36);
        sc.ink = _ink; sc.bg = _bg;
      }
      return;
    }
    sc.clear();
    if (st.bootUntil && Date.now() < st.bootUntil) { sc.centerScaled("MOTOROLA", 20, 1); sc.center("P7689", 38); return; }
    var m = MODES[st.mode] || MODES.idle;
    m.render();
    if (st.toast && Date.now() < st.toastUntil) {
      sc.fill(0, 49, W, 15);
      var t = clipPx(st.toast, 92);
      sc.text(t, Math.round((W - sc.textW(t)) / 2), 50, true);
    }
  }

  // ---------- power ----------
  // ---------- battery：满电自然用 12 小时耗尽，充电 2 小时充满 ----------
  var BAT_DRAIN = 100 / (12 * 3600), BAT_CHG = 100 / (2 * 3600);
  function batteryNow() {
    var b = store.battery;
    if (!b || typeof b.pct !== "number") b = store.battery = { pct: 100, ts: Date.now() };
    var dt = Math.max(0, (Date.now() - b.ts) / 1000);
    if (store.charging) b.pct = Math.min(100, b.pct + dt * BAT_CHG);
    else b.pct = Math.max(0, b.pct - dt * BAT_DRAIN);
    b.ts = Date.now();
    return b.pct;
  }
  function setCharging(on) {
    batteryNow();
    store.charging = !!on;
    if (store.battery) store.battery.ts = Date.now();
    saveStore();
    document.body.classList.toggle("charging", !!on);
    var cb = document.getElementById("chargeBtn");
    if (cb) cb.textContent = on ? "取消充电" : "充电";
    if (on && !st.power && batteryNow() <= 0.5) { /* 插着电可以开机 */ }
    render();
  }
  function togglePower() {
    if (!st.power) {
      var pct = batteryNow();
      if (pct <= 0.5 && !store.charging) { st.lowbatUntil = Date.now() + 3500; render(); return; }
    }
    st.power = !st.power;
    if (st.power) { st.bootUntil = Date.now() + 700; st.mode = "idle"; }
    render();
  }

  // ---------- keypad DOM ----------
  var DIGITS = [
    { k: "1", sub: "" }, { k: "2", sub: "ABC" }, { k: "3", sub: "DEF" },
    { k: "4", sub: "GHI" }, { k: "5", sub: "JKL" }, { k: "6", sub: "MNO" },
    { k: "7", sub: "PQRS" }, { k: "8", sub: "TUV" }, { k: "9", sub: "WXYZ" },
    { k: "*", sub: "", cls: "arrowleft" }, { k: "0", sub: "+" }, { k: "#", sub: "", cls: "arrowright" }
  ];
  var COLS = [66, 144, 222], ROWS = [724, 770, 816, 862];
  (function buildDigits() {
    var host = document.getElementById("digits");
    DIGITS.forEach(function (d, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "key dkey" + (d.cls ? " " + d.cls : "");
      b.style.left = COLS[i % 3] + "px";
      b.style.top = ROWS[Math.floor(i / 3)] + "px";
      b.innerHTML = '<span class="num">' + d.k + '</span><span class="sub">' + d.sub + '</span>';
      b.addEventListener("click", function () { press(d.k); });
      host.appendChild(b);
    });
  })();

  var keyButtons = document.querySelectorAll("button[data-key]");
  Array.prototype.forEach.call(keyButtons, function (b) {
    var k = b.getAttribute("data-key");
    b.addEventListener("click", function () { press(k); });
  });

  // 中央方向键：圆筒拨杆 —— 按住上下扒拉滚动（每 9px 一格），点击中间=确认；左右两端按钮=左右
  (function initRoller() {
    var barrel = document.getElementById("rkBarrel");
    var grip = document.getElementById("rkGrip");
    if (!barrel) return;
    var rollPos = 0, drag = null;
    function step(dir) { press(dir < 0 ? "ROCK_U" : "ROCK_D"); }
    function roll(dy) {
      rollPos += dy;
      if (grip) grip.style.backgroundPositionY = Math.round(rollPos) + "px";
      drag.acc += dy;
      // 一次拖动只走一格，不连续滚动
      if (!drag.fired && Math.abs(drag.acc) >= 9) {
        drag.fired = true;
        step(drag.acc < 0 ? -1 : 1);
      }
    }
    barrel.addEventListener("pointerdown", function (ev) {
      if (ev.button !== 0) return;
      drag = { y: ev.clientY, acc: 0, moved: false, fired: false };
      try { barrel.setPointerCapture(ev.pointerId); } catch (e) {}
      ev.preventDefault(); ev.stopPropagation();
    });
    barrel.addEventListener("pointermove", function (ev) {
      if (!drag) return;
      var dy = ev.clientY - drag.y;
      if (!drag.moved && Math.abs(dy) < 3) return;
      drag.moved = true; drag.y = ev.clientY;
      roll(dy);
    });
    function endDrag(ev, cancelled) {
      if (!drag) return;
      var moved = drag.moved; drag = null;
      if (!moved && !cancelled) press("ROCK_C");
    }
    barrel.addEventListener("pointerup", function (ev) { endDrag(ev, false); });
    barrel.addEventListener("pointercancel", function (ev) { endDrag(ev, true); });
    barrel.addEventListener("wheel", function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      var d = ev.deltaY < 0 ? -1 : 1;
      rollPos += d * 9; if (grip) grip.style.backgroundPositionY = Math.round(rollPos) + "px";
      step(d);
    }, { passive: false });
  })();

  // ---------- PC keyboard ----------
  var KEYMAP = {
    "Enter": "OK", "Backspace": "C", "Delete": "C", "Escape": "C",
    "ArrowUp": "ROCK_U", "ArrowDown": "ROCK_D", "ArrowLeft": "ROCK_L", "ArrowRight": "ROCK_R",
    "m": "M", "M": "M", "q": "UP", "Q": "UP", "e": "MSG", "E": "MSG",
    "+": "VOL_UP", "=": "VOL_UP", "-": "VOL_DN", "_": "VOL_DN"
  };
  var LETTER_KEY = { a: ["2", 0], b: ["2", 1], c: ["2", 2], d: ["3", 0], e: ["3", 1], f: ["3", 2], g: ["4", 0], h: ["4", 1], i: ["4", 2], j: ["5", 0], k: ["5", 1], l: ["5", 2], m: ["6", 0], n: ["6", 1], o: ["6", 2], p: ["7", 0], q: ["7", 1], r: ["7", 2], s: ["7", 3], t: ["8", 0], u: ["8", 1], v: ["8", 2], w: ["9", 0], x: ["9", 1], y: ["9", 2], z: ["9", 3] };
  window.addEventListener("keydown", function (ev) {
    var t = ev.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
    var k = ev.key;
    if (k === "F9") { st.incomingNum = "13800138000"; st.mode = "incoming"; render(); return; }
    // 小键盘区：Numpad 0-9 / * 等同手机数字键
    var _np = /^Numpad([0-9])$/.exec(ev.code || "");
    if (_np) {  // 小键盘只换行不换列：789→123，456→456，123→789
      var _d = parseInt(_np[1], 10);
      if (_d >= 7) k = String(_d - 6); else if (_d >= 1 && _d <= 3) k = String(_d + 6); else k = String(_d);
    }
    else if (ev.code === "NumpadMultiply") k = "*";
    // 文本输入状态：英文字母按手机键盘多击规则转成数字键（如 h→4 两下、i→4 三下）
    if (st.mode === "input" && /^[a-zA-Z]$/.test(k) && window.Actions && window.Actions.getInput) {
      var I = window.Actions.getInput();
      if (I && I.imode !== "123") {
        var mp = LETTER_KEY[k.toLowerCase()];
        if (mp) {
          for (var t = 0; t <= mp[1]; t++) { if (window.Actions && window.Actions.keyBeep) window.Actions.keyBeep(mp[0]); press(mp[0]); }
          ev.preventDefault(); return;
        }
      }
      if (I && I.imode === "123") { ev.preventDefault(); return; }
    }
    if (/^[0-9*#]$/.test(k)) { if (window.Actions && window.Actions.keyBeep) window.Actions.keyBeep(k); press(k); ev.preventDefault(); return; }
    var mapped = KEYMAP[k];
    if (mapped) { if (window.Actions && window.Actions.keyBeep) window.Actions.keyBeep(mapped); press(mapped); ev.preventDefault(); }
  });

  // ---------- main press ----------
  function press(k) {
    if (k === "POWER") { togglePower(); return; }
    if (!st.power) return;
    if (k === "VOL_UP" || k === "VOL_DN") { volume(k === "VOL_UP" ? 1 : -1); return; }
    if (st.bootUntil && Date.now() < st.bootUntil) return;
    var m = MODES[st.mode] || MODES.idle;
    if (m.key) m.key(k);
    render();
  }

  // ---------- timer loop ----------
  setInterval(function () {
    if (st.power && batteryNow() <= 0 && !store.charging) { st.power = false; render(); }
    if (!st.power) {
      if ((st.lowbatUntil && Date.now() < st.lowbatUntil) || (batteryNow() <= 0.5 && !store.charging)) render();
      return;
    }
    if (st.bootUntil && Date.now() < st.bootUntil) return;
    if (st.mode === "calling" && Date.now() - st.callStart > 2500) { st.mode = "incall"; st.callStart = Date.now(); if (window.Actions && window.Actions.callTone) window.Actions.callTone("connect"); }
    render();
  }, 500);

  var hooks = {};
  var App = {
    st: st, store: store, saveStore: saveStore, sc: sc, W: W, H: H, MODES: MODES,
    render: render, press: press, showToast: showToast, volume: volume, batteryNow: batteryNow, setCharging: setCharging, togglePower: togglePower,
    drawTitle: drawTitle, drawHints: drawHints, drawWide: drawWide,
    clip: clip, clipPx: clipPx, pad2: pad2, wrapText: wrapText, now: now,
    PALETTES: PALETTES, applyPalette: applyPalette, startCall: startCall, hooks: hooks,
    setContrast: function (v) { store.contrast = Math.max(0, Math.min(PALETTES.length - 1, v)); applyPalette(); saveStore(); }
  };
  window.App = App;
  window.P7689 = { press: press, state: st, store: store, App: App };

  // ---- 多机测试：左上角机号 + 实例间短信总线 ----
  (function initMultiPhone() {
    var box = document.getElementById("myNo");
    try { var _un = (new URLSearchParams(location.search)).get("no"); if (_un) sessionStorage.setItem("p7689_my_no", _un.replace(/[^0-9]/g, "").slice(0, 8)); } catch (e) {}
    var n = sessionStorage.getItem("p7689_my_no");
    if (!n) {
      var c = parseInt(localStorage.getItem("p7689_auto_no") || "0", 10) + 1;
      localStorage.setItem("p7689_auto_no", String(c));
      n = String(c);
      sessionStorage.setItem("p7689_my_no", n);
    }
    st.myNo = n;
    function postPhoneDoc() {
      try {
        fetch("/api/phone", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
          no: String(st.myNo), name: store.myName || ("牛" + st.myNo),
          inbox: store.inbox || [], outbox: store.outbox || [], sent: store.sent || [], phonebook: store.phonebook || []
        }) }).catch(function () {});
      } catch (e) {}
    }
    window.__postPhoneDoc = postPhoneDoc;
    function loadPhoneDoc() {
      try {
        fetch("/api/phone?no=" + encodeURIComponent(st.myNo)).then(function (r) { return r.status === 200 ? r.json() : null; }).then(function (doc) {
          if (!doc || doc.exists === false) { postPhoneDoc(); return; }
          ["inbox", "outbox", "sent", "phonebook"].forEach(function (k) { if (Array.isArray(doc[k])) store[k] = doc[k]; });
          if (doc.name) store.myName = doc.name;
          try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) {}
          render();
        }).catch(function () {});
      } catch (e) {}
    }
    loadPhoneDoc();
    try {
      if ((new URLSearchParams(location.search)).get("charge") === "1") setTimeout(function () { if (window.App && window.App.setCharging) window.App.setCharging(true); }, 500);
      var _shot = (new URLSearchParams(location.search)).get("shot");
      if (_shot === "inbox") {
        setTimeout(function () { if (window.Actions && window.Actions.openMsgList) { window.Actions.openMsgList("inbox"); render(); } }, 1800);
      }
      if (_shot === "sms") {
        setTimeout(function () {
          if (window.Actions && window.Actions.composeNew) {
            window.Actions.composeNew("idle");
            var I = window.Actions.getInput && window.Actions.getInput();
            if (I) { I.text = "今晚加班，晚点回家"; I.imode = "拼音"; render(); }
          }
        }, 400);
      }
    } catch (e) {}
    var SKINS = { std: { img: "front-shot.png", front: [99, 103, 107] }, gold: { img: "front-shot2.png", front: [172, 164, 147] } };
    st.skin = sessionStorage.getItem("p7689_skin") || (String(n) === "2" ? "gold" : "std");
    function applyLook() {
      var sk = SKINS[st.skin] || SKINS.std;
      var img = document.querySelector(".front-shot");
      if (img) img.src = sk.img;
      if (window.__view3d && window.__view3d.setSkin) window.__view3d.setSkin(sk.front);
    }
    applyLook();
    var sel = document.getElementById("skinSel");
    if (sel) {
      sel.value = st.skin;
      sel.addEventListener("change", function () {
        st.skin = sel.value; sessionStorage.setItem("p7689_skin", st.skin); applyLook();
      });
    }
    if (box) {
      box.value = n;
      box.addEventListener("input", function () {
        var v = box.value.replace(/[^0-9]/g, "").slice(0, 8);
        if (box.value !== v) box.value = v;
      });
      box.addEventListener("keydown", function (ev) { if (ev.key === "Enter") box.blur(); });
      box.addEventListener("change", function () {
        var v = box.value.replace(/[^0-9]/g, "").slice(0, 8) || n;
        box.value = v; st.myNo = v; sessionStorage.setItem("p7689_my_no", v);
        applyLook();
        loadPhoneDoc();
        showToast("机号 " + v, 800);
      });
    }
    var seen = {};
    try { seen = JSON.parse(localStorage.getItem("p7689_seen") || "{}"); } catch (e) { seen = {}; }
    function deliver(m) {
      if (!m || (m.type && m.type !== "sms")) return;
      if (String(m.to) !== String(st.myNo)) return;
      var id = m.id || (m.from + "|" + m.time + "|" + m.text);
      // 重新读一遍共享的已见表再合并，避免两个窗口互相覆盖对方的记录（刷新后会重复收）
      var sk = {};
      try { sk = JSON.parse(localStorage.getItem("p7689_seen") || "{}"); } catch (e) { sk = {}; }
      if (sk[id] || seen[id]) return;
      seen[id] = 1; sk[id] = 1;
      try { localStorage.setItem("p7689_seen", JSON.stringify(sk)); } catch (e) {}
      var _f = m.from || "未知", _tx = m.text || "", _tm = m.time || Date.now();
      var _dup = (store.inbox || []).some(function (x) { return x.text === _tx && String(x.from) === String(_f) && x.time === _tm; });
      if (_dup) return;
      store.inbox.unshift({ from: _f, text: _tx, time: _tm });
      store.unread = (store.unread || 0) + 1;
      saveStore(); showToast("新信息 " + (m.from || ""), 1400); render();
      if (window.Actions && window.Actions.msgAlert) window.Actions.msgAlert();
    }
    try {
      if (window.BroadcastChannel) {
        var bc = new BroadcastChannel("p7689-bus");
        bc.onmessage = function (ev) { deliver(ev.data); };
        window.__smsBus = bc;
      }
    } catch (e) {}
    window.addEventListener("storage", function (ev) {
      if (ev.key === "p7689_sms_last" && ev.newValue) { try { deliver(JSON.parse(ev.newValue)); } catch (e) {} }
    });
    // 服务器中转轮询：跨浏览器（DSH 内置浏览器 / Edge 等）都能收
    setInterval(function () {
      try {
        fetch("/api/sms?no=" + encodeURIComponent(st.myNo)).then(function (r) { return r.json(); }).then(function (list) {
          if (list && list.length) list.forEach(function (m) { deliver(m); });
        }).catch(function () {});
      } catch (e) {}
    }, 800);
  })();

  // ---- 测试用按钮：右下角充电、左下角本机初始化（需输入 000 确认）----
  (function bindTestButtons() {
    var cb = document.getElementById("chargeBtn");
    if (cb) {
      cb.addEventListener("click", function () { if (window.App && window.App.setCharging) window.App.setCharging(!store.charging); });
      if (store.charging) cb.textContent = "取消充电";
      document.body.classList.toggle("charging", !!store.charging);
    }
    var ib = document.getElementById("initBtn");
    if (ib) ib.addEventListener("click", function () {
      var v = window.prompt("本机初始化：清空本机的短信、通讯录、设置与电量记录。\n请输入 000 确认：", "");
      if (v !== "000") { if (v !== null) showToast("未确认，取消初始化", 900); return; }
      try { fetch("/api/phone?no=" + encodeURIComponent(st.myNo), { method: "DELETE" }).catch(function () {}); } catch (e) {}
      try { localStorage.removeItem("p7689_sim_v1"); localStorage.removeItem("p7689_seen"); localStorage.removeItem("p7689_sms_last"); } catch (e) {}
      setTimeout(function () { location.reload(); }, 150);
    });
  })();

  render();
})();
