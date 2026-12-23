/* Modo 3D - WORK (file 9): काम कराने के औज़ार। हर आदेश कोड में एक बार लिखें (हर फ़्रेम नहीं)।
   हाथ: 'armR' | 'armL' | 'both'.  समय सेकंड में: {t0,t1} */
(window.ModoExt = window.ModoExt || []).push(function (K, ctx) {
  'use strict';
  var T = ctx.THREE, app = ctx.app, scene = ctx.scene, cam = ctx.camera, W = K.work = {}, lib = {}, said = {};
  function V(a) { return a && a.isVector3 ? a.clone() : new T.Vector3(a[0], a[1], a[2]); }
  function P(x, t) { if (typeof x === 'function') x = x(t); if (x && x.isObject3D) { x.updateWorldMatrix(true, false); return x.getWorldPosition(new T.Vector3()); } return V(x); }
  function cl(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ease(x) { x = cl(x); return x * x * (3 - 2 * x); }
  function prog(t, o) { return cl((t - o.t0) / Math.max(0.001, o.t1 - o.t0)); }
  function warn(m) { if (!said[m]) { said[m] = 1; console.log('चेतावनी: ' + m); if (W.onWarn) W.onWarn(m); } }
  function arms(h) { return h === 'both' ? ['armR', 'armL'] : [h || 'armR']; }
  function hand(m, limb) { return K.bone(m, limb === 'armL' ? 'handL' : 'handR'); }
  var reset0 = K._reset;
  K._reset = function () { if (reset0) reset0.apply(K, arguments); said = {}; lib = {}; };
  /* जोड़ को अतिरिक्त झुकाना, बिना जमा हुए */
  function tilt(b, x, z) {
    if (!b) return; var u = b.userData, r = b.rotation;
    if (u.wk && Math.abs(r.x - u.wk[2]) < 1e-6 && Math.abs(r.z - u.wk[3]) < 1e-6) { r.x = u.wk[0]; r.z = u.wk[1]; }
    var bx = r.x, bz = r.z; r.x += x; r.z += z || 0; u.wk = [bx, bz, r.x, r.z];
  }

  /* 6. निशान और वज़न */
  W.mark = function (obj, name, pos) { var a = new T.Object3D(); a.name = name; a.position.copy(V(pos)); obj.add(a); (obj.userData.marks = obj.userData.marks || {})[name] = a; return a; };
  W.at = function (obj, name) { var a = obj.userData.marks && obj.userData.marks[name]; if (!a) warn('निशान नहीं मिला: ' + name); return a || obj; };
  W.weight = function (obj, kg) { obj.userData.kg = kg; };

  /* 4 + 7. हाथ लगे तभी बदलाव। change(p): p = 0 से 1 */
  W.operate = function (m, limb, target, change, o) {
    var bad = false, L = arms(limb);
    K.late(function (t) { if (t < o.t0) bad = false; if (change) change(bad ? 0 : ease(prog(t, o)), t); });
    L.forEach(function (l, i) { K.ik(m, l, Array.isArray(target) && target[0].isObject3D ? target[i] : target, { t0: o.t0, t1: o.t1, fade: o.fade || 0.4 }); });
    K.late(function (t) {
      if (t < o.t0 || t > o.t1) return;
      var p = prog(t, o), h = hand(m, L[0]), at = Array.isArray(target) && target[0].isObject3D ? target[0] : target;
      tilt(K.bone(m, 'chest'), (o.lean == null ? 0.15 : o.lean) * Math.sin(Math.PI * p));
      if (h && P(h, t).distanceTo(P(at, t)) > (o.tol || 0.25)) { bad = true; warn('हाथ निशान तक नहीं पहुँचा (' + o.t0 + ' से)'); }
    });
  };

  /* 7. तैयार बदलाव: operate / hit के साथ दें */
  var C = W.change = {
    move: function (obj, to) { var a = obj.position.clone(), b = V(to); return function (p) { obj.position.lerpVectors(a, b, p); }; },
    turn: function (obj, axis, ang) { var a = obj.rotation[axis]; return function (p) { obj.rotation[axis] = a + ang * p; }; },
    open: function (hinge, ang) { return C.turn(hinge, 'y', ang == null ? 1.6 : ang); },
    close: function (hinge, ang) { return C.turn(hinge, 'y', -(ang == null ? 1.6 : ang)); },
    press: function (obj, d) { return C.move(obj, obj.position.clone().add(new T.Vector3(0, -(d || 0.05), 0))); },
    sink: function (obj, d) { return C.press(obj, d || 1); },
    rise: function (obj, d) { return C.press(obj, -(d || 1)); },
    fill: function (obj) { var s = obj.scale.y, y = obj.position.y; if (!obj.geometry) return function (p) { obj.scale.y = s * Math.max(0.001, p); }; obj.geometry.computeBoundingBox(); var min = obj.geometry.boundingBox.min.y; return function (p) { var k = Math.max(0.001, p); obj.scale.y = s * k; obj.position.y = y + min * s * (1 - k); }; },
    empty: function (obj) { var f = C.fill(obj); return function (p) { f(1 - p); }; },
    paint: function (mesh, color) { mesh.material = mesh.material.clone(); var a = mesh.material.color.clone(), b = new T.Color(color); return function (p) { mesh.material.color.copy(a).lerp(b, p); }; },
    cut: function (a, b, gap) { var g = gap || 0.3, f = C.move(a, a.position.clone().add(new T.Vector3(-g, 0, 0))), h = C.move(b, b.position.clone().add(new T.Vector3(g, 0, 0))); return function (p) { f(p); h(p); }; },
    join: function (a, b) { var f = C.move(a, b.position); return f; },
    break: function (pieces, spread) { var f = pieces.map(function (o, i) { var a = i * 2.4, r = spread || 0.6; return { o: o, p: o.position.clone(), d: new T.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r), y: o.position.y }; }); return function (p) { f.forEach(function (q) { q.o.position.copy(q.p).addScaledVector(q.d, p); q.o.position.y = q.y * (1 - p * p) + 0.4 * Math.sin(Math.PI * p); q.o.rotation.x = 4 * p; }); }; }
  };

  /* 5. दोहराने वाली चालें: kind = swing saw stir rub dig pour */
  W.repeat = function (m, limb, spot, kind, o) {
    var n = o.times || 3, f = o.force || 1, a = o.size || 0.18, done = -1;
    function path(t) {
      var u = (prog(t, o) * n) % 1, s = Math.sin(u * 6.2832), c = Math.cos(u * 6.2832), p = P(spot, t), d;
      if (kind === 'swing') { var lift = u < 0.5 ? ease(u / 0.5) : u < 0.65 ? 1 - Math.pow((u - 0.5) / 0.15, 2) : 0; d = [0, 0.4 * f * lift, 0]; }
      else d = { saw: [0, 0, s * a], stir: [c * a, 0, s * a], rub: [s * a, 0, 0], dig: [0, -Math.abs(s) * a, c * a], pour: [0, 0.2 * ease(u * 2), 0] }[kind] || [0, 0, 0];
      return p.add(V(d).applyQuaternion(m.quaternion));
    }
    arms(limb).forEach(function (l) { K.ik(m, l, path, { t0: o.t0, t1: o.t1, fade: 0.35 }); });
    K.late(function (t) {
      if (t < o.t0 || t > o.t1) { if (t < o.t0) done = -1; return; }
      var x = prog(t, o) * n, i = Math.floor(x), u = x % 1;
      tilt(K.bone(m, 'chest'), kind === 'swing' ? (u < 0.5 ? -0.12 * f * ease(u * 2) : 0.2 * f * (1 - u)) : 0.15);
      if (kind === 'swing' && u >= 0.65 && i > done && i < n) { done = i; if (o.sound !== false) K.sfx && K.sfx(o.sound || 'knock', { t0: o.t0 + (i + 0.65) * (o.t1 - o.t0) / n }); if (o.onHit) o.onHit(i, t); }
    });
    /* हर चोट पर बदलाव थोड़ा-थोड़ा (सीक करने पर भी सही) */
    if (o.change) K.late(function (t) { var x = prog(t, o) * n; o.change(cl((Math.floor(x) + (x % 1 >= 0.65 ? 1 : 0)) / n)); });
  };

  /* 4. पकड़ना, ले जाना, देना, फेंकना */
  W.carry = function (m, limb, obj, o) {
    var heavy = (obj.userData.kg || 0) > 8;
    if (heavy) limb = 'both';
    arms(limb).forEach(function (l, i) { if (i === 0) K.carry(m, l, obj, o); else K.ik(m, l, obj, { t0: o.t0, t1: o.t1 }); });
    K.late(function (t) { if (heavy && t >= o.t0 && t <= (o.t1 || 1e9)) tilt(K.bone(m, 'chest'), 0.35); });
  };
  W.give = function (a, b, obj, o) { var mid = (o.t0 + o.t1) / 2; K.carry(a, 'armR', obj, { t0: o.t0, t1: mid, to: hand(b, 'armL') }); K.ik(b, 'armL', obj, { t0: mid - 0.3, t1: o.t1 }); K.late(function (t) { if (t > mid) obj.position.copy(obj.parent.worldToLocal(P(hand(b, 'armL'), t))); }); };
  W.throw = function (m, limb, obj, o) {
    var t0 = o.t0, to = V(o.to), from = null, start = obj.position.clone();
    K.ik(m, limb, obj, { t0: t0 - 0.6, t1: t0 - 0.4 });
    K.ik(m, limb, function () { return P(m).add(new T.Vector3(0, 1.9, 0)); }, { t0: t0 - 0.2, t1: t0, fade: 0.2 });
    K.late(function (t) {
      if (t < t0 - 0.5) { obj.position.copy(start); return; }
      if (t < t0) { obj.position.copy(obj.parent.worldToLocal(P(hand(m, limb), t))); from = obj.position.clone(); return; }
      var p = cl((t - t0) / (o.dur || 0.8)); if (from) { obj.position.lerpVectors(from, to, p); obj.position.y += (o.height || 0.8) * 4 * p * (1 - p); }
    });
  };

  /* 2. चलना: रुकावट से बचकर, कूदना, दीवार चढ़ना */
  W.go = function (m, t, o) {
    var a = V(o.from), b = V(o.to), pts = [a], d = b.clone().sub(a), len = d.length(); d.normalize();
    (o.avoid || []).map(function (r) { var c = V(r.at), s = c.clone().sub(a).dot(d); return { c: c, r: r.r || 0.6, s: s }; }).sort(function (x, y) { return x.s - y.s; }).forEach(function (r) {
      var near = a.clone().addScaledVector(d, r.s), side = near.clone().sub(r.c).setY(0);
      if (r.s > 0 && r.s < len && side.length() < r.r) { if (side.length() < 0.01) side.set(-d.z, 0, d.x); pts.push(r.c.clone().add(side.setLength(r.r + 0.3)).setY(near.y)); }
    });
    pts.push(b);
    var L = [], sum = 0, i, t0 = o.t0; for (i = 1; i < pts.length; i++) { L.push(pts[i].distanceTo(pts[i - 1])); sum += L[i - 1]; }
    for (i = 0; i < L.length; i++) { var t1 = t0 + (o.t1 - o.t0) * L[i] / sum; if (t <= t1 || i === L.length - 1) return K.walkTo(m, t, { from: pts[i], to: pts[i + 1], t0: t0, t1: t1, gait: o.gait || 'walk' }); t0 = t1; }
  };
  W.jump = function (m, o) {
    var a = V(o.from), b = V(o.to);
    K.late(function (t) {
      if (t < o.t0 || t > o.t1 + 0.3) return;
      var p = prog(t, o), air = Math.sin(Math.PI * p), bend = t > o.t1 ? 1 - (t - o.t1) / 0.3 : Math.max(0, 1 - p * 6);
      m.position.lerpVectors(a, b, p); m.position.y += (o.height || 0.8) * air - 0.18 * bend;
      ['L', 'R'].forEach(function (s) { tilt(K.bone(m, 'hip' + s), -0.9 * air - 0.6 * bend); tilt(K.bone(m, 'knee' + s), 1.4 * air + 1.2 * bend); });
    });
  };
  W.climbWall = function (m, o) {
    var h = o.height || 2, base = null;
    K.late(function (t) { if (t < o.t0) { base = null; return; } if (!base) base = m.position.clone(); m.position.y = base.y + h * prog(t, o); });
    ['armL', 'armR', 'legL', 'legR'].forEach(function (l, i) {
      var side = l.slice(-1) === 'L' ? 1 : -1, leg = l[0] === 'l';
      K.ik(m, l, function (t) { var step = Math.sin(prog(t, o) * h * 12 + (i === 1 || i === 2 ? Math.PI : 0)); return P(m).add(new T.Vector3(side * 0.22, (leg ? 0.25 : 1.5) + 0.15 * step, 0.3).applyQuaternion(m.quaternion)); }, { t0: o.t0, t1: o.t1 });
    });
  };
  W.turnTo = function (m, target, o) { var a = null; K.late(function (t) { if (t < o.t0) { a = null; return; } if (a === null) a = m.rotation.y; var p = P(target, t).sub(P(m)), d = Math.atan2(p.x, p.z) - a; m.rotation.y = a + Math.atan2(Math.sin(d), Math.cos(d)) * ease(prog(t, o)); }); };

  /* 3. मुद्रा और नज़र  (K.pose(p,'kneel',t)) */
  K.poseDef('kneel', { hy: -0.32, lLx: -1.45, kL: 1.5, lRx: 0.1, kR: 1.6, crx: 0.1 });
  W.lie = function (m, o) { var r, y; K.late(function (t) { if (r === undefined) { r = m.rotation.x; y = m.position.y; } var p = ease((t - o.t0) / 0.8) * (o.t1 == null ? 1 : 1 - ease((t - o.t1) / 0.8)); m.rotation.order = 'YXZ'; m.rotation.x = r - 1.57 * p; m.position.y = y + 0.2 * p; }); };
  W.lookAt = function (m, target, o) { K.late(function (t) { if (t >= o.t0 && t <= o.t1) K.look(m, P(target, t).x, P(target, t).y, P(target, t).z, 1); }); };

  /* 14. दो किरदार: kind = hold lift push fall */
  W.pair = function (a, b, kind, o) {
    var base = null, chest = K.bone(b, 'chest') || b;
    K.late(function (t) {
      if (t < o.t0) { base = null; return; } if (!base) base = b.position.clone();
      var p = ease(prog(t, o)), dir = base.clone().sub(a.position).setY(0).normalize();
      if (kind === 'lift') b.position.y = base.y + (o.height || 0.5) * p;
      if (kind === 'push' || kind === 'fall') b.position.copy(base).addScaledVector(dir, (o.distance || 0.8) * p);
      if (kind === 'fall') { b.rotation.order = 'YXZ'; b.rotation.x = -1.57 * p; }
      var gap = b.position.clone().sub(a.position).setY(0); if (gap.length() < 0.45) b.position.addScaledVector(dir, 0.45 - gap.length());
    });
    ['armL', 'armR'].forEach(function (l) { K.ik(a, l, chest, { t0: o.t0, t1: kind === 'push' || kind === 'fall' ? o.t0 + 0.35 : o.t1 }); });
  };

  /* 10. काम को नाम से सहेजना: W.save('ठोको',function(who,spot,o){...}); W.do('ठोको',who,spot,o) */
  W.save = function (name, fn) { lib[name] = fn; };
  W.do = function (name) { if (!lib[name]) return warn('यह काम सहेजा नहीं: ' + name); return lib[name].apply(W, [].slice.call(arguments, 1)); };

  /* 9. झटका */
  W.shake = function (obj, o) { var x = null; K.late(function (t) { var on = t >= o.t0 && t <= o.t0 + (o.dur || 0.3); if (on) { if (x === null) x = obj.position.x; obj.position.x = x + Math.sin(t * 60) * (o.amount || 0.04); } else if (x !== null) { obj.position.x = x; x = null; } }); };

  /* 11. काम वाला कैमरा: पीछे चलता है, बीच की रुकावट छिपाता है */
  W.camera = function (focus, o) {
    var off = V(o.offset || [1.4, 0.8, 2.2]), hidden = [];
    K.late(function (t) {
      hidden.forEach(function (h) { h.visible = true; }); hidden = [];
      if (t < o.t0 || t > o.t1) return;
      var at = P(focus, t).add(new T.Vector3(0, o.up == null ? 1 : o.up, 0));
      cam.position.copy(at).add(off); cam.lookAt(at);
      (o.hide || []).forEach(function (h) { var box = new T.Box3().setFromObject(h), ray = new T.Ray(cam.position, at.clone().sub(cam.position).normalize()), hit = ray.intersectBox(box, new T.Vector3()); if (hit && hit.distanceTo(cam.position) < at.distanceTo(cam.position)) { h.visible = false; hidden.push(h); } });
    });
  };

  /* 12. 3 सेकंड की झलक: सबसे ऊपर W.peek(3) लिखें, जाँच के बाद हटा दें */
  W.peek = function (sec) { app.duration = sec || 3; };

  /* 13. एआई निर्देश-पन्ने में जोड़ना */
  if (typeof RULES === 'string') RULES = RULES.replace('MY SCRIPT / IDEA:', function () {
    return ['WORK KIT (kit.work = W). Call each once, not every frame (except W.go). limb: "armR"|"armL"|"both".',
      'W.mark(obj,"handle",[x,y,z]); W.at(obj,"handle"); W.weight(obj,kg)',
      'W.operate(p,"armR",W.at(door,"handle"),W.change.close(hinge),{t0:1,t1:3})  // object changes only if the hand reaches',
      'W.change: move(o,to) turn(o,"x",a) open(hinge) close(hinge) press(o) sink(o) rise(o) fill(o) empty(o) paint(mesh,color) cut(a,b) join(a,b) break([pieces])',
      'W.repeat(p,"armR",spot,"swing"|"saw"|"stir"|"rub"|"dig"|"pour",{t0,t1,times:3,force:1,change:fn})',
      'W.carry(p,"armR",obj,{t0,t1,to}); W.give(a,b,obj,{t0,t1}); W.throw(p,"armR",obj,{t0:2,to:[x,y,z]})',
      'W.go(p,t,{from,to,t0,t1,gait:"run",avoid:[{at:[x,y,z],r:0.6}]}); W.jump(p,{from,to,t0,t1,height}); W.climbWall(p,{t0,t1,height}); W.turnTo(p,target,{t0,t1})',
      'K.pose(p,"kneel",t); W.lie(p,{t0,t1}); W.lookAt(p,target,{t0,t1}); W.pair(a,b,"hold"|"lift"|"push"|"fall",{t0,t1})',
      'W.save(name,fn); W.do(name,...); W.shake(obj,{t0}); W.camera(p,{t0,t1,offset,hide:[walls]}); W.peek(3)', '', 'MY SCRIPT / IDEA:'].join('\n');
  });
});
