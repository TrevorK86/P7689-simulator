// lcd.js - 96x64 monochrome LCD renderer with 5x7 ASCII + 12x12 CJK dot-matrix font
(function () {
  "use strict";
  var W = 96, H = 64;
  var FONT = window.GLCD_FONT;

  var ART = {
    bell: ["..###..", ".#...#.", ".#...#.", "#.....#", "#######", "...#...", "..#...."],
    sms: ["#########", "#.......#", "#.#...#.#", "#..#.#..#", "#...#...#", "#########", "...#.....", "..#......"],
    home: ["...#...", "..#.#..", ".#...#.", "#######", ".#...#.", ".#.#.#.", ".#.#.#.", ".#####."],
    divert: [".....##", "....#..", "...#...", "###....", "#......", "#......", "###...."],
    vmail: ["..#####..", ".#.....#.", "#...#...#", "#..#.#..#", "#...#...#", ".#.....#.", "..#####.."],
    lock: ["..###..", ".#...#.", ".#...#.", "#######", "#..#..#", "#..#..#", "#######"],
    phone: ["..#....", ".##....", ".##....", ".##..#.", "..####.", "...#.#.", "..#..#.", ".#....#"],
    note: ["..####", "..#..#", "..#..#", "..#..#", "###.##", "###.##", "###.##"]
  };

  function hexToRgb(h) {
    if (h.charAt(0) === "#") h = h.slice(1);
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  function Screen(canvas) {
    this.canvas = canvas;
    canvas.width = W; canvas.height = H;
    this.ctx = canvas.getContext("2d");
    this.ctx.imageSmoothingEnabled = false;
    this.bg = "#0b5a99";
    this.ink = "#04243f";
    this.clear();
  }

  Screen.prototype.setColors = function (bg, ink) { this.bg = bg; this.ink = ink; };
  Screen.prototype.clear = function () { this.ctx.fillStyle = this.bg; this.ctx.fillRect(0, 0, W, H); };
  Screen.prototype.dot = function (x, y, bgColor) {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    this.ctx.fillStyle = bgColor ? this.bg : this.ink;
    this.ctx.fillRect(x | 0, y | 0, 1, 1);
  };
  Screen.prototype.fill = function (x, y, w, h, bgColor) {
    var x0 = Math.max(0, x), y0 = Math.max(0, y);
    var x1 = Math.min(W, x + w), y1 = Math.min(H, y + h);
    if (x1 <= x0 || y1 <= y0) return;
    this.ctx.fillStyle = bgColor ? this.bg : this.ink;
    this.ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  };
  Screen.prototype.frame = function (x, y, w, h) {
    this.fill(x, y, w, 1); this.fill(x, y + h - 1, w, 1);
    this.fill(x, y, 1, h); this.fill(x + w - 1, y, 1, h);
  };
  Screen.prototype.invert = function (x, y, w, h) {
    var x0 = Math.max(0, x), y0 = Math.max(0, y);
    var x1 = Math.min(W, x + w), y1 = Math.min(H, y + h);
    if (x1 <= x0 || y1 <= y0) return;
    var img = this.ctx.getImageData(x0, y0, x1 - x0, y1 - y0), d = img.data;
    var bg = hexToRgb(this.bg), ink = hexToRgb(this.ink);
    for (var i = 0; i < d.length; i += 4) {
      var isBg = (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2])) < 30;
      d[i] = isBg ? ink[0] : bg[0]; d[i + 1] = isBg ? ink[1] : bg[1]; d[i + 2] = isBg ? ink[2] : bg[2];
    }
    this.ctx.putImageData(img, x0, y0);
  };

  Screen.prototype.cjk = function (ch) {
    return window.CJK_FONT ? window.CJK_FONT[ch] : null;
  };
  Screen.prototype.charW = function (ch) { return this.cjk(ch) ? 12 : 6; };
  Screen.prototype.textW = function (s) {
    var w = 0;
    for (var i = 0; i < s.length; i++) w += this.charW(s.charAt(i));
    return Math.max(0, w - 1);
  };

  // mixed-width line text: CJK 12x12 at y, ASCII 5x7 centred vertically (y+2)
  Screen.prototype.text = function (s, x, y, bgColor) {
    var cx = x;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i), g = this.cjk(ch);
      if (g) {
        for (var r = 0; r < 12; r++) {
          var row = parseInt(g.slice(r * 3, r * 3 + 3), 16);
          for (var c = 0; c < 12; c++) if (row & (0x800 >> c)) this.dot(cx + c, y + r, bgColor);
        }
        cx += 12;
      } else {
        var cc = ch.charCodeAt(0);
        var code = cc > 255 ? 63 : (cc & 255);
        for (var col = 0; col < 5; col++) {
          var bits = FONT[code * 5 + col];
          for (var rr = 0; rr < 8; rr++) if (bits & (1 << rr)) this.dot(cx + col, y + 2 + rr, bgColor);
        }
        cx += 6;
      }
    }
    return cx;
  };

  Screen.prototype.textSmall = function (s, x, y, bgColor) {
    var cx = x;
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i) & 255;
      for (var col = 0; col < 5; col++) {
        var bits = FONT[code * 5 + col];
        for (var rr = 0; rr < 8; rr++) if (bits & (1 << rr)) this.dot(cx + col, y + rr, bgColor);
      }
      cx += 6;
    }
    return cx;
  };

  Screen.prototype.textScaled = function (s, x, y, scale) {
    var cx = x;
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i) & 255;
      for (var col = 0; col < 5; col++) {
        var bits = FONT[code * 5 + col];
        for (var row = 0; row < 8; row++) if (bits & (1 << row)) this.fill(cx + col * scale, y + row * scale, scale, scale);
      }
      cx += 6 * scale;
    }
    return cx;
  };

  Screen.prototype.center = function (s, y, bgColor) {
    return this.text(s, Math.round((W - this.textW(s)) / 2), y, bgColor);
  };
  Screen.prototype.centerScaled = function (s, y, scale) {
    return this.textScaled(s, Math.round((W - (s.length * 6 * scale - scale)) / 2), y, scale);
  };

  Screen.prototype.art = function (name, x, y) {
    var a = ART[name]; if (!a) return;
    for (var r = 0; r < a.length; r++) for (var c = 0; c < a[r].length; c++) if (a[r].charAt(c) === "#") this.dot(x + c, y + r);
  };

  Screen.prototype.signal = function (x, y, level) {
    for (var i = 0; i < 4; i++) {
      var h = 2 + i * 2;
      if (i < level) this.fill(x + i * 3, y + 8 - h, 2, h); else this.dot(x + i * 3, y + 7);
    }
  };
  Screen.prototype.battery = function (x, y, pct) {
    this.frame(x, y, 11, 6); this.fill(x + 11, y + 1, 2, 4);
    var w = Math.round(9 * Math.max(0, Math.min(1, pct)));
    if (w > 0) this.fill(x + 1, y + 1, w, 4);
  };

  window.LcdScreen = Screen;
  window.LCD_W = W;
  window.LCD_H = H;
})();
