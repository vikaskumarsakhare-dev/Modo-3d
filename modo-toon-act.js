/* =====================================================================
   Modo 3D  -  ACT   (file 7: modo-toon-act.js)
   ---------------------------------------------------------------------
   Makes ANY character do ANYTHING from code. It works on K.toon people and on any
   skeleton (GLB models, K.person): the arms and legs are moved with a real
   "inverse kinematics" solver, so a hand can be sent to any point in the world.

   Core
     K.ik(model,'armR'|'armL'|'legR'|'legL', target, {t0,t1,fade,weight,align,flat,pole})
        send a hand / foot to a point (array [x,y,z], an object, or a function of time)
        only between t0 and t1 (smooth in/out of `fade` seconds)
     K.late(fn)                    run your own function after all movement of the frame
     K.bone(model,'name')          the real joint/bone object (from the char file)
   Things people do
     K.carry(model,'armR',obj,{t0,t1,to,lift,offset})   reach, pick up, carry and put down an object
     K.attach(obj,model,'handR',{pos,rot})                stick an object to a bone for good (hat, sword, bag)
     K.walkTo(model,t,{from,to,t0,t1,gait,snap})          walk / run from A to B, feet speed matched
     K.footPlant(model)                                   feet stay on the real ground / steps
     K.faceTo(model,target)                               turn the body toward a point
     K.timeline(model,t,[[0,'idle'],[3,'walk'],...])      change poses with smooth blending
   Ladders & stairs
     K.ladder({h,w,rungs})   K.climb(model,ladder,{t0,t1,from,to})   K.stairs({steps,w,rise,run})
   Vehicles
     K.bike({kind:'cycle'|'motor'|'scooter',color})   K.ride(model,vehicle,{t0,t1,pose})   K.steer(v,angle)  K.pedal(v,angle)
     (K.retroCar and K.bike have seat / hands / feet anchors; K.drive(v,distance) turns the wheels)
   Needs modo-toon-core.js and modo-toon-char.js.
   ===================================================================== */
