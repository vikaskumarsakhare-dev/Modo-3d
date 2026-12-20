/* =====================================================================
   Modo 3D  -  TOON CHARACTERS   (file 2 of 4: modo-toon-char.js)
   ---------------------------------------------------------------------
   K.toon({...})              big-head cartoon person (round glasses, cap, coat, bow tie ...)
   K.pose / K.blend / K.emote / K.look / K.speak / K.life / K.speed
                              the SAME calls you already use for K.person now also
                              work for K.toon people (old people are not changed)
   New poses  : idle walk run sweep shock pinCoat point wave salute cheer think write
                lean sit crouch bow hold carry holdUp read show handsUp aim
   New faces  : happy laugh sad angry shock worry smirk think sleepy
   K.toonSquash(p,t,{t0,amount})   squash & stretch bounce (surprise "boing")
   K.toonHop(p,t,{t0,dur,h})       jump with stretch in the air and squash on landing
   K.toonHold(p,'R',obj,{pos,rot}) put a prop (broom, paper ...) into a hand
   K.toonPin(p,true) / K.toonTear(p,true)   safety pin and torn coat patch
   K.toonSpeed(p,'walk',speed)     ground speed so the feet do not slide
   K.toonFace(p,{...})             set face numbers directly
   K.poseDef('name',{aRx:-1.5,...}) your own pose (numbers or functions of time) - works with K.pose/K.blend
   K.toonBody(p,'pose',t)          body pose only (does not reset the face)
   K.bone(p,'handR')               the real joint object (rotate / attach things to it)
   Options of K.toon: body:'thin'|'fat'|number, child:true, hat:'top'|'beanie'|'bowler'|'fedora', hatColor,
                      lashes:true, fingers:true, eyes:color
   Needs modo-toon-core.js (loaded before this file).
   ===================================================================== */
