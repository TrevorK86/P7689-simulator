// view3d.js - 2D/3D 一键切换（three.js r147 经典脚本 + GLTFLoader + OrbitControls）
(function () {
  var btn, host, inited = false, visible = false;
  var scene, camera, renderer, controls, lcdTex, raf;

  function init() {
    if (inited) return; inited = true;
    if (window.P7689 && window.P7689.press && !window.__pressWrapped) {
      window.__pressWrapped = 1; window.__lastPressAt = 0;
      var _origPress = window.P7689.press;
      window.P7689.press = function (k) { window.__lastPressAt = performance.now(); return _origPress(k); };
    }
    host = document.getElementById('view3d');
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.85;
    host.appendChild(renderer.domElement);
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1c2026);
    camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
    camera.position.set(-0.13, -0.02, 0.34);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x2a3038, 0.55));
    var k = new THREE.DirectionalLight(0xffffff, 0.8); k.position.set(-0.15, 0.2, 0.25); scene.add(k);
    var f = new THREE.DirectionalLight(0xcfe0ff, 0.35); f.position.set(0.25, 0.05, 0.2); scene.add(f);
    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.08;
    controls.minDistance = 0.08; controls.maxDistance = 1.2;
    controls.target.set(0, -0.063, 0);
    var loader = new THREE.GLTFLoader();
    function onModel(g) {
      scene.add(g.scene);
      var cvs = document.getElementById('lcd');
      lcdTex = new THREE.CanvasTexture(cvs);
      lcdTex.magFilter = THREE.NearestFilter; lcdTex.minFilter = THREE.LinearFilter;
      var mat = new THREE.MeshBasicMaterial({ map: lcdTex, toneMapped: false });
      var lcd = new THREE.Mesh(new THREE.PlaneGeometry(0.0276, 0.0215), mat);
      lcd.position.set(0.0, -0.05015, 0.00805); // 1 mm above the blue screen face (screen front y=-7.05mm, plane at -8.05mm)
      scene.add(lcd);
      document.body.dataset.model3d = '1';
      buildUi();
      setupKeys(g.scene);
      setupChargeCable(g.scene);
      frontMats = [];
      g.scene.traverse(function (o) {
        if (o.isMesh && o.material && o.material.name === "MAT-front-dark") frontMats.push(o.material);
      });
      if (!skinRGB && window.P7689 && window.P7689.state && window.P7689.state.skin === "gold") skinRGB = [172, 164, 147];
      applySkinNow();
    }
    try {
      var binStr = atob(window.P7689_GLB_B64);
      var bytes = new Uint8Array(binStr.length);
      for (var i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
      loader.parse(bytes.buffer, '', onModel, function (e) { console.warn('GLB parse failed', e); });
    } catch (e) { console.warn('GLB decode failed', e); }
    window.addEventListener('resize', resize);
    loop();
  }
  function resize() {
    if (!renderer) return;
    var w = host.clientWidth || window.innerWidth, h = host.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
  }
  // ---------- 3D 充电线：插头 + 垂坠弯曲的软线（充电时插上，取消后拔下） ----------
  var chargeGroup = null, chargePlug = null, chargeBaseY = 0, chargeK = 0, chargePrevY = null;
  function setupChargeCable(rootObj) {
    var box = new THREE.Box3().setFromObject(rootObj);
    var c = box.getCenter(new THREE.Vector3());
    var yb = box.min.y;
    chargeBaseY = yb;
    var g2 = new THREE.Group();
    var plugMat = new THREE.MeshStandardMaterial({ color: 0x23272d, roughness: 0.6, metalness: 0.1 });
    var cableMat = new THREE.MeshStandardMaterial({ color: 0x1a1d21, roughness: 0.75, metalness: 0.05 });
    // 插头：扁平小方块，贴在机身底部的充电口上
    var plug = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.010, 0.0065), plugMat);
    plug.position.set(c.x, yb - 0.0035, c.z);
    g2.add(plug);
    var plugLip = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.0025, 0.005), new THREE.MeshStandardMaterial({ color: 0x9aa2ab, roughness: 0.4, metalness: 0.4 }));
    plugLip.position.set(c.x, yb - 0.0078, c.z);
    g2.add(plugLip);
    // 软线：从插头往下垂、带弯曲
    var pts = [
      new THREE.Vector3(c.x, yb - 0.0085, c.z),
      new THREE.Vector3(c.x + 0.0015, yb - 0.026, c.z + 0.004),
      new THREE.Vector3(c.x + 0.008, yb - 0.052, c.z + 0.010),
      new THREE.Vector3(c.x + 0.022, yb - 0.078, c.z + 0.015),
      new THREE.Vector3(c.x + 0.043, yb - 0.094, c.z + 0.018),
      new THREE.Vector3(c.x + 0.062, yb - 0.098, c.z + 0.019)
    ];
    var curve = new THREE.CatmullRomCurve3(pts);
    var tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.0017, 8, false), cableMat);
    g2.add(tube);
    g2.visible = false;
    chargeGroup = g2;
    scene.add(g2);
  }
  function updateChargeCable() {
    if (!chargeGroup) return;
    var charging = !!(window.P7689 && window.P7689.store && window.P7689.store.charging);
    var tgt = charging ? 1 : 0;
    chargeK += (tgt - chargeK) * 0.18;
    if (chargeK < 0.01) chargeK = 0;
    if (chargeK > 0.99) chargeK = 1;
    chargeGroup.visible = chargeK > 0.005;
    // 插上动画：从下方 2.5cm 处滑上来；拔下反向
    chargeGroup.position.y = (1 - chargeK) * -0.028;
  }

  function loop() {
    raf = requestAnimationFrame(loop);
    if (!visible) return;
    if (lcdTex) lcdTex.needsUpdate = true;
    updateAnims(performance.now());
    updateChargeCable();
    controls.update();
    renderer.render(scene, camera);
  }
  function toggle() {
    visible = !visible;
    if (visible) { init(); resize(); document.body.classList.add('mode-3d'); }
    else document.body.classList.remove('mode-3d');
    if (btn) btn.textContent = visible ? '回到 2D 界面' : '3D 预览';
  }
  window.addEventListener('DOMContentLoaded', function () {
    btn = document.getElementById('toggle3d');
    if (btn) btn.addEventListener('click', toggle);
  });
  // ---------- 3D 按键按压动画 / 点击拾取 ----------
  var animMap = {}, animList = [], raycaster, downXY = null, clockRef = 0;
  var DIGITS = '123456789*0#';
  function setupKeys(rootObj) {
    var map = {};
    rootObj.traverse(function (o) { if (o.name && !map[o.name]) map[o.name] = o; });
    raycaster = new THREE.Raycaster();
    var V3 = THREE.Vector3;
    function bboxCenter(objs) {
      var box = new THREE.Box3();
      objs.forEach(function (o) { box.expandByObject(o); });
      return box.getCenter(new V3());
    }
    function wrap(objs) {
      var c = bboxCenter(objs);
      var parent = objs[0].parent;
      var g = new THREE.Group(); parent.add(g);
      g.position.copy(parent.worldToLocal(c.clone()));
      g.updateMatrixWorld(true);
      objs.forEach(function (o) { g.attach(o); });
      return g;
    }
    function reg(keys, objs, kind, dirWorld, angle) {
      var ex = objs.filter(function (o) { return !!o; });
      if (!ex.length) return;
      var g = wrap(ex);
      var localDir = null;
      if (dirWorld) {
        var p = g.parent, wp = g.getWorldPosition(new V3());
        var l1 = p.worldToLocal(wp.clone()), l2 = p.worldToLocal(wp.clone().add(dirWorld));
        localDir = l2.sub(l1).normalize();
      }
      var e = { g: g, baseP: g.position.clone(), baseR: g.rotation.clone(), kind: kind, dir: localDir, angle: angle || 0 };
      keys.forEach(function (k) { (animMap[k] = animMap[k] || []).push(e); });
    }
    var IN_FRONT = new V3(0, 0, -1), IN_L = new V3(1, 0, 0), IN_R = new V3(-1, 0, 0);
    for (var i = 0; i < DIGITS.length; i++) {
      reg([DIGITS[i]], [map['GEO-digit-' + DIGITS[i]]], 'dip', IN_FRONT);
    }
    ['C', 'M', 'OK', 'MSG', 'UP', 'POWER'].forEach(function (k) { reg([k], [map['GEO-key-' + k]], 'dip', IN_FRONT); });
    // 长条音量键：跷跷板，绕前后轴倾斜（上端或下端内沉 1mm）
    var volOb = map['GEO-vol-strip'];
    if (volOb) {
      var vb = new THREE.Box3().setFromObject(volOb);
      var halfL = Math.max(0.002, (vb.max.y - vb.min.y) / 2);
      var ang = Math.atan(0.001 / halfL);
      reg(['VOL_UP'], [volOb], 'tiltZ', null, -ang);
      reg(['VOL_DN'], [volOb], 'tiltZ', null, ang);
      // 修正：两端共用同一组对象时，wrap 两次会把组套组，改为只包一次
    }
    // 灰色梭形推杆（含上下三角）整体绕中轴偏转 ±30°
    var rk = [map['GEO-rocker-bar'], map['GEO-rocker-tri-up'], map['GEO-rocker-tri-down']].filter(function (o) { return !!o; });
    if (rk.length) {
      reg(['ROCK_U'], rk, 'tiltX', null, -Math.PI / 6);
      reg(['ROCK_D'], rk, 'tiltX', null, Math.PI / 6);
    }
    reg(['SIDE'], [map['GEO-side-note']].filter(Boolean), 'dip', IN_L);
    reg(['SIDE'], [map['GEO-side-button-R']].filter(Boolean), 'dip', IN_R);

    function trigger(key) {
      var list = animMap[key]; if (!list) return;
      for (var j = 0; j < list.length; j++) {
        var e = list[j];
        // remove existing anim on same entry
        for (var q = animList.length - 1; q >= 0; q--) if (animList[q].e === e) animList.splice(q, 1);
        animList.push({ e: e, t0: performance.now(), dur: 240 });
      }
    }
    window.__press3d = trigger;

    renderer.domElement.tabIndex = -1;
    var rockerDrag = null;
    renderer.domElement.addEventListener('pointerdown', function (ev) {
      try { renderer.domElement.focus(); } catch (e) {}
      downXY = { x: ev.clientX, y: ev.clientY };
      rockerDrag = null;
      var rect0 = renderer.domElement.getBoundingClientRect();
      raycaster.setFromCamera({ x: ((ev.clientX - rect0.left) / rect0.width) * 2 - 1, y: -((ev.clientY - rect0.top) / rect0.height) * 2 + 1 }, camera);
      var hh = raycaster.intersectObjects(scene.children, true);
      for (var q = 0; q < hh.length; q++) {
        var nn = hh[q].object.name || '';
        if (nn === 'GEO-rocker-bar' || nn === 'GEO-rocker-tri-up' || nn === 'GEO-rocker-tri-down') {
          rockerDrag = { y: ev.clientY, acc: 0, moved: false, fired: false };
          downXY = null;
          break;
        }
      }
    });
    window.addEventListener('pointermove', function (ev) {
      if (!rockerDrag) return;
      var dy = ev.clientY - rockerDrag.y;
      rockerDrag.y = ev.clientY;
      if (Math.abs(dy) > 0) rockerDrag.moved = true;
      rockerDrag.acc += dy;
      if (!rockerDrag.fired && Math.abs(rockerDrag.acc) >= 9) {
        rockerDrag.fired = true;
        var up0 = rockerDrag.acc < 0;
        trigger(up0 ? 'ROCK_U' : 'ROCK_D');
        if (window.P7689 && window.P7689.press) window.P7689.press(up0 ? 'ROCK_U' : 'ROCK_D');
      }
    });
    window.addEventListener('pointerup', function () {
      if (!rockerDrag) return;
      var mv = rockerDrag.moved; rockerDrag = null;
      if (!mv) { if (window.P7689 && window.P7689.press) window.P7689.press('ROCK_C'); }
    });
    renderer.domElement.addEventListener('pointerup', function (ev) {
      if (!downXY) return;
      var dx = ev.clientX - downXY.x, dy = ev.clientY - downXY.y; downXY = null;
      if (dx * dx + dy * dy > 25) return;
      var rect = renderer.domElement.getBoundingClientRect();
      var nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      var ny = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera({ x: nx, y: ny }, camera);
      var hits = raycaster.intersectObjects(scene.children, true);
      for (var h = 0; h < hits.length; h++) {
        var nm = hits[h].object.name || '';
        var key = null, sign = 0;
        var m1 = /^GEO-digit-(.)$/.exec(nm);
        if (m1) key = m1[1];
        else if (/^GEO-key-/.test(nm)) key = nm.slice(8);
        else if (nm === 'GEO-rocker-tri-up') key = 'ROCK_U';
        else if (nm === 'GEO-rocker-tri-down') key = 'ROCK_D';
        else if (nm === 'GEO-vol-strip') {
          var yc = (new THREE.Box3().setFromObject(hits[h].object)).getCenter(new THREE.Vector3()).y;
          key = hits[h].point.y >= yc ? 'VOL_UP' : 'VOL_DN';
        }
        else if (nm === 'GEO-side-note' || nm === 'GEO-side-button-R') key = 'SIDE';
        else if (/^GEO-leg-/.test(nm)) {
          var lg = nm.slice(8);
          if (lg === 'C' || lg === 'M' || lg === 'OK') key = lg;
          else if (/^d(\d+)$/.test(lg)) key = DIGITS[+RegExp.$1];
          else if (/^s(\d+)$/.test(lg)) key = DIGITS[+RegExp.$1];
        }
        if (key) {
          trigger(key);
          if (window.P7689 && window.P7689.press) window.P7689.press(key);
          break;
        }
      }
    });
    window.addEventListener('keydown', function (ev) {
      if (!visible) return;
      var t = ev.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      var k = ev.key, key = null;
      if (/^[a-zA-Z]$/.test(k) && window.P7689 && window.P7689.state && window.P7689.state.mode === "input") return;
      if (/^[0-9*#]$/.test(k)) key = k;
      else if (k === 'Enter') key = 'OK';
      else if (k === 'Backspace' || k === 'Escape') key = 'C';
      else if (k === 'm' || k === 'M') key = 'M';
      else if (k === 'q' || k === 'Q') key = 'UP';
      else if (k === 'e' || k === 'E') key = 'MSG';
      else if (k === '+' || k === '=') key = 'VOL_UP';
      else if (k === '-' || k === '_') key = 'VOL_DN';
      else if (k === 'ArrowUp') key = 'ROCK_U';
      else if (k === 'ArrowDown') key = 'ROCK_D';
      if (key) {
        trigger(key);
        setTimeout(function () {
          if (performance.now() - (window.__lastPressAt || 0) > 60 && window.P7689 && window.P7689.press) window.P7689.press(key);
        }, 0);
      }
    });
  }
  function updateAnims(now) {
    for (var i = animList.length - 1; i >= 0; i--) {
      var a = animList[i], e = a.e;
      var k = (now - a.t0) / a.dur;
      if (k >= 1) { e.g.position.copy(e.baseP); e.g.rotation.copy(e.baseR); animList.splice(i, 1); continue; }
      var amt = k < 0.35 ? k / 0.35 : (1 - k) / 0.65;
      if (e.kind === 'dip' && e.dir) {
        e.g.position.copy(e.baseP).addScaledVector(e.dir, 0.001 * amt);
      } else if (e.kind === 'tiltZ') {
        e.g.rotation.copy(e.baseR); e.g.rotation.z += e.angle * amt;
      } else if (e.kind === 'tiltX') {
        e.g.rotation.copy(e.baseR); e.g.rotation.x += e.angle * amt;
      }
    }
  }

  var frontMats = [], skinRGB = null;
  function applySkinNow() {
    if (!skinRGB) return;
    for (var i = 0; i < frontMats.length; i++) frontMats[i].color.setRGB(skinRGB[0] / 255, skinRGB[1] / 255, skinRGB[2] / 255);
  }
  function setSkin(rgb) { skinRGB = rgb; applySkinNow(); }
  var uiBar;
  function buildUi() {
    if (uiBar) return;
    host = host || document.getElementById('view3d');
    uiBar = document.createElement('div');
    uiBar.id = 'v3d-bar';
    var sw = document.createElement('label');
    sw.id = 'v3d-lock';
    sw.innerHTML = '<span class="ios-track"><span class="ios-knob"></span></span><span class="ios-label">锁定视角</span>';
    sw.addEventListener('click', function (e) {
      e.preventDefault();
      controls.enabled = !controls.enabled;
      sw.classList.toggle('on', !controls.enabled);
    });
    host.appendChild(sw);
    host.appendChild(uiBar);
  }
  window.__view3d = { toggle: toggle, isOn: function () { return visible; }, setSkin: setSkin };
})();
