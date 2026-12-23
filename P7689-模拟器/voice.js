// voice.js - 设备之间真实语音通话：本机信令 /api/rtc + WebRTC 音频
(function () {
  "use strict";
  var A = window.App;
  if (!A) return;
  var st = A.st, store = A.store;

  var current = null;              // 当前这一通电话（来电、呼叫中、接通、通话中）
  var lastError = "";
  var clientId = rnd(10);
  var signalSeq = 0;
  var pollAfter = 0, pollBusy = false;
  var seen = Object.create(null), seenOrder = [];
  var signalChain = Promise.resolve();
  var canUseNetwork = location.protocol === "http:" || location.protocol === "https:";

  function rnd(n) {
    var s = "", chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    try {
      var a = new Uint8Array(n); crypto.getRandomValues(a);
      for (var i = 0; i < n; i++) s += chars.charAt(a[i] % chars.length);
    } catch (e) { for (var j = 0; j < n; j++) s += chars.charAt(Math.floor(Math.random() * chars.length)); }
    return s;
  }
  function isCall(call) { return !!call && current === call; }
  function errorText(e) { return (e && e.name ? e.name + ": " : "") + (e && e.message ? e.message : String(e || "未知错误")); }
  function setError(e) { lastError = errorText(e); }
  function micErrorText(e) {
    if (!e) return "";
    if (e.name === "NotAllowedError" || e.name === "SecurityError") return "麦克风未允许";
    if (e.name === "NotFoundError" || e.name === "OverconstrainedError") return "找不到麦克风";
    if (e.name === "NotReadableError" || e.name === "AbortError") return "麦克风被占用";
    return "";
  }
  function volumeLevel() {
    var v = Number(store.settings && store.settings["Phone Setup/Ring volume"]);
    if (!(v >= 1 && v <= 5)) v = 3;
    return v / 5;
  }
  function setVolume(v) {
    v = Math.max(1, Math.min(5, Number(v) || 3));
    if (current && current.audio) { try { current.audio.volume = v / 5; } catch (e) {} }
  }

  // ---------- 信令消息 ----------
  function wireSignal(type, callId, to, extra) {
    var msg = {
      id: clientId + "-" + (++signalSeq) + "-" + rnd(6),
      type: type, callId: callId, from: String(st.myNo), to: String(to),
      clientId: clientId, time: Date.now()
    };
    if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) msg[k] = extra[k];
    return msg;
  }
  function postSignal(msg, keepalive) {
    return fetch("/api/rtc", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(msg), keepalive: !!keepalive
    }).then(function (r) {
      if (!r.ok) throw new Error("信令服务返回 " + r.status);
      return r.json();
    }).then(function (j) { if (!j || !j.ok) throw new Error("信令被拒绝"); return j; });
  }
  function sendForCall(call, type, extra, keepalive) {
    return postSignal(wireSignal(type, call.callId, call.peer, extra), keepalive);
  }
  function notifyHangup(call, reason, keepalive) {
    try { sendForCall(call, "hangup", { reason: reason || "hangup" }, keepalive).catch(function (e) { setError(e); }); } catch (e) { setError(e); }
  }
  function replyToInvite(msg, reason) {
    try { postSignal(wireSignal("hangup", msg.callId, msg.from, { reason: reason })).catch(function (e) { setError(e); }); } catch (e) { setError(e); }
  }

  // ---------- 麦克风与音频输出 ----------
  function getMic() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      var e1 = new Error("浏览器没有提供麦克风接口"); e1.name = "NotSupportedError"; return Promise.reject(e1);
    }
    return navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false
    });
  }
  function stopStream(stream) {
    if (!stream) return;
    stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
  }
  function attachAudio(call, stream) {
    if (!isCall(call)) return;
    if (!call.audio) {
      var au = document.createElement("audio");
      au.autoplay = true; au.playsInline = true; au.setAttribute("playsinline", "");
      au.setAttribute("aria-hidden", "true");
      au.style.position = "fixed"; au.style.width = "1px"; au.style.height = "1px";
      au.style.opacity = "0"; au.style.pointerEvents = "none";
      document.body.appendChild(au);
      call.audio = au;
    }
    try { call.audio.volume = volumeLevel(); } catch (e) {}
    call.audio.srcObject = stream;
    tryPlay(call, call.audio);
  }
  function tryPlay(call, au) {
    var p;
    try { p = au.play(); } catch (e) { return; }
    if (p && p.catch) p.catch(function () {
      // 浏览器拦截自动播放时，用户下一次点击页面即可恢复；不影响已建立的通话
      var retry = function () {
        document.removeEventListener("pointerdown", retry, true);
        if (isCall(call) && call.audio) { try { call.audio.play().catch(function () {}); } catch (e) {} }
      };
      document.addEventListener("pointerdown", retry, true);
    });
  }

  // ---------- WebRTC ----------
  function newPc(call) {
    var pc = new RTCPeerConnection({ iceServers: [] });
    call.pc = pc;
    pc.onicecandidate = function (ev) {
      if (!isCall(call) || !ev.candidate) return;
      var c = ev.candidate;
      var plain = typeof c.toJSON === "function" ? c.toJSON() : { candidate: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex, usernameFragment: c.usernameFragment };
      sendForCall(call, "ice", { candidate: plain }).catch(function (e) { setError(e); });
    };
    pc.ontrack = function (ev) {
      if (!isCall(call)) return;
      var stream = (ev.streams && ev.streams[0]) || new MediaStream([ev.track]);
      attachAudio(call, stream);
    };
    pc.onconnectionstatechange = function () { if (isCall(call)) onConnectionState(call); };
    return pc;
  }
  function onConnectionState(call) {
    var pc = call.pc; if (!pc) return;
    var cs = pc.connectionState;
    if (cs === "connected") {
      clearTimeout(call.timeout); clearTimeout(call.disconnectTimer); call.disconnectTimer = 0;
      if (call.connectedAt) return;
      call.connectedAt = Date.now(); call.phase = "incall";
      st.mode = "incall"; st.callStart = call.connectedAt; st.callAnswered = true;
      if (window.Actions) window.Actions.stopCallTone();
      if (window.Actions && window.Actions.callTone) window.Actions.callTone("connect");
      A.render();
    } else if (cs === "failed") {
      if (!call.connectedAt) setError("WebRTC 连接失败");
      endCall(call, { notify: true, reason: "failed", toast: "连接失败", stats: !!call.connectedAt, tone: true });
    } else if (cs === "disconnected") {
      if (!call.disconnectTimer) {
        call.disconnectTimer = setTimeout(function () {
          if (isCall(call) && call.pc && call.pc.connectionState !== "connected") {
            endCall(call, { notify: true, reason: "failed", toast: "连接中断", stats: !!call.connectedAt, tone: true });
          }
        }, 5000);
      }
    }
  }
  function startConnectTimer(call) {
    clearTimeout(call.timeout);
    call.timeout = setTimeout(function () {
      if (isCall(call) && !call.connectedAt) endCall(call, { notify: true, reason: "failed", toast: "连接失败", stats: false, tone: true });
    }, 20000);
  }
  function flushIce(call) {
    if (!isCall(call) || !call.pc || !call.remoteSet) return;
    var list = call.pendingIce.splice(0);
    list.forEach(function (c) {
      try { call.pc.addIceCandidate(c).catch(function (e) { setError(e); }); } catch (e) { setError(e); }
    });
  }

  // ---------- 外来信令 ----------
  function handleSignal(m) {
    if (!m || !m.type || String(m.to) !== String(st.myNo)) return;
    if (m.clientId && m.clientId === clientId) return;
    if (m.type === "invite") onInvite(m);
    else if (m.type === "answer") onAnswer(m);
    else if (m.type === "ice") onIce(m);
    else if (m.type === "hangup") onHangup(m);
  }
  function onInvite(m) {
    if (!m.sdp || m.sdp.type !== "offer" || typeof m.sdp.sdp !== "string") return;
    if (current && current.callId === m.callId) return; // 同一通电话的重复通知
    if (current || st.mode === "calling" || st.mode === "incall" || st.mode === "incoming") { replyToInvite(m, "busy"); return; }
    if (!st.power) { replyToInvite(m, "offline"); return; }
    var call = {
      callId: String(m.callId), role: "callee", peer: String(m.from), phase: "incoming",
      offer: m.sdp, pendingIce: [], remoteSet: false, createdAt: Date.now()
    };
    current = call;
    st.incomingNum = String(m.from); st.mode = "incoming"; st.callAnswered = false;
    if (window.Actions && window.Actions.callTone) window.Actions.callTone("ring");
    A.render();
    call.timeout = setTimeout(function () {
      if (isCall(call) && call.phase === "incoming") endCall(call, { notify: true, reason: "timeout", toast: "未接来电", stats: false, tone: true });
    }, 45000);
  }
  function onAnswer(m) {
    if (!current || current.callId !== m.callId || current.role !== "caller" || !current.pc || current.remoteSet) return;
    if (!m.sdp || m.sdp.type !== "answer" || typeof m.sdp.sdp !== "string") return;
    current.phase = "connecting"; clearTimeout(current.timeout);
    st.callAnswered = true; if (window.Actions) window.Actions.stopCallTone(); A.render();
    current.pc.setRemoteDescription(m.sdp).then(function () {
      if (!isCall(current)) return;
      current.remoteSet = true; flushIce(current);
      startConnectTimer(current);
    }).catch(function (e) {
      setError(e);
      if (current && current.callId === m.callId) endCall(current, { notify: true, reason: "failed", toast: "无法接通", stats: false, tone: true });
    });
  }
  function onIce(m) {
    if (!current || current.callId !== m.callId || String(m.from) !== String(current.peer)) return;
    if (!m.candidate) return;
    if (current.pc && current.remoteSet) {
      try { current.pc.addIceCandidate(m.candidate).catch(function (e) { setError(e); }); } catch (e) { setError(e); }
    } else current.pendingIce.push(m.candidate);
  }
  function onHangup(m) {
    var call = current; if (!call || call.callId !== m.callId) return;
    var connected = !!call.connectedAt;
    var toast = "";
    if (call.role === "caller") {
      if (connected) toast = "通话结束";
      else toast = ({ reject: "对方已拒接", busy: "对方正忙", offline: "对方已关机", timeout: "无人接听", failed: "无法接通" })[m.reason] || "通话结束";
    } else if (call.phase === "incoming") {
      toast = (m.reason === "cancel" || m.reason === "timeout") ? "对方已取消" : "未接来电";
    } else toast = "通话结束";
    endCall(call, { notify: false, toast: toast, stats: connected, tone: true });
  }

  function pollSignals() {
    if (!canUseNetwork || pollBusy) return;
    pollBusy = true;
    var no = encodeURIComponent(st.myNo);
    fetch("/api/rtc?no=" + no + "&after=" + pollAfter, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("poll " + r.status);
      return r.json();
    }).then(function (d) {
      if (!d || !Array.isArray(d.items)) return;
      var seq = Number(d.seq) || 0;
      if (seq < pollAfter) { pollAfter = 0; return; } // 服务重启，序号归零
      d.items.forEach(function (m) { queueSignal(m); });
      if (d.items.length) {
        var last = Number(d.items[d.items.length - 1]._seq) || 0;
        if (last > pollAfter) pollAfter = last;
      } else if (seq > pollAfter) pollAfter = seq;
    }).catch(function (e) {
      if (e && e.name !== "TypeError") setError(e);
    }).then(function () { pollBusy = false; });
  }
  function queueSignal(m) {
    var id = m && m.id ? String(m.id) : "";
    if (id) {
      if (seen[id]) return;
      seen[id] = 1; seenOrder.push(id);
      if (seenOrder.length > 800) { var old = seenOrder.shift(); delete seen[old]; }
    }
    signalChain = signalChain.then(function () { return handleSignal(m); }).catch(function (e) { setError(e); });
  }
  function startPolling() {
    if (!canUseNetwork) return;
    pollSignals();
    setInterval(pollSignals, 300);
  }

  // ---------- 发起 / 接听 / 挂断 ----------
  function start(num) {
    if (current) { st.mode = "idle"; A.showToast("正在通话", 1100); A.render(); return; }
    if (!canUseNetwork) { st.mode = "idle"; A.showToast("请先开服务", 1600); A.render(); return; }
    if (!window.RTCPeerConnection) { st.mode = "idle"; A.showToast("浏览器不支持", 1600); A.render(); return; }
    if (String(num) === String(st.myNo)) { st.mode = "idle"; A.showToast("不能呼叫本机", 1600); A.render(); return; }
    var call = { callId: rnd(20), role: "caller", peer: String(num), phase: "starting", pendingIce: [], remoteSet: false, createdAt: Date.now(), sentInvite: false };
    current = call;
    getMic().then(function (stream) {
      if (!isCall(call) || !st.power) { stopStream(stream); return; }
      call.stream = stream;
      var pc = newPc(call);
      stream.getTracks().forEach(function (t) { try { pc.addTrack(t, stream); } catch (e) {} });
      return pc.createOffer().then(function (desc) { return pc.setLocalDescription(desc); }).then(function () {
        if (!isCall(call)) return;
        call.sentInvite = true;
        return sendForCall(call, "invite", { sdp: { type: "offer", sdp: pc.localDescription.sdp } }).then(function () {
          if (!isCall(call)) return;
          call.phase = "ringing";
          if (window.Actions && window.Actions.callTone) window.Actions.callTone("ringback");
          call.timeout = setTimeout(function () {
            if (isCall(call) && call.phase === "ringing") endCall(call, { notify: true, reason: "timeout", toast: "无人接听", stats: false, tone: true });
          }, 30000);
        });
      });
    }).catch(function (e) {
      setError(e);
      if (!isCall(call)) return;
      var tm = micErrorText(e);
      endCall(call, { notify: call.phase !== "starting", reason: "failed", toast: tm || "无法接通", stats: false, tone: true });
    });
  }
  function accept() {
    var call = current;
    if (!call || call.role !== "callee" || call.phase !== "incoming") return;
    clearTimeout(call.timeout);
    if (window.Actions) window.Actions.stopCallTone();
    if (!canUseNetwork) { A.showToast("请先开服务", 1600); return; }
    if (!window.RTCPeerConnection) { A.showToast("浏览器不支持", 1600); endCall(call, { notify: true, reason: "failed", stats: false, tone: false }); return; }
    call.phase = "connecting";
    st.mode = "calling"; st.callNum = call.peer; st.callStart = Date.now(); st.callAnswered = true;
    A.render();
    getMic().then(function (stream) {
      if (!isCall(call) || !st.power) { stopStream(stream); return; }
      call.stream = stream;
      var pc = newPc(call);
      stream.getTracks().forEach(function (t) { try { pc.addTrack(t, stream); } catch (e) {} });
      return pc.setRemoteDescription(call.offer).then(function () {
        if (!isCall(call)) return;
        call.remoteSet = true; flushIce(call);
        return pc.createAnswer();
      }).then(function (desc) { if (isCall(call)) return pc.setLocalDescription(desc); }).then(function () {
        if (!isCall(call)) return;
        startConnectTimer(call);
        return sendForCall(call, "answer", { sdp: { type: "answer", sdp: pc.localDescription.sdp } });
      });
    }).catch(function (e) {
      setError(e);
      if (!isCall(call)) return;
      var tm = micErrorText(e);
      endCall(call, { notify: true, reason: "failed", toast: tm || "无法接通", stats: false, tone: true });
    });
  }
  function hangup() {
    var call = current;
    if (!call) {
      if (st.mode === "calling" || st.mode === "incoming" || st.mode === "incall") {
        st.mode = "idle"; st.callAnswered = false; st.incomingNum = "";
        if (window.Actions) window.Actions.stopCallTone();
        A.render();
      }
      return;
    }
    var connected = !!call.connectedAt;
    var reason = call.phase === "incoming" ? "reject" : (connected ? "hangup" : "cancel");
    endCall(call, { notify: call.phase !== "starting", reason: reason, toast: connected ? "通话结束" : "", stats: connected, tone: true });
  }
  function endCall(call, opts) {
    if (!call || current !== call) return;
    opts = opts || {};
    if (opts.notify) notifyHangup(call, opts.reason || "hangup");
    if (opts.stats && call.connectedAt) {
      var el = Math.max(0, Math.floor((Date.now() - call.connectedAt) / 1000));
      store.lastCallSec = el; store.totalCallSec = (store.totalCallSec || 0) + el;
      try { A.saveStore(); } catch (e) {}
    }
    current = null;
    clearTimeout(call.timeout); clearTimeout(call.disconnectTimer);
    if (call.pc) {
      var pc = call.pc; pc.onicecandidate = null; pc.ontrack = null; pc.onconnectionstatechange = null;
      try { pc.close(); } catch (e) {}
    }
    stopStream(call.stream);
    if (call.audio) {
      var au = call.audio;
      try { au.pause(); au.srcObject = null; au.removeAttribute("src"); au.load(); } catch (e) {}
      if (au.parentNode) au.parentNode.removeChild(au);
    }
    st.mode = "idle"; st.callAnswered = false; st.incomingNum = "";
    if (window.Actions) {
      window.Actions.stopCallTone();
      if (opts.tone !== false && window.Actions.callTone) window.Actions.callTone("hangup");
    }
    if (opts.toast) A.showToast(opts.toast, 1400);
    A.render();
  }

  // 页面关闭 / 刷新时通知对端，并释放麦克风
  window.addEventListener("pagehide", function () {
    var call = current; if (!call) return;
    var reason = call.phase === "incoming" ? "reject" : (call.connectedAt ? "hangup" : "cancel");
    if (call.phase !== "starting") notifyHangup(call, reason, true);
    endCall(call, { notify: false, stats: !!call.connectedAt, tone: false });
  });

  function getState() {
    var c = current;
    return {
      mode: st.mode, callNum: st.callNum || "", incomingNum: st.incomingNum || "", callAnswered: !!st.callAnswered,
      hasCall: !!c, callId: c ? c.callId : null, role: c ? c.role : null, peer: c ? c.peer : null, phase: c ? c.phase : null,
      connectionState: c && c.pc ? c.pc.connectionState : null,
      iceConnectionState: c && c.pc ? c.pc.iceConnectionState : null,
      iceGatheringState: c && c.pc ? c.pc.iceGatheringState : null,
      signalingState: c && c.pc ? c.pc.signalingState : null,
      hasLocalStream: !!(c && c.stream),
      localTracks: c && c.stream ? c.stream.getTracks().map(function (t) { return { kind: t.kind, readyState: t.readyState, enabled: t.enabled, label: t.label }; }) : [],
      hasRemoteAudio: !!(c && c.audio && c.audio.srcObject),
      remoteAudioPaused: c && c.audio ? c.audio.paused : null,
      pendingIce: c ? c.pendingIce.length : 0,
      afterSeq: pollAfter, lastError: lastError
    };
  }
  function getStats() {
    var c = current;
    if (!c || !c.pc) return Promise.resolve(null);
    return c.pc.getStats().then(function (report) {
      var out = { inboundBytes: 0, inboundPackets: 0, outboundBytes: 0, outboundPackets: 0, audioLevel: null, selectedPair: null, localCandidate: null, remoteCandidate: null };
      report.forEach(function (r) {
        if (r.type === "inbound-rtp" && (r.kind === "audio" || r.mediaType === "audio")) {
          out.inboundBytes += r.bytesReceived || 0; out.inboundPackets += r.packetsReceived || 0;
          if (typeof r.audioLevel === "number") out.audioLevel = r.audioLevel;
        }
        if (r.type === "outbound-rtp" && (r.kind === "audio" || r.mediaType === "audio")) {
          out.outboundBytes += r.bytesSent || 0; out.outboundPackets += r.packetsSent || 0;
        }
        if (r.type === "candidate-pair" && r.selected && r.state === "succeeded") {
          out.selectedPair = r.id || true;
          var lc = report.get(r.localCandidateId), rc = report.get(r.remoteCandidateId);
          out.localCandidate = lc ? (lc.candidateType + " " + (lc.address || lc.ip || "")) : null;
          out.remoteCandidate = rc ? (rc.candidateType + " " + (rc.address || rc.ip || "")) : null;
        }
      });
      return out;
    });
  }

  window.Voice = {
    start: start, accept: accept, hangup: hangup, isBusy: function () { return !!current; },
    setVolume: setVolume, getState: getState, getStats: getStats
  };
  startPolling();
})();
