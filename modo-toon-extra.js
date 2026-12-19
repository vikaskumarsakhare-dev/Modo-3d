/* =====================================================================
   Modo 3D  -  TOON EXTRA   (file 6: modo-toon-extra.js)
   ---------------------------------------------------------------------
   Physics      K.physics({...})  falling / bouncing balls, coins and boxes (same picture every time)
                K.flutter(mesh,t,{...})  a sheet of paper that flutters down
   Curves       K.tube(points,o)  K.rope(a,b,o)  K.path(points)  K.camPath(points,t0,t1)
   3D text      K.text3d('$8 MILLION',{size,depth,color})   thick letters (layered, smooth edges)
   Labels       K.label(obj,'Ron')   K.bubble(obj,'Hello',{t0,t1})  name tag / speech bubble that follows
   Video        K.videoScreen(url,{w,h,t0})   a real video file playing on a 3D screen
   Raycaster    K.groundAt(x,z)  K.place(obj,x,z)  K.drop(obj)  K.rayHit(from,dir)
   Speed        K.lod([[obj,0],[simple,40]])  K.lodBox(obj,{far})  K.farHide(list,dist)  K.merge(group)
   Reflections  K.reflective(mesh,{res})  live mirror / chrome / car-glass reflection (CubeCamera)
   Needs modo-toon-core.js (loaded before this file).
   ===================================================================== */
