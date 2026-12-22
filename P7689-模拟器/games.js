// games.js - 打砖块 / 汉诺塔 / 百家乐
(function () {
  "use strict";
  var A = window.App, sc = A.sc, st = A.st, store = A.store, W = 96, H = 64;
  var current = null, timer = null;

  function best(name, score) {
    var b = store.bestScores[name] || 0;
    if (score > b) { store.bestScores[name] = score; A.saveStore(); }
  }
  function exit() {
    if (timer) { clearInterval(timer); timer = null; }
    current = null; st.mode = "menu"; A.render();
  }

  // ---------- 打砖块 ----------
  function makeBricks() {
    var g = { name: "Bricks", score: 0, lives: 3, paddle: 38, ball: null, bricks: [], msg: null };
    function resetBall() { g.ball = { x: 47, y: 46, dx: (Math.random() < 0.5 ? -1.4 : 1.4), dy: -1.4 }; }
    for (var r = 0; r < 4; r++) for (var c = 0; c < 8; c++) g.bricks.push({ x: 2 + c * 12, y: 14 + r * 5, w: 10, h: 3, on: true });
    resetBall();
    g.tick = function () {
      if (g.msg) return;
      var b = g.ball;
      b.x += b.dx; b.y += b.dy;
      if (b.x < 0) { b.x = 0; b.dx = -b.dx; }
      if (b.x > W - 2) { b.x = W - 2; b.dx = -b.dx; }
      if (b.y < 12) { b.y = 12; b.dy = -b.dy; }
      if (b.dy > 0 && b.y + 2 >= 57 && b.y + 2 <= 61 && b.x + 2 >= g.paddle && b.x <= g.paddle + 22) {
        b.y = 56; b.dy = -Math.abs(b.dy);
        var hit = (b.x + 1 - g.paddle) / 22;
        b.dx = (hit - 0.5) * 3.2;
        if (Math.abs(b.dx) < 0.6) b.dx = (b.dx < 0 ? -1 : 1) * 0.6;
      }
      for (var i = 0; i < g.bricks.length; i++) {
        var k = g.bricks[i];
        if (!k.on) continue;
        if (b.x + 2 > k.x && b.x < k.x + k.w && b.y + 2 > k.y && b.y < k.y + k.h) { k.on = false; b.dy = -b.dy; g.score += 10; break; }
      }
      if (b.y > H) {
        g.lives--;
        if (g.lives <= 0) { g.msg = "游戏结束"; best("Bricks", g.score); } else resetBall();
      }
      var left = 0; g.bricks.forEach(function (k) { if (k.on) left++; });
      if (!left) { g.msg = "过关!"; best("Bricks", g.score); }
    };
    g.render = function () {
      sc.text("分 " + g.score + " 命 " + g.lives, 2, 0);
      for (var i = 0; i < g.bricks.length; i++) { var k = g.bricks[i]; if (k.on) sc.fill(k.x, k.y, k.w, k.h); }
      sc.fill(g.paddle, 58, 22, 3);
      if (g.ball) sc.fill(Math.round(g.ball.x), Math.round(g.ball.y), 2, 2);
      if (g.msg) {
        sc.fill(8, 22, 80, 20, true);
        var t = g.msg; sc.text(t, Math.round((W - sc.textW(t)) / 2), 26, false);
        sc.textSmall("OK", 41, 48);
      }
    };
    g.key = function (k) {
      if (g.msg) { if (k === "OK" || k === "M" || k === "C") exit(); return; }
      if (k === "ROCK_L" || k === "ROCK_U") g.paddle = Math.max(0, g.paddle - 9);
      if (k === "ROCK_R" || k === "ROCK_D") g.paddle = Math.min(W - 22, g.paddle + 9);
      if (k === "C") exit();
    };
    return g;
  }

  // ---------- 汉诺塔 ----------
  function makeHanoi() {
    var g = { name: "Tower of Hanoi", pegs: [[4, 3, 2, 1], [], []], sel: 0, hold: 0, moves: 0, msg: null };
    g.tick = null;
    g.render = function () {
      sc.textSmall("M:" + g.moves, 2, 1);
      if (g.hold) sc.textSmall("HOLD", 62, 1);
      for (var p = 0; p < 3; p++) {
        var cx = 20 + p * 28;
        sc.fill(cx, 14, 1, 38);
        if (p === g.sel) sc.fill(cx - 3, 11, 7, 1);
        var stack = g.pegs[p];
        for (var i = 0; i < stack.length; i++) {
          var w = 8 + stack[i] * 4;
          sc.fill(cx - Math.floor(w / 2), 47 - i * 6, w, 4);
        }
      }
      sc.fill(0, 52, W, 1);
      if (g.hold) { var w2 = 8 + g.hold * 4; sc.fill(20 + g.sel * 28 - Math.floor(w2 / 2), 3, w2, 4); }
      if (g.msg) { sc.fill(10, 22, 76, 16, true); sc.text(g.msg, Math.round((W - sc.textW(g.msg)) / 2), 24, false); }
    };
    g.key = function (k) {
      if (g.msg) { if (k === "OK" || k === "M" || k === "C") exit(); return; }
      if (k === "C") { exit(); return; }
      if (k === "ROCK_L") { g.sel = (g.sel + 2) % 3; return; }
      if (k === "ROCK_R") { g.sel = (g.sel + 1) % 3; return; }
      if (k === "OK" || k === "M" || k === "ROCK_U" || k === "ROCK_D") {
        var peg = g.pegs[g.sel];
        if (!g.hold) { if (!peg.length) return; g.hold = peg.pop(); }
        else {
          var top = peg[peg.length - 1];
          if (top && top < g.hold) return;
          peg.push(g.hold); g.hold = 0; g.moves++;
          if (g.pegs[2].length === 4) { g.msg = "过关!"; best("Tower of Hanoi", Math.max(0, 100 - g.moves * 5)); }
        }
      }
    };
    return g;
  }

  // ---------- 百家乐 ----------
  function makeBaccarat() {
    var g = { name: "Baccarat", p: [], b: [], pt: -1, bt: -1, result: "" };
    function card() { return Math.floor(Math.random() * 10); }
    function deal() {
      g.p = [card(), card()]; g.b = [card(), card()];
      g.pt = (g.p[0] + g.p[1]) % 10; g.bt = (g.b[0] + g.b[1]) % 10;
      g.result = g.pt > g.bt ? "玩家胜" : (g.bt > g.pt ? "庄家胜" : "平局");
      if (g.pt > g.bt) best("Baccarat", (store.bestScores.Baccarat || 0) + 1);
    }
    g.tick = null;
    g.render = function () {
      A.drawTitle("百家乐", "");
      if (g.pt < 0) { sc.center("按OK发牌", 22); A.drawHints("", "退出"); return; }
      sc.text("玩家 " + g.pt, 4, 13);
      sc.text("庄家 " + g.bt, 4, 25);
      sc.center(g.result, 38);
      A.drawHints("再来", "退出");
    };
    g.key = function (k) { if (k === "C") { exit(); return; } if (k === "OK" || k === "M" || k === "ROCK_C") deal(); };
    return g;
  }

  function start(name) {
    if (name === "Bricks") current = makeBricks();
    else if (name === "Tower of Hanoi") current = makeHanoi();
    else current = makeBaccarat();
    st.mode = "game";
    if (timer) clearInterval(timer);
    timer = setInterval(function () { if (st.mode !== "game" || !current) return; if (current.tick) current.tick(); A.render(); }, 45);
    A.render();
  }

  A.MODES.game = { render: function () { if (current) current.render(); }, key: function (k) { if (current && current.key) current.key(k); } };
  window.Games = { start: start, exit: exit };
})();
