/* Modo 3D - MODEL: पूरा सेट एक साथ। ब्लॉक, जगह, नाम, कैमरे के ठिकाने, रास्ता, "उठाओ-रखो"।
   बदलाव मूल कोड से अलग रहते हैं; झलक, Save और Render में लगते हैं। */
(function () {
  'use strict';
  var C, T, data = blank(), dataFor = null, ui, sel = '', tab = 'things', drag = 'look', now = 0, playing = false, undo = [], redo = [], ren, win, view, orb, path = null, blocks = {}, touched = [], grey;
  function blank() { return { set: {}, blocks: [], cam: [], paths: [], tasks: [] }; }
  function fix(d) { var b = blank(); Object.keys(b).forEach(function (k) { if (d && d[k]) b[k] = d[k]; }); return b; }
  function $(id) { return document.getElementById(id); }
  function mk(tag, parent, text, id) { var e = document.createElement(tag); if (text) e.textContent = text; if (id) e.id = id; if (parent) parent.appendChild(e); return e; }
  function V(a) { return new T.Vector3(a[0], a[1], a[2]); }
  function key() { return 'model2_' + C.project(); }
  function load() { if (dataFor === C.project()) return; dataFor = C.project(); undo = []; redo = []; try { data = fix(JSON.parse(localStorage.getItem(key()))); } catch (e) { data = blank(); } }
  function change(fn) { undo.push(JSON.stringify(data)); if (undo.length > 60) undo.shift(); redo = []; fn(); save(); }
  function save() { try { localStorage.setItem(key(), JSON.stringify(data)); } catch (e) { C.toast('Could not save'); } C.changed(); refresh(); }
  function ease(k) { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); }
  function list() {
    var out = [], seen = {};
    C.scene.children.forEach(function (o, i) {
      if (o.isLight || o.isCamera || !(o.isMesh || o.isGroup) || (o.geometry && o.geometry.parameters && o.geometry.parameters.radius > 200)) return;
      var n = o.userData.modelName || o.name || (o.isGroup ? 'group_' : 'item_') + i; if (seen[n]) n += '_' + i; seen[n] = 1; out.push({ id: n, o: o });
    });
    return out;
  }
  function find(id) { var f = list().filter(function (i) { return i.id === id; })[0]; return f ? f.o : null; }
  function syncBlocks() {
    var live = {};
    data.blocks.forEach(function (b) {
      var m = blocks[b.id]; live[b.id] = 1;
      if (!m) { var g = b.type === 'round' ? new T.CylinderGeometry(1, 1, 1, 24) : new T.BoxGeometry(2, 1, 2); m = blocks[b.id] = new T.Mesh(g, new T.MeshStandardMaterial({ color: b.type === 'road' ? 0xb99a6b : b.type === 'round' ? 0x6fae7a : 0xd9a06b })); m.userData.modelName = b.id; }
      if (m.parent !== C.scene) C.scene.add(m);
      m.position.set(b.x, b.y, b.z); m.rotation.y = b.r; if (b.type === 'road') m.scale.set(b.s * 0.6, 0.05, b.s * 3); else m.scale.set(b.s, b.s, b.s);
    });
    Object.keys(blocks).forEach(function (id) { if (!live[id]) { C.scene.remove(blocks[id]); delete blocks[id]; } });
  }
  function pose(o, name, t) { try { if (o.userData.play) o.userData.play(name, t, 1); else if (o.userData.parts && C.app.kit.pose) C.app.kit.pose(o, name, t, 1); } catch (e) {} }
  function put(o, x, y, z, r) { o.position.set(x, y, z); if (r != null) o.rotation.y = r; }
  function apply(t) {
    if (!C) return; load(); syncBlocks();
    touched.forEach(function (q) { q.o.position.copy(q.p); q.o.rotation.y = q.r; q.o.scale.copy(q.s); }); touched = [];
    function keep(o) { if (!touched.some(function (q) { return q.o === o; })) touched.push({ o: o, p: o.position.clone(), r: o.rotation.y, s: o.scale.clone() }); }
    Object.keys(data.set).forEach(function (id) { var o = find(id), k = data.set[id]; if (!o || k.x == null) return; keep(o); put(o, k.x, k.y, k.z, k.r); o.scale.setScalar(k.s); });
    data.paths.forEach(function (p) {
      var o = find(p.who); if (!o || t < p.t0) return; keep(o);
      var len = [0], i; for (i = 1; i < p.pts.length; i++) len.push(len[i - 1] + Math.hypot(p.pts[i][0] - p.pts[i - 1][0], p.pts[i][1] - p.pts[i - 1][1]));
      var d = Math.min(1, (t - p.t0) / Math.max(0.1, p.t1 - p.t0)) * len[len.length - 1], j = 1; while (j < p.pts.length - 1 && len[j] < d) j++;
      var a = p.pts[j - 1], b = p.pts[j], u = (d - len[j - 1]) / (len[j] - len[j - 1] || 1);
      put(o, a[0] + (b[0] - a[0]) * u, o.position.y, a[1] + (b[1] - a[1]) * u, Math.atan2(b[0] - a[0], b[1] - a[1])); pose(o, t <= p.t1 ? 'walk' : 'idle', t);
    });
    /* उठाओ-रखो: चलो (2 से.) → झुको (0.7) → ले जाओ (2.5) → रखो (0.7) */
    data.tasks.forEach(function (q) {
      var man = find(q.who), thing = find(q.what), u = t - q.t; if (!man || !thing || u < 0) return; keep(man); keep(thing);
      var home = man.position.clone(), A = thing.position.clone(), B = V(q.to);
      function near(p, from) { var d = p.clone().sub(from).setY(0).normalize(); return p.clone().addScaledVector(d, -0.45).setY(home.y); }
      var at = near(A, home), end = near(B, at), k, face = function (a, b) { return Math.atan2(b.x - a.x, b.z - a.z); };
      if (u < 2) { k = ease(u / 2); man.position.lerpVectors(home, at, k); man.rotation.y = face(home, A); pose(man, 'walk', t); }
      else if (u < 2.7) { put(man, at.x, at.y, at.z, face(at, A)); pose(man, 'crouch', t); }
      else if (u < 5.2) { k = ease((u - 2.7) / 2.5); man.position.lerpVectors(at, end, k); man.rotation.y = face(at, B); pose(man, 'walk', t); thing.position.copy(man.position).add(new T.Vector3(Math.sin(man.rotation.y) * 0.35, 0.95, Math.cos(man.rotation.y) * 0.35)); }
      else { put(man, end.x, end.y, end.z, face(end, B)); pose(man, 'idle', t); k = ease((u - 5.2) / 0.7); var from = end.clone().add(new T.Vector3(0, 0.95, 0)); thing.position.lerpVectors(from, B, k); }
    });
    var K = data.cam; if (!K.length) return;
    var a = K[0], b = K[0]; for (var i = 0; i < K.length; i++) { if (K[i].t <= t) a = b = K[i]; else { b = K[i]; break; } }
    var k2 = b === a || b.cut ? 0 : ease((t - a.t) / (b.t - a.t || 1)), mix = function (p, r) { return p.map(function (n, j) { return n + (r[j] - n) * k2; }); };
    C.camera.position.copy(V(mix(a.p, b.p))); C.camera.lookAt(V(mix(a.l, b.l))); C.camera.fov = a.fov + (b.fov - a.fov) * k2; C.camera.updateProjectionMatrix();
  }
  /* कोने की खिड़की वाला कैमरा: पट्टियों से */
  var shot = { zoom: 45, ang: 0, h: 1.6, dist: 6 };
  function target() { var o = find(sel); if (!o) return orb.c.clone(); var b = new T.Box3().setFromObject(o); return b.getCenter(new T.Vector3()); }
  function draft() { var c = target(), a = shot.ang * Math.PI / 180; return { p: [c.x + Math.sin(a) * shot.dist, shot.h, c.z + Math.cos(a) * shot.dist], l: [c.x, c.y, c.z], fov: shot.zoom }; }
  function paint() {
    if (!ui || !ui.classList.contains('on')) return;
    C.render(now);
    var cv = ren.domElement, w = cv.clientWidth, h = cv.clientHeight, pr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.floor(w * pr)) { ren.setPixelRatio(pr); ren.setSize(w, h, false); }
    view.aspect = w / h || 1; view.updateProjectionMatrix();
    view.position.set(orb.c.x + orb.d * Math.sin(orb.ph) * Math.sin(orb.th), orb.c.y + orb.d * Math.cos(orb.ph), orb.c.z + orb.d * Math.sin(orb.ph) * Math.cos(orb.th)); view.lookAt(orb.c);
    var vc = C.camera.clone(); if (tab === 'edit' && !playing) { var s = draft(); vc.position.copy(V(s.p)); vc.lookAt(V(s.l)); vc.fov = s.fov; }
    vc.aspect = C.canvas.width / C.canvas.height; vc.updateProjectionMatrix(); vc.updateMatrixWorld();
    var fr = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(vc.projectionMatrix, vc.matrixWorldInverse)), back = [], hidden = [], L = list();
    C.scene.traverse(function (x) { if (!x.visible) { hidden.push(x); x.visible = true; } });
    var bg = C.scene.fog; C.scene.fog = null;
    if (tab === 'edit') { win.style.display = ''; win.width = 270; win.height = Math.round(270 / vc.aspect); var ww = win.width, wh = win.height; ren.setSize(ww, wh, false); ren.setPixelRatio(1); ren.setSize(ww, wh, false); ren.render(C.scene, vc); win.getContext('2d').drawImage(cv, 0, 0, ww, wh); ren.setPixelRatio(pr); ren.setSize(w, h, false); } else win.style.display = 'none';
    L.forEach(function (it) {
      var b = new T.Box3().setFromObject(it.o); if (tab !== 'edit' || b.isEmpty() || fr.intersectsBox(b)) return;
      it.o.traverse(function (m) { if (m.isMesh) { back.push([m, m.material]); m.material = grey; } });
    });
    var marks = new T.Group(), o = find(sel);
    if (o) marks.add(new T.BoxHelper(o, 0xffb020));
    data.cam.forEach(function (c, i) { var m = new T.Mesh(new T.ConeGeometry(0.3, 0.6, 4), new T.MeshBasicMaterial({ color: 0xffb020, depthTest: false })); m.position.copy(V(c.p)); m.lookAt(V(c.l)); m.rotateX(Math.PI / 2); m.scale.setScalar(1 + i * 0.15); marks.add(m); });
    function line(pts, col) { if (pts.length > 1) marks.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: col, depthTest: false }))); }
    line(data.cam.map(function (c) { return V(c.p); }), 0xffffff);
    data.paths.map(function (p) { return p.pts; }).concat(path ? [path] : []).forEach(function (pts) { line(pts.map(function (p) { return new T.Vector3(p[0], 0.15, p[1]); }), 0xff3355); });
    data.tasks.forEach(function (q) { var x = find(q.what); if (x) line([x.position.clone(), V(q.to)], 0x33ddff); });
    C.scene.add(marks); ren.render(C.scene, view); C.scene.remove(marks);
    back.forEach(function (q) { q[0].material = q[1]; }); hidden.forEach(function (x) { x.visible = false; }); C.scene.fog = bg;
    $('mdTime').textContent = now.toFixed(1) + ' s';
  }
  function num(v) { return Math.round(v * 100) / 100; }
  function codeText() {
    var out = ['// MODEL MAP made by me. Build a beautiful scene on exactly this layout (metres, y = height).'];
    data.blocks.forEach(function (b) { out.push('// block "' + ((data.set[b.id] || {}).note || b.type) + '" at [' + [num(b.x), num(b.z)] + '], size ' + num(b.s * 2) + ', turned ' + num(b.r)); });
    Object.keys(data.set).forEach(function (id) { var k = data.set[id]; if (id.indexOf('block_') !== 0) out.push('// ' + id + (k.note ? ' = "' + k.note + '"' : '') + (k.x != null ? ' at [' + [num(k.x), num(k.y), num(k.z)] + '], turned ' + num(k.r) : '')); });
    data.cam.forEach(function (c, i) { out.push('// camera spot ' + (i + 1) + ' at ' + c.t + ' s (' + (c.cut ? 'hard cut' : 'smooth move') + '): position [' + c.p.map(num) + '], looks at [' + c.l.map(num) + '], fov ' + c.fov); });
    data.paths.forEach(function (p) { out.push('// ' + p.who + ' walks from ' + num(p.t0) + ' s to ' + num(p.t1) + ' s along [' + p.pts.map(function (q) { return '[' + q.map(num) + ']'; }).join(',') + ']'); });
    data.tasks.forEach(function (q) { out.push('// at ' + q.t + ' s ' + q.who + ' picks up ' + q.what + ' and puts it at [' + q.to.map(num) + ']'); });
    out.push('app.kit.model(' + JSON.stringify(data) + ');'); return out.join('\n');
  }
  function btn(p, text, fn, on) { var b = mk('button', p, text); b.onclick = fn; if (on) b.className = 'on'; return b; }
  function row(p) { var d = mk('div', p); d.className = 'r'; return d; }
  function pickRow(p, label, value, fn) { var s = mk('select', p); mk('option', s, label).value = ''; list().forEach(function (i) { mk('option', s, ((data.set[i.id] || {}).note || i.id)).value = i.id; }); s.value = value; s.onchange = function () { fn(s.value); }; return s; }
  function tip(t) { $('mdTip').textContent = '👉 ' + t; }
  var task = { who: '', what: '', where: '' };
  function entry() { var o = find(sel); if (!o) return null; var k = data.set[sel] || (data.set[sel] = {}); if (k.x == null) { k.x = o.position.x; k.y = o.position.y; k.z = o.position.z; k.r = o.rotation.y; k.s = o.scale.x; } return k; }
  function nudge(fn) { if (!find(sel)) return C.toast('Choose a thing from the list first'); change(function () { var b = data.blocks.filter(function (q) { return q.id === sel; })[0]; fn(b || entry()); }); }
  function refresh() {
    if (!ui) return; var P = $('mdPanel'); P.textContent = '';
    Array.prototype.forEach.call($('mdTabs').children, function (b) { b.className = b.dataset.t === tab ? 'on' : ''; });
    if (tab === 'things') {
      tip(sel ? 'Only "' + sel + '" will move. Choose Move, then drag.' : 'Choose a thing from the list. Drag to look around.');
      var r = row(P); pickRow(r, 'Choose a thing…', sel, function (v) { sel = v; refresh(); }); btn(r, '✎ Name', function () { if (!sel) return; var n = prompt('What is this? (house, cow shed, road…)', (data.set[sel] || {}).note || ''); if (n !== null) change(function () { (data.set[sel] || (data.set[sel] = {})).note = n.trim(); }); });
      r = row(P); btn(r, '👁 Look', function () { drag = 'look'; refresh(); }, drag === 'look'); btn(r, '✥ Move', function () { drag = 'move'; refresh(); }, drag === 'move'); btn(r, '⟳', function () { nudge(function (k) { k.r += Math.PI / 8; }); }); btn(r, '▲', function () { nudge(function (k) { k.y += 0.2; }); }); btn(r, '▼', function () { nudge(function (k) { k.y -= 0.2; }); }); btn(r, '＋', function () { nudge(function (k) { k.s *= 1.15; }); }); btn(r, '－', function () { nudge(function (k) { k.s /= 1.15; }); });
      r = row(P); [['box', '＋ Square'], ['round', '＋ Round'], ['road', '＋ Road']].forEach(function (a) { btn(r, a[1], function () { var id = 'block_' + Date.now().toString(36); change(function () { data.blocks.push({ id: id, type: a[0], x: num(orb.c.x), y: a[0] === 'road' ? 0.03 : 0.5, z: num(orb.c.z), r: 0, s: 1 }); }); sel = id; drag = 'move'; paint(); refresh(); }); });
      btn(r, '🗑', function () { if (sel.indexOf('block_') !== 0) return C.toast('Only your own blocks can be removed'); change(function () { data.blocks = data.blocks.filter(function (b) { return b.id !== sel; }); delete data.set[sel]; sel = ''; }); });
    } else if (tab === 'edit') {
      tip('The small window shows what the video camera sees. Set the sliders, then add a spot.');
      var t = row(P); pickRow(t, 'Camera looks at…', sel, function (v) { sel = v; refresh(); });
      [['Zoom', 'zoom', 15, 80, 1], ['Angle', 'ang', 0, 360, 5], ['Height', 'h', 0.2, 20, 0.1], ['Distance', 'dist', 1, 40, 0.5]].forEach(function (a) { var l = mk('label', P, a[0]), i = mk('input', l); i.type = 'range'; i.min = a[2]; i.max = a[3]; i.step = a[4]; i.value = a[1] === 'zoom' ? 95 - shot.zoom : shot[a[1]]; i.oninput = function () { shot[a[1]] = a[1] === 'zoom' ? 95 - i.value : +i.value; paint(); }; });
      var r1 = row(P); [['Whole set', 45, 30, 12, 22], ['Half body', 40, 0, 1.6, 4], ['Face', 30, 0, 1.6, 1.8], ['From top', 45, 0, 20, 4]].forEach(function (a) { btn(r1, a[0], function () { shot = { zoom: a[1], ang: a[2], h: a[3], dist: a[4] }; refresh(); paint(); }); });
      var r2 = row(P); btn(r2, '📍 Add spot at ' + now.toFixed(1) + ' s', function () { var s = draft(); s.t = num(now); s.cut = false; change(function () { data.cam = data.cam.filter(function (c) { return Math.abs(c.t - s.t) > 0.05; }); data.cam.push(s); data.cam.sort(function (a, b) { return a.t - b.t; }); }); });
      var r3 = row(P); data.cam.forEach(function (c, i) { btn(r3, (i + 1) + ' · ' + c.t + 's ' + (c.cut ? '✂' : '〰'), function () { now = c.t; var d = V(c.p).sub(V(c.l)); shot = { zoom: c.fov, ang: (Math.atan2(d.x, d.z) * 180 / Math.PI + 360) % 360, h: c.p[1], dist: Math.hypot(d.x, d.z) }; $('mdSeek').value = now / C.duration() * 1000; paint(); if (confirm('Spot ' + (i + 1) + ': OK = switch smooth/cut, Cancel = keep')) change(function () { c.cut = !c.cut; }); else refresh(); }); });
      var r4 = row(P); btn(r4, '✏️ Draw walking path', function () { if (!find(sel)) return C.toast('Choose who walks in the list above'); drag = 'path'; tip('Draw on the ground with your finger.'); });
      var r5 = row(P); [['who', 'Who…'], ['what', 'What…'], ['where', 'On what…']].forEach(function (a) { pickRow(r5, a[1], task[a[0]], function (v) { task[a[0]] = v; }); });
      btn(row(P), '✓ Add: pick up and put (starts at ' + now.toFixed(1) + ' s)', function () {
        var seat = find(task.where), thing = find(task.what); if (!find(task.who) || !thing || !seat) return C.toast('Choose who, what and where');
        C.render(now); var s = new T.Box3().setFromObject(seat), b = new T.Box3().setFromObject(thing), c = s.getCenter(new T.Vector3());
        change(function () { data.tasks.push({ t: num(now), who: task.who, what: task.what, to: [num(c.x), num(s.max.y + thing.position.y - b.min.y), num(c.z)] }); });
      });
    } else {
      tip('Copy this and give it to the AI, or keep it: the changes already work in your video.');
      mk('pre', P, codeText()); var c = row(P); btn(c, '📋 Copy code', function () { C.copy(codeText()); }); btn(c, '🎬 Make video', function () { close(); C.makeVideo(); });
    }
    paint();
  }
  function build() {
    ui = mk('div', document.body, '', 'md'); var top = row(ui);
    btn(top, '←', close); btn(top, '↶ Undo', function () { if (!undo.length) return C.toast('Nothing to undo'); redo.push(JSON.stringify(data)); data = fix(JSON.parse(undo.pop())); save(); });
    btn(top, '↷ Redo', function () { if (!redo.length) return C.toast('Nothing to redo'); undo.push(JSON.stringify(data)); data = fix(JSON.parse(redo.pop())); save(); });
    btn(top, 'Reset', function () { if (confirm('Remove all Model changes of this project?')) change(function () { data = blank(); }); });
    var tabs = row(ui); tabs.id = 'mdTabs'; [['things', 'Things'], ['edit', 'Edit'], ['code', 'Code']].forEach(function (a) { btn(tabs, a[1], function () { tab = a[0]; drag = 'look'; refresh(); }).dataset.t = a[0]; });
    mk('div', ui, '', 'mdTip'); var st = mk('div', ui, '', 'mdStage'); var cv = mk('canvas', st); win = mk('canvas', st, '', 'mdWin');
    var tl = row(ui); var play = btn(tl, '▶', function () {
      playing = !playing; play.textContent = playing ? '⏸' : '▶'; var last = performance.now(); if (now >= C.duration() - 0.1) now = 0;
      (function loop() { if (!playing || !ui.classList.contains('on')) return; var n = performance.now(); now = Math.min(C.duration(), now + (n - last) / 1000); last = n; $('mdSeek').value = now / C.duration() * 1000; paint(); if (now >= C.duration()) { playing = false; play.textContent = '▶'; return; } requestAnimationFrame(loop); })();
    }); play.id = 'mdPlay';
    var seek = mk('input', tl, '', 'mdSeek'); seek.type = 'range'; seek.min = 0; seek.max = 1000; seek.value = 0; seek.oninput = function () { playing = false; play.textContent = '▶'; now = seek.value / 1000 * C.duration(); paint(); }; seek.onchange = refresh; mk('span', tl, '', 'mdTime');
    mk('div', ui, '', 'mdPanel');
    ren = new T.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true }); view = new T.PerspectiveCamera(50, 1, 0.1, 2000); grey = new T.MeshBasicMaterial({ color: 0x9a9da6, transparent: true, opacity: 0.55 });
    var pts = {}, gap = 0, off = null, moving = null;
    function ground(e, y) { var r = cv.getBoundingClientRect(), rc = new T.Raycaster(); rc.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: 1 - (e.clientY - r.top) / r.height * 2 }, view); var p = new T.Vector3(); return rc.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -y), p) ? p : null; }
    cv.onpointerdown = function (e) {
      cv.setPointerCapture(e.pointerId); pts[e.pointerId] = { x: e.clientX, y: e.clientY }; gap = 0; var o = find(sel);
      if (drag === 'move' && o) { var p = ground(e, o.position.y); if (p) { off = [o.position.x - p.x, o.position.z - p.z]; moving = { o: o }; } }
      if (drag === 'path' && o) { var q = ground(e, o.position.y); path = q ? [[o.position.x, o.position.z], [q.x, q.z]] : null; }
    };
    cv.onpointermove = function (e) {
      var a = pts[e.pointerId]; if (!a) return; var dx = e.clientX - a.x, dy = e.clientY - a.y; a.x = e.clientX; a.y = e.clientY; var k = Object.keys(pts);
      if (k.length > 1) { var p = pts[k[0]], q = pts[k[1]], d = Math.hypot(p.x - q.x, p.y - q.y); if (gap) orb.d = Math.max(2, orb.d * gap / d); gap = d; path = null; moving = null; }
      else if (moving) { var g = ground(e, moving.o.position.y); if (g) { moving.x = g.x + off[0]; moving.z = g.z + off[1]; moving.o.position.x = moving.x; moving.o.position.z = moving.z; ren.render(C.scene, view); return; } }
      else if (path) { var h = ground(e, 0), l = path[path.length - 1]; if (h && Math.hypot(h.x - l[0], h.z - l[1]) > 0.3) path.push([h.x, h.z]); }
      else if (drag === 'look') { orb.th -= dx * 0.008; orb.ph = Math.max(0.1, Math.min(1.5, orb.ph - dy * 0.008)); }
      if (!playing) paint();
    };
    cv.onpointerup = cv.onpointercancel = function (e) {
      delete pts[e.pointerId]; gap = 0;
      if (moving && moving.x != null) { var m = moving; nudge(function (k) { k.x = m.x; k.z = m.z; }); }
      if (path && path.length > 1) { var len = 0, p = path; for (var i = 1; i < p.length; i++) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); path = null; drag = 'look'; change(function () { data.paths = data.paths.filter(function (q) { return !(q.who === sel && Math.abs(q.t0 - now) < 0.05); }); data.paths.push({ who: sel, t0: num(now), t1: num(now + Math.max(1, len / 1.6)), pts: p }); }); }
      path = null; moving = null;
    };
  }
  function open() {
    if (!C.idle()) return C.toast('Let the video finish first');
    C.toast('Opening the set…');
    C.prepare().then(function () {
      load(); if (!ui) build(); ui.classList.add('on'); sel = ''; tab = 'things'; drag = 'look'; now = 0; $('mdSeek').value = 0; C.render(0);
      var box = new T.Box3(); list().forEach(function (i) { var b = new T.Box3().setFromObject(i.o); if (!b.isEmpty() && b.max.x - b.min.x < 40) box.union(b); });
      var c = box.isEmpty() ? new T.Vector3() : box.getCenter(new T.Vector3()), size = box.isEmpty() ? 10 : box.getSize(new T.Vector3()).length();
      orb = { c: c, d: Math.max(8, size * 1.1), th: 0.6, ph: 0.9 }; refresh();
    }, function (e) { C.toast('Could not open the set: ' + e.message); });
  }
  function close() { playing = false; if (!ui || !ui.classList.contains('on')) return; ui.classList.remove('on'); C.changed(); }
  function init(core) {
    C = core; T = core.THREE;
    C.app.kit.model = function (d) { data = fix(d); dataFor = C.project(); };
    var reset = C.app.kit._reset; C.app.kit._reset = function () { if (reset) reset.apply(this, arguments); dataFor = null; blocks = {}; touched = []; };
    var make = C.app.character;
    if (make) C.app.character = function (name) { var c = make.apply(this, arguments); if (c && c.root) { c.root.userData.play = c.play && function (a, t, s) { c.play(a, t, s); }; c.root.userData.modelName = name; } return c; };
    mk('style', document.head, '#md{display:none;position:fixed;inset:0;z-index:46;background:#12141b;flex-direction:column;gap:5px;padding:6px}#md.on{display:flex}#md .r{display:flex;gap:4px;align-items:center;flex:none}#md button,#md select{background:#232734;color:#f2f3f7;border:0;border-radius:10px;min-height:36px;padding:0 4px;font-size:12px;min-width:0}#md .r button,#md .r select{flex:1}#md button.on{background:#ffb020;color:#1b1200}#md #mdPlay{flex:none;width:44px}#mdSeek{flex:1}#mdTime{font-size:12px}#mdTip{background:#1f2a44;border-radius:8px;padding:5px 8px;font-size:12px;flex:none}#mdStage{flex:1;min-height:36dvh;position:relative}#mdStage canvas{position:absolute;inset:0;width:100%;height:100%;border-radius:12px;touch-action:none;background:#9fc4e8}#mdStage #mdWin{inset:auto;right:6px;top:6px;width:auto;height:auto;max-width:34%;max-height:55%;border:2px solid #fff}#mdPanel{flex:none;max-height:34dvh;overflow:auto;display:flex;flex-direction:column;gap:5px}#md label{display:flex;gap:6px;align-items:center;font-size:12px}#md label input{flex:1}#md pre{margin:0;background:#0b0d12;border-radius:10px;padding:8px;font-size:11px;white-space:pre-wrap;user-select:text;max-height:24dvh;overflow:auto}');
    var lib = $('goLib'); if (lib) { var b = mk('button', null, '🎬 Model', 'goModel'); b.className = 'full-w'; lib.parentNode.insertBefore(b, lib.nextSibling); b.onclick = function () { C.closeDrawer(); open(); }; }
  }
  window.ModoModel = { init: init, apply: apply, back: function () { if (ui && ui.classList.contains('on')) { close(); return true; } return false; }, sig: function () { try { return localStorage.getItem(key()) || ''; } catch (e) { return ''; } }, code: codeText };
})();
