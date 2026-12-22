// menu.js - data-driven menu navigation (Chinese display, English keys)
(function () {
  "use strict";
  var A = window.App, sc = A.sc, st = A.st, store = A.store, W = 96;
  var ROWS = 4;

  function en(node) {
    var s = node && node.label != null ? String(node.label) : "";
    return s.replace(/^\s*\d+\s*[\.\)]\s*/, "").replace(/\s+/g, " ").trim();
  }
  function zh(node) {
    if (node && node.zh) return node.zh;
    return en(node);
  }
  function clone(n) { return JSON.parse(JSON.stringify(n)); }
  A.en = en;
  A.disp = zh;

  function buildRoot() {
    var src = window.MENU_ROOT || [];
    var extOn = store.settings["Phone Setup/Extended menus"] === "On";
    var offChildren = [], onChildren = [];
    for (var i = 0; i < src.length; i++) {
      if (/^Phone Setup/i.test(src[i].title)) {
        if (/Ext\. Menu\s*-\s*Off/i.test(src[i].title)) offChildren = clone(src[i].children || []);
        else if (/Ext\. Menu\s*-\s*On/i.test(src[i].title)) onChildren = clone(src[i].children || []);
      }
    }
    var kids = clone(offChildren);
    if (extOn) {
      var have = {};
      kids.forEach(function (k) { have[en(k)] = true; });
      onChildren.forEach(function (k) {
        var e = en(k);
        if (e === "Extended menus") return;
        if (!have[e]) kids.push(clone(k));
      });
    }
    var cats = [], placed = false;
    for (var j = 0; j < src.length; j++) {
      var c = src[j];
      if (/^Phone Setup/i.test(c.title)) {
        if (!placed) { cats.push({ label: "Phone Setup", zh: "手机设置", children: kids }); placed = true; }
        continue;
      }
      cats.push({ label: c.title, zh: c.zh, children: clone(c.children || []) });
    }
    // 在 信息(Messages) 下插入「已发送信息」（手册没有单独项，用户要求补）
    for (var mi = 0; mi < cats.length; mi++) {
      if (en(cats[mi]) === "Messages") {
        var chs = cats[mi].children || [];
        var has = false, pos = chs.length;
        chs.forEach(function (k, ki) { if (en(k) === "Sent Messages") has = true; if (en(k) === "Outgoing Messages") pos = ki + 1; });
        if (!has) chs.splice(pos, 0, { label: "Sent Messages", zh: "已发送信息" });
        break;
      }
    }
    return { label: "MENU", zh: "菜单", children: cats };
  }

  var stack = [];
  function openRoot() { stack = [{ node: buildRoot(), index: 0, top: 0, ids: [] }]; st.mode = "menu"; A.render(); }
  function openCategory(titleEn) {
    stack = [{ node: buildRoot(), index: 0, top: 0, ids: [] }];
    var items = stack[0].node.children;
    for (var i = 0; i < items.length; i++) if (en(items[i]) === titleEn) { stack[0].index = i; break; }
    st.mode = "menu";
    activate(stack[0]);
    A.render();
  }
  A.hooks.menu = openRoot;
  A.hooks.messages = function () { if (window.Actions && window.Actions.openMsgMenu) window.Actions.openMsgMenu(); else openCategory("Messages"); };
  A.hooks.phonebook = function () { openCategory("Phone Book"); };
  A.openMenuAt = openCategory;
  A.getMenuStack = function () { return stack; };
  A.setMenuStack = function (s2) { stack = s2; };
  A.buildRoot = buildRoot;

  function resync() {
    if (!stack.length) return;
    var wanted = stack.map(function (f) { return f.ids.slice(); });
    stack[0].node = buildRoot();
    for (var i = 1; i < stack.length; i++) {
      var parent = stack[i - 1].node, want = wanted[i][wanted[i].length - 1], found = null;
      (parent.children || []).forEach(function (c) { if (en(c) === want) found = c; });
      if (!found) { stack.length = i; break; }
      stack[i].node = found;
      var n = (found.children || []).length;
      if (stack[i].index >= n) stack[i].index = Math.max(0, n - 1);
    }
  }
  A.resyncMenu = resync;

  function renderMenu() {
    var f = stack[stack.length - 1];
    if (!f) { st.mode = "idle"; return; }
    var items = f.node.children || [];
    var total = items.length;
    if (!total) { A.drawTitle(zh(f.node), ""); sc.center("空", 26); return; }
    if (f.index >= total) f.index = total - 1;
    if (f.index < f.top) f.top = f.index;
    if (f.index > f.top + ROWS - 1) f.top = f.index - (ROWS - 1);
    if (f.top > total - ROWS) f.top = Math.max(0, total - ROWS);

    var title = f.ids.length ? zh(f.node) : "菜单";
    var right = (f.index + 1) + "/" + total;
    A.drawTitle(title, right);

    var key = f.ids.join("/");
    var saved = store.settings[key];
    for (var r = 0; r < ROWS; r++) {
      var i = f.top + r;
      if (i >= total) break;
      var it = items[i], y = 14 + r * 12, sel = i === f.index;
      var label = A.clipPx(zh(it), 84);
      if (sel) { sc.fill(0, y - 1, W, 13); sc.text(label, 2, y, true); }
      else sc.text(label, 2, y);
      if (saved === en(it)) sc.textSmall("*", 90, y + 2, sel);
    }
  }

  function activate(f) {
    var items = f.node.children || [];
    var it = items[f.index];
    if (!it) return;
    if (it.children && it.children.length) {
      if (window.Actions && window.Actions.openPromptNode && window.Actions.openPromptNode(it, f)) return;
      var ids = f.ids.concat(en(it));
      var nf = { node: it, index: 0, top: 0, ids: ids };
      var saved = store.settings[ids.join("/")];
      if (saved) for (var i = 0; i < it.children.length; i++) if (en(it.children[i]) === saved) { nf.index = i; break; }
      stack.push(nf);
      return;
    }
    var key = f.ids.join("/");
    var d = en(it);
    var choice = window.Actions ? window.Actions.isChoice(f, it) : false;
    var isVal = choice || /^(on|off)$/i.test(d);
    if (isVal) { store.settings[key] = d; A.saveStore(); }
    var res = window.Actions ? window.Actions.run(f, it, { choice: choice, key: key }) : "stay";
    if (res === "pop" || (choice && res !== "stay")) {
      if (stack.length > 1) stack.pop();
      resync();
    }
  }

  function menuKey(k) {
    var f = stack[stack.length - 1];
    if (!f) { st.mode = "idle"; return; }
    var items = f.node.children || [];
    if (k === "ROCK_U" || k === "UP" || k === "ROCK_L") { if (f.index > 0) f.index--; return; }
    if (k === "ROCK_D" || k === "ROCK_R") { if (f.index < items.length - 1) f.index++; return; }
    if (k === "OK" || k === "M" || k === "ROCK_C") { activate(f); return; }
    if (k === "C" || k === "UP") { if (stack.length > 1) stack.pop(); else st.mode = "idle"; return; }
    /* 菜单只能用拨杆上下切换：去掉按数字跳选项的快捷 */
  }

  A.MODES.menu = { render: renderMenu, key: menuKey };
})();