(window.ModoExt = window.ModoExt || []).push(function (K, ctx) {
  'use strict';
  var THREE = ctx.THREE, app = ctx.app, scene = ctx.scene, camera = ctx.camera, renderer = ctx.renderer;
  if (!K._toon) return;

  var sin = Math.sin, cos = Math.cos, abs = Math.abs, PI = Math.PI, max = Math.max, min = Math.min, sqrt = Math.sqrt, floor = Math.floor;
  var FONT = '"Montserrat","Arial Black","Noto Sans Devanagari","Mukta","Arial",sans-serif';
  function M(c, o) { return K.toonMat(c, o); }
  function V(a) { return new THREE.Vector3(a[0], a[1], a[2]); }
  function darker(c, k) { var o = new THREE.Color(c); o.multiplyScalar(k); return o.getHex(); }

  /* =====================================================================
     PHYSICS  - simple, deterministic (same t = same picture, also after a seek)
     var w = K.physics({floor:0, gravity:-9.8, bounce:0.45, friction:0.6});
     w.sphere(mesh,{r:0.1, pos:[x,y,z], vel:[x,y,z], t0:2, mass:1});    // starts moving at t0
     w.box(mesh,{size:[w,h,d], pos:[..], vel:[..], t0});
     w.wall([minx,miny,minz],[maxx,maxy,maxz]);                         // fixed block
     inside app.onUpdate:  w.at(t);
     ===================================================================== */
  K.physics = function (o) {
    o = o || {};
    var W = { g: o.gravity == null ? -9.8 : o.gravity, floor: o.floor || 0, bounce: o.bounce == null ? 0.45 : o.bounce, fric: o.friction == null ? 0.6 : o.friction, bodies: [], walls: [], n: 0, h: 1 / 120 };
    function mk(kind, mesh, b) {
      b = b || {};
      var p0 = b.pos || [mesh.position.x, mesh.position.y, mesh.position.z], B = {
        kind: kind, mesh: mesh, r: b.r || 0.1, half: b.size ? [b.size[0] / 2, b.size[1] / 2, b.size[2] / 2] : [0.1, 0.1, 0.1],
        m: b.mass || 1, p0: p0.slice(), v0: (b.vel || [0, 0, 0]).slice(), t0: b.t0 || 0, bounce: b.bounce, ax: 0, az: 0
      };
      B.hy = kind === 's' ? B.r : B.half[1];
      reset1(B); W.bodies.push(B); return B;
    }
    function reset1(B) { B.p = V(B.p0); B.v = V(B.v0); B.ax = 0; B.az = 0; B.live = false; }
    W.sphere = function (mesh, b) { return mk('s', mesh, b); };
    W.box = function (mesh, b) { return mk('b', mesh, b); };
    W.wall = function (mn, mx) { W.walls.push({ min: V(mn), max: V(mx) }); };

    function hitBox(B, bx, bounce) {            /* sphere or box (B) against a fixed AABB (bx) */
      var p = B.p, lo = bx.min, hi = bx.max, n = new THREE.Vector3(), pen;
      if (B.kind === 's') {
        var cx = min(max(p.x, lo.x), hi.x), cy = min(max(p.y, lo.y), hi.y), cz = min(max(p.z, lo.z), hi.z);
        var dx = p.x - cx, dy = p.y - cy, dz = p.z - cz, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= B.r * B.r) return;
        if (d2 < 1e-10) { n.set(0, 1, 0); pen = B.r; } else { var d = sqrt(d2); n.set(dx / d, dy / d, dz / d); pen = B.r - d; }
      } else {
        var ox = min(p.x + B.half[0], hi.x) - max(p.x - B.half[0], lo.x), oy = min(p.y + B.half[1], hi.y) - max(p.y - B.half[1], lo.y), oz = min(p.z + B.half[2], hi.z) - max(p.z - B.half[2], lo.z);
        if (ox <= 0 || oy <= 0 || oz <= 0) return;
        if (oy <= ox && oy <= oz) { n.set(0, p.y > (lo.y + hi.y) / 2 ? 1 : -1, 0); pen = oy; }
        else if (ox <= oz) { n.set(p.x > (lo.x + hi.x) / 2 ? 1 : -1, 0, 0); pen = ox; } else { n.set(0, 0, p.z > (lo.z + hi.z) / 2 ? 1 : -1); pen = oz; }
      }
      p.addScaledVector(n, pen);
      var vn = B.v.dot(n);
      if (vn < 0) { B.v.addScaledVector(n, -(1 + bounce) * vn); if (abs(vn) < 0.6) B.v.addScaledVector(n, -B.v.dot(n)); B.v.x *= 1 - W.fric * 0.05; B.v.z *= 1 - W.fric * 0.05; }
    }
    function step(h) {
      var i, j, B, A, tNow = (W.n + 1) * h, bn;
      for (i = 0; i < W.bodies.length; i++) {
        B = W.bodies[i];
        if (!B.live) { if (tNow >= B.t0) B.live = true; else continue; }
        B.v.y += W.g * h; B.p.addScaledVector(B.v, h);
        bn = B.bounce == null ? W.bounce : B.bounce;
        var bottom = B.p.y - B.hy;
        if (bottom < W.floor) {
          B.p.y = W.floor + B.hy;
          if (B.v.y < 0) { B.v.y = -B.v.y * bn; if (abs(B.v.y) < 0.6) B.v.y = 0; }
          var k = max(0, 1 - W.fric * 6 * h); B.v.x *= k; B.v.z *= k;
        }
        for (j = 0; j < W.walls.length; j++) hitBox(B, W.walls[j], bn);
        if (B.kind === 's') { B.ax += B.v.z / B.r * h; B.az -= B.v.x / B.r * h; }
      }
      for (i = 0; i < W.bodies.length; i++) for (j = i + 1; j < W.bodies.length; j++) {
        A = W.bodies[i]; B = W.bodies[j]; if (!A.live || !B.live) continue;
        if (A.kind === 's' && B.kind === 's') {
          var d = A.p.clone().sub(B.p), dl = d.length(), rr = A.r + B.r;
          if (dl > 0 && dl < rr) {
            d.multiplyScalar(1 / dl); var ov = rr - dl; A.p.addScaledVector(d, ov * 0.5); B.p.addScaledVector(d, -ov * 0.5);
            var rv = A.v.clone().sub(B.v).dot(d);
            if (rv < 0) { var im = (1 + W.bounce) * rv / (1 / A.m + 1 / B.m); A.v.addScaledVector(d, -im / A.m); B.v.addScaledVector(d, im / B.m); }
          }
        } else if (A.kind === 'b' && B.kind === 'b') {
          hitBox(A, { min: B.p.clone().sub(V(B.half)), max: B.p.clone().add(V(B.half)) }, 0.1);
        } else {
          var S = A.kind === 's' ? A : B, X = A.kind === 's' ? B : A;
          hitBox(S, { min: X.p.clone().sub(V(X.half)), max: X.p.clone().add(V(X.half)) }, W.bounce);
        }
      }
      W.n++;
    }
    W.reset = function () { W.n = 0; W.bodies.forEach(reset1); };
    /* call once per frame with the video time t */
    W.at = function (t) {
      var target = floor(t / W.h + 1e-6);
      if (target < W.n) W.reset();
      var guard = 0; while (W.n < target && guard++ < 60000) step(W.h);
      var rem = t - W.n * W.h;
      W.bodies.forEach(function (B) {
        var m = B.mesh; m.position.copy(B.p);
        if (B.live) m.position.addScaledVector(B.v, max(0, rem));
        if (B.kind === 's') m.rotation.set(B.ax, 0, B.az);
      });
    };
    return W;
  };
  /* a sheet of paper fluttering down: K.flutter(mesh,t,{p0:[x,y,z], t0, fall:0.9, sway:0.35, floor:0, spin:2}) */
  K.flutter = function (m, t, o) {
    o = o || {}; var p0 = o.p0 || [0, 3, 0], u = max(0, t - (o.t0 || 0)), fall = o.fall || 0.9, sw = o.sway || 0.35, fl = o.floor || 0.02, ph = o.phase || 0;
    var y = max(fl, p0[1] - fall * u), air = y > fl + 1e-4 ? 1 : 0;
    m.position.set(p0[0] + sin(u * 2.1 + ph) * sw * air + (o.drift || 0) * u * air, y, p0[2] + cos(u * 1.7 + ph) * sw * 0.6 * air);
    m.rotation.set(air ? sin(u * 3.0 + ph) * 0.8 : -PI / 2 + 0.05, air ? u * (o.spin || 2) + ph : (o.rest || 0), air ? cos(u * 2.4 + ph) * 0.6 : 0);
  };

  /* =====================================================================
     CURVES
     ===================================================================== */
  /* K.tube([[x,y,z],...],{radius,color,segments,closed,outline}) : pipe / wire / road edge along a smooth curve */
  K.tube = function (pts, o) {
    o = o || {};
    var curve = new THREE.CatmullRomCurve3(pts.map(V), !!o.closed, 'catmullrom', o.tension == null ? 0.5 : o.tension);
    var m = new THREE.Mesh(new THREE.TubeGeometry(curve, o.segments || 64, o.radius || 0.03, o.radial || 8, !!o.closed), M(o.color != null ? o.color : 0x8a6a3a));
    if (o.outline !== false) K.outline(m, { maxR: 200 });
    m.userData.curve = curve; return m;
  };
  /* K.rope(a,b,{sag:0.4,radius,color}) hanging rope between two points */
  K.rope = function (a, b, o) {
    o = o || {}; var sag = o.sag == null ? 0.4 : o.sag, i, pts = [], t;
    for (i = 0; i <= 6; i++) { t = i / 6; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]); }
    o.radius = o.radius || 0.025; return K.tube(pts, o);
  };
  /* K.path(points,closed) -> {curve, at(u), tan(u), length}  u = 0..1 */
  K.path = function (pts, closed) {
    var curve = new THREE.CatmullRomCurve3(pts.map(V), !!closed);
    return { curve: curve, length: curve.getLength(), at: function (u) { return curve.getPoint(min(1, max(0, u))); }, tan: function (u) { return curve.getTangent(min(1, max(0, u))); } };
  };
  /* camera that flies along a curve. Use it as a shot:  {t0:2,t1:8, from:K.camPath(pts,2,8), look:person} */
  K.camPath = function (pts, t0, t1, o) {
    var cv = K.path(pts, false), ease = !(o && o.ease === false);
    return function (t) {
      var u = ease ? K.smooth(t0, t1, t) : min(1, max(0, (t - t0) / (t1 - t0))), p = cv.at(u); return [p.x, p.y, p.z];
    };
  };

  /* =====================================================================
     3D TEXT   K.text3d('$8 MILLION',{size:0.5, depth:0.15, color:0xffd23c, sideColor, layers:14, outline:true})
     Thick letters made of many thin slices: smooth edges from the front and from slight angles.
     ===================================================================== */
  K.text3d = function (text, o) {
    o = o || {};
    var size = o.size || 0.5, depth = o.depth == null ? size * 0.3 : o.depth, layers = o.layers || 14, col = o.color != null ? o.color : 0xffd23c, side = o.sideColor != null ? o.sideColor : darker(col, 0.55);
    var px = 160, c = document.createElement('canvas'), g = c.getContext('2d');
    g.font = '900 ' + px + 'px ' + FONT; var tw = g.measureText(text).width, pad = 26;
    c.width = Math.ceil(tw + pad * 2); c.height = Math.ceil(px * 1.35 + pad * 2);
    function draw(stroke) {
      g.clearRect(0, 0, c.width, c.height); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
      g.font = '900 ' + px + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      g.fillStyle = '#fff'; g.strokeStyle = '#fff';
      if (stroke) { g.lineWidth = stroke; g.strokeText(text, c.width / 2, c.height / 2); }
      g.fillText(text, c.width / 2, c.height / 2);
    }
    function tex() { var t = new THREE.CanvasTexture(c); t.needsUpdate = true; return t; }
    draw(0); var tA = tex();
    draw(22); var tO = tex();
    var h = size * c.height / px * 0.74, w = h * c.width / c.height;
    var geo = new THREE.PlaneGeometry(w, h), grp = new THREE.Group(), i;
    var mFront = new THREE.MeshToonMaterial({ color: col, gradientMap: K._toon.grad(), alphaMap: tA, alphaTest: 0.5, side: THREE.DoubleSide });
    var mSide = new THREE.MeshToonMaterial({ color: side, gradientMap: K._toon.grad(), alphaMap: tA, alphaTest: 0.5, side: THREE.DoubleSide });
    mFront.userData.toon = mSide.userData.toon = true;
    for (i = 0; i < layers; i++) {
      var pl = new THREE.Mesh(geo, i === 0 ? mFront : mSide); pl.position.z = -depth * i / max(1, layers - 1); pl.userData.noOutline = true; grp.add(pl);
    }
    if (o.outline !== false) {
      var mo = new THREE.MeshBasicMaterial({ color: 0x140c08, alphaMap: tO, alphaTest: 0.5, side: THREE.DoubleSide });
      var bk = new THREE.Mesh(geo, mo); bk.position.z = -depth - 0.004; bk.scale.set(1.0, 1.0, 1); bk.userData.noOutline = true; bk.userData.hull = true; grp.add(bk);
    }
    grp.userData.size = [w, h]; return grp;
  };

  /* =====================================================================
     LABELS
     K.label(obj,'Ron',{y:2.1,h:0.3,color:'#fff',bg:'rgba(0,0,0,.6)'})        name tag above a character
     K.bubble(obj,'Hello!',{y:2.2,h:0.4,t0:1,t1:3})                              speech bubble, letters appear one by one
     ===================================================================== */
  function spriteFor(obj, o, draw) {
    var c = document.createElement('canvas'), g = c.getContext('2d');
    var tex = new THREE.CanvasTexture(c), sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: o.depthTest === true }));
    var ps = obj.scale ? obj.scale.x || 1 : 1;
    sp.userData.noOutline = true; sp.userData.canvas = c; sp.userData.tex = tex;
    sp.userData.redraw = function (text, sizeText) {
      draw(g, c, text, sizeText || text); tex.needsUpdate = true;
      var h = (o.h || 0.3) / ps; sp.scale.set(h * c.width / c.height, h, 1);
    };
    sp.position.set(0, (o.y == null ? 2.1 : o.y) / ps, 0); obj.add(sp); return sp;
  }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  K.label = function (obj, text, o) {
    o = o || {};
    var sp = spriteFor(obj, o, function (g, c, tx) {
      var px = 64; g.font = '800 ' + px + 'px ' + FONT; var tw = g.measureText(tx).width, pad = 22;
      c.width = Math.ceil(tw + pad * 2); c.height = px + pad * 1.4;
      g.font = '800 ' + px + 'px ' + FONT; g.clearRect(0, 0, c.width, c.height);
      g.fillStyle = o.bg || 'rgba(20,12,8,0.72)'; rr(g, 2, 2, c.width - 4, c.height - 4, 18); g.fill();
      g.fillStyle = o.color || '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(tx, c.width / 2, c.height / 2 + 2);
    });
    sp.userData.redraw(text); return sp;
  };
  K.bubble = function (obj, text, o) {
    o = o || {}; var t0 = o.t0 == null ? 0 : o.t0, t1 = o.t1 == null ? 1e9 : o.t1, shown = -1;
    var sp = spriteFor(obj, o, function (g, c, tx, full) {
      var px = 56, pad = 28, flines = full.split('\n'), lines = tx.split('\n'), tw = 0; g.font = '700 ' + px + 'px ' + FONT;
      flines.forEach(function (l) { tw = max(tw, g.measureText(l).width); });
      c.width = Math.ceil(tw + pad * 2); c.height = Math.ceil(px * 1.25 * flines.length + pad * 2 + 40);
      g.font = '700 ' + px + 'px ' + FONT; g.clearRect(0, 0, c.width, c.height);
      var bh = c.height - 40; g.fillStyle = '#ffffff'; g.strokeStyle = '#140c08'; g.lineWidth = 8; rr(g, 6, 6, c.width - 12, bh - 6, 30); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(c.width * 0.3, bh - 4); g.lineTo(c.width * 0.22, c.height - 6); g.lineTo(c.width * 0.42, bh - 4); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#ffffff'; g.fillRect(c.width * 0.3 + 4, bh - 10, c.width * 0.12 - 6, 12);
      g.fillStyle = '#140c08'; g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach(function (l, k) { g.fillText(l, c.width / 2, pad + px * 0.62 + k * px * 1.25); });
    });
    sp.userData.redraw(text); sp.visible = false;
    app.onUpdate(function (t) {
      var on = t >= t0 && t < t1; sp.visible = on; if (!on) return;
      var n = o.typing === false ? text.length : min(text.length, floor((t - t0) * (o.speed || 22)) + 1);
      if (n !== shown) { shown = n; sp.userData.redraw(text.slice(0, n), text); }   /* size comes from the full text: no jumping while typing */
    });
    return sp;
  };

  /* =====================================================================
     VIDEO ON A 3D SCREEN   K.videoScreen(url,{w:1.6,h:0.9,t0:0})
     url = a video address the phone can open. The video time follows the film time.
     ===================================================================== */
  K.videoScreen = function (url, o) {
    o = o || {}; var w = o.w || 1.6, h = o.h || 0.9, t0 = o.t0 || 0, v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.crossOrigin = 'anonymous'; v.preload = 'auto'; if (url) v.src = url;
    var vt = new THREE.VideoTexture(v); vt.minFilter = vt.magFilter = THREE.LinearFilter; vt.generateMipmaps = false;
    var scr = new THREE.MeshBasicMaterial({ map: vt }), frame = M(o.frame != null ? o.frame : 0x1a1a1f);
    var g = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, h + 0.12, 0.08), [frame, frame, frame, frame, scr, frame]);
    g.add(body); K.outline(g);
    var last = -1;
    app.onUpdate(function (t) {
      if (!url || v.readyState < 1) return;
      var u = max(0, t - t0), dur = v.duration || 1e9; if (o.loop) u = u % dur; else u = min(u, dur - 0.05);
      if (abs(v.currentTime - u) > 0.03 && abs(last - u) > 0.001) { try { v.currentTime = u; } catch (e) { } }
      last = u;
    });
    g.userData.video = v; return g;
  };

  /* =====================================================================
     RAYCASTER  - put things exactly on the ground / on top of other things
     ===================================================================== */
  var RC = new THREE.Raycaster();
  function rayTargets(ignore) {
    var a = [], ig = ignore || [];
    scene.traverse(function (o) {
      if (!o.isMesh || !o.visible) return;
      var u = o.userData || {}, mt = o.material;
      if (u.hull || u.overlay || (mt && !Array.isArray(mt) && mt.isShaderMaterial)) return;
      var p = o; while (p) { if (ig.indexOf(p) >= 0) return; p = p.parent; }
      a.push(o);
    });
    return a;
  }
  /* K.rayHit([x,y,z],[dx,dy,dz],{ignore:[obj]}) -> {point:Vector3, object, distance} or null */
  K.rayHit = function (from, dir, o) {
    o = o || {}; scene.updateMatrixWorld(true);
    RC.set(V(from), V(dir).normalize()); RC.far = o.far || 1000;
    var h = RC.intersectObjects(o.targets || rayTargets(o.ignore), false);
    return h.length ? h[0] : null;
  };
  K.groundAt = function (x, z, o) {
    o = o || {}; var h = K.rayHit([x, o.from == null ? 100 : o.from, z], [0, -1, 0], o);
    return h ? h.point.y : (o.def || 0);
  };
  /* K.place(obj,x,z,{offset}) : stand obj at (x,z) on whatever is below */
  K.place = function (obj, x, z, o) {
    var y = K.groundAt(x, z, { ignore: [obj] }); obj.position.set(x, y + ((o && o.offset) || 0), z); return y;
  };
  /* K.drop(obj) : lower / raise obj until its lowest point touches the surface below */
  K.drop = function (obj, o) {
    obj.updateMatrixWorld(true);
    var bx = new THREE.Box3().setFromObject(obj), y = K.groundAt(obj.position.x, obj.position.z, { ignore: [obj] });
    obj.position.y += y - bx.min.y + ((o && o.offset) || 0); return obj;
  };

  /* =====================================================================
     SPEED  (LOD, hide when far, merge many meshes into one)
     ===================================================================== */
  K.lod = function (levels) {
    var l = new THREE.LOD(); levels.forEach(function (L) { l.addLevel(L[0], L[1]); }); return l;
  };
  /* K.lodBox(obj,{far:40,color}) : full model near, a simple box when far. Move the returned object, not obj. */
  K.lodBox = function (obj, o) {
    o = o || {}; obj.updateMatrixWorld(true);
    var bx = new THREE.Box3().setFromObject(obj), s = new THREE.Vector3(), c = new THREE.Vector3(); bx.getSize(s); bx.getCenter(c);
    var stand = new THREE.Mesh(new THREE.BoxGeometry(s.x, s.y, s.z), M(o.color != null ? o.color : 0x9a8a70));
    stand.position.copy(c).sub(obj.position); stand.userData.noOutline = true;
    var holder = new THREE.Group(); holder.add(stand); var l = new THREE.LOD(); l.addLevel(obj, 0); l.addLevel(holder, o.far || 40); return l;
  };
  K.farHide = function (list, dist) {
    app.onUpdate(function () { list.forEach(function (o) { o.visible = o.position.distanceTo(camera.position) < dist; }); });
  };
  /* K.merge(group) : all plain meshes with the same material become ONE mesh (much faster for houses, shelves, fences) */
  K.merge = function (group, o) {
    o = o || {}; group.updateMatrixWorld(true);
    var inv = new THREE.Matrix4().copy(group.matrixWorld).invert(), buckets = [], map = new Map(), rem = [];
    group.traverse(function (m) {
      if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || (m.userData && m.userData.hull) || Array.isArray(m.material) || !m.geometry.attributes.position) return;
      var b = map.get(m.material); if (!b) { b = { mat: m.material, pos: [], nor: [], uv: [] }; map.set(m.material, b); buckets.push(b); }
      var g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      var p = g.attributes.position.array, n = g.attributes.normal ? g.attributes.normal.array : null, u = g.attributes.uv ? g.attributes.uv.array : null, i;
      for (i = 0; i < p.length; i++) b.pos.push(p[i]);
      for (i = 0; i < p.length; i++) b.nor.push(n ? n[i] : 0);
      for (i = 0; i < p.length / 3 * 2; i++) b.uv.push(u ? u[i] : 0);
      rem.push(m);
    });
    rem.forEach(function (m) { if (m.parent) m.parent.remove(m); });
    buckets.forEach(function (b) {
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      var mm = new THREE.Mesh(g, b.mat); group.add(mm); if (o.outline !== false) K.outline(mm, { maxR: 300 });
    });
    return group;
  };

  /* =====================================================================
     LIVE REFLECTIONS   K.reflective(mesh,{res:128, color, metal:1, rough:0.12, every:1})
     The mesh mirrors its surroundings (car body, shop window, shiny floor). Not toon-shaded on purpose.
     ===================================================================== */
  K.reflective = function (mesh, o) {
    o = o || {};
    var rt = new THREE.WebGLCubeRenderTarget(o.res || 128, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    var cc = new THREE.CubeCamera(0.1, 500, rt), wp = new THREE.Vector3(), n = 0;
    mesh.material = new THREE.MeshStandardMaterial({ color: o.color == null ? 0xcfd8e0 : o.color, metalness: o.metal == null ? 1 : o.metal, roughness: o.rough == null ? 0.12 : o.rough, envMap: rt.texture });
    mesh.material.userData.keepShine = true; mesh.userData.noToon = true;
    app.onUpdate(function () {
      if ((n++ % (o.every || 1)) !== 0) return;
      var ov = scene.children.filter(function (c) { return c.userData && c.userData.overlay && c.visible; });
      ov.forEach(function (c) { c.visible = false; }); mesh.visible = false;
      mesh.getWorldPosition(wp); cc.position.copy(wp);
      try { cc.update(renderer, scene); } catch (e) { }
      mesh.visible = true; ov.forEach(function (c) { c.visible = true; });
    });
    return mesh;
  };
});