(window.ModoExt = window.ModoExt || []).push(function (K, ctx) {
  'use strict';
  var THREE = ctx.THREE, app = ctx.app;
  var TN = K._toon;
  if (!TN) return;

  var sin = Math.sin, cos = Math.cos, abs = Math.abs, PI = Math.PI, max = Math.max, min = Math.min;
  function cl(v, a, b) { return min(b, max(a, v)); }
  function mixn(a, b, k) { return a + (b - a) * k; }
  function M(c) { return K.toonMat(c); }
  function shade(c, k) { var o = new THREE.Color(c); o.multiplyScalar(k); return o.getHex(); }
  function rnd(seed) { var s = (seed * 9301 + 49297) % 233280; return function () { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }

  /* ---------- small geometry helpers ---------- */
  var SG = {}, CG = {};
  function sph(w, h) { var k = w + '_' + h; return SG[k] || (SG[k] = new THREE.SphereGeometry(1, w, h)); }
  function capsule(r, len, seg) {
    var k = r + '_' + len + '_' + (seg || 10);
    if (CG[k]) return CG[k];
    var pts = [], i, n = 5, a;
    for (i = 0; i <= n; i++) { a = -PI / 2 + PI / 2 * i / n; pts.push(new THREE.Vector2(max(0.0001, r * cos(a)), -len + r * sin(a))); }
    for (i = 1; i <= n; i++) { a = PI / 2 * i / n; pts.push(new THREE.Vector2(max(0.0001, r * cos(a)), r * sin(a))); }
    return (CG[k] = new THREE.LatheGeometry(pts, seg || 10));
  }
  function mesh(g, m, x, y, z, p) { var o = new THREE.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); if (p) p.add(o); return o; }
  function ell(rx, ry, rz, m, x, y, z, p, w, h) { var o = mesh(sph(w || 14, h || 10), m, x, y, z, p); o.scale.set(rx, ry, rz); return o; }
  function box(w, h, d, m, x, y, z, p) { return mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, p); }
  function J(p, x, y, z) { var g = new THREE.Group(); g.position.set(x || 0, y || 0, z || 0); p.add(g); return g; }
  function noInk(o) { o.userData.noOutline = true; return o; }
  function cyl2(a, b, h, m, x, y, z, p) { return mesh(new THREE.CylinderGeometry(a, b, h, 16), m, x, y, z, p); }

  /* =====================================================================
     K.toon  -  build one person
     ===================================================================== */
  var SKINS = [0xf6d2ae, 0xf0c08f, 0xd9a273, 0xb57a52, 0x8a5a3a, 0x65402a];
  var COATS = [0x8a5a32, 0x3f6b8f, 0x6b3f5c, 0x4d6b3a, 0x7a2f2f, 0x35465c, 0x9a7b3a];
  var HAIRS = [0x1b120d, 0x3a2416, 0x6b4a2a, 0x8a8a8a, 0xe9e6e0, 0xb7792b];

  K.toon = function (o) {
    o = o || {};
    var seed = o.seed || 0, r = rnd(seed + 11), pick = function (a) { return a[Math.floor(r() * a.length)]; };
    var auto = o.seed != null;
    var skinC = o.skin != null ? o.skin : (auto ? pick(SKINS) : 0xf6d2ae);
    var coatC = o.coat != null ? o.coat : (auto ? pick(COATS) : 0x8a5a32);
    var shirtC = o.shirt != null ? o.shirt : 0xb3342b;
    var pantsC = o.pants != null ? o.pants : 0x3b3b44;
    var shoeC = o.shoes != null ? o.shoes : 0x2a1a12;
    var hairC = o.hair != null ? o.hair : (auto ? pick(HAIRS) : 0xe9e6e0);
    var style = o.hairStyle || (o.female ? 'long' : 'side');
    var bk = o.body === 'fat' ? 1.3 : (o.body === 'thin' ? 0.82 : (typeof o.body === 'number' ? o.body : 1));
    if (o.child) { o.height = o.height || 1.15; o.head = o.head || 1.28; }
    var hk = o.head || 1, Rh = 0.3 * hk, k = Rh / 0.3;
    var sk = M(skinC), coat = M(coatC), shirt = M(shirtC), pants = M(pantsC), shoe = M(shoeC), hairM = M(hairC);
    var dark = M(0x1a120e), white = M(0xfdfbf5), browM = M(o.brow != null ? o.brow : (hairC === 0xe9e6e0 ? 0x8a8580 : hairC));
    var R = { seed: seed, name: 'idle', f: null, hn: { x: 0, y: 0, z: 0 }, hAdd: { x: 0, y: 0, z: 0 }, sq: 0 };
    var root = new THREE.Group(), bodyG = J(root, 0, 0, 0), hips = J(bodyG, 0, 0.585, 0), i, s;
    R.root = root; R.bodyG = bodyG; R.hips = hips;

    /* pelvis + legs */
    ell(0.15 * bk, 0.085, 0.11 * bk, pants, 0, -0.01, 0, hips);
    R.legs = [];
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      var hip = J(hips, s * 0.075, -0.04, 0);
      mesh(capsule(0.05 * bk, 0.24), pants, 0, 0, 0, hip);
      var knee = J(hip, 0, -0.24, 0);
      mesh(capsule(0.044 * bk, 0.24), pants, 0, 0, 0, knee);
      var foot = J(knee, 0, -0.24, 0), sole = J(foot, 0, -0.065, 0);
      ell(0.062, 0.04, 0.105, shoe, 0, -0.025, 0.04, foot, 12, 8);
      R.legs.push({ s: s, hip: hip, knee: knee, foot: foot, sole: sole });
    }

    /* coat (torso) */
    var chest = J(hips, 0, 0.05, 0); R.chest = chest;
    var prof = [[0.001, -0.08], [0.2, -0.07], [0.215, -0.02], [0.2, 0.1], [0.18, 0.2], [0.19, 0.3], [0.175, 0.38], [0.12, 0.44], [0.07, 0.48], [0.001, 0.49]];
    var torso = mesh(new THREE.LatheGeometry(prof.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 18), coat, 0, 0, 0, chest);
    torso.scale.z = 0.78; torso.scale.x = bk;
    if (o.dress != null) {
      var dm = M(o.dress), sp2 = [[0.001, -0.36], [0.3, -0.36], [0.27, -0.2], [0.21, -0.04], [0.001, -0.02]];
      var sk2 = mesh(new THREE.LatheGeometry(sp2.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 20), dm, 0, 0, 0, hips);
      sk2.scale.z = 0.85;
    }
    /* shirt V + lapels + buttons + pockets */
    ell(0.06, 0.11, 0.012, shirt, 0, 0.33, 0.148, chest, 10, 8);
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; var lp = box(0.05, 0.2, 0.014, coat, s * 0.062, 0.335, 0.152, chest); lp.rotation.z = -s * 0.32; }
    for (i = 0; i < 3; i++) ell(0.012, 0.012, 0.008, dark, 0, 0.22 - i * 0.085, 0.162, chest, 6, 5).userData.noOutline = true;
    if (!o.noPockets) for (i = 0; i < 2; i++) { s = i ? 1 : -1; box(0.075, 0.06, 0.012, coat, s * 0.1, 0.06, 0.16, chest); }
    if (o.bow != null && o.bow !== false) {
      var bm = M(o.bow === true ? 0x1c1c22 : o.bow);
      ell(0.036, 0.022, 0.016, bm, -0.032, 0.43, 0.108, chest, 8, 6); ell(0.036, 0.022, 0.016, bm, 0.032, 0.43, 0.108, chest, 8, 6); ell(0.014, 0.014, 0.014, bm, 0, 0.43, 0.115, chest, 6, 5);
    }
    if (o.tie != null && o.tie !== false) { var tm = M(o.tie === true ? 0x7a1f2a : o.tie); box(0.034, 0.19, 0.01, tm, 0, 0.33, 0.158, chest); ell(0.022, 0.02, 0.014, tm, 0, 0.43, 0.115, chest, 6, 5); }
    /* safety pin + torn patch (hidden until you switch them on) */
    var pin = J(chest, 0.1, 0.27, 0.166), silver = M(0xc9ced6);
    var p1 = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.075, 5), silver, 0, 0, 0, pin); p1.rotation.z = 1.15;
    var p2 = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.07, 5), silver, 0, 0.018, 0, pin); p2.rotation.z = 1.2;
    mesh(new THREE.TorusGeometry(0.014, 0.004, 5, 10), silver, -0.034, 0.004, 0, pin);
    pin.visible = false; R.pin = pin;
    var tear = J(chest, -0.13, 0.2, 0.17), tdark = M(0x2a1a12);
    for (i = 0; i < 4; i++) { var tb = box(0.012, 0.07 + i * 0.012, 0.006, tdark, (i - 1.5) * 0.02, 0, 0, tear); tb.rotation.z = (i - 1.5) * 0.45; noInk(tb); }
    tear.visible = false; R.tear = tear;

    /* neck + head */
    mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.08, 10), sk, 0, 0.5, 0, chest);
    var headJ = J(chest, 0, 0.5, 0), H = J(headJ, 0, Rh * 0.86, 0); R.head = headJ; R.hc = H;
    ell(Rh * 1.0, Rh * 0.97, Rh * 0.95, sk, 0, 0, 0, H, 28, 20);
    function zs(x, y) { var q = 1 - (x / Rh) * (x / Rh) - (y / (Rh * 0.97)) * (y / (Rh * 0.97)); return Rh * 0.95 * Math.sqrt(max(0, q)); }
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; ell(0.045 * k, 0.07 * k, 0.04 * k, sk, s * Rh * 0.98, -Rh * 0.03, 0, H, 10, 8); }

    /* eyes, lids, brows */
    R.eyes = [];
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      var ex = s * Rh * 0.36, ey = Rh * 0.1, ez = zs(ex, ey) - 0.012 * k;
      var eg = J(H, ex, ey, ez);
      var scl = ell(0.074 * k, 0.088 * k, 0.04 * k, white, 0, 0, 0, eg, 14, 10);
      var pg = J(eg, 0, 0, 0.028 * k);
      var pup = ell(0.034 * k, 0.042 * k, 0.014 * k, M(o.eyes != null ? o.eyes : 0x1a120e), 0, 0, 0, pg, 10, 8);
      noInk(ell(0.01 * k, 0.01 * k, 0.006 * k, white, 0.013 * k, 0.017 * k, 0.012 * k, pg, 6, 5));
      var lid = ell(0.079 * k, 0.095 * k, 0.045 * k, sk, 0, 0, 0.004 * k, eg, 14, 10); lid.visible = false;
      var arc = mesh(new THREE.TorusGeometry(0.058 * k, 0.011 * k, 6, 14, PI), dark, 0, -0.02 * k, 0.04 * k, eg); arc.visible = false; noInk(arc);
      if (o.lashes) for (var li = 0; li < 3; li++) { var la = box(0.026 * k, 0.007 * k, 0.006 * k, dark, s * (0.05 + li * 0.022) * k, 0.082 * k + li * 0.004 * k, 0.04 * k, eg); la.rotation.z = -s * (0.5 + li * 0.35); noInk(la); }
      var bw = J(H, ex, ey + Rh * 0.36, ez + 0.012 * k);
      var br = ell(0.064 * k, 0.014 * k, 0.016 * k, browM, 0, 0, 0, bw, 10, 6);
      R.eyes.push({ s: s, eg: eg, scl: scl, pg: pg, pup: pup, lid: lid, arc: arc, bw: bw, br: br, k: k });
    }
    /* nose, mouth */
    ell(0.036 * k, 0.05 * k, 0.045 * k, sk, 0, -Rh * 0.12, zs(0, -Rh * 0.12) + 0.006, H, 10, 8);
    var mg = J(H, 0, -Rh * 0.42, zs(0, -Rh * 0.42) - 0.004);
    var mIn = ell(0.055 * k, 0.04 * k, 0.02 * k, M(0x3a0f12), 0, 0, 0, mg, 12, 8); mIn.visible = false; noInk(mIn);
    var mTop = ell(0.04 * k, 0.011 * k, 0.012 * k, white, 0, 0.0, 0.014 * k, mg, 8, 6); mTop.visible = false; noInk(mTop);
    var mTng = ell(0.03 * k, 0.016 * k, 0.012 * k, M(0xd8636b), 0, -0.016 * k, 0.012 * k, mg, 8, 6); mTng.visible = false; noInk(mTng);
    var mArc = mesh(new THREE.TorusGeometry(0.055 * k, 0.009 * k, 6, 16, PI), dark, 0, 0, 0.012 * k, mg); mArc.visible = false; noInk(mArc);
    R.mouth = { g: mg, inner: mIn, teeth: mTop, tongue: mTng, arc: mArc, k: k };
    if (o.blush) for (i = 0; i < 2; i++) { s = i ? 1 : -1; noInk(ell(0.05 * k, 0.03 * k, 0.01 * k, M(0xf29a8f), s * Rh * 0.55, -Rh * 0.22, zs(s * Rh * 0.55, -Rh * 0.22) + 0.004, H, 8, 6)); }
    if (o.moustache) for (i = 0; i < 2; i++) { s = i ? 1 : -1; var mu = ell(0.045 * k, 0.017 * k, 0.02 * k, hairM, s * 0.032 * k, -Rh * 0.27, zs(0, -Rh * 0.27) + 0.008, H, 8, 6); mu.rotation.z = -s * 0.25; }
    if (o.beard) { var bg = new THREE.SphereGeometry(1, 20, 8, 0, PI * 2, PI * 0.6, PI * 0.4); var bd = mesh(bg, hairM, 0, 0, 0.005, H); bd.scale.set(Rh * 1.03, Rh * 0.99, Rh * 0.98); }

    /* hair / cap */
    var capG = new THREE.SphereGeometry(1, 22, 10, 0, PI * 2, 0, PI * 0.5);
    function tufts() { for (var q = 0; q < 2; q++) { var t2 = q ? 1 : -1; ell(0.075 * k, 0.12 * k, 0.085 * k, hairM, t2 * Rh * 0.93, Rh * 0.12, -Rh * 0.12, H, 10, 8); ell(0.06 * k, 0.07 * k, 0.07 * k, hairM, t2 * Rh * 0.78, Rh * 0.42, -Rh * 0.2, H, 10, 8); } }
    if (style === 'side') tufts();
    if (style === 'short' || style === 'long' || style === 'bun') {
      var hc = mesh(capG, hairM, 0, Rh * 0.04, -Rh * 0.06, H); hc.scale.set(Rh * 1.04, Rh * 1.0, Rh * 1.0); hc.rotation.x = -0.42;
      if (style === 'long') ell(Rh * 0.92, Rh * 1.0, Rh * 0.48, hairM, 0, -Rh * 0.32, -Rh * 0.6, H, 14, 10);
      if (style === 'bun') ell(Rh * 0.3, Rh * 0.3, Rh * 0.3, hairM, 0, Rh * 1.0, -Rh * 0.32, H, 10, 8);
    }
    if (style === 'curly') for (i = 0; i < 9; i++) { var an = i / 9 * PI * 2; ell(Rh * 0.26, Rh * 0.26, Rh * 0.26, hairM, sin(an) * Rh * 0.78, Rh * 0.55 + cos(an * 2) * Rh * 0.1, cos(an) * Rh * 0.7 - Rh * 0.1, H, 8, 6); }
    if (o.cap != null && o.cap !== false) {
      var cm = M(o.cap === true ? 0x5b3a22 : o.cap);
      var cp = mesh(capG, cm, 0, Rh * 0.2, -Rh * 0.02, H); cp.scale.set(Rh * 1.06, Rh * 0.62, Rh * 1.08); cp.rotation.x = -0.18;
      var brim = ell(Rh * 0.52, Rh * 0.045, Rh * 0.42, cm, 0, Rh * 0.37, Rh * 0.78, H, 12, 6); brim.rotation.x = 0.16;
      ell(Rh * 1.0, Rh * 0.07, Rh * 1.0, cm, 0, Rh * 0.28, 0, H, 20, 6);
    }

    if (o.hat) {
      var hm = M(o.hatColor != null ? o.hatColor : 0x2b2b30), hy = Rh * 0.62;
      if (o.hat === 'top') { cyl2(Rh * 0.62, Rh * 0.62, Rh * 1.1, hm, 0, hy + Rh * 0.55, 0, H); ell(Rh * 1.05, Rh * 0.05, Rh * 1.05, hm, 0, hy, 0, H, 20, 6); }
      else if (o.hat === 'beanie') { var bn = mesh(capG, hm, 0, Rh * 0.12, 0, H); bn.scale.set(Rh * 1.08, Rh * 0.95, Rh * 1.08); ell(Rh * 0.16, Rh * 0.16, Rh * 0.16, M(0xe8e3d8), 0, Rh * 1.05, 0, H, 8, 6); }
      else if (o.hat === 'bowler') { var bw2 = mesh(capG, hm, 0, hy - Rh * 0.12, 0, H); bw2.scale.set(Rh * 0.78, Rh * 0.7, Rh * 0.78); ell(Rh * 1.0, Rh * 0.05, Rh * 1.0, hm, 0, hy - Rh * 0.1, 0, H, 20, 6); }
      else if (o.hat === 'fedora') { var fd = mesh(capG, hm, 0, hy - Rh * 0.1, 0, H); fd.scale.set(Rh * 0.8, Rh * 0.62, Rh * 0.8); ell(Rh * 1.25, Rh * 0.04, Rh * 1.25, hm, 0, hy - Rh * 0.1, 0, H, 20, 6); ell(Rh * 0.82, Rh * 0.07, Rh * 0.82, M(0xb3342b), 0, hy - Rh * 0.02, 0, H, 20, 6); }
    }

    /* glasses */
    if (o.glasses) {
      var gm = M(o.glassesColor != null ? o.glassesColor : (o.glasses === 'dark' ? 0x14110e : 0xc9a227)), rr = (o.glasses === 'dark' ? 0.095 : 0.088) * k;
      for (i = 0; i < 2; i++) {
        s = i ? 1 : -1;
        var gx = s * Rh * 0.36, gy = Rh * 0.1, gz = zs(gx, gy) + 0.036 * k;
        mesh(new THREE.TorusGeometry(rr, 0.011 * k, 6, 22), gm, gx, gy, gz, H);
        if (o.glasses === 'dark') ell(rr, rr * 1.05, 0.008 * k, M(0x0c0a09), gx, gy, gz, H, 12, 8);
        var tp = box(0.01 * k, 0.01 * k, 0.28 * k, gm, s * Rh * 0.96, gy, gz - 0.14 * k, H);
      }
      box(0.06 * k, 0.012 * k, 0.012 * k, gm, 0, Rh * 0.12, zs(0, Rh * 0.12) + 0.036 * k, H);
    }

    /* arms */
    R.arms = [];
    var sleeve = o.sleeve != null ? M(o.sleeve) : coat;
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      var sh = J(chest, s * 0.205, 0.4, 0);
      ell(0.062 * bk, 0.06, 0.06 * bk, sleeve, 0, 0, 0, sh, 10, 8);
      mesh(capsule(0.05 * bk, 0.21), sleeve, 0, 0, 0, sh);
      var el = J(sh, 0, -0.21, 0);
      mesh(capsule(0.045 * bk, 0.2), sleeve, 0, 0, 0, el);
      var hand = J(el, 0, -0.2, 0);
      mesh(new THREE.CylinderGeometry(0.047, 0.047, 0.03, 10), M(o.cuff != null ? o.cuff : 0xf4efe6), 0, -0.01, 0, hand);
      ell(0.056, 0.066, 0.045, sk, 0, -0.065, 0, hand, 10, 8);
      ell(0.022, 0.04, 0.022, sk, -s * 0.045, -0.06, 0.015, hand, 8, 6).rotation.z = s * 0.5;
      var hold = J(hand, 0, -0.07, 0.01), fing = [];
      if (o.fingers) for (var fi = 0; fi < 4; fi++) {
        var fp = J(hand, (fi - 1.5) * 0.026, -0.118, 0.02), fl = 0.034 - (fi === 3 ? 0.006 : 0);
        ell(0.013, fl, 0.013, sk, 0, -fl * 0.7, 0, fp, 6, 5); fing.push(fp);
      }
      R.arms.push({ s: s, sh: sh, el: el, hand: hand, hold: hold, fingers: fing });
    }

    var sc = (o.height || 1.7) / 1.74;
    root.scale.setScalar(sc); R.s = sc;
    R.bones = {
      root: root, hips: hips, chest: chest, head: headJ, headC: H,
      shoulderL: R.arms[0].sh, shoulderR: R.arms[1].sh, elbowL: R.arms[0].el, elbowR: R.arms[1].el, handL: R.arms[0].hand, handR: R.arms[1].hand,
      holdL: R.arms[0].hold, holdR: R.arms[1].hold, hipL: R.legs[0].hip, hipR: R.legs[1].hip, kneeL: R.legs[0].knee, kneeR: R.legs[1].knee,
      footL: R.legs[0].foot, footR: R.legs[1].foot, soleL: R.legs[0].sole, soleR: R.legs[1].sole
    };
    root.userData.toon = R;
    K.outline(root);
    resetFace(R);
    return root;
  };

  /* =====================================================================
     FACE
     ===================================================================== */
  function resetFace(R) {
    R.f = { happy: 0, laugh: 0, sad: 0, angry: 0, shock: 0, worry: 0, smirk: 0, think: 0, sleepy: 0, open: 0, blink: 0, gx: 0, gy: 0, eyeArc: 0, browUp: 0 };
  }
  function applyFace(R) {
    var f = R.f, i, e, cover, scl, tilt, by, pk;
    for (i = 0; i < 2; i++) {
      e = R.eyes[i]; var s = e.s, k = e.k;
      cover = cl(f.sleepy * 0.5 + f.angry * 0.28 + f.sad * 0.22 + f.happy * 0.3 + f.smirk * 0.2 + f.laugh + f.blink + f.think * 0.1 - f.shock, 0, 1);
      scl = 1 + f.shock * 0.2 + f.worry * 0.08;
      e.scl.scale.set(0.074 * k * scl, 0.088 * k * scl, 0.04 * k);
      var Ry = 0.088 * k * scl;
      e.lid.visible = cover > 0.03;
      if (e.lid.visible) {
        e.lid.scale.set(0.079 * k * scl, Ry * 1.08 * cover, 0.045 * k);
        e.lid.position.y = Ry * 1.04 - Ry * 1.08 * cover;
      }
      e.arc.visible = cover > 0.9 && (f.laugh > 0.5 || f.eyeArc > 0.5);
      pk = 1 - f.shock * 0.35 + f.worry * 0.05;
      e.pup.scale.set(0.034 * k * pk, 0.042 * k * pk, 0.014 * k);
      e.pg.position.x = cl(f.gx, -1, 1) * 0.034 * k; e.pg.position.y = cl(f.gy, -1, 1) * 0.04 * k;
      by = f.shock * 0.06 + f.worry * 0.035 + f.happy * 0.012 + f.browUp * 0.04 - f.angry * 0.022 - f.sad * 0.005 + f.think * 0.02;
      tilt = f.worry * 0.5 + f.sad * 0.5 - f.angry * 0.55 + f.think * 0.15 * s * s;
      e.bw.position.y = e.eg.position.y + 0.108 * k * 3.0 / 3.0 * 1.0 + by * k;
      e.br.rotation.z = -s * tilt;
    }
    var m = R.mouth, kk = m.k;
    var curve = f.happy * 0.8 + f.laugh * 0.9 + f.smirk * 0.5 - f.sad * 0.7 - f.angry * 0.3 - f.worry * 0.25;
    var open = cl(f.open + f.laugh * 0.65 + f.shock * 0.55 + f.worry * 0.1, 0, 1);
    var wscale = 1 + f.laugh * 0.3 - f.shock * 0.4;
    m.inner.visible = open > 0.04;
    if (m.inner.visible) {
      m.inner.scale.set((0.03 + 0.03 * wscale) * kk, (0.006 + 0.075 * open) * kk, 0.02 * kk);
      m.inner.position.y = -0.03 * open * kk;
    }
    m.teeth.visible = open > 0.15 && f.shock < 0.4;
    if (m.teeth.visible) m.teeth.position.y = (-0.006 + 0.0) * kk + 0.0;
    m.tongue.visible = open > 0.4;
    if (m.tongue.visible) m.tongue.position.y = (-0.065 * open + 0.0) * kk;
    m.arc.visible = abs(curve) > 0.06 && f.shock < 0.4;
    if (m.arc.visible) {
      m.arc.scale.set(wscale * (f.smirk > 0.3 ? 0.7 : 1), max(0.02, abs(curve)) * 0.9, 1);
      m.arc.rotation.z = curve >= 0 ? PI : 0;
      m.arc.position.y = curve >= 0 ? 0.012 * kk : -0.012 * kk;
      m.arc.position.x = f.smirk > 0.3 ? 0.016 * kk : 0;
    }
  }
  function applyHead(R) {
    R.head.rotation.set(R.hn.x + R.hAdd.x, R.hn.y + R.hAdd.y, R.hn.z + R.hAdd.z);
  }
  function applySquash(R) {
    var a = R.sq + (R.sqExtra || 0);
    R.bodyG.scale.set(1 - a * 0.5, 1 + a, 1 - a * 0.5);
  }

  /* =====================================================================
     POSES
     ===================================================================== */
  function base() {
    return {
      hy: 0, hrx: 0, hry: 0, hrz: 0, crx: 0, cry: 0, crz: 0, nrx: 0, nry: 0, nrz: 0,
      aLx: 0, aLz: 0.1, aLy: 0, eLx: -0.14, eLy: 0, aRx: 0, aRz: 0.1, aRy: 0, eRx: -0.14, eRy: 0,
      lLx: 0, lLz: 0.03, kL: 0, lRx: 0, lRz: 0.03, kR: 0, sq: 0, gL: 0.18, gR: 0.18
    };
  }
  function arms(b, fwd, bend, sep, twist) {
    b.aLx = b.aRx = -fwd; b.eLx = b.eRx = -bend; b.aLz = b.aRz = sep == null ? 0.05 : sep;
    b.eLy = b.eRy = twist || 0;
  }
  function gait(b, ph, A, kneeK, kneeBase, armK, elbow) {
    var i, th, kn;
    var L = ph, Rr = ph + PI;
    b.lLx = -A * sin(L); b.kL = kneeK * max(0, cos(L)) + kneeBase;
    b.lRx = -A * sin(Rr); b.kR = kneeK * max(0, cos(Rr)) + kneeBase;
    b.aLx = armK * sin(L); b.aRx = armK * sin(Rr);
    b.eLx = b.eRx = elbow;
    b.hry = 0.08 * sin(ph); b.cry = -b.hry * 1.4;
  }

  var POSES = {
    idle: function (b, t, sp, sd) {
      b.crz = 0.012 * sin(t * 1.6 * sp + sd); b.hrz = 0.02 * sin(t * 0.8 * sp + sd); b.nrx = 0.02 * sin(t * 1.1 * sp + sd);
      b.aLx = 0.03 * sin(t * 1.3 * sp + sd); b.aRx = -0.03 * sin(t * 1.3 * sp + sd);
      b.sq = 0.012 * sin(t * 1.9 * sp + sd);
    },
    walk: function (b, t, sp, sd) {
      var ph = PI * 2 * 1.1 * sp * t + sd;
      gait(b, ph, 0.5, 0.75, 0, 0.42, -0.3);
      b.crx = 0.06; b.nrx = 0.03 * sin(2 * ph); b.sq = 0.02 * sin(2 * ph + 0.5); b.hrz = 0.03 * cos(ph);
    },
    run: function (b, t, sp, sd) {
      var ph = PI * 2 * 1.9 * sp * t + sd;
      gait(b, ph, 0.85, 0.95, 0.25, 0.95, -1.25);
      b.crx = 0.22; b.nrx = -0.08; b.sq = 0.04 * sin(2 * ph + 0.5); b.hrz = 0.04 * cos(ph);
    },
    sweep: function (b, t, sp, sd) {
      var sw = sin(t * 3.0 * sp + sd);
      b.aRx = -0.78; b.aLx = -0.66; b.eRx = -0.55; b.eLx = -0.72; b.aRz = 0.16 + 0.06 * sw; b.aLz = 0.1;
      b.cry = 0.24 * sw; b.crx = 0.14; b.hrz = 0.03 * sw; b.nrx = 0.24; b.nry = -0.1 * sw;
      b.lLx = -0.06 * sw; b.lRx = 0.06 * sw; b.sq = 0.012 * sin(t * 6 * sp);
    },
    shock: function (b, t, sp, sd) {
      var tr = sin(t * 38 + sd);
      arms(b, 0.42, 1.5, 0.45); b.crx = -0.12; b.nrx = -0.1; b.crz = 0.012 * tr; b.sq = 0.07 + 0.01 * tr;
      b.lLz = b.lRz = 0.12;
    },
    pinCoat: function (b, t, sp, sd) {
      var m = sin(t * 9 * sp + sd);
      b.aLx = -0.5; b.eLx = -1.35; b.aLz = 0.2;
      b.aRx = -0.85 + 0.05 * m; b.eRx = -1.5 + 0.1 * sin(t * 9.5 * sp); b.aRz = 0.08;
      b.nrx = 0.32; b.crx = 0.12; b.nry = 0.08 * sin(t * 1.5);
    },
    point: function (b, t, sp, sd) { POSES.idle(b, t, sp, sd); b.aRx = -1.5; b.eRx = -0.1; b.aRz = 0.04; b.cry = -0.12; },
    wave: function (b, t, sp, sd) { POSES.idle(b, t, sp, sd); b.aRx = -2.5; b.aRz = 0.32; b.eRx = -0.5 + 0.55 * sin(t * 8 * sp); b.eRy = 0.3 * sin(t * 8 * sp); },
    salute: function (b, t, sp, sd) { POSES.idle(b, t, sp, sd); b.aRz = 1.25; b.aRx = -0.15; b.eRx = -2.35; },
    cheer: function (b, t, sp, sd) {
      var bn = sin(t * 6 * sp + sd);
      b.aLx = b.aRx = -2.8; b.aLz = b.aRz = 0.35; b.eLx = b.eRx = -0.3 + 0.2 * bn; b.hy = 0.02 * abs(bn); b.sq = 0.04 * bn; b.nrx = -0.12;
    },
    think: function (b, t, sp, sd) {
      b.aRx = -1.1; b.eRx = -2.2; b.aRz = 0.0; b.aLx = -0.6; b.eLx = -1.5; b.aLz = 0.05; b.nrz = 0.1; b.nry = 0.12; b.nrx = 0.04; b.crz = 0.02 * sin(t * 0.9 + sd);
    },
    write: function (b, t, sp, sd) {
      b.aRx = -0.9; b.eRx = -1.1 + 0.06 * sin(t * 14 * sp); b.aRz = 0.05; b.aLx = -0.7; b.eLx = -0.8; b.crx = 0.25; b.nrx = 0.3; b.cry = -0.06;
    },
    lean: function (b, t, sp, sd) { arms(b, 0.95, 0.35, 0.18); b.crx = 0.3; b.nrx = 0.12; b.hrx = 0.04; },
    sit: function (b, t, sp, sd) {
      b.lLx = b.lRx = -1.45; b.kL = b.kR = 1.45; b.lLz = b.lRz = 0.06; b.aLx = b.aRx = -0.35; b.eLx = b.eRx = -1.1;
      b.crz = 0.01 * sin(t * 1.5 + sd); b.sq = 0.008 * sin(t * 1.9 + sd);
    },
    crouch: function (b, t, sp, sd) { b.lLx = b.lRx = -1.0; b.kL = b.kR = 1.9; b.crx = 0.35; arms(b, 0.5, 0.6, 0.1); b.nrx = -0.2; },
    bow: function (b, t, sp, sd) { b.crx = 0.8; b.hrx = 0.2; b.nrx = 0.1; b.aLx = b.aRx = 0.1; },
    hold: function (b, t, sp, sd) { arms(b, 0.9, 1.25, 0.05); b.nrx = 0.12; b.crz = 0.01 * sin(t * 1.6 + sd); b.sq = 0.01 * sin(t * 1.9 + sd); },
    carry: function (b, t, sp, sd) { arms(b, 0.35, 1.5, 0.08); b.crz = 0.01 * sin(t * 1.6 + sd); },
    holdUp: function (b, t, sp, sd) { arms(b, 1.5, 0.8, 0.08); b.crx = -0.05; b.nrx = -0.05; },
    read: function (b, t, sp, sd) { POSES.hold(b, t, sp, sd); b.nrx = 0.34; b.crx = 0.12; },
    show: function (b, t, sp, sd) { POSES.idle(b, t, sp, sd); b.aRx = -1.9; b.eRx = -0.7; b.aRz = 0.2; b.cry = -0.1; },
    handsUp: function (b, t, sp, sd) { b.aLx = b.aRx = -2.9; b.aLz = b.aRz = 0.2; b.eLx = b.eRx = -0.2; b.crz = 0.015 * sin(t * 30); },
    aim: function (b, t, sp, sd) { b.aRx = -1.5; b.aLx = -1.3; b.eRx = -0.15; b.eLx = -0.7; b.aLz = 0.0; b.cry = -0.15; b.nry = 0.1; },
    climb: function (b, t, sp, sd) { POSES.walk(b, t, sp, sd); },
    drive: function (b, t, sp, sd) { POSES.sit(b, t, sp, sd); arms(b, 0.95, 0.75, 0.12); b.gL = b.gR = 0.8; b.crx = -0.04; },
    cycle: function (b, t, sp, sd) { POSES.sit(b, t, sp, sd); arms(b, 1.05, 0.45, 0.2); b.gL = b.gR = 0.8; b.crx = 0.32; b.nrx = -0.2; b.kL = b.kR = 1.0; b.lLx = b.lRx = -0.95; },
    clamber: function (b, t, sp, sd) { arms(b, 2.55, 0.35, 0.2); b.gL = b.gR = 0.9; b.crx = 0.1; b.nrx = -0.25; b.lLx = -0.35; b.lRx = -0.25; b.kL = 0.55; b.kR = 0.35; },
    grab: function (b, t, sp, sd) { POSES.idle(b, t, sp, sd); b.aRx = -1.2; b.eRx = -0.5; b.gR = 0.85; b.crx = 0.12; b.nrx = 0.1; },
    fist: function (b, t, sp, sd) { POSES.idle(b, t, sp, sd); b.gL = b.gR = 1; },
    dance: function (b, t, sp, sd) {
      var w = sin(t * 6 * sp + sd), w2 = sin(t * 3 * sp + sd);
      b.aLx = -2.2 + 0.5 * w; b.aRx = -2.2 - 0.5 * w; b.aLz = b.aRz = 0.5; b.eLx = b.eRx = -0.6; b.hrz = 0.12 * w2; b.hry = 0.3 * w2; b.hy = 0.03 * abs(w);
      b.lLx = -0.3 * max(0, w); b.lRx = -0.3 * max(0, -w); b.kL = b.lLx ? 0.5 : 0; b.kR = b.lRx ? 0.5 : 0; b.sq = 0.05 * w; b.nrz = 0.1 * w2;
    },
    kick: function (b, t, sp, sd) {
      var k2 = max(0, sin(t * 4 * sp + sd)); POSES.idle(b, t, sp, sd);
      b.lRx = -1.3 * k2; b.kR = 0.2 * k2; b.crx = -0.15 * k2; b.aLx = -0.6 * k2; b.aRx = 0.5 * k2; b.lLz = 0.03;
    }
  };
  K.toonPoses = Object.keys(POSES);

  function evalPose(name, t, sp, sd) {
    var b = base(); (POSES[name] || POSES.idle)(b, t, sp || 1, sd || 0); return b;
  }
  function mixPose(a, c, k) { var o = {}, key; for (key in a) o[key] = mixn(a[key], c[key], k); return o; }

  var L1 = 0.24, L2 = 0.24;
  function applyPose(R, b) {
    var i, s, leg, lx, lz, kn, reach, rmax = 0;
    for (i = 0; i < 2; i++) {
      leg = R.legs[i]; s = leg.s;
      lx = i ? b.lRx : b.lLx; lz = i ? b.lRz : b.lLz; kn = i ? b.kR : b.kL;
      leg.hip.rotation.set(lx, 0, s * lz); leg.knee.rotation.set(kn, 0, 0); leg.foot.rotation.set(-(lx + kn), 0, 0);
      reach = L1 * cos(lx) + L2 * cos(lx + kn);
      if (reach > rmax) rmax = reach;
    }
    R.hips.position.y = 0.065 + 0.04 + rmax + b.hy;
    R.hips.rotation.set(b.hrx, b.hry, b.hrz);
    R.chest.rotation.set(b.crx, b.cry, b.crz);
    R.hn.x = b.nrx; R.hn.y = b.nry; R.hn.z = b.nrz; R.hAdd.x = R.hAdd.y = R.hAdd.z = 0; applyHead(R);
    for (i = 0; i < 2; i++) {
      var a = R.arms[i], L = i === 0;
      a.sh.rotation.set(L ? b.aLx : b.aRx, L ? b.aLy : b.aRy, a.s * (L ? b.aLz : b.aRz));
      a.el.rotation.set(L ? b.eLx : b.eRx, a.s * (L ? b.eLy : b.eRy), 0);
    }
    for (i = 0; i < 2; i++) { var fa = R.arms[i].fingers, gg = i === 0 ? b.gL : b.gR, q2; for (q2 = 0; q2 < fa.length; q2++) fa[q2].rotation.x = -gg * 1.35; }
    R.chest.scale.set(1, 1, 1);
    R.sq = b.sq; R.sqExtra = R.sqExtra || 0; applySquash(R);
  }
  function isToon(P) { return !!(P && P.userData && P.userData.toon); }

  /* ---------- wrap the old calls: K.person keeps working, K.toon people are routed here ---------- */
  var O = { pose: K.pose, blend: K.blend, emote: K.emote, look: K.look, speak: K.speak, life: K.life, speed: K.speed };

  K.pose = function (P, name, t, sp) {
    if (!isToon(P)) return O.pose.apply(K, arguments);
    var R = P.userData.toon; resetFace(R); R.name = name; R.sqExtra = 0;
    applyPose(R, evalPose(name, t || 0, sp, R.seed)); applyFace(R);
  };
  /* body only: face and head-look stay as they are */
  K.toonBody = function (P, name, t, sp) {
    var R = P.userData.toon; R.name = name; R.sqExtra = 0;
    var keep = { x: R.hAdd.x, y: R.hAdd.y, z: R.hAdd.z };
    applyPose(R, evalPose(name, t || 0, sp, R.seed));
    R.hAdd.x = keep.x; R.hAdd.y = keep.y; R.hAdd.z = keep.z; applyHead(R);
  };
  /* K.poseDef('wave2',{aRx:-2.6, eRx:function(t){return -0.5+0.5*Math.sin(t*8)}})  then  K.pose(p,'wave2',t) */
  K.poseDef = function (name, def) {
    POSES[name] = typeof def === 'function' ? def : function (b, t, sp, sd) {
      var k2; for (k2 in def) b[k2] = typeof def[k2] === 'function' ? def[k2](t, sp, sd) : def[k2];
    };
    K.toonPoses = Object.keys(POSES);
  };
  /* K.bone(p,'handR') -> the joint object. toon names: hips chest head shoulderL/R elbowL/R handL/R hipL/R kneeL/R footL/R
     other models (GLB, K.person): part of the real bone name, e.g. K.bone(m,'RightHand') */
  K.bone = function (P, name) {
    if (isToon(P)) return P.userData.toon.bones[name] || null;
    var found = null, low = String(name).toLowerCase();
    P.traverse(function (o) { if (!found && o.name && (o.name === name || o.name.toLowerCase().indexOf(low) >= 0) && (o.isBone || o.isObject3D)) found = o; });
    return found;
  };
  K.blend = function (P, a, b, k, t, sp) {
    if (!isToon(P)) return O.blend.apply(K, arguments);
    var R = P.userData.toon; resetFace(R); R.name = k > 0.5 ? b : a; R.sqExtra = 0;
    var pa = evalPose(a, t || 0, sp, R.seed), pb = evalPose(b, t || 0, sp, R.seed);
    applyPose(R, mixPose(pa, pb, cl(k, 0, 1))); applyFace(R);
  };
  var ALIAS = { surprise: 'shock', surprised: 'shock', scared: 'worry', afraid: 'worry', joy: 'laugh', smile: 'happy', mad: 'angry' };
  K.emote = function (P, name, amt) {
    if (!isToon(P)) return O.emote.apply(K, arguments);
    var R = P.userData.toon; amt = amt == null ? 1 : amt; name = ALIAS[name] || name;
    if (R.f[name] !== undefined && name !== 'open' && name !== 'blink') R.f[name] = max(R.f[name], amt);
    applyFace(R);
  };
  K.look = function (P, x, y, z, amt) {
    if (!isToon(P)) return O.look.apply(K, arguments);
    var R = P.userData.toon; amt = amt == null ? 1 : amt;
    P.updateMatrixWorld(true);
    var wp = new THREE.Vector3(); R.hc.getWorldPosition(wp);
    var lp = P.worldToLocal(wp), tp = P.worldToLocal(new THREE.Vector3(x, y, z)), d = tp.sub(lp);
    var yaw = Math.atan2(d.x, d.z), pit = Math.atan2(d.y, Math.sqrt(d.x * d.x + d.z * d.z));
    yaw = cl(yaw, -1.2, 1.2); pit = cl(pit, -0.7, 0.7);
    R.hAdd.y += yaw * 0.55 * amt; R.hAdd.x += -pit * 0.5 * amt;
    R.f.gx = cl(yaw * 0.7, -1, 1) * amt; R.f.gy = cl(pit * 1.1, -1, 1) * amt;
    applyHead(R); applyFace(R);
  };
  K.speak = function (P, t, amt) {
    if (!isToon(P)) return O.speak.apply(K, arguments);
    var R = P.userData.toon; amt = amt == null ? 1 : amt;
    if (amt <= 0) return;
    R.f.open = max(R.f.open, amt * (0.25 + 0.75 * abs(sin(t * 9.5) * sin(t * 3.1 + 1.3))));
    R.hAdd.x += 0.05 * amt * sin(t * 4.2); R.hAdd.y += 0.05 * amt * sin(t * 2.3);
    R.f.browUp = max(R.f.browUp, 0.35 * amt * max(0, sin(t * 3.4)));
    if (R.name === 'idle' || R.name === 'sit') {
      var g = amt * max(0, sin(t * 2.6)), g2 = amt * max(0, sin(t * 2.6 + 1.7));
      R.arms[1].sh.rotation.x += -0.45 * g; R.arms[1].el.rotation.x += -0.5 * g;
      R.arms[0].sh.rotation.x += -0.3 * g2; R.arms[0].el.rotation.x += -0.35 * g2;
    }
    applyHead(R); applyFace(R);
  };
  K.life = function (P, t, seed) {
    if (!isToon(P)) return O.life.apply(K, arguments);
    var R = P.userData.toon, ph = (t + (seed || 0) * 1.7) % 3.7;
    if (ph < 0.14) R.f.blink = max(R.f.blink, sin(ph / 0.14 * PI));
    var br = sin(t * 1.8 + (seed || 0));
    R.chest.scale.set(1 + 0.008 * br, 1 + 0.012 * br, 1 + 0.008 * br);
    applyFace(R);
  };
  K.speed = function (n, sp, P) {
    if (isToon(P)) return K.toonSpeed(P, n, sp);
    return O.speed.apply(K, arguments);
  };

  /* =====================================================================
     EXTRA HELPERS
     ===================================================================== */
  K.toonSpeed = function (P, name, sp) {
    var R = P.userData.toon, v = name === 'run' ? 2.4 : 1.01;
    return +(v * R.s * (sp || 1)).toFixed(3);
  };
  K.toonFace = function (P, o) {
    var R = P.userData.toon, k; for (k in o) if (R.f[k] !== undefined) R.f[k] = o[k];
    applyFace(R);
  };
  /* damped squash & stretch: amount 0.3 = strong "boing" */
  K.toonSquash = function (P, t, o) {
    o = o || {}; var R = P.userData.toon, u = t - (o.t0 || 0);
    if (u < 0) return;
    var a = (o.amount == null ? 0.25 : o.amount) * Math.exp(-5.5 * u) * cos(14 * u);
    R.sqExtra = (R.sqExtra || 0) + a; applySquash(R);
  };
  /* jump: crouch (squash) -> launch (stretch) -> air -> landing (squash) */
  K.toonHop = function (P, t, o) {
    o = o || {}; var R = P.userData.toon, t0 = o.t0 || 0, dur = o.dur || 0.8, h = o.h == null ? 0.5 : o.h;
    var u = (t - t0), pre = 0.14, y = 0, sq = 0, x;
    if (u >= 0 && u < pre) { x = u / pre; sq = -0.16 * sin(x * PI * 0.5); }
    else if (u >= pre && u < pre + dur) { x = (u - pre) / dur; y = 4 * h * x * (1 - x); sq = 0.14 * sin(x * PI); }
    else if (u >= pre + dur && u < pre + dur + 0.3) { x = (u - pre - dur) / 0.3; sq = -0.18 * Math.exp(-5 * x) * cos(x * 14); }
    R.bodyG.position.y = y * R.s; R.sqExtra = (R.sqExtra || 0) + sq; applySquash(R);
  };
  K.toonHold = function (P, side, obj, o) {
    o = o || {}; var R = P.userData.toon, a = R.arms[String(side).toUpperCase() === 'L' ? 0 : 1];
    if (obj.parent) obj.parent.remove(obj);
    a.hold.add(obj);
    obj.position.set.apply(obj.position, o.pos || [0, 0, 0]);
    obj.rotation.set.apply(obj.rotation, o.rot || [0, 0, 0]);
    return obj;
  };
  K.toonPin = function (P, on) { P.userData.toon.pin.visible = on !== false; };
  K.toonTear = function (P, on) { P.userData.toon.tear.visible = on !== false; };
});
