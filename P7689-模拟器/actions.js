// actions.js - screens, input, dialogs and leaf actions (Chinese UI, English keys)
(function () {
  "use strict";
  var A = window.App, sc = A.sc, st = A.st, store = A.store, W = 96, MODES = A.MODES;

  // ---------- audio ----------
  var actx = null;
  function ac() {
    try { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx && actx.state === "suspended") actx.resume(); } catch (e) {}
    return actx;
  }
  function beep(freq, dur, delay, vol) {
    var c = ac(); if (!c) return;
    var t0 = c.currentTime + (delay || 0);
    var o = c.createOscillator(), g = c.createGain();
    o.type = "square"; o.frequency.value = freq;
    g.gain.setValueAtTime(vol == null ? 0.05 : vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  function playSeq(seq) {
    var t = 0;
    seq.forEach(function (n) { if (n[0]) beep(n[0], n[1], t); t += n[1] + 0.03; });
  }
  var DTMF = { "1": [697, 1209], "2": [697, 1336], "3": [697, 1477], "4": [770, 1209], "5": [770, 1336], "6": [770, 1477], "7": [852, 1209], "8": [852, 1336], "9": [852, 1477], "*": [941, 1209], "0": [941, 1336], "#": [941, 1477] };
  // 正弦单音 / 双音（DTMF 标准按键音用正弦更接近摩托罗拉原机音色）
  function sineTone(freq, dur, delay, vol) {
    var c = ac(); if (!c) return;
    var t0 = c.currentTime + (delay || 0);
    var o = c.createOscillator(), g = c.createGain();
    o.type = "sine"; o.frequency.value = freq;
    var v = vol == null ? 0.05 : vol;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + 0.008);
    g.gain.setValueAtTime(v, Math.max(t0 + 0.012, t0 + dur - 0.015));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  function dtmfTone(f1, f2, dur, vol) { sineTone(f1, dur, 0, vol); sineTone(f2, dur, 0, vol); }
  // 拨号音 / 回铃音 / 占线忙音 / 接通 / 挂断
  var callToneTimer = null;
  function stopCallTone() { if (callToneTimer) { clearInterval(callToneTimer); callToneTimer = null; } }
  function msgAlert() { sineTone(880, 0.07, 0, 0.05); sineTone(1175, 0.07, 0.09, 0.05); sineTone(880, 0.07, 0.18, 0.05); }
  function callTone(kind) {
    stopCallTone();
    if (kind === "ringback") {
      var rb = function () { sineTone(450, 1.0, 0, 0.05); };
      rb(); callToneTimer = setInterval(rb, 5000);
    } else if (kind === "ring") {
      var rg = function () { sineTone(880, .32, 0, .055); sineTone(1040, .32, .42, .055); sineTone(880, .32, .84, .055); };
      rg(); callToneTimer = setInterval(rg, 3800);
    } else if (kind === "busy") {
      var bs = function () { for (var i = 0; i < 3; i++) sineTone(450, 0.35, i * 0.7, 0.05); };
      bs(); callToneTimer = setInterval(bs, 2100);
    } else if (kind === "dial") { sineTone(450, 1.0, 0, 0.05); }
    else if (kind === "connect") { sineTone(900, 0.1, 0, 0.04); sineTone(1200, 0.1, 0.12, 0.04); }
    else if (kind === "hangup") { sineTone(700, 0.12, 0, 0.04); sineTone(500, 0.18, 0.16, 0.04); }
  }
  function keyBeep(k) {
    if (store.settings["Phone Setup/Select Keypad tones"] === "No Tones") return;
    if (DTMF[k]) { dtmfTone(DTMF[k][0], DTMF[k][1], 0.09, 0.045); return; }
    if (k === "ROCK_U" || k === "ROCK_D" || k === "ROCK_L" || k === "ROCK_R" || k === "UP") { sineTone(1500, 0.025, 0, 0.03); return; }
    if (k === "C") { sineTone(650, 0.05, 0, 0.035); return; }
    if (k === "OK" || k === "M" || k === "ROCK_C" || k === "MSG" || k === "SIDE") { sineTone(1000, 0.04, 0, 0.035); return; }
    if (k === "POWER") { sineTone(800, 0.08, 0, 0.04); return; }
  }
  // ---------- 输入日志：记录每次按键的按下/松开时长，用于校准短按与长按阈值 ----------
  window.__inputLog = window.__inputLog || [];
  function _logKey(key, dur, via) {
    var L = window.__inputLog;
    L.push({ t: Date.now(), key: key, dur: Math.round(dur), via: via });
    if (L.length > 400) L.shift();
    try { localStorage.setItem("p7689_input_log", JSON.stringify(L)); } catch (e) {}
  }
  var _pdKey = "", _pdAt = 0;
  document.addEventListener("pointerdown", function (ev) {
    var el = ev.target;
    while (el && el !== document && !(el.getAttribute && el.getAttribute("data-key"))) el = el.parentNode;
    if (el && el.getAttribute) { keyBeep(el.getAttribute("data-key")); _pdKey = el.getAttribute("data-key"); _pdAt = performance.now(); }
  }, true);
  document.addEventListener("pointerup", function () {
    if (_pdKey) { _logKey(_pdKey, performance.now() - _pdAt, "tap"); _pdKey = ""; }
  }, true);
  var _kdKey = "", _kdAt = 0;
  window.addEventListener("keydown", function (ev) { if (!ev.repeat) { _kdKey = ev.key; _kdAt = performance.now(); } });
  window.addEventListener("keyup", function (ev) { if (_kdKey && ev.key === _kdKey) { _logKey(_kdKey, performance.now() - _kdAt, "kbd"); _kdKey = ""; } });

  var TONE_PATTERNS = [
    [[880, .12], [0, .05], [1175, .2]],
    [[660, .1], [880, .1], [1320, .2]],
    [[784, .1], [988, .1], [1175, .1], [1568, .2]],
    [[523, .12], [659, .12], [784, .12], [1047, .24]],
    [[1319, .08], [0, .04], [1319, .08], [0, .04], [1568, .18]],
    [[440, .15], [554, .15], [659, .25]],
    [[988, .1], [880, .1], [784, .1], [659, .2]],
    [[1175, .08], [1319, .08], [1568, .08], [2093, .22]]
  ];
  function playToneName(name) {
    if (/music|音乐/i.test(name)) { playSeq([[523, .12], [659, .12], [784, .12], [1047, .24], [784, .12], [1047, .3]]); return; }
    var idx = 0, m = /Tone\s*(\d+)|铃声\s*(\d+)/i.exec(name);
    if (m) idx = parseInt(m[1] || m[2], 10) % TONE_PATTERNS.length;
    playSeq(TONE_PATTERNS[idx]);
  }

  // ---------- detail mode (12px lines) ----------
  var detailCtx = null;
  function openDetail(opts) {
    detailCtx = { title: opts.title || "", lines: opts.lines || [], draw: opts.draw || null,
      hints: opts.hints || ["返回", ""], onKey: opts.onKey || null, back: opts.back || "menu" };
    st.mode = "detail";
  }
  function renderDetail() {
    var d = detailCtx; if (!d) { st.mode = "menu"; return; }
    A.drawTitle(d.title, "");
    var hasHints = !!(d.hints[0] || d.hints[1]);
    if (d.draw) d.draw(sc);
    else {
      var y = 14, count = 0, maxLines = hasHints ? 3 : 4;
      for (var i = 0; i < d.lines.length && count < maxLines; i++) {
        var ls = A.wrapText(String(d.lines[i]), 92);
        for (var j = 0; j < ls.length && count < maxLines; j++) { sc.text(ls[j], 2, y); y += 12; count++; }
      }
    }
    if (hasHints) A.drawHints(d.hints[0], d.hints[1]);
  }
  function detailKey(k) {
    var d = detailCtx;
    if (!d) { st.mode = "menu"; return; }
    if (d.onKey && d.onKey(k) === true) return;
    if (k === "C" || k === "UP" || k === "OK" || k === "M" || k === "ROCK_C") st.mode = d.back || "menu";
  }
  MODES.detail = { render: renderDetail, key: detailKey };

  function openConfirm(title, text, onYes) {
    openDetail({ title: title, lines: [text], hints: ["取消", "确定"], onKey: function (k) {
      if (k === "OK" || k === "M") { if (onYes) onYes(); st.mode = "menu"; return true; }
      if (k === "C") { st.mode = "menu"; return true; }
      return false;
    } });
  }

  // ---------- list mode ----------
  var listCtx = null;
  function openList(opts) {
    listCtx = { title: opts.title || "", items: opts.items || [], index: opts.index || 0, top: 0,
      onSelect: opts.onSelect || null, back: opts.back || "menu", empty: opts.empty || "空", onKey: opts.onKey || null };
    st.mode = "list";
  }
  function renderList() {
    var L = listCtx; if (!L) { st.mode = "menu"; return; }
    if (!L.items.length) { A.drawTitle(L.title, ""); sc.center(L.empty, 26); A.drawHints("返回", ""); return; }
    if (L.index >= L.items.length) L.index = L.items.length - 1;
    if (L.index < L.top) L.top = L.index;
    if (L.index > L.top + 3) L.top = L.index - 3;
    if (L.top > L.items.length - 4) L.top = Math.max(0, L.items.length - 4);
    A.drawTitle(L.title, (L.index + 1) + "/" + L.items.length);
    for (var r = 0; r < 4; r++) {
      var i = L.top + r; if (i >= L.items.length) break;
      var it = L.items[i], y = 14 + r * 12, sel = i === L.index;
      var lab = typeof it === "string" ? it : (it.label || "");
      lab = A.clipPx(lab, 84);
      if (sel) { sc.fill(0, y - 1, W, 13); sc.text(lab, 2, y, true); }
      else sc.text(lab, 2, y);
    }
  }
  function listKey(k) {
    var L = listCtx; if (!L) { st.mode = "menu"; return; }
    if (L.onKey && L.onKey(k) === true) return;
    if (k === "ROCK_U" || k === "ROCK_L") { if (L.index > 0) L.index--; return; }
    if (k === "ROCK_D" || k === "ROCK_R") { if (L.index < L.items.length - 1) L.index++; return; }
    if (k === "OK" || k === "M" || k === "ROCK_C") {
      if (!L.items.length) { st.mode = L.back; return; }
      if (L.onSelect) L.onSelect(L.items[L.index], L.index); else st.mode = L.back;
      return;
    }
    if (k === "C" || k === "UP") { st.mode = L.back; return; }
  }
  MODES.list = { render: renderList, key: listKey };

  // ---------- input mode ----------
  var inputCtx = null;
  var MULTI = { "1": ".,?!'1", "2": "abc2", "3": "def3", "4": "ghi4", "5": "jkl5", "6": "mno6", "7": "pqrs7", "8": "tuv8", "9": "wxyz9", "0": " 0" };
  function openInput(opts) {
    inputCtx = { title: opts.title || "", max: opts.max || 20, type: opts.type || "text",
      text: opts.initial || "", onDone: opts.onDone || null,
      leftHint: opts.leftHint || "确定", back: opts.back || "menu",
      imode: opts.type === "num" ? "123" : "拼音", lastKey: "", lastSet: "", tap: 0, tapAt: 0, py: "", cands: [], ci: 0 };
    st.mode = "input";
  }
  function updateCands(I) {
    I.cands = (I.py && window.PINYIN_DICT && window.PINYIN_DICT[I.py]) ? window.PINYIN_DICT[I.py].split("") : [];
    I.ci = 0;
  }
  var MTW = 1600; // 多击超时（毫秒）：同一键在此时间内连按=循环字母
  var PICK_GAP = 3200; // 候选选择停顿阈值（毫秒）：需离上次按键超过这个时间，按 2-8 才当成选候选，否则继续拼拼音
  var PY_KEYS = null;
  function hasPinyinPrefix(s) {
    if (!s || !window.PINYIN_DICT) return false;
    if (!PY_KEYS) PY_KEYS = Object.keys(window.PINYIN_DICT);
    for (var i = 0; i < PY_KEYS.length; i++) if (PY_KEYS[i].indexOf(s) === 0) return true;
    return false;
  }
  function renderInput() {
    var I = inputCtx; if (!I) return;
    A.drawTitle(I.title, I.imode);
    if (I.imode === "拼音" && (I.py || I.cands.length)) {
      var tl = A.wrapText(I.text + "_", 92);
      sc.text(tl[tl.length - 1], 2, 14);
      sc.text(I.py + "_", 2, 26);
      var total = I.cands.length;
      if (!total) { sc.center("无此拼音", 40); return; }
      if (total) {
        var pg = (I.ci + 1) + "/" + total;
        sc.textSmall(pg, 96 - sc.textW(pg) - 2, 29);
        var start = Math.floor(I.ci / 8) * 8;
        for (var n = start; n < start + 8 && n < total; n++) {
          var cell = n - start, r = Math.floor(cell / 4), c = cell % 4;
          var x = 2 + c * 23, y = 38 + r * 12;
          var lab = (cell + 1) + I.cands[n];
          if (n === I.ci) { sc.fill(x - 1, y - 1, 21, 13); sc.text(lab, x, y, true); }
          else sc.text(lab, x, y);
        }
      }
      return;
    }
    var text = I.text + "_";
    var lines = A.wrapText(text, 92);
    var show = lines.slice(-3);
    var y = 14;
    for (var j = 0; j < show.length; j++) { sc.text(show[j], 2, y); y += 12; }
    A.drawHints("删除", I.leftHint);
  }
  function inputKey(k) {
    var I = inputCtx; if (!I) { st.mode = "menu"; return; }
    if (k === "#") {
      if (I.type !== "num") {
        var order = ["拼音", "abc", "ABC", "123"];
        I.imode = order[(order.indexOf(I.imode) + 1) % order.length];
        I.py = ""; I.cands = []; I.ci = 0; I.lastKey = ""; I.lastSet = ""; I.tap = 0;
      }
      return;
    }
    if (I.imode === "拼音") {
      if (k === "C") {
        if (I.py.length) { I.py = I.py.slice(0, -1); I.lastKey = ""; updateCands(I); }
        else if (I.text.length) I.text = I.text.slice(0, -1);
        else st.mode = I.back;
        return;
      }
      if (k === "OK" || k === "M" || k === "ROCK_C") {
        if (I.py) {
          if (I.cands.length) { I.text = (I.text + I.cands[I.ci]).slice(0, I.max); I.py = ""; I.cands = []; I.ci = 0; I.lastKey = ""; }
          return;
        }
        var fn = I.onDone, txt = I.text; inputCtx = null;
        if (fn) fn(txt); else st.mode = "menu";
        return;
      }
      if (k === "ROCK_L" || k === "ROCK_R") {
        if (I.cands.length) I.ci = (I.ci + (k === "ROCK_R" ? 1 : I.cands.length - 1)) % I.cands.length;
        return;
      }
      if (k === "0") { if (!I.py && I.text.length < I.max) I.text += " "; return; }
      if (!/^[0-9]$/.test(k)) return;
      var pchars = (MULTI[k] || "").replace(/[0-9]/g, "");
      // 候选显示时：数字 1-8 选当前页候选。判定规则：按 1 立即选；按 2-8 需要离上次按键超过 0.9 秒（等待时视为选候选，连续快按仍继续拼拼音）
      if (I.cands.length && /^[1-8]$/.test(k)) {
        var paused = (Date.now() - I.tapAt) > PICK_GAP;
        if (k === "1" || paused) {
          var pstart = Math.floor(I.ci / 8) * 8;
          var pick = pstart + parseInt(k, 10) - 1;
          if (pick < I.cands.length) {
            I.text = (I.text + I.cands[pick]).slice(0, I.max);
            I.py = ""; I.cands = []; I.ci = 0; I.lastKey = ""; I.lastSet = ""; I.tapAt = 0;
          }
          return;
        }
      }
      if (!pchars) return;
      if (I.py.length >= 12) return;
      var t = Date.now();
      if (I.lastKey === k && I.lastSet === pchars && t - I.tapAt < MTW) {
        I.tap = (I.tap + 1) % pchars.length;
        I.py = I.py.slice(0, -1) + pchars.charAt(I.tap);
      } else {
        I.tap = 0; I.py += pchars.charAt(0);
      }
      I.lastKey = k; I.lastSet = pchars; I.tapAt = t;
      updateCands(I);
      return;
    }
    // abc / ABC / 123 / numeric
    if (k === "C") { if (I.text.length) I.text = I.text.slice(0, -1); else st.mode = I.back; return; }
    if (k === "OK" || k === "M" || k === "ROCK_C") {
      var fn2 = I.onDone, txt2 = I.text; inputCtx = null;
      if (fn2) fn2(txt2); else st.mode = "menu";
      return;
    }
    if (!/^[0-9*#]$/.test(k)) return;
    if (I.type === "num") { if (I.text.length < I.max) I.text += k; return; }
    var t2 = Date.now(), chars = k;
    if (I.imode !== "123") { chars = MULTI[k] || k; if (I.imode === "ABC") chars = chars.toUpperCase(); }
    if (chars.length === 1) { if (I.text.length < I.max) I.text += chars; I.lastKey = ""; return; }
    if (I.lastKey === k && I.lastSet === chars && t2 - I.tapAt < MTW) {
      I.tap = (I.tap + 1) % chars.length;
      I.text = I.text.slice(0, -1) + chars.charAt(I.tap);
    } else {
      if (I.text.length >= I.max) return;
      I.tap = 0; I.text += chars.charAt(0);
    }
    I.lastKey = k; I.lastSet = chars; I.tapAt = t2;
  }
  MODES.input = { render: renderInput, key: inputKey };

  // ---------- adjust mode ----------
  var adjustCtx = null;
  function openAdjust(opts) {
    adjustCtx = { title: opts.title || "", min: opts.min == null ? 1 : opts.min, max: opts.max || 5, value: opts.value,
      onChange: opts.onChange || null, onSave: opts.onSave || null };
    st.mode = "adjust";
  }
  function renderAdjust() {
    var V = adjustCtx; if (!V) return;
    A.drawTitle(V.title, "");
    var n = V.max - V.min + 1, idx = V.value - V.min;
    for (var i = 0; i < n; i++) {
      var x = 8 + i * 16;
      if (i <= idx) sc.fill(x, 16, 12, 12); else sc.frame(x, 16, 12, 12);
    }
    sc.center("等级 " + V.value, 34);
    A.drawHints("确定", "取消");
  }
  function adjustKey(k) {
    var V = adjustCtx; if (!V) { st.mode = "menu"; return; }
    if (k === "ROCK_L" || k === "ROCK_U") { if (V.value > V.min) { V.value--; if (V.onChange) V.onChange(V.value); } return; }
    if (k === "ROCK_R" || k === "ROCK_D") { if (V.value < V.max) { V.value++; if (V.onChange) V.onChange(V.value); } return; }
    if (k === "OK" || k === "M" || k === "ROCK_C") { if (V.onSave) V.onSave(V.value); st.mode = "menu"; return; }
    if (k === "C") { st.mode = "menu"; return; }
  }
  MODES.adjust = { render: renderAdjust, key: adjustKey };

  // ---------- helpers ----------
  function chooseDialog(title, options, key, after) {
    openList({ title: title, items: options.map(function (o) { return { label: o }; }), back: "menu",
      onSelect: function (it) {
        store.settings[key] = it.label; A.saveStore();
        if (after) after(it.label);
        st.mode = "menu"; A.showToast(it.label, 800);
      } });
  }
  function fmtDate(d) {
    var wd = ["日", "一", "二", "三", "四", "五", "六"];
    return (d.getMonth() + 1) + "月" + d.getDate() + "日 周" + wd[d.getDay()];
  }
  function fmtHMS(sec) {
    sec = Math.max(0, Math.floor(sec));
    return A.pad2(Math.floor(sec / 3600)) + ":" + A.pad2(Math.floor(sec / 60) % 60) + ":" + A.pad2(sec % 60);
  }
  function playScreen(title, seq) {
    openDetail({ title: title, hints: ["", "停止"], draw: function (s2) {
      s2.center("正在播放", 14);
      s2.frame(8, 32, 80, 6); s2.fill(9, 33, 58, 4);
      s2.center("==========", 42);
    }, onKey: function (k) { if (k === "C" || k === "OK" || k === "M") { st.mode = "menu"; return true; } return false; } });
    if (seq) playSeq(seq); else playSeq(TONE_PATTERNS[3]);
  }
  function recordScreen(title, back) {
    var t0 = Date.now();
    openDetail({ title: title || "录音", back: back || "menu", hints: ["停止", ""], draw: function (s2) {
      s2.center("正在录音", 12);
      var sec = Math.floor((Date.now() - t0) / 1000);
      s2.center("00:" + A.pad2(sec), 28);
      s2.fill(28, 44, 40, 4);
    }, onKey: function (k) { if (k === "OK" || k === "M" || k === "C") { st.mode = back || "menu"; A.showToast("已保存", 800); return true; } return false; } });
  }
  function sendSms(num, text) {
    store.sent = store.sent || [];
    store.sent.push({ to: String(num), text: text, time: Date.now() }); A.saveStore();
    // 投递给同浏览器里开着其他机号的实例：BroadcastChannel + localStorage 双通道（接收端按 id 去重）
    var msg = { type: "sms", id: String(Date.now()) + "-" + Math.random().toString(36).slice(2, 7), from: st.myNo || "1", to: String(num), text: text, time: Date.now() };
    if (window.__smsBus) { try { window.__smsBus.postMessage(msg); } catch (e) {} }
    try { localStorage.setItem("p7689_sms_last", JSON.stringify(msg)); } catch (e) {}
    try { fetch("/api/sms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(msg) }).catch(function () {}); } catch (e) {}
    A.showToast("信息已发送", 1100);
  }
  // 信封键 / 信息编辑 → 编辑信息：直接进撰写页，写完 → 发送信息 → 输入号码 → 发送
  function openMsgMenu() {
    if (store.unread) { openMsgList("inbox"); return; }   // 有新信息提示时，信封键直接进已收信息
    openList({ title: "信息", back: "idle", items: [{ label: "编辑新信息" }, { label: "已收信息" }, { label: "已发送信息" }], onSelect: function (it) {
      if (it.label === "编辑新信息") composeNew("idle");
      else if (it.label === "已收信息") openMsgList("inbox");
      else openMsgList("sent");
    } });
  }
  function composeNew(back) {
    back = back || "idle";
    openInput({ title: "编辑信息", max: 60, type: "text", leftHint: "发送", back: back, onDone: function (text) {
      if (!text) { st.mode = back; return; }
      openList({ title: "编辑信息", back: back, items: [{ label: "发送信息" }, { label: "存储信息" }], onSelect: function (it) {
        if (it.label === "发送信息") {
          openInput({ title: "输入号码", max: 20, type: "num", back: back, onDone: function (num) {
            if (!num) { st.mode = "idle"; return; }
            st.mode = "idle"; sendSms(num, text);
          } });
        } else {
          store.outbox.push({ to: "", text: text, time: Date.now() }); A.saveStore();
          st.mode = back; A.showToast("已存储", 900);
        }
      } });
    } });
  }
  function openMsgList(kind) {
    var arr = kind === "outbox" ? store.outbox : (kind === "sent" ? (store.sent = store.sent || []) : store.inbox);
    var ttl = kind === "outbox" ? "待发信息" : (kind === "sent" ? "已发送信息" : "已收信息");
    if (kind === "inbox" && store.unread) { store.unread = 0; A.saveStore(); }
    if (!arr.length) { openDetail({ title: ttl, lines: ["没有信息"], hints: ["返回", ""] }); return; }
    openList({ title: ttl, items: arr.map(function (m, i) {
      var who = kind !== "inbox" ? (m.to || "未填号码") : (m.from || "未知");
      return { label: who + " " + String(m.text || "").replace(/\s+/g, " ").slice(0, 6), idx: i };
    }), onSelect: function (it) {
      var idx = it.idx;
      var m = arr[idx];
      openDetail({ title: ttl,
        lines: [(kind !== "inbox" ? "发给 " : "来自 ") + (kind !== "inbox" ? (m.to || "-") : (m.from || "-")), m.text || ""],
        hints: ["返回", "选项"], back: "menu",
        onKey: function (k) {
          if (k === "OK" || k === "M") {
            var ops = kind === "inbox" ? [{ label: "回复" }, { label: "删除" }] : [{ label: "删除" }];
            openList({ title: "信息操作", back: "menu", items: ops, onSelect: function (op) {
              if (op.label === "回复") { composeSms(m.from || ""); return; }
              if (op.label === "删除") { arr.splice(idx, 1); A.saveStore(); A.showToast("已删除", 700); }
              st.mode = "menu";
            } });
            return true;
          }
          return false;
        } });
    } });
  }
  function composeSms(number) {
    openInput({ title: "写信息", max: 60, type: "text",
      onDone: function (text) {
        if (!text) { st.mode = "idle"; return; }
        st.mode = "idle";
        sendSms(number, text);
      } });
  }
  function addEntry(mem, prefill) {
    openInput({ title: "姓名", max: 12, type: "text", onDone: function (name) {
      st.mode = "menu";
      if (!name) return;
      openInput({ title: "号码", max: 20, type: "num", initial: prefill || "", onDone: function (num) {
        st.mode = "menu";
        if (!num) return;
        store.phonebook.push({ name: name, number: num, mem: mem || "SIM" }); A.saveStore();
        A.showToast("已存储", 900);
      } });
    } });
  }
  function findByName() {
    openInput({ title: "查找姓名", max: 12, type: "text", onDone: function (q) {
      st.mode = "menu";
      if (!q) return;
      var ql = q.toLowerCase();
      var hits = store.phonebook.filter(function (e) { return e.name.toLowerCase().indexOf(ql) >= 0; });
      if (!hits.length) { openDetail({ title: "查找条目", lines: ["没有匹配项"] }); return; }
      openList({ title: "查找结果", items: hits.map(function (h) { return { label: h.name + " " + h.number, num: h.number, entry: h }; }), onSelect: function (it) {
        openDetail({ title: it.entry.name, lines: [it.entry.number], hints: ["返回", "呼叫"], onKey: function (k) {
          if (k === "OK" || k === "M") { A.startCall(it.entry.number); return true; } return false;
        } });
      } });
    } });
  }

  // ---------- prompt nodes ----------
  var currentEntry = null;
  function pushPromptFrame(node, parentF) {
    var stk = A.getMenuStack();
    stk.push({ node: node, index: 0, top: 0, ids: parentF.ids.concat(A.en(node)) });
    st.mode = "menu";
  }
  function openPromptNode(node, parentF) {
    var d = A.en(node).toLowerCase();
    if (d === "received messages") { openMsgList("inbox"); return true; }
    if (d === "outgoing messages") { openMsgList("outbox"); return true; }
    if (d === "sent messages") { openMsgList("sent"); return true; }
    if (d === "edit message" && parentF && parentF.ids && parentF.ids[parentF.ids.length - 1] === "Message Editor") {
      composeNew("menu"); return true;
    }
    if (d === "enter name") {
      openInput({ title: "输入姓名", max: 12, type: "text", onDone: function (q) {
        if (!q) { st.mode = "menu"; return; }
        var ql = q.toLowerCase();
        var hits = store.phonebook.filter(function (e) { return e.name.toLowerCase().indexOf(ql) >= 0; });
        if (!hits.length) { st.mode = "menu"; A.showToast("没有匹配项", 900); return; }
        if (hits.length === 1) { currentEntry = hits[0]; pushPromptFrame(node, parentF); return; }
        openList({ title: "查找结果", items: hits.map(function (h) { return { label: h.name + " " + h.number, entry: h }; }), onSelect: function (it) { currentEntry = it.entry; pushPromptFrame(node, parentF); } });
      } });
      return true;
    }
    if (d === "enter location") {
      openInput({ title: "输入位置", max: 3, type: "num", onDone: function (t) {
        st.mode = "menu";
        var idx = parseInt(t, 10) - 1, e = store.phonebook[idx];
        if (!e) { A.showToast("没有条目", 900); return; }
        currentEntry = e; pushPromptFrame(node, parentF);
      } });
      return true;
    }
    if (d === "enter pin2") {
      openInput({ title: "输入PIN2码", max: 4, type: "num", onDone: function (t) { st.mode = "menu"; if (t) pushPromptFrame(node, parentF); } });
      return true;
    }
    return false;
  }

  // ---------- choice detection ----------
  var choiceLists = /^(Ring or Vibrate|Set Ringer Tone|Set Ringer Tone 2|Set Message Alert Tone|Language Selection|Select Keypad tones|Bar outgoing calls|Bar Incoming Calls|Select band|Registration Preferences|Frequency of Search|Set in call Display|Set Charge Type|Prevent access|One-Touch Dial Setting|Restrict my Phone number)$/i;
  function isTogglePair(items) {
    if (items.length !== 2) return false;
    var a = A.en(items[0]).toLowerCase(), b = A.en(items[1]).toLowerCase();
    return (a === "on" && b === "off") || (a === "off" && b === "on");
  }
  function isChoice(f, item) {
    var items = f.node.children || [];
    if (isTogglePair(items)) return true;
    return choiceLists.test(A.en(f.node));
  }

  // ---------- leaf dispatcher ----------
  function run(f, leaf, ctx) {
    var en = A.en(leaf);
    var l = en.toLowerCase();
    var z = A.disp(leaf);
    var parent = (f.ids && f.ids.length) ? f.ids[f.ids.length - 1] : "";
    var pl = parent.toLowerCase();
    var cat = (f.ids && f.ids.length) ? f.ids[0] : "";

    if (ctx.choice) {
      if (/tone/i.test(pl)) playToneName(en);
      if (pl === "ring or vibrate") beep(880, .08);
      return "pop";
    }

    // ---- info screens ----
    if (l === "show battery meter") {
      openDetail({ title: "电池电量", lines: [], draw: function (s2) {
        s2.center("电池电量", 8);
        s2.frame(20, 22, 54, 12); s2.fill(74, 25, 3, 6); s2.fill(22, 24, 44, 8);
        s2.center("85%", 38);
      } });
      return "stay";
    }
    if (l === "show time and date") {
      var d0 = A.now();
      openDetail({ title: "时间和日期", lines: [fmtDate(d0), A.pad2(d0.getHours()) + ":" + A.pad2(d0.getMinutes()) + ":" + A.pad2(d0.getSeconds())] });
      return "stay";
    }
    if (l === "set time and date") {
      var dn = A.now();
      var init = A.pad2(dn.getDate()) + A.pad2(dn.getMonth() + 1) + String(dn.getFullYear()).slice(-2) + A.pad2(dn.getHours()) + A.pad2(dn.getMinutes());
      openInput({ title: "设置时间日期", max: 10, type: "num", initial: init, onDone: function (t) {
        st.mode = "menu";
        if (t.length !== 10) { A.showToast("输入有误", 900); return; }
        var target = new Date(2000 + +t.slice(4, 6), +t.slice(2, 4) - 1, +t.slice(0, 2), +t.slice(6, 8), +t.slice(8, 10), 0);
        if (isNaN(target.getTime())) { A.showToast("输入有误", 900); return; }
        store.clockOffset = target.getTime() - Date.now(); A.saveStore(); A.showToast("时间已保存", 900);
      } });
      return "stay";
    }
    if (l === "set time format") { chooseDialog("时间格式", ["24 小时", "12 小时"], "Phone Setup/Time Format"); return "stay"; }
    if (l === "adjust contrast") {
      openAdjust({ title: "对比度", min: 0, max: 4, value: store.contrast, onChange: function (v) { A.setContrast(v); },
        onSave: function (v) { A.setContrast(v); A.showToast("已保存", 700); } });
      return "stay";
    }
    if (l === "adjust ring volume") {
      var rv = parseInt(store.settings["Phone Setup/Ring volume"] || "3", 10); if (isNaN(rv)) rv = 3;
      openAdjust({ title: "铃声音量", min: 1, max: 5, value: rv,
        onSave: function (v) { store.settings["Phone Setup/Ring volume"] = String(v); A.saveStore(); playSeq([[880, .15]]); } });
      return "stay";
    }
    if (l === "change tempo") { openAdjust({ title: "速度", min: 1, max: 5, value: 3, onSave: function () { A.showToast("已保存", 800); } }); return "stay"; }
    if (l === "delay period") { chooseDialog("延迟时间", ["3 秒", "5 秒", "10 秒"], "Phone Setup/Silent Answer/Delay Period"); return "stay"; }
    if (l === "select phone line") { chooseDialog("选择电话线", ["线路 1", "线路 2"], "Phone Setup/Select phone line"); return "stay"; }
    if (l === "change unlock mode") { chooseDialog("解锁方式", ["仅密码", "密码或任意键"], "Phone Setup/Phone Lock/Unlock mode"); return "stay"; }
    if (l === "set alarm ringer tone") {
      chooseDialog("闹钟铃声", window.MENU_META.tones.map(function (t) { return t.zh; }), "Phone Setup/Set Alarm Ringer Tone", function (name) { playToneName(name); });
      return "stay";
    }
    if (/^(change sim pin2? code|change sim pin code|new security code|change bar password|enter pin2)$/.test(l)) {
      openInput({ title: z, max: 8, type: "num", onDone: function (t) { st.mode = "menu"; A.showToast(t ? "已更新" : "已取消", 800); } });
      return "stay";
    }
    if (l === "lock now") { st.locked = true; st.mode = "lock"; return "stay"; }
    if (l === "activate ir port") { openDetail({ title: "红外端口", lines: ["已开启", "等待数据..."] }); return "stay"; }
    if (l === "status review") {
      openDetail({ title: "手机状态", lines: ["型号 P7689", "软件版本 1.0.1", "SIM卡 就绪", "电量 85%", "网络 " + (st.network || "中国联嗵")] });
      return "stay";
    }
    if (l === "master reset") {
      openConfirm("恢复设置", "重置全部设置？", function () { store.settings = {}; A.saveStore(); A.resyncMenu(); });
      return "stay";
    }
    if (l === "master clear") {
      openConfirm("恢复出厂", "清除全部数据？", function () {
        store.settings = {}; store.phonebook = []; store.inbox = []; store.outbox = []; store.dialed = []; store.events = []; store.bestScores = {}; store.contrast = 2; store.clockOffset = 0; store.seeded = true;
        A.saveStore(); A.setContrast(2); A.resyncMenu(); A.showToast("已清除", 900);
      });
      return "stay";
    }

    // ---- call meters ----
    if (pl === "show call charges") {
      var v = l === "show last call" ? "0.00" : (l === "credit remaining" ? "10.00" : "0.00");
      openDetail({ title: z, lines: [v] }); return "stay";
    }
    if (pl === "show call timers") {
      if (l === "reset all timers") { store.lastCallSec = 0; store.totalCallSec = 0; A.saveStore(); A.showToast("计时已重置", 800); return "stay"; }
      var sec = l === "show last call" ? (store.lastCallSec || 0) : (store.totalCallSec || 0);
      openDetail({ title: z, lines: [fmtHMS(sec)] }); return "stay";
    }
    if (l === "lifetime timer") { openDetail({ title: "累计计时器", lines: ["00000:00:00"] }); return "stay"; }
    if (l === "reset call charges") { A.showToast("话费已重置", 800); return "stay"; }

    // ---- phone book ----
    if (/^add to (phone|sim)/.test(l)) { addEntry(/sim/.test(l) ? "SIM" : "Phone", store.dialed.length ? store.dialed[store.dialed.length - 1] : ""); return "stay"; }
    if (l === "add voice tag") { addEntry("Phone", ""); return "stay"; }
    if (/^(find entry by name|enter name)$/.test(l)) { findByName(); return "stay"; }
    if (/^(find entry by location|enter location)$/.test(l)) {
      openInput({ title: "位置", max: 3, type: "num", onDone: function (t) {
        st.mode = "menu";
        var idx = parseInt(t, 10) - 1, e = store.phonebook[idx];
        if (e) openDetail({ title: "位置 " + (idx + 1), lines: [e.name, e.number] });
        else openDetail({ title: "位置", lines: ["没有条目"] });
      } }); return "stay";
    }
    if (l === "my phone number(s)") { openDetail({ title: "本机号码", lines: ["未存储号码"] }); return "stay"; }
    if (l === "voice dialing") { openDetail({ title: "语音拨号", lines: ["没有语音标签"] }); return "stay"; }
    if (l === "personal numbers") { openDetail({ title: "个人号码", lines: ["没有个人号码"] }); return "stay"; }
    if (l === "view fixed dial list") { openDetail({ title: "固定拨号表", lines: ["列表为空"] }); return "stay"; }
    if (l === "show services") { openDetail({ title: "服务", lines: ["没有可用服务"] }); return "stay"; }
    if (l === "check phone capacity") { openDetail({ title: "手机容量", lines: [store.phonebook.filter(function (x) { return x.mem !== "SIM"; }).length + " / 100"] }); return "stay"; }
    if (l === "check sim capacity") { openDetail({ title: "SIM卡容量", lines: [store.phonebook.filter(function (x) { return x.mem === "SIM"; }).length + " / 200"] }); return "stay"; }
    if (l === "erase all numbers") { store.dialed = []; A.saveStore(); A.showToast("已删除", 800); return "stay"; }
    if (l === "call number") {
      if (currentEntry) { A.startCall(currentEntry.number); return "stay"; }
      if (store.dialed.length) A.startCall(store.dialed[store.dialed.length - 1]);
      else A.showToast("没有通话", 800);
      return "stay";
    }
    if (l === "modify name or number") {
      if (!currentEntry) { A.showToast("没有条目", 800); return "stay"; }
      var ent = currentEntry;
      openInput({ title: "修改姓名", max: 12, type: "text", initial: ent.name, onDone: function (nm) {
        st.mode = "menu"; if (!nm) return;
        openInput({ title: "修改号码", max: 20, type: "num", initial: ent.number, onDone: function (nb) {
          st.mode = "menu"; if (!nb) return;
          ent.name = nm; ent.number = nb; A.saveStore(); A.showToast("已更新", 800);
        } });
      } });
      return "stay";
    }
    if (l === "erase name or number") {
      if (currentEntry) {
        var idx2 = store.phonebook.indexOf(currentEntry);
        if (idx2 >= 0) store.phonebook.splice(idx2, 1);
        currentEntry = null; A.saveStore(); A.showToast("已删除", 800);
      } else A.showToast("没有条目", 800);
      return "stay";
    }
    if (l === "switch view") { A.showToast("已切换视图", 700); return "stay"; }
    if (/voice tag$/.test(l) && /add|edit/.test(l)) { recordScreen("语音标签"); return "stay"; }
    if (/delete voice tag/.test(l)) { A.showToast("标签已删除", 700); return "stay"; }
    if (/phone ?book group/.test(l)) { openDetail({ title: "电话分组", lines: ["没有分组"] }); return "stay"; }
    if (l === "sim card to phone memory" || l === "phone to sim card memory") { A.showToast("已复制 " + store.phonebook.length + " 条", 900); return "stay"; }
    if (l === "on" || l === "off") { A.showToast(z, 600); return "stay"; }
    if (l === "edit entry" || l === "add entry" || l === "erase entry") { A.showToast("固定拨号 " + z, 800); return "stay"; }

    // ---- messages ----
    if (l === "sent messages") { openMsgList("sent"); return "stay"; }
    if (l === "call voicemail") {
      var vm = store.settings["Messages/Message Settings/Voicemail Number"];
      if (vm) A.startCall(vm); else openDetail({ title: "语音信箱", lines: ["未设置语音信箱号码"] });
      return "stay";
    }
    if (l === "play new" || l === "play all" || l === "play announcement" || l === "play voice notes") { playScreen(z, null); return "stay"; }
    if (l === "record announcement" || l === "record message") { recordScreen(z); return "stay"; }
    if (l === "go to next" || l === "go to next message") { A.showToast("下一条信息", 700); return "stay"; }
    if (l === "reply to message") { composeSms(store.inbox[0] ? store.inbox[0].from : "+8613800138000"); return "stay"; }
    if (l === "return call") { if (store.inbox[0]) A.startCall(store.inbox[0].from); else A.showToast("没有信息", 800); return "stay"; }
    if (l === "delete message") { if (store.inbox.length) { store.inbox.shift(); A.saveStore(); A.showToast("已删除", 700); } else A.showToast("没有信息", 700); return "stay"; }
    if (l === "delete all messages") { store.inbox = []; A.saveStore(); A.showToast("已全部删除", 800); return "stay"; }
    if (l === "retrieve number") { if (store.inbox[0]) openDetail({ title: "号码", lines: [store.inbox[0].from] }); else A.showToast("没有信息", 700); return "stay"; }
    if (l === "send message") { A.showToast("信息已发送", 800); return "stay"; }
    if (l === "store message") { A.showToast("已存储", 700); return "stay"; }
    if (l === "erase all voice notes") { A.showToast("已删除", 700); return "stay"; }
    if (l === "show time available") { openDetail({ title: "语音记事", lines: ["可用 01:59"] }); return "stay"; }
    if (l === "voicemail number" || l === "service centre") {
      var skey = "Messages/Message Settings/" + en;
      openInput({ title: z, max: 20, type: "num", initial: store.settings[skey] || "", onDone: function (t) { st.mode = "menu"; if (t) { store.settings[skey] = t; A.saveStore(); A.showToast("已保存", 700); } } });
      return "stay";
    }
    if (l === "expiry period") { chooseDialog("有效期", ["1 小时", "6 小时", "12 小时", "24 小时", "1 周"], "Messages/Message Settings/Expiry Period"); return "stay"; }
    if (l === "outgoing message type") { chooseDialog("信息类型", ["文本", "传真", "电子邮件"], "Messages/Message Settings/Outgoing message type"); return "stay"; }
    if (l === "channel index") { openInput({ title: "频道索引", max: 3, type: "num", onDone: function () { st.mode = "menu"; A.showToast("已保存", 700); } }); return "stay"; }
    if (l === "delete all channels") { A.showToast("频道已清除", 800); return "stay"; }
    if (l === "enter number") { openInput({ title: "输入号码", max: 20, type: "num", onDone: function (t) { st.mode = "menu"; if (t) composeSms(t); } }); return "stay"; }
    if (l === "stored to outgoing") { store.outbox.push({ to: "", text: "（空）", time: Date.now() }); A.saveStore(); A.showToast("已存储", 700); return "stay"; }
    if (l === "answering machine – on / off" || l === "answering machine - on / off") { chooseDialog("应答机", ["开", "关"], "Messages/Answering Machine/On-Off"); return "stay"; }
    if (l === "answer on x rings") { chooseDialog("响铃次数", ["3 声", "5 声", "8 声", "10 声"], "Messages/Answering Machine/Rings"); return "stay"; }
    if (l === "mode – audio/silent" || l === "mode - audio/silent") { chooseDialog("模式", ["音频", "静音"], "Messages/Answering Machine/Mode"); return "stay"; }

    // ---- games ----
    if (cat === "Games") {
      if (l === "new game") { window.Games.start(parent); return "stay"; }
      if (l === "saved game") { openDetail({ title: "保存的游戏", lines: ["没有保存的记录"] }); return "stay"; }
      if (l === "best score") { var bs = store.bestScores[parent]; openDetail({ title: "最高分", lines: [bs == null ? "暂无" : String(bs)] }); return "stay"; }
    }

    // ---- date book ----
    if (l === "view today") {
      var td = A.now(); var k1 = td.getFullYear() + "-" + (td.getMonth() + 1) + "-" + td.getDate();
      var evs = store.events.filter(function (e) { return e.date === k1; }).map(function (e) { return e.text; });
      openDetail({ title: "日程本", lines: [fmtDate(td)].concat(evs.length ? evs : ["没有日程"]) });
      return "stay";
    }
    if (l === "view another day") {
      openInput({ title: "日期 1-31", max: 2, type: "num", onDone: function (t) {
        st.mode = "menu"; var day = parseInt(t, 10); var td2 = A.now();
        var k2 = td2.getFullYear() + "-" + (td2.getMonth() + 1) + "-" + day;
        var evs2 = store.events.filter(function (e) { return e.date === k2; }).map(function (e) { return e.text; });
        openDetail({ title: day + " 日", lines: evs2.length ? evs2 : ["没有日程"] });
      } }); return "stay";
    }
    if (l === "add event") {
      openInput({ title: "添加日程", max: 40, type: "text", onDone: function (t) {
        st.mode = "menu"; if (!t) return;
        var td3 = A.now(); var k3 = td3.getFullYear() + "-" + (td3.getMonth() + 1) + "-" + td3.getDate();
        store.events.push({ date: k3, text: t }); A.saveStore(); A.showToast("已添加日程", 800);
      } }); return "stay";
    }
    if (l === "set reminder period") { chooseDialog("提醒时间", ["关闭", "1 分钟后", "5 分钟后", "15 分钟后"], "Date Book/Reminder Period"); return "stay"; }

    // ---- WAP ----
    if (l === "start browser") { openDetail({ title: "浏览器", lines: ["正在连接...", "无网络"] }); return "stay"; }
    if (l === "bookmarks") { openList({ title: "书签", items: [], empty: "没有书签" }); return "stay"; }
    if (l === "home page") { openInput({ title: "主页", max: 30, type: "text", initial: store.settings["WAP/Home Page"] || "", onDone: function (t) { st.mode = "menu"; store.settings["WAP/Home Page"] = t; A.saveStore(); A.showToast("已保存", 700); } }); return "stay"; }
    if (l === "bearer") { chooseDialog("承载方式", ["短信", "数据", "GPRS"], "WAP/Bearer"); return "stay"; }
    if (l === "speed") { chooseDialog("速度", ["9.6 kbps", "14.4 kbps", "自动"], "WAP/Speed"); return "stay"; }

    // ---- network ----
    if (l === "register now" || l === "find new networks" || l === "choose from available" || l === "choose from known" || l === "show list of networks") {
      openList({ title: "可用网络", items: [{ label: "中国联嗵" }, { label: "中国移㗢" }], index: 0, back: "menu",
        onSelect: function (it) {
          st.network = it.label; store.network = it.label; A.saveStore();
          A.showToast("已选 " + it.label, 900); st.mode = "idle";
        } });
      return "stay";
    }
    if (l === "add new network code") { openInput({ title: "网络代码", max: 8, type: "num", onDone: function () { st.mode = "menu"; A.showToast("已添加", 700); } }); return "stay";
    }
    if (l === "move to new location" || l === "delete selection" || l === "show list of networks" || l === "make preferred") {
      openDetail({ title: z, lines: ["没有网络"] }); return "stay";
    }
    if (l === "cancel all diverting" || l === "cancel all barring") {
      openDetail({ title: z, lines: ["请求已发送", "无网络"] }); return "stay";
    }

    // ---- fallback ----
    if (cat === "Call Related Features" || cat === "Network Selection") { openDetail({ title: z, lines: ["无网络"] }); return "stay"; }
    openDetail({ title: z, lines: ["完成"] });
    return "stay";
  }

  window.Actions = { keyBeep: keyBeep, callTone: callTone, stopCallTone: stopCallTone, msgAlert: msgAlert, openMsgList: openMsgList, openMsgMenu: openMsgMenu, isChoice: isChoice, run: run, openDetail: openDetail, openList: openList, openInput: openInput,
    openConfirm: openConfirm, openAdjust: openAdjust, composeSms: composeSms, chooseDialog: chooseDialog,
    openPromptNode: openPromptNode, recordScreen: recordScreen, composeNew: composeNew,
    getCurrentEntry: function () { return currentEntry; }, getInput: function () { return inputCtx; }, setCurrentEntry: function (e) { currentEntry = e; } };

  A.hooks.voicenote = function () { recordScreen("语音记事", "idle"); };
})();