(window.ModoExt = window.ModoExt || []).push(function (K, ctx) {
  'use strict';
  var THREE = ctx.THREE, app = ctx.app, scene = ctx.scene;
  if (!K._toon) return;

  var sin = Math.sin, cos = Math.cos, PI = Math.PI, max = Math.max, min = Math.min, abs = Math.abs, acos = Math.acos, floor = Math.floor;
  function cl(v, a, b) { return min(b, max(a, v)); }
  function V3(a) { return a && a.isVector3 ? a.clone() : new THREE.Vector3(a[0], a[1], a[2]); }
  function M(c, o) { return K.toonMat(c, o); }
  function warn(msg) { try { console.log('Modo act: ' + msg); } catch (e) { } }

  /* ---------------- "late" hook: runs after the updaters and the GLB sync, before drawing ---------------- */
  var L = { fn: [], t: 0, upd: false };
  var reset0 = K._reset;
  K._reset = function () { if (reset0) reset0.apply(K, arguments); L.fn = []; L.upd = false; };
  function ensure() { if (L.upd) return; L.upd = true; app.onUpdate(function (t) { L.t = t; }); }
  K.late = function (f) { ensure(); L.fn.push(f); };
  var prevRender = app._render;
  app._render = function (film) {
    var i;
    for (i = 0; i < L.fn.length; i++) {
      try { L.fn[i](L.t); } catch (e) { L.fn[i] = function () { }; warn(e && e.message ? e.message : e); }
    }
    if (prevRender) prevRender(film); else film();
  };

  /* =====================================================================
     TWO-BONE INVERSE KINEMATICS (works on any chain of Object3D: A = upper, B = middle, C = end)
     ===================================================================== */
  function wq(o) { return o.getWorldQuaternion(new THREE.Quaternion()); }
  function wp(o) { return o.getWorldPosition(new THREE.Vector3()); }
  function setWorldQuat(o, q) {
    var pq = new THREE.Quaternion();
    if (o.parent) o.parent.getWorldQuaternion(pq);
    o.quaternion.copy(pq.invert().multiply(q));
  }
  function solve2(A, B, C, target, o) {
    o = o || {};
    A.updateWorldMatrix(true, true);
    var qC0 = o.keep ? wq(C) : null;
    /* when the end keeps its orientation (flat foot) its offset (sole) stays a fixed world direction */
    var woff = (o.offset && qC0) ? o.offset.clone().applyQuaternion(qC0) : null;
    function endPos() {
      if (woff) return wp(C).add(woff);
      var v = new THREE.Vector3(); if (o.offset) v.copy(o.offset); return C.localToWorld(v);
    }
    var pa = wp(A), pb = wp(B), pc = endPos();
    var l1 = pa.distanceTo(pb);
    if (l1 < 1e-5 || pb.distanceTo(pc) < 1e-5) return;
    var qA0 = A.quaternion.clone(), qB0 = B.quaternion.clone(), it;
    /* a rigid chain is solved in one round; a flat foot (fixed offset) needs a few rounds */
    for (it = 0; it < 5; it++) {
      A.updateWorldMatrix(true, true);
      pa = wp(A); pb = wp(B); pc = endPos();
      var l2 = pb.distanceTo(pc), d = cl(target.distanceTo(pa), abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
      /* 1) bend the middle joint to the right angle */
      var Bnew = acos(cl((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
      var v1 = pa.clone().sub(pb).normalize(), v2 = pc.clone().sub(pb).normalize();
      var Bcur = acos(cl(v1.dot(v2), -1, 1));
      var axis = new THREE.Vector3().crossVectors(v1, v2);
      if (axis.length() < 1e-4) {
        var pole = o.pole ? V3(o.pole) : new THREE.Vector3(0, 0, 1);
        axis.crossVectors(v1, pole); if (axis.length() < 1e-4) axis.set(1, 0, 0);
      }
      axis.normalize();
      setWorldQuat(B, new THREE.Quaternion().setFromAxisAngle(axis, Bnew - Bcur).multiply(wq(B)));
      /* 2) turn the whole limb so that the end reaches the target */
      A.updateWorldMatrix(true, true);
      pa = wp(A); pc = endPos();
      var from = pc.clone().sub(pa).normalize(), to = target.clone().sub(pa).normalize();
      setWorldQuat(A, new THREE.Quaternion().setFromUnitVectors(from, to).multiply(wq(A)));
      A.updateWorldMatrix(true, true);
      if (endPos().distanceTo(target) < 1e-4 || !woff) break;
    }
    if (qC0) { A.updateWorldMatrix(true, true); setWorldQuat(C, qC0); }
    var w = o.weight == null ? 1 : o.weight;
    if (w < 1) { A.quaternion.copy(qA0).slerp(A.quaternion, w); B.quaternion.copy(qB0).slerp(B.quaternion, w); }
  }
  K._solve2 = solve2;

  /* ---------------- find the arm / leg bones ---------------- */
  function sideOf(n) {
    if (/left/i.test(n)) return 'L'; if (/right/i.test(n)) return 'R';
    if (/(^|[._:\-\s])l([._:\-\s\d]|$)/i.test(n) || /^L[A-Z]/.test(n) || /[a-z]L\d*$/.test(n)) return 'L';
    if (/(^|[._:\-\s])r([._:\-\s\d]|$)/i.test(n) || /^R[A-Z]/.test(n) || /[a-z]R\d*$/.test(n)) return 'R';
    return '';
  }
  function chainOf(model, limb) {
    var cache = model.userData._chains || (model.userData._chains = {}), key = typeof limb === 'string' ? limb : JSON.stringify(limb);
    if (cache[key]) return cache[key];
    var res = null, toon = model.userData && model.userData.toon;
    if (typeof limb === 'object' && limb.a) {
      var a = K.bone(model, limb.a), b = K.bone(model, limb.b), c = K.bone(model, limb.c);
      if (a && b && c) res = { a: a, b: b, c: c, off: limb.offset ? V3(limb.offset) : null, leg: !!limb.leg };
    } else if (toon) {
      var si = /L$/.test(limb) ? 0 : 1;
      if (/^arm/.test(limb)) { var A = toon.arms[si]; res = { a: A.sh, b: A.el, c: A.hold, off: null, leg: false }; }
      else { var G = toon.legs[si]; res = { a: G.hip, b: G.knee, c: G.foot, off: new THREE.Vector3(0, -0.065, 0), leg: true }; }
    } else {
      var kind = /^arm/.test(limb) ? 'arm' : 'leg', want = /L$/.test(limb) ? 'L' : 'R', cands = [];
      model.traverse(function (o) {
        if (!o.isBone || !o.name) return;
        var n = o.name;
        if (kind === 'arm' ? (/(hand|wrist)/i.test(n) && !/(thumb|index|middle|ring|pinky|little|finger)/i.test(n)) : (/(foot|ankle)/i.test(n) && !/(toe|ball)/i.test(n))) {
          if (sideOf(n) === want) cands.push(o);
        }
      });
      cands.sort(function (x, y) { return x.name.length - y.name.length; });
      var end = cands[0];
      if (end) {
        var mid = end.parent; while (mid && /(twist|roll)/i.test(mid.name) && mid.parent) mid = mid.parent;
        var up = mid && mid.parent; while (up && /(twist|roll)/i.test(up.name) && up.parent) up = up.parent;
        if (mid && up && mid.isBone && up.isBone) res = { a: up, b: mid, c: end, off: null, leg: kind === 'leg' };
      }
    }
    if (!res) { warn('cannot find the ' + key + ' bones of this model; give names: K.ik(model,{a:"UpperArm",b:"ForeArm",c:"Hand"},target)'); return null; }
    cache[key] = res; return res;
  }
  function endPoint(ch) { var v = new THREE.Vector3(); if (ch.off) v.copy(ch.off); ch.c.updateWorldMatrix(true, false); return ch.c.localToWorld(v); }
  function targetPos(tg, t) {
    var r = typeof tg === 'function' ? tg(t) : tg;
    if (!r) return null;
    if (r.isVector3) return r.clone();
    if (r.isObject3D) { r.updateWorldMatrix(true, false); return r.getWorldPosition(new THREE.Vector3()); }
    return new THREE.Vector3(r[0], r[1], r[2]);
  }
  function setWorldPos(obj, v) {
    if (obj.parent) { obj.parent.updateWorldMatrix(true, false); obj.position.copy(obj.parent.worldToLocal(v.clone())); } else obj.position.copy(v);
  }

  /* K.ik(model,limb,target,{t0,t1,fade,weight,align,flat,pole}) */
  K.ik = function (model, limb, target, o) {
    o = o || {};
    var ch = chainOf(model, limb); if (!ch) return null;
    var t0 = o.t0, t1 = o.t1, fade = o.fade == null ? 0.3 : o.fade, W = o.weight == null ? 1 : o.weight, h = { off: false };
    K.late(function (t) {
      if (h.off) return;
      var w = W;
      if (t0 != null) { if (t < t0 - fade) return; if (t < t0) w *= K.smooth(t0 - fade, t0, t); }
      if (t1 != null) { if (t > t1 + fade) return; if (t > t1) w *= 1 - K.smooth(t1, t1 + fade, t); }
      if (w <= 0.001) return;
      var p = targetPos(target, t); if (!p) return;
      solve2(ch.a, ch.b, ch.c, p, { offset: ch.off, weight: w, keep: o.flat != null ? o.flat : ch.leg, pole: o.pole });
      if (o.align && target && target.isObject3D) {
        ch.c.updateWorldMatrix(true, false);
        var q = wq(target); if (o.alignRot) q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(o.alignRot[0], o.alignRot[1], o.alignRot[2])));
        var cur = wq(ch.c); setWorldQuat(ch.c, cur.slerp(q, w));
      }
    });
    return h;
  };
  K.reach = K.ik;

  /* =====================================================================
     PICK UP / CARRY / PUT DOWN
     K.carry(model,'armR',obj,{t0:2, t1:6, to:[x,y,z] or object, lift:0.25, rt:0.5, offset:[0,0,0]})
       before t0 the arm reaches for obj; from t0 the obj is in the hand; with `to` the hand carries it
       there and lets go at t1. Without `to` the object stays in the hand (use your own pose, e.g. 'carry').
     ===================================================================== */
  K.carry = function (model, limb, obj, o) {
    o = o || {};
    var ch = chainOf(model, limb); if (!ch) return null;
    var t0 = o.t0 || 0, t1 = o.t1 == null ? 1e9 : o.t1, rt = o.rt == null ? 0.5 : o.rt, lift = o.lift == null ? 0.25 : o.lift, hasTo = !!o.to;
    obj.updateWorldMatrix(true, false);
    var S = obj.getWorldPosition(new THREE.Vector3()), offs = o.offset ? V3(o.offset) : new THREE.Vector3();
    function path(t) {
      if (t <= t0 || !hasTo) return S.clone();
      var P = targetPos(o.to, t), u = K.smooth(t0, t1, t), p = S.clone().lerp(P, u); p.y += lift * sin(u * PI); return p;
    }
    K.ik(model, limb, path, { t0: t0, t1: hasTo ? t1 : t0, fade: rt, align: false });
    K.late(function (t) {
      if (t < t0) return;
      if (!hasTo || t <= t1) {
        var hp = endPoint(ch).add(offs);
        setWorldPos(obj, hp);
        if (o.follow === 'full') {
          var q = wq(ch.c); if (o.rot) q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rot[0], o.rot[1], o.rot[2])));
          setWorldQuat(obj, q);
        }
      } else setWorldPos(obj, targetPos(o.to, t).add(offs));
    });
    return obj;
  };
  /* stick something to a bone permanently (hat, sword, bag, ...) */
  K.attach = function (obj, model, boneName, o) {
    o = o || {}; var b = K.bone(model, boneName);
    if (!b) { warn('bone not found: ' + boneName); return obj; }
    if (obj.parent) obj.parent.remove(obj);
    b.add(obj);
    if (o.pos) obj.position.set(o.pos[0], o.pos[1], o.pos[2]);
    if (o.rot) obj.rotation.set(o.rot[0], o.rot[1], o.rot[2]);
    if (o.scale) obj.scale.setScalar(o.scale);
    return obj;
  };

  /* =====================================================================
     MOVING AROUND
     ===================================================================== */
  K.faceTo = function (model, target, o) {
    o = o || {}; var p = targetPos(target, L.t), mp = model.getWorldPosition(new THREE.Vector3());
    model.rotation.y = Math.atan2(p.x - mp.x, p.z - mp.z) + (o.offset || 0);
  };
  /* K.timeline(model,t,[[0,'idle'],[3,'walk',1.2],[6,'sit']],{blend:0.4}) -> name of the current pose */
  K.timeline = function (model, t, steps, o) {
    o = o || {}; var b = o.blend == null ? 0.4 : o.blend, i = 0, j;
    for (j = steps.length - 1; j >= 0; j--) if (t >= steps[j][0]) { i = j; break; }
    var cur = steps[i], pv = i > 0 ? steps[i - 1] : cur, k = i > 0 ? K.smooth(cur[0], cur[0] + b, t) : 1;
    K.blend(model, pv[1], cur[1], k, t, cur[2] || 1);
    return cur[1];
  };
  /* K.walkTo(model,t,{from:[x,y,z],to:[x,y,z],t0,t1,gait:'walk'|'run',idle:'idle',snap:true,body:true}) */
  K.walkTo = function (model, t, o) {
    var f = V3(o.from), g = V3(o.to), t0 = o.t0 || 0, t1 = o.t1 == null ? t0 + 4 : o.t1, u = cl((t - t0) / (t1 - t0), 0, 1);
    var pos = f.clone().lerp(g, u), dir = g.clone().sub(f); dir.y = 0;
    var moving = t >= t0 && t <= t1 && dir.length() > 1e-4, dist = dir.length(), gait = o.gait || 'walk';
    if (dir.length() > 1e-4 && t >= t0) model.rotation.y = Math.atan2(dir.x, dir.z);     /* before t0 the body keeps the direction you gave it */
    if (o.snap && K.groundAt) pos.y = K.groundAt(pos.x, pos.z, { ignore: [model] });
    model.position.copy(pos);
    if (o.body !== false) {
      var isT = !!(model.userData && model.userData.toon), name = moving ? gait : (o.idle || 'idle');
      var vel = dist / max(0.001, t1 - t0), base = isT ? K.toonSpeed(model, gait, 1) : K.speed(gait, 1, model), sp = moving ? max(0.2, vel / max(0.01, base)) : 1;
      if (isT) K.toonBody(model, name, t, sp); else K.pose(model, name, t, sp);
    }
    return moving;
  };
  /* K.footPlant(model,{ankle:0.08}) : feet are pushed onto the ground / steps under them while they are low */
  K.footPlant = function (model, o) {
    o = o || {}; var hs = [], ankle = o.ankle == null ? 0.08 : o.ankle;
    ['legL', 'legR'].forEach(function (limb) {
      var ch = chainOf(model, limb); if (!ch || !K.groundAt) return;
      K.late(function () {
        var fp = endPoint(ch), gy = K.groundAt(fp.x, fp.z, { from: fp.y + 0.7, ignore: [model] }), tgt = new THREE.Vector3(fp.x, gy + (ch.off ? 0 : ankle), fp.z);
        var w = 1 - K.smooth(0.01, 0.14, fp.y - (gy + (ch.off ? 0 : ankle)));
        if (fp.y < gy + (ch.off ? 0 : ankle) - 0.0001) w = 1;
        if (w > 0.01) solve2(ch.a, ch.b, ch.c, tgt, { offset: ch.off, weight: w, keep: true });
      });
    });
  };

  /* =====================================================================
     LADDER, CLIMBING, STAIRS
     ===================================================================== */
  function bar(a, b, r, mat, parent, seg) {
    var A = V3(a), B = V3(b), d = B.clone().sub(A), len = d.length();
    var m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg || 8), mat);
    m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    if (parent) parent.add(m); return m;
  }
  /* K.ladder({h:3, w:0.6, rungs:0.3, color}) : stands on the floor, front = +z */
  K.ladder = function (o) {
    o = o || {}; var h = o.h || 3, w = o.w || 0.6, rs = o.rungs || 0.3, g = new THREE.Group(), wood = M(o.color != null ? o.color : 0x9a6b3e), i;
    bar([-w / 2, 0, 0], [-w / 2, h, 0], 0.035, wood, g); bar([w / 2, 0, 0], [w / 2, h, 0], 0.035, wood, g);
    for (i = 1; i * rs <= h - 0.1; i++) bar([-w / 2, i * rs, 0], [w / 2, i * rs, 0], 0.022, wood, g).rotation.z = 0;
    var rungs = []; for (i = 1; i * rs <= h - 0.1; i++) rungs.push(i * rs);
    g.userData.ladder = { h: h, w: w, rs: rs, y0: rs, rungs: rungs }; K.outline(g); return g;
  };
  /* K.climb(model,ladder,{t0,t1,from:0,to:2.4}) : the character climbs; feet and hands land on real rungs.
     Do not set the model position yourself between t0 and t1. */
  K.climb = function (model, lad, o) {
    o = o || {}; var u = lad.userData.ladder, t0 = o.t0 || 0, t1 = o.t1 == null ? t0 + 4 : o.t1, from = o.from || 0, to = o.to == null ? u.h - 1.7 : o.to;
    var toon = model.userData && model.userData.toon, sc = toon ? toon.s : 1, rs = u.rs, y0 = u.y0, fade = 0.35, handB = Math.round((1.5 * sc - y0) / rs) - 1, footB = Math.round((0.12 * sc - y0) / rs) - 1;
    var zBody = (o.gap == null ? 0.34 : o.gap) * sc, xs = u.w * 0.3, sgnA = { L: -1, R: 1 }, sgnF = { L: -1, R: 1 };
    function hy(t) { return from + (to - from) * K.smooth(t0, t1, t); }
    function limbY(k, phase, base) {
      var c = k + phase, n = floor(c), f = c - n, mv = K.smooth(0, 0.5, f); return { y: max(0, y0 + (2 * n + base + 2 * mv) * rs), lift: sin(mv * PI) };
    }
    function rungPoint(side, kind, t) {
      var k = hy(t) / (2 * rs), isHand = kind === 'hand', ph = (side === 'L') === isHand ? 0 : 0.5;
      var l = limbY(k, ph, (isHand ? handB : footB) - (ph === 0 ? 0 : 1));
      lad.updateWorldMatrix(true, false);
      return lad.localToWorld(new THREE.Vector3((isHand ? sgnA[side] : sgnF[side]) * xs, l.y, 0.03 + 0.07 * l.lift));
    }
    K.late(function (t) {
      if (t < t0 - fade || t > t1 + fade) return;
      var tt = cl(t, t0, t1);
      lad.updateWorldMatrix(true, false);
      var wpos = lad.localToWorld(new THREE.Vector3(0, hy(tt), zBody));
      var lq = new THREE.Quaternion(); lad.getWorldQuaternion(lq);
      setWorldPos(model, wpos); setWorldQuat(model, lq.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), PI)));
      if (toon) K.toonBody(model, 'clamber', tt);
      model.updateWorldMatrix(true, true);
      ['L', 'R'].forEach(function (sd) {          /* which side of the ladder is this arm / leg really on? */
        var ca = chainOf(model, 'arm' + sd), cf = chainOf(model, 'leg' + sd), lp;
        if (ca) { lp = lad.worldToLocal(wp(ca.a)); if (abs(lp.x) > 1e-3) sgnA[sd] = lp.x < 0 ? -1 : 1; }
        if (cf) { lp = lad.worldToLocal(wp(cf.a)); if (abs(lp.x) > 1e-3) sgnF[sd] = lp.x < 0 ? -1 : 1; }
      });
    });
    var win = { t0: t0, t1: t1, fade: fade };
    K.ik(model, 'armL', function (t) { return rungPoint('L', 'hand', cl(t, t0, t1)); }, win);
    K.ik(model, 'armR', function (t) { return rungPoint('R', 'hand', cl(t, t0, t1)); }, win);
    K.ik(model, 'legL', function (t) { return rungPoint('L', 'foot', cl(t, t0, t1)); }, win);
    K.ik(model, 'legR', function (t) { return rungPoint('R', 'foot', cl(t, t0, t1)); }, win);
  };
  /* K.stairs({steps:8,w:2,rise:0.18,run:0.3}) : goes up toward +z, first step at z=0. Use with K.walkTo(...,{snap:true}) + K.footPlant */
  K.stairs = function (o) {
    o = o || {}; var n = o.steps || 8, w = o.w || 2, rise = o.rise || 0.18, run = o.run || 0.3, g = new THREE.Group(), m = M(o.color != null ? o.color : 0xb9b2a4), i;
    for (i = 0; i < n; i++) { var b = new THREE.Mesh(new THREE.BoxGeometry(w, rise * (i + 1), run), m); b.position.set(0, rise * (i + 1) / 2, i * run + run / 2); g.add(b); }
    g.userData.stairs = { n: n, rise: rise, run: run }; K.outline(g); return g;
  };

  /* =====================================================================
     VEHICLES AND RIDING
     ===================================================================== */
  function anchor(parent, x, y, z) { var a = new THREE.Object3D(); a.position.set(x, y, z); parent.add(a); return a; }
  function wheel(R, tube, mat, rim) {
    var g = new THREE.Group(), tire = new THREE.Mesh(new THREE.TorusGeometry(R - tube, tube, 8, 22), mat); tire.rotation.y = PI / 2; g.add(tire);
    var hub = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.12, R * 0.12, tube * 2.4, 10), rim); hub.rotation.z = PI / 2; g.add(hub);
    for (var i = 0; i < 4; i++) { var sp = new THREE.Mesh(new THREE.BoxGeometry(0.012, (R - tube) * 2, 0.012), rim); sp.rotation.x = i * PI / 4; g.add(sp); }
    return g;
  }
  /* K.bike({kind:'cycle'|'motor'|'scooter', color}) : faces +z, wheels on the floor */
  K.bike = function (o) {
    o = o || {}; var kind = o.kind || 'cycle', col = o.color != null ? o.color : (kind === 'cycle' ? 0x2f6db3 : kind === 'motor' ? 0xc8302a : 0x3a9a6a);
    var g = new THREE.Group(), fm = M(col), dk = M(0x1d1d22), ch = M(0xdfe3e6), tire = M(0x1a1a1e), steer = new THREE.Group(), u = g.userData;
    u.kind = kind; u.wheels = [];
    var R = kind === 'scooter' ? 0.2 : (kind === 'motor' ? 0.36 : 0.34), tube = kind === 'cycle' ? 0.025 : 0.05;
    var rw = wheel(R, tube, tire, ch); rw.position.set(0, R, kind === 'cycle' ? -0.55 : -0.58); g.add(rw);
    var fw = wheel(R, tube, tire, ch); fw.position.set(0, R, 0.0); steer.add(fw);
    steer.position.set(0, 0, kind === 'cycle' ? 0.5 : 0.56); g.add(steer); u.steerG = steer; u.wheels = [rw, fw]; u.r = R; 
    if (kind === 'cycle') {
      var bb = [0, 0.3, 0.0], seatTop = [0, 0.86, -0.2], hubR = [0, R, -0.55];
      bar(hubR, bb, 0.018, fm, g); bar(bb, seatTop, 0.02, fm, g); bar(seatTop, hubR, 0.016, fm, g); bar(bb, [0, 0.9, 0.44], 0.02, fm, g); bar(seatTop, [0, 0.9, 0.42], 0.02, fm, g);
      bar([0, 0.9, -0.06], [0, R, 0], 0.016, fm, steer);
      var sad = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), dk); sad.scale.set(0.09, 0.03, 0.16); sad.position.set(0, 0.9, -0.22); g.add(sad);
      bar([-0.28, 1.0, -0.06], [0.28, 1.0, -0.06], 0.016, dk, steer);
      var crank = new THREE.Group(); crank.position.set(0, 0.3, 0.0); g.add(crank); u.crank = crank;
      bar([0.12, 0, 0], [0.12, -0.17, 0], 0.01, ch, crank); bar([-0.12, 0, 0], [-0.12, 0.17, 0], 0.01, ch, crank);
      var pR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.14), dk), pL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.14), dk);
      pR.position.set(0.15, -0.17, 0); pL.position.set(-0.15, 0.17, 0); crank.add(pR); crank.add(pL); u.footR = pR; u.footL = pL;
      u.seat = anchor(g, 0, 0.9, -0.22); u.handL = anchor(steer, -0.26, 1.0, -0.06); u.handR = anchor(steer, 0.26, 1.0, -0.06);
    } else if (kind === 'motor') {
      var body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.8), fm); body.position.set(0, 0.55, -0.15); g.add(body);
      var tank = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), fm); tank.scale.set(0.2, 0.15, 0.3); tank.position.set(0, 0.78, 0.15); g.add(tank);
      var eng = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.25, 0.35), M(0x6b6f76)); eng.position.set(0, 0.35, 0.0); g.add(eng);
      var sd = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.55), dk); sd.position.set(0, 0.74, -0.38); g.add(sd);
      bar([0, 0.75, 0.55 - 0.56], [0, R, 0], 0.03, ch, steer); bar([-0.34, 0.98, -0.1], [0.34, 0.98, -0.1], 0.02, dk, steer);
      bar([0.12, 0.28, -0.5], [0.12, 0.3, -0.95], 0.03, ch, g);
      u.seat = anchor(g, 0, 0.78, -0.4); u.handL = anchor(steer, -0.32, 0.98, -0.1); u.handR = anchor(steer, 0.32, 0.98, -0.1);
      u.footL = anchor(g, -0.3, 0.3, -0.25); u.footR = anchor(g, 0.3, 0.3, -0.25);
    } else {
      var deck = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.85), fm); deck.position.set(0, 0.16, -0.28); g.add(deck);
      bar([0, 0.2, 0.54], [0, 1.0, 0.56], 0.025, ch, steer); bar([-0.25, 1.0, 0.56], [0.25, 1.0, 0.56], 0.02, dk, steer);
      u.seat = anchor(g, 0, 0.2, -0.3); u.handL = anchor(steer, -0.24, 1.0, 0); u.handR = anchor(steer, 0.24, 1.0, 0);
      u.footL = anchor(g, -0.1, 0.2, -0.45); u.footR = anchor(g, 0.1, 0.2, -0.1); u.stand = true;
    }
    K.outline(g, { maxR: 80 }); return g;
  };
  K.steer = function (v, angle) {
    var u = v.userData;
    if (u.steerG) u.steerG.rotation.y = angle;                                  /* bike / scooter handlebar + front wheel */
    if (u.steerPivots) u.steerPivots.forEach(function (p) { p.rotation.y = angle * 0.5; });   /* car front wheels */
    if (u.steerWheel) u.steerWheel.rotation.z = -angle * 2.5;                   /* car steering wheel */
  };
  K.pedal = function (v, angle) { if (v.userData.crank) v.userData.crank.rotation.x = angle; };

  /* K.ride(model,vehicle,{t0,t1,pose,seatOffset:[x,y,z],before:[x,y,z],after:[x,y,z]})
     The character sits on the seat, hands hold the handles / wheel, feet on pedals. Works with K.bike, K.retroCar
     and any vehicle that has userData.seat / handL / handR / footL / footR (objects). */
  K.ride = function (model, v, o) {
    o = o || {}; var u = v.userData, t0 = o.t0, t1 = o.t1, toon = model.userData && model.userData.toon, riding = null, hd = null;
    if (!u.seat) { warn('this vehicle has no seat anchor'); return null; }
    var swapA = false, swapF = false, decided = false;
    function decide() {
      decided = true; model.updateWorldMatrix(true, true);
      var aL = chainOf(model, 'armL'), aR = chainOf(model, 'armR'), lL = chainOf(model, 'legL'), lR = chainOf(model, 'legR');
      if (aL && aR && u.handL && u.handR) { var a1 = wp(aL.a), b1 = wp(aR.a), hl = wp(u.handL), hr = wp(u.handR); swapA = a1.distanceTo(hl) + b1.distanceTo(hr) > a1.distanceTo(hr) + b1.distanceTo(hl); }
      if (lL && lR && u.footL && u.footR) { var c1 = wp(lL.a), d1 = wp(lR.a), fl = wp(u.footL), fr = wp(u.footR); swapF = c1.distanceTo(fl) + d1.distanceTo(fr) > c1.distanceTo(fr) + d1.distanceTo(fl); }
    }
    function fit() {      /* cartoon arms are short: slide the rider toward the handles until the hands can reach */
      var shift = 0;
      [['armL', swapA ? 'handR' : 'handL'], ['armR', swapA ? 'handL' : 'handR']].forEach(function (pr) {
        var ch = chainOf(model, pr[0]), an = u[pr[1]]; if (!ch || !an) return;
        var pa = wp(ch.a), pb = wp(ch.b), pc = endPoint(ch), reach = (pa.distanceTo(pb) + pb.distanceTo(pc)) * 0.97, tg = wp(an), d = pa.distanceTo(tg);
        if (d > reach) {
          var dl = v.worldToLocal(tg.clone()).sub(v.worldToLocal(pa.clone()));
          var need = dl.z - Math.sqrt(max(0, reach * reach - dl.x * dl.x - dl.y * dl.y));     /* exact slide along the vehicle's z axis */
          shift = max(shift, min(max(0, need), o.maxShift == null ? 0.3 : o.maxShift));
        }
      });
      if (shift > 0) { model.position.z += shift; model.updateWorldMatrix(true, true); }
    }
    var pose = o.pose != null ? o.pose : (u.kind === 'cycle' ? 'cycle' : (u.kind === 'car' ? 'drive' : 'sit')), off = o.seatOffset || [0, 0, 0];
    K.late(function (t) {
      var on = (t0 == null || t >= t0) && (t1 == null || t <= t1);
      if (!on) {
        if (riding !== false) { if (model.parent) model.parent.remove(model); scene.add(model); riding = false; model.rotation.set(0, model.rotation.y, 0); }
        var ap = t > (t1 == null ? 1e18 : t1) ? o.after : o.before; if (ap) model.position.set(ap[0], ap[1], ap[2]);
        return;
      }
      if (riding !== true) {
        if (!toon && hd === null) {     /* other models: how high is the pelvis above the feet (measured once) */
          var hb = K.bone(model, 'hips') || K.bone(model, 'pelvis'); model.updateWorldMatrix(true, true);
          hd = hb ? max(0, hb.getWorldPosition(new THREE.Vector3()).y - model.getWorldPosition(new THREE.Vector3()).y) : 0;
        }
        if (model.parent) model.parent.remove(model); v.add(model); riding = true;
      }
      model.quaternion.identity();
      if (toon && pose) K.toonBody(model, pose, t);
      var hipsDrop = toon ? toon.hips.position.y * toon.s : (hd || 0);
      var sp = u.seat.position;
      model.position.set(sp.x + off[0], sp.y + off[1] - hipsDrop + (toon ? 0.02 : 0), sp.z + off[2]);
      model.updateWorldMatrix(true, true);
      if (!decided) decide();
      if (o.fit !== false) fit();
    });
    var win = { t0: t0, t1: t1, fade: 0.2 };
    if (u.handL) K.ik(model, 'armL', function () { return swapA ? u.handR : u.handL; }, win);
    if (u.handR) K.ik(model, 'armR', function () { return swapA ? u.handL : u.handR; }, win);
    if (u.footL) K.ik(model, 'legL', function () { return swapF ? u.footR : u.footL; }, win);
    if (u.footR) K.ik(model, 'legR', function () { return swapF ? u.footL : u.footR; }, win);
    return model;
  };
});
