/* =====================================================================
   Modo 3D  -  TOON CORE   (file 1 of 4: modo-toon-core.js)
   ---------------------------------------------------------------------
   What this file adds to the kit (K = app.kit):
     K.toonLook(opts)   one call = cartoon outline + toon (cel) shading for the whole scene
     K.toonMat(color)   a toon material you can use on your own meshes
     K.outline(obj,o)   black ink outline around one object (or a whole group)
     K.shots(...)       shots now accept  blend:0.5  (real cross-fade into the shot)
                        and  trans:'dissolve'|'wipe'|'zoom'|'flash'
   It does NOT change or delete anything of the old app. If this file is
   missing or has an error, the old app keeps working exactly as before.
   The other files (char, world, docs) use  K._toon  from this file, so
   this file must be loaded first.
   ===================================================================== */
(window.ModoExt = window.ModoExt || []).push(function (K, ctx) {
  'use strict';
  var THREE = ctx.THREE, app = ctx.app, scene = ctx.scene, camera = ctx.camera, renderer = ctx.renderer;

  var DEF = { width: 0.0042, color: 0x140c08, steps: 3, maxR: 50 };
  var T = { cfg: null, hulls: [], hm: {}, grads: {}, mats: {}, conv: new WeakMap(), updater: false, xf: null };
  var HG = new WeakMap();           // source geometry -> smooth-normal geometry for the outline
  var TN = K._toon = { DEF: DEF };

  /* ---------- reset for every new run (the old app calls K._reset) ---------- */
  var reset0 = K._reset;
  K._reset = function () {
    if (reset0) reset0.apply(K, arguments);
    T.cfg = null; T.hulls = []; T.hm = {}; T.grads = {}; T.mats = {}; T.conv = new WeakMap();
    T.updater = false; T.xf = null;
  };

  /* ---------- toon gradient (the hard light steps) ---------- */
  function grad(steps) {
    steps = steps || (T.cfg && T.cfg.steps) || DEF.steps;
    if (T.grads[steps]) return T.grads[steps];
    var lv = { 2: [150, 255], 3: [135, 200, 255], 4: [120, 165, 210, 255] }[steps] || [135, 200, 255];
    var n = lv.length, data = new Uint8Array(n * 4), i;
    for (i = 0; i < n; i++) { data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = lv[i]; data[i * 4 + 3] = 255; }
    var tex = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat);
    tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
    return (T.grads[steps] = tex);
  }
  TN.grad = grad;

  /* a ready toon material; same colour = same material (cached per run) */
  K.toonMat = function (color, o) {
    o = o || {};
    var cacheable = !o.map && !o.emissiveMap && o.opacity == null && !o.side;
    var key = String(color) + '|' + (o.steps || '') + '|' + (o.emissive || '');
    if (cacheable && T.mats[key]) return T.mats[key];
    var m = new THREE.MeshToonMaterial({
      color: color == null ? 0xffffff : color, gradientMap: grad(o.steps),
      map: o.map || null, side: o.side || THREE.FrontSide
    });
    if (o.emissive != null) { m.emissive = new THREE.Color(o.emissive); m.emissiveIntensity = o.emissiveIntensity == null ? 1 : o.emissiveIntensity; }
    if (o.emissiveMap) m.emissiveMap = o.emissiveMap;
    if (o.opacity != null) { m.opacity = o.opacity; m.transparent = true; }
    m.userData.toon = true;
    if (cacheable) T.mats[key] = m;
    return m;
  };

  /* convert an old material (Phong / Standard / Lambert) into a toon material */
  function toToon(m) {
    if (!m || (m.userData && (m.userData.toon || m.userData.keepShine))) return m;
    if (!(m.isMeshPhongMaterial || m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhysicalMaterial)) return m;
    if (T.conv.has(m)) return T.conv.get(m);
    var t = new THREE.MeshToonMaterial({
      color: m.color ? m.color.clone() : new THREE.Color(0xffffff), map: m.map || null,
      gradientMap: grad(), transparent: m.transparent, opacity: m.opacity, side: m.side,
      vertexColors: m.vertexColors, alphaTest: m.alphaTest
    });
    if (m.emissive) { t.emissive = m.emissive.clone(); t.emissiveIntensity = m.emissiveIntensity == null ? 1 : m.emissiveIntensity; }
    if (m.emissiveMap) t.emissiveMap = m.emissiveMap;
    t.skinning = !!m.skinning; t.morphTargets = !!m.morphTargets; t.morphNormals = !!m.morphNormals;
    t.userData.toon = true;
    T.conv.set(m, t);
    return t;
  }

  /* ---------- INK OUTLINE: a slightly bigger black copy drawn inside-out ---------- */
  var HULL_GLSL = [
    'vec3 hn_ = normal;',
    '#ifdef USE_SKINNING',
    ' hn_ = objectNormal;',
    '#endif',
    'vec4 mvPosition = vec4( transformed, 1.0 );',
    '#ifdef USE_INSTANCING',
    ' mvPosition = instanceMatrix * mvPosition;',
    '#endif',
    'mvPosition = modelViewMatrix * mvPosition;',
    'gl_Position = projectionMatrix * mvPosition;',
    'vec3 vn_ = normalize( normalMatrix * hn_ );',
    'vec2 dp_ = ( projectionMatrix * vec4( vn_, 0.0 ) ).xy * uR;',
    'float dl_ = length( dp_ );',
    'if ( dl_ > 0.0001 ) { dp_ /= dl_; gl_Position.xy += dp_ * ( uW * uR.y ) * 2.0 / uR * gl_Position.w; }'
  ].join('\n');

  function hullMat(skinned, color, width) {
    var key = (skinned ? 1 : 0) + '_' + color + '_' + (width || 'g');
    if (T.hm[key]) return T.hm[key];
    var uni = { uW: { value: width || DEF.width }, uR: { value: new THREE.Vector2(app.W, app.H) } };
    var m = new THREE.MeshBasicMaterial({ color: color, side: THREE.BackSide, fog: false });
    m.skinning = !!skinned; m.userData.hull = true;
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uW = uni.uW; sh.uniforms.uR = uni.uR;
      sh.vertexShader = sh.vertexShader
        .replace('void main() {', 'uniform float uW;\nuniform vec2 uR;\nvoid main() {')
        .replace('#include <project_vertex>', HULL_GLSL);
    };
    T.hulls.push({ uniforms: uni, custom: !!width });
    T.hm[key] = m; return m;
  }

  /* average the normals of vertices that sit at the same place: no gaps at cube corners */
  function hullGeo(g) {
    if (HG.has(g)) return HG.get(g);
    var res = g, pos = g.attributes.position;
    if (pos && pos.count <= 80000 && g.attributes.normal) {
      var c = g.clone(), np = c.attributes.position, nn = c.attributes.normal, map = {}, i, key, a, l, q = 1000;
      for (i = 0; i < np.count; i++) {
        key = Math.round(np.getX(i) * q) + ',' + Math.round(np.getY(i) * q) + ',' + Math.round(np.getZ(i) * q);
        a = map[key]; if (!a) a = map[key] = [0, 0, 0];
        a[0] += nn.getX(i); a[1] += nn.getY(i); a[2] += nn.getZ(i);
      }
      for (i = 0; i < np.count; i++) {
        key = Math.round(np.getX(i) * q) + ',' + Math.round(np.getY(i) * q) + ',' + Math.round(np.getZ(i) * q);
        a = map[key]; l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
        nn.setXYZ(i, a[0] / l, a[1] / l, a[2] / l);
      }
      nn.needsUpdate = true; res = c;
    }
    HG.set(g, res); return res;
  }

  var FLAT = { PlaneGeometry: 1, PlaneBufferGeometry: 1, CircleGeometry: 1, CircleBufferGeometry: 1, RingGeometry: 1, RingBufferGeometry: 1 };
  function eligible(m, maxR) {
    if (!m.isMesh || m.isInstancedMesh || !m.geometry) return false;
    var ud = m.userData;
    if (ud.noOutline || ud.hull || ud.__hull) return false;
    var g = m.geometry;
    if (!g.attributes || !g.attributes.position || !g.attributes.normal) return false;
    if (FLAT[g.type]) return false;
    var mats = Array.isArray(m.material) ? m.material : [m.material], i, mm;
    for (i = 0; i < mats.length; i++) {
      mm = mats[i]; if (!mm) return false;
      if (mm.isShaderMaterial || mm.isRawShaderMaterial) return false;
      if (mm.transparent && mm.opacity < 0.95) return false;
      if (mm.alphaTest > 0) return false;
    }
    if (!g.boundingSphere) g.computeBoundingSphere();
    m.updateWorldMatrix(true, false);
    var r = (g.boundingSphere ? g.boundingSphere.radius : 0) * m.matrixWorld.getMaxScaleOnAxis();
    return r <= (maxR || DEF.maxR);
  }

  function addHull(m, color, width) {
    var skinned = !!m.isSkinnedMesh, hg = hullGeo(m.geometry), hm = hullMat(skinned, color == null ? ((T.cfg && T.cfg.color) || DEF.color) : color, width), h;
    if (skinned) { h = new THREE.SkinnedMesh(hg, hm); h.bind(m.skeleton, m.bindMatrix); }
    else h = new THREE.Mesh(hg, hm);
    h.frustumCulled = false; h.castShadow = false; h.receiveShadow = false;
    h.renderOrder = m.renderOrder;
    h.userData.hull = true; h.userData.b = true; h.userData.noOutline = true;
    m.userData.__hull = h; m.add(h);
    ensure();
    return h;
  }
  TN.addHull = addHull; TN.eligible = eligible;

  /* K.outline(obj,{width,color,maxR}) : ink line around obj and all its children */
  K.outline = function (obj, o) {
    o = o || {};
    obj.traverse(function (m) {
      if (m.userData && m.userData.hull) return;
      if (eligible(m, o.maxR)) addHull(m, o.color, o.width);
    });
    return obj;
  };

  /* ---------- per-frame work: outline width, auto scan of the scene ---------- */
  function ensure() {
    if (T.updater) return; T.updater = true;
    app.onUpdate(function () {
      var cfg = T.cfg, w = cfg && cfg.width != null ? cfg.width : DEF.width, i, h;
      for (i = 0; i < T.hulls.length; i++) {
        h = T.hulls[i]; h.uniforms.uR.value.set(app.W, app.H);
        if (!h.custom) h.uniforms.uW.value = w;
      }
      if (cfg && cfg.auto) scan();
    });
  }
  function scan() {
    var cfg = T.cfg;
    scene.traverse(function (o) {
      if (!o.isMesh || o.userData.hull || o.userData.__tn) return;
      o.userData.__tn = 1;
      if (cfg.shade !== false && !o.userData.noToon) {
        if (Array.isArray(o.material)) o.material = o.material.map(toToon); else o.material = toToon(o.material);
      }
      if (cfg.outline !== false && eligible(o, cfg.maxR)) addHull(o, cfg.color, null);
    });
  }

  /* K.toonLook({outline:true, shade:true, steps:3, width:0.0042, color:0x140c08})
     Call ONCE near the top of your code. Everything in the scene (also things added
     later) becomes cartoon: toon shading + black ink outline. width = fraction of
     the screen height (0.0042 = about 5 px on a 1280 px tall video). */
  K.toonLook = function (o) {
    o = o || {};
    T.cfg = {
      outline: o.outline !== false, shade: o.shade !== false, steps: o.steps || DEF.steps,
      width: o.width == null ? DEF.width : o.width, color: o.color == null ? DEF.color : o.color,
      maxR: o.maxR || DEF.maxR, auto: true
    };
    ensure();
  };

  /* =====================================================================
     SHOT CROSS-FADE  (shot.blend = seconds, shot.trans = 'dissolve' | 'wipe' | 'zoom' | 'flash')
     The new shot starts at t0 while the old camera is held for `blend` seconds and
     melts away. Needs the small hook  app._render  that index.html provides.
     ===================================================================== */
  function v3(a, t, look) {
    var r = typeof a === 'function' ? a(t) : a;
    if (r && r.isObject3D) { var q = r.position.clone(); if (look) q.y += 1.2; return q; }
    return new THREE.Vector3(r[0], r[1], r[2]);
  }
  /* same camera maths as the old K.shots, but for any shot at any time */
  function poseOf(list, idx, t) {
    var s = list[idx], k, p, L, o, a, i, fov = null;
    k = s.ease === false ? Math.min(1, Math.max(0, (t - s.t0) / (s.t1 - s.t0))) : K.smooth(s.t0, s.t1, t);
    if (s.orbit) {
      o = s.orbit; var c = v3(o.c, t); a = o.a0 + (o.a1 - o.a0) * k;
      p = new THREE.Vector3(c.x + Math.cos(a) * o.r, o.h == null ? c.y + 2 : o.h, c.z + Math.sin(a) * o.r);
      L = s.look != null ? v3(s.look, t, true) : v3(o.c, t, true);
    } else {
      p = v3(s.from, t).lerp(v3(s.to || s.from, t), k);
      L = v3(s.look || [0, 1.2, 0], t, true);
      if (s.lookTo) L.lerp(v3(s.lookTo, t, true), k);
    }
    var sh = s.shake || 0;
    if (sh) { p.x += (Math.sin(t * 7.3) * 0.02 + Math.sin(t * 13.1) * 0.01) * sh; p.y += Math.sin(t * 5.7 + 1) * 0.02 * sh; p.z += Math.sin(t * 6.1 + 2) * 0.015 * sh; }
    var ro = ((s.roll || 0) * Math.PI) / 180, up = new THREE.Vector3(Math.sin(ro), Math.cos(ro), 0);
    for (i = idx; i >= 0 && !fov; i--) if (list[i].fov) fov = list[i].fov;
    var fv = s.fov ? s.fov[0] + (s.fov[1] - s.fov[0]) * k : (fov ? fov[1] : 50);
    var fd = p.distanceTo(L), near = Math.min(1, Math.max(0, (22 - fd) / 12)), lens = fv <= 45 ? 1 : (fv <= 58 ? 0.65 : 0.3);
    return { pos: p, look: L, up: up, fov: fv, focus: fd, dof: s.dof != null ? s.dof : near * lens };
  }

  var XVS = 'varying vec2 vUv;void main(){gl_Position=vec4(position.xy,0.,1.);vUv=position.xy*.5+.5;}';
  var XFS = [
    'uniform sampler2D m;uniform float p;uniform float mode;varying vec2 vUv;',
    'void main(){',
    ' vec2 uv=vUv;float a=1.-p;vec3 add=vec3(0.);',
    ' if(mode>.5&&mode<1.5){float e=p*1.24-.12;a=smoothstep(e-.12,e+.12,vUv.x);}',
    ' else if(mode>1.5&&mode<2.5){uv=(vUv-.5)*(1.-.22*p)+.5;}',
    ' else if(mode>2.5){add=vec3(sin(p*3.14159)*.8);}',
    ' vec4 c=texture2D(m,uv);',
    ' gl_FragColor=vec4(mix(c.rgb,vec3(1.),add.x),a);',
    '}'
  ].join('\n');

  function modeNum(s) { return s === 'wipe' ? 1 : s === 'zoom' ? 2 : s === 'flash' ? 3 : 0; }

  function setupXfade(list) {
    var X = { list: list, t: 0 };
    X.tex = new THREE.CanvasTexture(renderer.domElement);
    X.tex.minFilter = X.tex.magFilter = THREE.LinearFilter; X.tex.generateMipmaps = false;
    X.u = { m: { value: X.tex }, p: { value: 0 }, mode: { value: 0 } };
    X.mat = new THREE.ShaderMaterial({ uniforms: X.u, transparent: true, depthTest: false, depthWrite: false, vertexShader: XVS, fragmentShader: XFS });
    X.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), X.mat);
    X.q.frustumCulled = false; X.q.renderOrder = 990; X.q.userData.overlay = true; X.q.userData.b = true; X.q.visible = false;
    scene.add(X.q);
    T.xf = X;
    app.onUpdate(function (t) { X.t = t; });
  }

  /* make sure the texture really holds the picture drawn so far (before the next draw erases it) */
  function upload(X) {
    X.tex.needsUpdate = true;
    if (typeof renderer.initTexture === 'function') { renderer.initTexture(X.tex); return; }
    if (!X.rt) {
      X.rt = new THREE.WebGLRenderTarget(2, 2); X.sc = new THREE.Scene();
      X.q2 = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), X.mat); X.q2.frustumCulled = false; X.sc.add(X.q2);
    }
    renderer.setRenderTarget(X.rt); renderer.render(X.sc, camera); renderer.setRenderTarget(null);
  }

  /* index.html calls this instead of filmRender(); film = the old render function */
  app._render = function (film) {
    var X = T.xf, list, t, i, s, idx = -1;
    if (!X) { film(); return; }
    list = X.list; t = X.t;
    for (i = 1; i < list.length; i++) {
      s = list[i];
      if (s.blend > 0 && t >= s.t0 && t < s.t0 + s.blend) { idx = i; break; }
    }
    if (idx < 0) { X.q.visible = false; film(); return; }
    s = list[idx];
    var p = K.smooth(s.t0, s.t0 + s.blend, t);
    var sp = camera.position.clone(), sq = camera.quaternion.clone(), su = camera.up.clone(), sf = camera.fov, sF = app._focus, sD = app._dof;
    /* 1) draw the OLD shot (held camera) without captions/overlays and keep it as a picture */
    var pose = poseOf(list, idx - 1, t);
    camera.position.copy(pose.pos); camera.up.copy(pose.up); camera.lookAt(pose.look);
    camera.fov = pose.fov; camera.updateProjectionMatrix(); app._focus = pose.focus; app._dof = pose.dof;
    var ov = scene.children.filter(function (c) { return c.userData && c.userData.overlay && c.visible; });
    ov.forEach(function (c) { c.visible = false; });
    film();
    ov.forEach(function (c) { c.visible = true; });
    upload(X);
    /* 2) draw the NEW shot and lay the old picture over it, fading out */
    camera.position.copy(sp); camera.up.copy(su); camera.quaternion.copy(sq);
    camera.fov = sf; camera.updateProjectionMatrix(); app._focus = sF; app._dof = sD;
    X.u.p.value = p; X.u.mode.value = modeNum(s.trans);
    var ci = scene.children.indexOf(X.q);
    if (ci > 0) { scene.children.splice(ci, 1); scene.children.unshift(X.q); }
    X.q.visible = true;
    film();
  };

  /* wrap K.shots (keeps all old features) */
  var shots0 = K.shots;
  K.shots = function (list) {
    shots0.call(K, list);
    if (list && list.some(function (s) { return s.blend > 0; })) setupXfade(list);
  };
  /* the ready camera moves (K.cam.push ...) drop unknown fields: put them back */
  if (K.cam) {
    Object.keys(K.cam).forEach(function (n) {
      var f = K.cam[n];
      K.cam[n] = function (tg, o) {
        var s = f.apply(K.cam, arguments);
        if (o && s) {
          if (o.blend != null) s.blend = o.blend;
          if (o.trans) s.trans = o.trans;
          if (o.roll != null) s.roll = o.roll;
          if (o.lookTo) s.lookTo = o.lookTo;
          if (o.ease != null) s.ease = o.ease;
          if (o.fadeColor != null) s.fadeColor = o.fadeColor;
        }
        return s;
      };
    });
  }
});
