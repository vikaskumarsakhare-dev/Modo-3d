/* सार्वभौमिक कार्टून पैक: kit.x = X.  हर आदेश कोड में एक बार लिखें। क्रम: पहले मुद्रा/चलना, फिर हाथ के काम (kit.work)। */
(window.ModoExt = window.ModoExt || []).push(function (K, ctx) {
  var T = ctx.THREE, scene = ctx.scene, cam = ctx.camera, X = K.x = {}, PI = Math.PI;
  var V = function (a) { return a && a.isVector3 ? a.clone() : new T.Vector3(a[0], a[1], a[2]); };
  var cl = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
  var on = function (t, o) { return t >= o.t0 && t <= (o.t1 == null ? 1e9 : o.t1); };
  var mat = function (c) { return new T.MeshToonMaterial({ color: c }); };
  function mesh(geo, c, parent, x, y, z) { var m = new T.Mesh(geo, mat(c)); m.position.set(x || 0, y || 0, z || 0); m.castShadow = true; (parent || scene).add(m); return m; }
  var box = X.box = function (w, h, d, c, x, y, z, p) { return mesh(new T.BoxGeometry(w, h, d), c, p, x, y, z); };
  var ball = function (r, c, p, x, y, z) { return mesh(new T.SphereGeometry(r, 24, 18), c, p, x, y, z); };
  var rod = function (len, r, c, p) { return mesh(new T.CylinderGeometry(r, r, len, 8), c, p, 0, -len / 2, 0); };
  /* 9. काली बाहरी रेखा */
  X.outline = function (obj, size) { var list = []; obj.traverse(function (o) { if (o.isMesh && !o.userData.line) list.push(o); }); list.forEach(function (o) { var l = new T.Mesh(o.geometry, new T.MeshBasicMaterial({ color: 0x111111, side: T.BackSide })); l.scale.setScalar(1 + (size || 0.05)); l.userData.line = true; o.add(l); }); return obj; };

  /* 2. चेहरा: [भौंह का झुकाव, भौंह ऊँचाई, आँख खुलापन, मुस्कान, मुँह खुलना, आँसू] */
  var FACE = X.faces = { neutral: [0, 0, 1, 0, 0, 0], happy: [0, 6, 0.8, 1, 0, 0], laugh: [0, 10, 0.1, 1, 0.8, 0], angry: [1, -10, 0.7, -0.6, 0.1, 0], sad: [-0.8, 0, 0.7, -0.8, 0, 0], cry: [-1, 4, 0.1, -1, 0.5, 1], scared: [-0.8, 14, 1.2, -0.5, 0.4, 0], shock: [0, 18, 1.3, 0, 1, 0], sly: [0.7, 0, 0.45, 0.8, 0, 0], smug: [0.2, 4, 0.35, 0.6, 0, 0], sleepy: [0, -4, 0.15, 0, 0.1, 0], pain: [-0.6, -6, 0.1, -0.7, 0.5, 0] };
  function draw(c, v, look) {
    var key = v.concat(look).map(function (n) { return n.toFixed(2); }).join(); if (key === c.key) return; c.key = key;
    var g = c.canvas.getContext('2d'); g.clearRect(0, 0, 256, 256); g.strokeStyle = g.fillStyle = '#17110d'; g.lineCap = 'round';
    [-1, 1].forEach(function (s) {
      var x = 128 + s * 42, open = Math.max(0.08, v[2]);
      g.lineWidth = 6; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, 108, 24, 26 * open, 0, 0, 7); g.fill(); g.stroke();
      if (v[2] > 0.2) { g.fillStyle = '#17110d'; g.beginPath(); g.arc(x + look[0] * 9, 108 + look[1] * 9, 9 * Math.min(1, open + 0.2), 0, 7); g.fill(); }
      g.lineWidth = 10; g.beginPath(); g.moveTo(x - s * 22, 70 - v[1] + v[0] * 14); g.lineTo(x + s * 22, 70 - v[1] - v[0] * 8); g.stroke();
      if (v[5]) { g.fillStyle = '#59b8ff'; g.beginPath(); g.ellipse(x + s * 12, 150, 7, 14, 0, 0, 7); g.fill(); }
    });
    g.lineWidth = 8; g.beginPath(); g.moveTo(96, 178 - v[3] * 12);
    g.quadraticCurveTo(128, 178 + v[3] * 18 - v[4] * 8, 160, 178 - v[3] * 12);
    if (v[4] > 0.05) { g.quadraticCurveTo(128, 182 + v[3] * 18 + v[4] * 46, 96, 178 - v[3] * 12); g.fillStyle = '#5a1712'; g.fill(); }
    g.stroke(); c.tex.needsUpdate = true;
  }

  /* 1. किरदार निर्माता: X.make({type:'king'|'worker'|'police'|'child', shirt, hat, hair, moustache, beard, height}) */
  var TYPES = { king: { shirt: 0x9d1c24, hat: 'crown', beard: 1, moustache: 1 }, worker: { shirt: 0xe8772e, hat: 'helmet' }, police: { shirt: 0x8a7a4a, hat: 'cap', moustache: 1 }, child: { shirt: 0x3a8f5a, hair: 0x7a4a24, height: 1.1 } };
  X.make = function (o) {
    o = Object.assign({}, TYPES[o && o.type], o); var root = new T.Group(), J = {}, ink = 0x1c1512, skin = 0xf6f1e8;
    function J_(n, p, x, y, z) { var g = new T.Group(); g.name = n; g.position.set(x, y, z || 0); p.add(g); return J[n] = g; }
    J_('hips', root, 0, 0.62); J_('chest', J.hips, 0, 0.1); J_('head', J.chest, 0, 0.42);
    mesh(new T.CylinderGeometry(0.13, 0.2, 0.46, 20), o.shirt || 0x3670c0, J.chest, 0, 0.16, 0);
    var head = ball(0.27, skin, J.head, 0, 0.24, 0);
    ['L', 'R'].forEach(function (n) {
      var s = n === 'L' ? 1 : -1;
      J_('arm' + n, J.chest, s * 0.17, 0.33); rod(0.24, 0.028, ink, J['arm' + n]);
      J_('fore' + n, J['arm' + n], 0, -0.24); rod(0.23, 0.026, ink, J['fore' + n]);
      J_('hand' + n, J['fore' + n], 0, -0.23); ball(0.05, ink, J['hand' + n], 0, -0.02, 0);
      J_('hip' + n, J.hips, s * 0.09, 0); rod(0.31, 0.032, ink, J['hip' + n]);
      J_('knee' + n, J['hip' + n], 0, -0.31); rod(0.3, 0.03, ink, J['knee' + n]);
      J_('foot' + n, J['knee' + n], 0, -0.3); box(0.11, 0.06, 0.18, ink, 0, 0, 0.04, J['foot' + n]);
    });
    var cv = document.createElement('canvas'); cv.width = cv.height = 256;
    var c = root.userData.face = { canvas: cv, tex: new T.CanvasTexture(cv), name: 'neutral', key: '' };
    head.add(new T.Mesh(new T.SphereGeometry(0.274, 32, 24, PI * 0.17, PI * 0.66, PI * 0.2, PI * 0.62), new T.MeshBasicMaterial({ map: c.tex, transparent: true })));
    if (o.hat === 'crown') { mesh(new T.CylinderGeometry(0.19, 0.17, 0.1, 20, 1, true), 0xf2c230, head, 0, 0.27, 0).material.side = T.DoubleSide; for (var i = 0; i < 8; i++) mesh(new T.ConeGeometry(0.04, 0.1, 6), 0xf2c230, head, Math.sin(i * PI / 4) * 0.18, 0.36, Math.cos(i * PI / 4) * 0.18); }
    else if (o.hat) { mesh(new T.SphereGeometry(0.285, 24, 12, 0, PI * 2, 0, PI * 0.3), o.hat === 'helmet' ? 0xf5c518 : 0x4a4a32, head); }
    else mesh(new T.SphereGeometry(0.29, 24, 12, 0, PI * 2, 0, PI * 0.28), o.hair || ink, head).rotation.x = -0.25;
    if (o.moustache) [-1, 1].forEach(function (s) { box(0.1, 0.025, 0.03, ink, s * 0.05, -0.07, 0.27, head).rotation.z = -s * 0.3; });
    if (o.beard) mesh(new T.ConeGeometry(0.13, 0.2, 12), 0xe8e8e8, head, 0, -0.25, 0.16).rotation.x = PI;
    root.scale.setScalar((o.height || 1.6) / 1.6); chains(root, J); scene.add(root); draw(c, FACE.neutral, [0, 0]); return root;
  };
  function chains(root, J) { var ch = root.userData._chains = {}; ['L', 'R'].forEach(function (n) { ch['arm' + n] = { a: J['arm' + n], b: J['fore' + n], c: J['hand' + n], off: null, leg: false }; ch['leg' + n] = { a: J['hip' + n], b: J['knee' + n], c: J['foot' + n], off: null, leg: true }; }); root.userData.J = J; }

  /* 2+3. भाव, नज़र, बोलना: X.act(c,'sly',{t0,t1,talk:true,look:[x,y]}) */
  X.act = function (m, name, o) {
    K.late(function (t) {
      var c = m.userData.face; if (!c || !on(t, o)) return;
      var v = (FACE[name] || FACE.neutral).slice();
      if (t % 3.1 < 0.12) v[2] = 0.05;
      if (o.talk) { v[4] = Math.max(v[4] * 0.3, Math.abs(Math.sin(t * 11) * Math.sin(t * 3.3))); var J = m.userData.J; J.head.rotation.x = 0.07 * Math.sin(t * 5); J.armR.rotation.x = -0.5 - 0.3 * Math.sin(t * 3); J.foreR.rotation.x = -0.9 - 0.3 * Math.sin(t * 4.2); }
      draw(c, v, o.look || [0, 0]);
    });
  };
  /* 5. मुद्राएँ: idle walk run sit kneel lie fall climb startle */
  X.pose = function (m, name, o) {
    var base = null;
    K.late(function (t) {
      if (t < o.t0) return; if (!on(t, o)) return;
      var J = m.userData.J; if (base === null) base = J.hips.position.y; var u = t - o.t0, s = Math.sin(u * (name === 'run' ? 11 : 6)), k = cl(u / 0.4);
      Object.keys(J).forEach(function (n) { J[n].rotation.set(0, 0, 0); }); J.hips.position.y = base;
      function set(n, x) { J[n + 'L'].rotation.x = x[0]; J[n + 'R'].rotation.x = x[1]; }
      if (name === 'walk' || name === 'run') { var a = name === 'run' ? 0.9 : 0.5; set('hip', [-a * s, a * s]); set('knee', [a * Math.max(0, s) * 1.4, a * Math.max(0, -s) * 1.4]); set('arm', [a * s, -a * s]); if (name === 'run') { J.chest.rotation.x = 0.25; set('fore', [-1.4, -1.4]); } }
      else if (name === 'sit') { set('hip', [-1.5 * k, -1.5 * k]); set('knee', [1.5 * k, 1.5 * k]); J.hips.position.y = base - 0.25 * k; }
      else if (name === 'kneel') { set('hip', [-1.5 * k, 0]); set('knee', [1.6 * k, 1.6 * k]); J.hips.position.y = base - 0.28 * k; }
      else if (name === 'lie' || name === 'fall') { var f = name === 'fall' ? k * k : k; J.hips.rotation.x = -1.55 * f; J.hips.position.y = base - 0.45 * f; if (name === 'fall') set('arm', [-2 * f, -2 * f]); }
      else if (name === 'climb') { set('arm', [-2.6 + 0.4 * s, -2.6 - 0.4 * s]); set('hip', [-0.5 - 0.5 * s, -0.5 + 0.5 * s]); set('knee', [1, 1]); }
      else if (name === 'startle') { var p = Math.sin(PI * cl(u / 0.6)); J.hips.position.y = base + 0.18 * p; J.chest.rotation.x = -0.3 * k; set('arm', [-1.8 * k, -1.8 * k]); }
      else J.chest.rotation.x = 0.02 * Math.sin(u * 2);
    });
  };
  X.move = function (m, o) { var a = V(o.from), b = V(o.to); X.pose(m, o.gait || 'walk', o); K.late(function (t) { if (!on(t, o)) return; m.position.lerpVectors(a, b, cl((t - o.t0) / (o.t1 - o.t0))); m.rotation.y = Math.atan2(b.x - a.x, b.z - a.z); }); };

  /* 6. रस्सी / पाइप: सिरे किसी चीज़ या हाथ से जुड़े रहते हैं */
  X.rope = function (a, b, o) {
    o = o || {}; var m = mesh(new T.BufferGeometry(), o.color || 0x9a7440);
    var P = function (q) { if (q.isObject3D) { q.updateWorldMatrix(true, false); return q.getWorldPosition(new T.Vector3()); } return V(q); };
    K.late(function () { var p = P(a), q = P(b), mid = p.clone().lerp(q, 0.5); mid.y -= o.sag == null ? 0.4 : o.sag; m.geometry.dispose(); m.geometry = new T.TubeGeometry(new T.QuadraticBezierCurve3(p, mid, q), 24, o.radius || 0.025, 8, false); });
    return m;
  };
  /* 7. दृश्य के टुकड़े */
  X.set = {
    wall: function (x, z, w, h, c) { var g = new T.Group(); scene.add(g); box(w, h, 0.2, c || 0xb9b2a4, x, h / 2, z, g); for (var r = 0.3; r < h; r += 0.3) box(w, 0.015, 0.21, 0x6f6a60, x, r, z, g); return g; },
    house: function (x, z, c) { var g = new T.Group(); g.position.set(x, 0, z); scene.add(g); box(3, 2.6, 2, c || 0xb5523b, 0, 1.3, 0, g); mesh(new T.ConeGeometry(2.3, 1, 4), 0x555a66, g, 0, 3.1, 0).rotation.y = PI / 4; [-0.8, 0.8].forEach(function (w) { box(0.6, 0.7, 0.05, 0x9fd6ff, w, 1.6, 1.01, g); }); box(0.6, 1.2, 0.05, 0x5b3520, 0, 0.6, 1.01, g); return g; },
    stage: function (x, z) { var g = new T.Group(); g.position.set(x, 0, z); scene.add(g); box(4, 0.6, 2, 0x8a5a32, 0, 0.3, 0, g); box(4, 2.2, 0.1, 0xd9bc7a, 0, 1.7, -0.95, g); box(4.2, 0.4, 2.2, 0xb3202a, 0, 3, 0, g); return g; },
    table: function (x, z) { var g = new T.Group(); g.position.set(x, 0, z); scene.add(g); box(1, 0.08, 0.6, 0x7a4a28, 0, 0.7, 0, g); [-0.42, 0.42].forEach(function (a) { [-0.23, 0.23].forEach(function (b) { box(0.07, 0.7, 0.07, 0x5b3520, a, 0.35, b, g); }); }); return g; },
    chair: function (x, z) { var g = new T.Group(); g.position.set(x, 0, z); scene.add(g); box(0.5, 0.07, 0.5, 0x8c2418, 0, 0.37, 0, g); box(0.5, 0.8, 0.07, 0x8c2418, 0, 0.78, -0.22, g); box(0.4, 0.35, 0.4, 0x5b3520, 0, 0.17, 0, g); return g; },
    cutaway: function (x, z, depth) { var g = new T.Group(); g.position.set(x, 0, z); scene.add(g); var d = depth || 4; box(1.4, d, 0.1, 0x7a3426, 0, -d / 2, -0.6, g); [-0.8, 0.8].forEach(function (a) { box(0.2, d, 1.2, 0x9c4a34, a, -d / 2, 0, g); box(3, d, 1.2, 0xc58a52, a * 2.9, -d / 2, 0, g); }); box(1.8, 0.2, 1.2, 0x5c554c, 0, -d - 0.1, 0, g); return g; }
  };
  /* 8. कैमरा: X.cam('full'|'face'|'hand',who,{t0,t1}) — बीच में सीधा कटाव */
  X.cam = function (kind, m, o) {
    var S = { full: [2.6, 0.8, 1.6], face: [1.15, 1.2, 1.2], hand: [0.9, 0.8, 0.8] }[kind] || [2.6, 0.8, 1.6];
    K.late(function (t) { if (!on(t, o)) return; var at = m.getWorldPosition(new T.Vector3()); at.y += S[1] * m.scale.y; var push = 1 - 0.08 * cl((t - o.t0) / 3); cam.position.set(at.x + 0.3, at.y + 0.15, at.z + S[0] * push); cam.lookAt(at); });
  };
  /* 10. लिखाई: kit.captions / kit.label2d / kit.counter पहले से हैं। घड़ी: */
  X.clock = function (from, o) { K.counter({ from: from, to: 0, t0: o.t0, t1: o.t1, suffix: ' सेकंड', x: 0.5, y: 0.15 }); };
  /* 11. कार्टून भीड़ (धूल/धुआँ/पानी kit में, झटका kit.work.shake) */
  X.crowd = function (n, x, z) { var out = []; for (var i = 0; i < n; i++) { var m = X.make({ shirt: [0x3670c0, 0x3a8f5a, 0x8a4f9e, 0xd9a02e][i % 4], height: 1.4 + (i % 3) * 0.1 }); m.position.set(x + (i % 5) * 0.65 - 1.3, 0, z - Math.floor(i / 5) * 0.7); out.push(m); X.act(m, ['neutral', 'happy', 'shock'][i % 3], { t0: 0 }); } return out; };
});
