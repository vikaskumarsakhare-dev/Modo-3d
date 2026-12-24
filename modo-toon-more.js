/* बचे हुए काम। modo-toon-work.js के बाद लोड हो। */
(window.ModoExt = window.ModoExt || []).push(function (K, ctx) {
  var T = ctx.THREE, scene = ctx.scene, renderer = ctx.renderer, W = K.work, PI = Math.PI;
  var V = function (a) { return a && a.isVector3 ? a.clone() : new T.Vector3(a[0], a[1], a[2]); };
  var cl = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
  var on = function (t, o) { return t >= o.t0 && t <= (o.t1 == null ? 1e9 : o.t1); };
  var wp = function (o) { o.updateWorldMatrix(true, false); return o.getWorldPosition(new T.Vector3()); };

  /* 1. char_blue_man को जोड़ना: var man = W.adopt(app.character('char_blue_man')); फिर W.carry(man,...) */
  W.adopt = function (c) {
    var hips = c.root.children[0], spine = hips.children[0], chest = spine.children[0], J = { hips: hips, spine: spine, chest: chest, neck: chest.children[0], head: chest.children[0].children[0] };
    ['L', 'R'].forEach(function (n, i) { J['arm' + n] = chest.children[i + 1]; J['fore' + n] = J['arm' + n].children[0]; J['hand' + n] = J['fore' + n].children[0]; J['hip' + n] = hips.children[i + 1]; J['knee' + n] = J['hip' + n].children[0]; J['foot' + n] = J['knee' + n].children[0]; });
    var ch = c.root.userData._chains = {};
    Object.keys(J).forEach(function (k) { J[k].name = k; });
    ['L', 'R'].forEach(function (n) { ch['arm' + n] = { a: J['arm' + n], b: J['fore' + n], c: J['hand' + n], off: new T.Vector3(0, -0.06, 0), leg: false }; ch['leg' + n] = { a: J['hip' + n], b: J['knee' + n], c: J['foot' + n], off: null, leg: true }; });
    c.root.userData.J = J; return c.root;
  };
  /* 2. रिकॉर्ड चालें (BVH का पाठ): W.mocap(man, bvhText, {Hips:'hips', LeftArm:'armL'}, {t0}) */
  W.mocap = function (m, text, map, o) {
    var w = text.split(/\s+/), i = 0, joints = [], cur = null;
    for (; i < w.length && w[i] !== 'MOTION'; i++) {
      if (w[i] === 'ROOT' || w[i] === 'JOINT') { cur = { name: w[i + 1], ch: [] }; joints.push(cur); }
      if (w[i] === 'CHANNELS') { cur.ch = w.slice(i + 2, i + 2 + +w[i + 1]); }
    }
    var frames = +w[i + 2], dt = +w[i + 5], data = w.slice(i + 6).map(Number), size = joints.reduce(function (s, j) { return s + j.ch.length; }, 0);
    K.late(function (t) {
      if (!on(t, o)) return; var f = Math.floor((t - o.t0) / dt) % frames, k = f * size;
      joints.forEach(function (j) {
        var b = K.bone(m, map[j.name] || j.name), q = new T.Quaternion();
        j.ch.forEach(function (c) { var v = data[k++]; if (/rotation/.test(c)) q.multiply(new T.Quaternion().setFromAxisAngle(V([c[0] === 'X' ? 1 : 0, c[0] === 'Y' ? 1 : 0, c[0] === 'Z' ? 1 : 0]), v * PI / 180)); });
        if (b) b.quaternion.copy(q);
      });
    });
  };
  /* 3. आर-पार की जाँच: W.check([hand, box, ...], walls) */
  W.check = function (things, solids) {
    var seen = {};
    K.late(function (t) { things.forEach(function (a, i) { var A = new T.Box3().setFromObject(a).expandByScalar(-0.03); solids.forEach(function (s, j) { if (!seen[i + '_' + j] && A.intersectsBox(new T.Box3().setFromObject(s))) { seen[i + '_' + j] = 1; console.log('चेतावनी: ' + (a.name || 'चीज़ ' + i) + ' आर-पार, समय ' + t.toFixed(1)); } }); }); });
  };
  /* 4. कुश्ती: क्रम = पकड़ना → उठाना → पटकना */
  W.wrestle = function (a, b, o) {
    var d = (o.t1 - o.t0) / 3, base = null, ry, rx;
    W.pair(a, b, 'hold', { t0: o.t0, t1: o.t0 + 2 * d });
    K.late(function (t) {
      if (t < o.t0) { base = null; return; } if (!base) { base = b.position.clone(); ry = a.position.clone(); rx = b.rotation.x; }
      var up = cl((t - o.t0 - d) / d), down = cl((t - o.t0 - 2 * d) / d);
      b.position.y = base.y + 0.8 * up * (1 - down * down); b.rotation.order = 'YXZ'; b.rotation.x = rx - 1.57 * up;
    });
  };
  /* 5. कई रुकावटों के बीच रास्ता (A*): W.route(man,{from,to,t0,t1,avoid:[{at,r}]}) */
  W.path = function (from, to, avoid) {
    var S = 0.3, key = function (p) { return p[0] + ',' + p[1]; }, A = [Math.round(from[0] / S), Math.round(from[2] / S)], B = [Math.round(to[0] / S), Math.round(to[2] / S)];
    var h = function (p) { return Math.hypot(p[0] - B[0], p[1] - B[1]); }, open = [{ p: A, g: 0, f: h(A) }], seen = {}, n = 0;
    while (open.length && n++ < 6000) {
      open.sort(function (x, y) { return x.f - y.f; }); var c = open.shift(); if (seen[key(c.p)]) continue; seen[key(c.p)] = 1;
      if (h(c.p) < 1) { var out = [V(to)]; for (var q = c.from; q && q.from; q = q.from) out.unshift(new T.Vector3(q.p[0] * S, from[1], q.p[1] * S)); out.unshift(V(from)); return out; }
      [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].forEach(function (d) { var p = [c.p[0] + d[0], c.p[1] + d[1]]; if (seen[key(p)] || (avoid || []).some(function (r) { return Math.hypot(p[0] * S - r.at[0], p[1] * S - r.at[2]) < r.r + 0.2; })) return; var g = c.g + Math.hypot(d[0], d[1]); open.push({ p: p, g: g, f: g + h(p), from: c }); });
    }
    console.log('चेतावनी: रास्ता नहीं मिला'); return [V(from), V(to)];
  };
  W.route = function (m, o) {
    var pts = W.path(o.from, o.to, o.avoid), len = [0], i; for (i = 1; i < pts.length; i++) len.push(len[i - 1] + pts[i].distanceTo(pts[i - 1]));
    if (m.userData.J && K.x) K.x.pose(m, o.gait || 'walk', o);
    K.late(function (t) { if (!on(t, o)) return; var d = cl((t - o.t0) / (o.t1 - o.t0)) * len[len.length - 1], j = 1; while (j < pts.length - 1 && len[j] < d) j++; var a = pts[j - 1], b = pts[j]; m.position.lerpVectors(a, b, cl((d - len[j - 1]) / (len[j] - len[j - 1] || 1))); m.rotation.y = Math.atan2(b.x - a.x, b.z - a.z); });
  };
  /* 6. असली कटाव (आड़ी या खड़ी रेखा पर) और टूटना */
  W.slice = function (mesh, o) {
    renderer.localClippingEnabled = true; var ax = o.axis || 'x', n = V([ax === 'x' ? 1 : 0, ax === 'y' ? 1 : 0, ax === 'z' ? 1 : 0]), c = wp(mesh)[ax], other = mesh.clone();
    var parts = [mesh, other].map(function (m, i) { var s = i ? -1 : 1, pl = new T.Plane(n.clone().multiplyScalar(s), -s * c); m.material = m.material.clone(); m.material.side = T.DoubleSide; m.material.clippingPlanes = [pl]; return { m: m, s: s, pl: pl, p: m.position.clone() }; });
    mesh.parent.add(other);
    K.late(function (t) { var g = (o.gap || 0.2) * cl((t - o.t0) / 0.4); parts.forEach(function (q) { q.m.position[ax] = q.p[ax] + q.s * g; q.pl.constant = -q.s * c + g; }); });
  };
  W.shatter = function (mesh, o) {
    var b = new T.Box3().setFromObject(mesh), s = b.getSize(new T.Vector3()).multiplyScalar(0.33), bits = [], i;
    for (i = 0; i < 27; i++) { var p = new T.Mesh(new T.BoxGeometry(s.x, s.y, s.z), mesh.material); p.userData.a = V([b.min.x + s.x * (i % 3 + 0.5), b.min.y + s.y * (Math.floor(i / 3) % 3 + 0.5), b.min.z + s.z * (Math.floor(i / 9) + 0.5)]); scene.add(p); bits.push(p); }
    K.late(function (t) { var u = Math.max(0, t - o.t0); mesh.visible = u === 0; bits.forEach(function (p, i) { p.visible = u > 0; var a = p.userData.a; p.position.set(a.x + Math.sin(i * 2.4) * u, Math.max(s.y / 2, a.y + (1 + i % 3) * u - 4.9 * u * u), a.z + Math.cos(i * 2.4) * u); }); });
  };
  /* 7. चार पैर वाला (बंदर आदि): armL/armR = अगले पैर, इसलिए W.operate इन पर भी चलता है */
  W.beast = function (o) {
    o = o || {}; var root = new T.Group(), J = {}, col = o.color || 0x9a6a3c, mat = new T.MeshToonMaterial({ color: col });
    function add(geo, p, x, y, z) { var m = new T.Mesh(geo, mat); m.position.set(x, y, z); p.add(m); return m; }
    function joint(n, p, x, y, z) { var g = new T.Group(); g.name = n; g.position.set(x, y, z); p.add(g); return J[n] = g; }
    joint('chest', root, 0, 0.55, 0); add(new T.SphereGeometry(0.2, 16, 12), J.chest, 0, 0, 0).scale.z = 1.8;
    joint('head', J.chest, 0, 0.14, 0.38); add(new T.SphereGeometry(0.16, 16, 12), J.head, 0, 0.05, 0);
    add(new T.TorusGeometry(0.22, 0.03, 8, 20, PI * 1.4), J.chest, 0, 0.18, -0.45).rotation.y = PI / 2;
    ['armL', 'armR', 'legL', 'legR'].forEach(function (n) { var x = /L$/.test(n) ? 0.14 : -0.14, z = n[0] === 'a' ? 0.24 : -0.24; joint(n, J.chest, x, -0.05, z); add(new T.CylinderGeometry(0.045, 0.04, 0.26, 8), J[n], 0, -0.13, 0); joint(n + '2', J[n], 0, -0.26, 0); add(new T.CylinderGeometry(0.04, 0.03, 0.25, 8), J[n + '2'], 0, -0.125, 0); joint(n + '3', J[n + '2'], 0, -0.25, 0); add(new T.SphereGeometry(0.05, 8, 8), J[n + '3'], 0, 0, 0); });
    var ch = root.userData._chains = {}; ['armL', 'armR', 'legL', 'legR'].forEach(function (n) { ch[n] = { a: J[n], b: J[n + '2'], c: J[n + '3'], off: null, leg: n[0] === 'l' }; });
    J.handL = J.armL3; J.handR = J.armR3; J.handL.name = 'handL'; J.handR.name = 'handR';
    root.userData.J = J; scene.add(root); return root;
  };
  W.beastMove = function (m, o) {
    var a = V(o.from), b = V(o.to);
    K.late(function (t) { if (!on(t, o)) return; var p = cl((t - o.t0) / (o.t1 - o.t0)), s = Math.sin((t - o.t0) * 10), J = m.userData.J; m.position.lerpVectors(a, b, p); m.position.y += (o.jump || 0) * 4 * p * (1 - p); m.rotation.y = Math.atan2(b.x - a.x, b.z - a.z); ['armL', 'armR', 'legL', 'legR'].forEach(function (n, i) { J[n].rotation.x = 0.6 * s * (i === 0 || i === 3 ? 1 : -1); J[n + '2'].rotation.x = n[0] === 'a' ? -0.3 : 0.5; }); });
  };
});
