/* Modo 3D - MODEL: बने हुए दृश्य को हाथ से बदलना (जगह, घुमाव, आकार, रास्ता, चाल, कैमरा)।
   बदलाव मूल कोड से अलग रहते हैं; झलक, Save और Render तीनों में लगते हैं। */
(function () {
  'use strict';
  var C, T, data = blank(), dataFor = null, sel = null, tool = 'move', now = 0, playing = false, ui, undo = [], orbit = null, drawing = null, touched = [];
  function blank() { return { obj: {}, cam: [] }; }
  function $(id) { return document.getElementById(id); }
  function mk(tag, id, html, parent) { var e = document.createElement(tag); if (id) e.id = id; if (html) e.innerHTML = html; if (parent) parent.appendChild(e); return e; }
  function key() { return 'model_' + C.project(); }
  function load() { if (dataFor === C.project()) return; dataFor = C.project(); undo = []; try { data = JSON.parse(localStorage.getItem(key())) || blank(); } catch (e) { data = blank(); } }
  function store() { try { localStorage.setItem(key(), JSON.stringify(data)); } catch (e) { C.toast('Could not save the changes'); } C.changed(); }
  function remember() { undo.push(JSON.stringify(data)); if (undo.length > 50) undo.shift(); }
  function smooth(a, b, t) { var k = b === a ? 1 : Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); }
  /* दृश्य की चीज़ें: नाम हो तो नाम, वरना क्रम */
  function list() {
    var out = [], seen = {};
    C.scene.children.forEach(function (o, i) {
      if (o.isLight || o.isCamera || o.userData.overlay || (o.geometry && o.geometry.parameters && o.geometry.parameters.radius > 200)) return;
      if (!o.isMesh && !o.isGroup && !o.isObject3D) return;
      var n = o.userData.modelName || o.name || (o.isGroup ? 'group_' : 'item_') + i;
      if (seen[n]) n += '_' + i; seen[n] = 1; out.push({ id: n, o: o });
    });
    return out;
  }
  /* दो निशानों के बीच की हालत */
  function between(keys, t, base) {
    var prev = base, pt = 0;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (t >= k.t) { prev = k; pt = k.t; continue; }
      var from = Math.max(pt, k.t - (k.d == null ? 1 : k.d)), u = smooth(from, k.t, t), r = {};
      ['x', 'y', 'z', 'r', 's'].forEach(function (p) { r[p] = prev[p] + (k[p] - prev[p]) * u; });
      return r;
    }
    return prev;
  }
  function apply(t) {
    if (!C) return; load();
    /* पिछली बार का बदलाव हटाएँ, ताकि जो चीज़ कोड नहीं हिलाता वह जमा न होती रहे */
    touched.forEach(function (o) { var u = o.userData.mw; if (u && o.position.x === u.x && o.position.y === u.y && o.position.z === u.z) { var b = o.userData.mb; o.position.set(b.x, b.y, b.z); o.rotation.y = b.r; o.scale.setScalar(b.s); } });
    touched = [];
    var L = list();
    L.forEach(function (it) {
      var e = data.obj[it.id]; if (!e) return; var o = it.o;
      o.userData.mb = { x: o.position.x, y: o.position.y, z: o.position.z, r: o.rotation.y, s: o.scale.x };
      var v = between(e.keys || [], t, o.userData.mb), x = v.x, y = v.y, z = v.z, r = v.r, pose = null;
      (e.paths || []).forEach(function (p) {
        if (t < p.t0) return;
        var len = [0], i; for (i = 1; i < p.pts.length; i++) len.push(len[i - 1] + Math.hypot(p.pts[i][0] - p.pts[i - 1][0], p.pts[i][1] - p.pts[i - 1][1]));
        var d = Math.min(1, (t - p.t0) / Math.max(0.1, p.t1 - p.t0)) * len[len.length - 1], j = 1; while (j < p.pts.length - 1 && len[j] < d) j++;
        var a = p.pts[j - 1], b = p.pts[j], u = (d - len[j - 1]) / (len[j] - len[j - 1] || 1);
        x = a[0] + (b[0] - a[0]) * u; z = a[1] + (b[1] - a[1]) * u; r = Math.atan2(b[0] - a[0], b[1] - a[1]); pose = t <= p.t1 ? p.gait : 'idle';
      });
      (e.acts || []).forEach(function (a) { if (t >= a.t && !(pose === 'walk' || pose === 'run')) pose = a.name; });
      o.position.set(x, y, z); o.rotation.y = r; o.scale.setScalar(v.s); o.userData.mw = { x: x, y: y, z: z }; touched.push(o);
      if (pose) try { if (o.userData.play) o.userData.play(pose, t, 1); else if (C.app.kit.pose && o.userData.parts) C.app.kit.pose(o, pose, t, 1); } catch (err) {}
    });
    if (data.cam.length && !(ui && ui.classList.contains('on') && tool === 'camera' && !playing)) {
      var K = data.cam, a = K[0], b = K[0], i;
      for (i = 0; i < K.length; i++) { if (K[i].t <= t) a = b = K[i]; else { b = K[i]; break; } }
      var u = smooth(a.t, b.t, t), mix = function (p, q) { return p.map(function (n, j) { return n + (q[j] - n) * u; }); };
      var pos = mix(a.p, b.p), look = mix(a.l, b.l);
      C.camera.position.set(pos[0], pos[1], pos[2]); C.camera.lookAt(new T.Vector3(look[0], look[1], look[2]));
    }
  }
  /* AI या कोड के लिए: kit.model({...}) */
  function fromCode(d) { data = { obj: d.obj || {}, cam: d.cam || [] }; dataFor = C.project(); }
  function codeText() {
    var lines = ['// Modo 3D changes made by hand. Keep my original code and add this line before the end.'];
    Object.keys(data.obj).forEach(function (n) { var e = data.obj[n];
      (e.keys || []).forEach(function (k) { lines.push('// ' + n + ' is at [' + [k.x, k.y, k.z].map(function (v) { return (+v || 0).toFixed(2); }) + '] at ' + k.t.toFixed(1) + ' s'); });
      (e.paths || []).forEach(function (p) { lines.push('// ' + n + ' ' + p.gait + 's along a path from ' + p.t0.toFixed(1) + ' s to ' + p.t1.toFixed(1) + ' s'); });
      (e.acts || []).forEach(function (a) { lines.push('// ' + n + ' does "' + a.name + '" from ' + a.t.toFixed(1) + ' s'); }); });
    data.cam.forEach(function (c) { lines.push('// camera at ' + c.t.toFixed(1) + ' s: position [' + c.p.map(function (v) { return (+v || 0).toFixed(2); }) + '] looking at [' + c.l.map(function (v) { return (+v || 0).toFixed(2); }) + ']'); });
    lines.push('app.kit.model(' + JSON.stringify(data, function (k, v) { return typeof v === 'number' ? Math.round(v * 1000) / 1000 : v; }) + ');');
    return lines.join('\n');
  }
  /* ---------- स्क्रीन ---------- */
  function draw() {
    if (!ui.classList.contains('on')) return;
    if (tool === 'camera' && !playing && orbit) { var o = orbit; C.camera.position.set(o.l[0] + o.d * Math.sin(o.ph) * Math.sin(o.th), o.l[1] + o.d * Math.cos(o.ph), o.l[2] + o.d * Math.sin(o.ph) * Math.cos(o.th)); }
    C.render(now);
    if (tool === 'camera' && !playing && orbit) { C.camera.position.set(orbit.l[0] + orbit.d * Math.sin(orbit.ph) * Math.sin(orbit.th), orbit.l[1] + orbit.d * Math.cos(orbit.ph), orbit.l[2] + orbit.d * Math.sin(orbit.ph) * Math.cos(orbit.th)); C.camera.lookAt(new T.Vector3(orbit.l[0], orbit.l[1], orbit.l[2])); C.paint(); }
    $('mdTime').textContent = now.toFixed(1) + ' / ' + C.duration().toFixed(0) + ' s'; $('mdSeek').value = now / C.duration() * 1000;
    $('mdSel').textContent = sel ? sel.id : 'Tap a thing, or choose it from the list';
  }
  function free() { var d = new T.Vector3(); C.camera.getWorldDirection(d); var p = C.camera.position, dist = 6, l = p.clone().addScaledVector(d, dist), v = p.clone().sub(l); orbit = { l: [l.x, l.y, l.z], d: dist, th: Math.atan2(v.x, v.z), ph: Math.acos(v.y / dist) }; }
  function setTool(n) { tool = n; if (n === 'camera') free(); Array.prototype.forEach.call($('mdTools').children, function (b) { b.classList.toggle('on', b.dataset.t === n); }); draw(); }
  function ray(e, y) {
    var r = C.canvas.getBoundingClientRect(), k = Math.min(r.width / C.canvas.width, r.height / C.canvas.height), w = C.canvas.width * k, h = C.canvas.height * k, rc = new T.Raycaster();
    rc.setFromCamera({ x: (e.clientX - r.left - (r.width - w) / 2) / w * 2 - 1, y: 1 - (e.clientY - r.top - (r.height - h) / 2) / h * 2 }, C.camera);
    if (y == null) return rc;
    var out = new T.Vector3(); return rc.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -y), out) ? out : null;
  }
  function pick(e) {
    var L = list(), hits = ray(e).intersectObjects(L.map(function (i) { return i.o; }), true);
    for (var h = 0; h < hits.length; h++) { var x = hits[h].object; while (x.parent && x.parent !== C.scene) x = x.parent; var f = L.filter(function (i) { return i.o === x; })[0];
      if (f) { var b = new T.Box3().setFromObject(x); if (b.max.x - b.min.x < 30) return f; } }
    return null;
  }
  function entry(id) { return data.obj[id] || (data.obj[id] = { keys: [], paths: [], acts: [] }); }
  function setKey(change) {
    if (!sel) { C.toast('Choose a thing first'); return; }
    var e = entry(sel.id), o = sel.o, k = { t: now, d: 1, x: o.position.x, y: o.position.y, z: o.position.z, r: o.rotation.y, s: o.scale.x };
    change(k); e.keys = (e.keys || []).filter(function (q) { return Math.abs(q.t - now) > 0.05; }); e.keys.push(k); e.keys.sort(function (a, b) { return a.t - b.t; }); store(); draw();
  }
  function build() {
    ui = mk('div', 'md', '<header><button id="mdX">←</button><b id="mdSel"></b><select id="mdList"></select></header><div id="mdStage"></div><div class="r"><button id="mdPlay">▶</button><input type="range" id="mdSeek" min="0" max="1000" value="0"><span id="mdTime"></span></div><div class="r" id="mdTools"></div><div class="r" id="mdObj"></div><div class="r" id="mdAct"></div><pre id="mdCode"></pre><div class="r" id="mdEnd"></div>', document.body);
    function btn(row, text, fn, t) { var b = mk('button', null, text, $(row)); if (t) b.dataset.t = t; b.onclick = fn; return b; }
    btn('mdTools', '✋ Move', function () { setTool('move'); }, 'move'); btn('mdTools', '✏️ Draw path', function () { if (!sel) return C.toast('Choose who should walk first'); setTool('path'); C.toast('Draw on the ground with your finger'); }, 'path'); btn('mdTools', '🎥 Camera', function () { setTool('camera'); }, 'camera');
    btn('mdTools', '📍 Set camera here', function () { if (tool !== 'camera') return setTool('camera'); remember(); var p = C.camera.position, l = orbit.l; data.cam = data.cam.filter(function (c) { return Math.abs(c.t - now) > 0.05; }); data.cam.push({ t: now, p: [p.x, p.y, p.z], l: l.slice() }); data.cam.sort(function (a, b) { return a.t - b.t; }); store(); show(); C.toast('Camera saved at ' + now.toFixed(1) + ' s'); });
    [['⟲', function (k) { k.r -= 0.4; }], ['⟳', function (k) { k.r += 0.4; }], ['▲', function (k) { k.y += 0.2; }], ['▼', function (k) { k.y -= 0.2; }], ['＋', function (k) { k.s *= 1.15; }], ['－', function (k) { k.s /= 1.15; }]].forEach(function (a) { btn('mdObj', a[0], function () { remember(); setKey(a[1]); show(); }); });
    ['walk', 'run', 'sit', 'idle', 'wave', 'point'].forEach(function (n) { btn('mdAct', n, function () { if (!sel) return C.toast('Choose a character first'); if (!sel.o.userData.play && !sel.o.userData.parts) return C.toast('This thing has no ready actions'); remember(); var e = entry(sel.id); e.acts = (e.acts || []).filter(function (a) { return Math.abs(a.t - now) > 0.05; }); e.acts.push({ t: now, name: n }); e.acts.sort(function (a, b) { return a.t - b.t; }); store(); show(); draw(); }); });
    btn('mdEnd', '↶ Undo', function () { if (!undo.length) return C.toast('Nothing to undo'); data = JSON.parse(undo.pop()); store(); show(); draw(); });
    btn('mdEnd', 'Reset', function () { remember(); if (sel) delete data.obj[sel.id]; else data = blank(); store(); show(); draw(); });
    btn('mdEnd', 'Copy for AI', function () { C.copy(codeText()); });
    btn('mdEnd', 'Video', function () { close(); C.makeVideo(); });
    $('mdX').onclick = close;
    $('mdList').onchange = function () { var v = this.value; sel = list().filter(function (i) { return i.id === v; })[0] || null; draw(); };
    $('mdSeek').oninput = function () { playing = false; $('mdPlay').textContent = '▶'; now = this.value / 1000 * C.duration(); draw(); };
    $('mdPlay').onclick = function () {
      playing = !playing; this.textContent = playing ? '⏸' : '▶'; var last = performance.now();
      (function loop(t) { if (!playing || !ui.classList.contains('on')) return; var n = t || performance.now(); now += Math.max(0, n - last) / 1000; last = n; if (now >= C.duration()) { now = 0; } draw(); requestAnimationFrame(loop); })();
    };
    var st = $('mdStage'), down = null;
    st.onpointerdown = function (e) {
      if (playing) return; st.setPointerCapture(e.pointerId); down = { x: e.clientX, y: e.clientY, moved: false };
      if (tool === 'path' && sel) { var p = ray(e, sel.o.position.y); drawing = p ? [[sel.o.position.x, sel.o.position.z], [p.x, p.z]] : null; }
      if (tool === 'move') { var f = pick(e); if (f) sel = f; if (sel) { remember(); var q = ray(e, sel.o.position.y); down.off = q ? [sel.o.position.x - q.x, sel.o.position.z - q.z] : null; down.on = !!f; } draw(); }
    };
    st.onpointermove = function (e) {
      if (!down) return; var dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.hypot(dx, dy) > 6) down.moved = true;
      if (tool === 'camera' && orbit) { orbit.th -= dx * 0.008; orbit.ph = Math.max(0.1, Math.min(3, orbit.ph - dy * 0.008)); down.x = e.clientX; down.y = e.clientY; draw(); }
      else if (tool === 'path' && drawing) { var p = ray(e, sel.o.position.y), l = drawing[drawing.length - 1]; if (p && Math.hypot(p.x - l[0], p.z - l[1]) > 0.3) drawing.push([p.x, p.z]); }
      else if (tool === 'move' && down.on && down.moved && down.off) { var q = ray(e, sel.o.position.y); if (q) { sel.o.position.x = q.x + down.off[0]; sel.o.position.z = q.z + down.off[1]; C.paint(); } }
    };
    st.onpointerup = st.onpointercancel = function () {
      if (tool === 'move' && down && down.on && down.moved) { var x = sel.o.position.x, z = sel.o.position.z; setKey(function (k) { k.x = x; k.z = z; }); show(); }
      if (tool === 'path' && drawing && drawing.length > 1) {
        var len = 0; for (var i = 1; i < drawing.length; i++) len += Math.hypot(drawing[i][0] - drawing[i - 1][0], drawing[i][1] - drawing[i - 1][1]);
        var gait = len > 8 ? 'run' : 'walk'; remember(); var en = entry(sel.id); en.paths = (en.paths || []).filter(function (p) { return Math.abs(p.t0 - now) > 0.05; });
        en.paths.push({ t0: now, t1: now + Math.max(1, len / (gait === 'run' ? 4.5 : 1.6)), pts: drawing, gait: gait }); en.paths.sort(function (a, b) { return a.t0 - b.t0; }); store(); show(); C.toast('Path added: ' + gait); setTool('move');
      }
      drawing = null; down = null;
    };
    var zoom = function (f) { if (tool !== 'camera') setTool('camera'); orbit.d = Math.max(0.5, orbit.d * f); draw(); };
    btn('mdTools', '🔍＋', function () { zoom(0.82); }); btn('mdTools', '🔍－', function () { zoom(1.22); });
  }
  function show() { $('mdCode').textContent = Object.keys(data.obj).length || data.cam.length ? codeText() : '// Your changes will appear here'; }
  var home = null, next = null;
  function open() {
    if (!C.idle()) return C.toast('Let the video finish first');
    C.toast('Opening the scene…');
    C.prepare().then(function () {
      load(); if (!ui) build(); var stage = C.stage; home = stage.parentNode; next = stage.nextSibling; $('mdStage').appendChild(stage); stage.classList.add('inmodel'); ui.classList.add('on');
      sel = null; now = 0; var s = $('mdList'); s.textContent = ''; mk('option', null, 'Things…', s).value = ''; list().forEach(function (i) { mk('option', null, i.id, s).value = i.id; });
      setTool('move'); show();
    }, function (e) { C.toast('Could not open the scene: ' + e.message); });
  }
  function close() { playing = false; if (!ui || !ui.classList.contains('on')) return; ui.classList.remove('on'); C.stage.classList.remove('inmodel'); home.insertBefore(C.stage, next); C.changed(); }
  function init(core) {
    C = core; T = core.THREE;
    C.app.kit.model = fromCode;
    var reset = C.app.kit._reset; C.app.kit._reset = function () { if (reset) reset.apply(this, arguments); dataFor = null; };
    var make = C.app.character;
    if (make) C.app.character = function (name) { var c = make.apply(this, arguments); if (c && c.root) { c.root.userData.play = c.play && function (a, t, s) { c.play(a, t, s); }; c.root.userData.modelName = name; } return c; };
    var css = mk('style', null, '#md{display:none;position:fixed;inset:0;z-index:46;background:#12141b;flex-direction:column;gap:6px;padding:8px;overflow:auto}#md.on{display:flex}#md header,#md .r{display:flex;gap:5px;align-items:center}#md header b{flex:1;font-size:13px;overflow:hidden;white-space:nowrap}#md select{max-width:40%;background:#232734;color:#f2f3f7;border:0;border-radius:10px;padding:8px}#md button{background:#232734;color:#f2f3f7;border:0;border-radius:10px;min-height:38px;padding:0 6px;font-size:12px}#md .r button{flex:1}#md button.on{background:#ffb020;color:#1b1200}#md #mdPlay{flex:none;width:46px}#mdSeek{flex:1}#mdTime{font-size:12px}#mdStage{height:44dvh;flex:none;touch-action:none}#mdStage .stage{height:100%!important;width:100%}#mdStage .stage>*:not(canvas){display:none!important}#mdStage canvas{width:100%;height:100%;object-fit:contain;display:block!important}#mdCode{margin:0;background:#0b0d12;border-radius:10px;padding:8px;font-size:11px;min-height:48px;max-height:12dvh;overflow:auto;white-space:pre-wrap;user-select:text}', document.head);
    var lib = $('goLib'); if (lib) { var b = mk('button', 'goModel', '🎬 Model'); b.className = 'full-w'; lib.parentNode.insertBefore(b, lib.nextSibling); b.onclick = function () { C.closeDrawer(); open(); }; }
  }
  window.ModoModel = { init: init, apply: apply, back: function () { if (ui && ui.classList.contains('on')) { close(); return true; } return false; }, sig: function () { try { return localStorage.getItem(key()) || ''; } catch (e) { return ''; } }, code: codeText };
})();
