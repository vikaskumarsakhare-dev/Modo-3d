/* =====================================================================
   UniversalGLBImporter.js   -   Modo 3D universal GLB / glTF import system
   ---------------------------------------------------------------------
   One place for every 3D model that comes into the app.
     1. recognises the file (.glb or .gltf with .bin / texture files)
     2. checks it BEFORE loading (broken file, missing parts, extensions)
     3. finds out which decoders are needed (Draco, Meshopt, KTX2/Basis)
     4. loads them from the app itself (no internet) and starts the loader
     5. loads, then prepares the model for video work (materials kept,
        textures fitted to the phone memory, animations / morphs / bones listed)
     6. tells the real reason when something is wrong (not just "error")

   Public API  (window.UniversalGLBImporter)
     .config({renderer, base:'decoders/', loaderUrl:'GLTFLoader.js'})
     .importBuffer(arrayBuffer, name, {quality, keepLights, keepShine, onProgress}) -> Promise({gltf, report})
     .importFiles(files, opts)   files = [File | {name, data:ArrayBuffer}]  (gltf + bin + textures, or one glb)
                                 -> Promise({gltf, report, glb:ArrayBuffer})   glb = ONE self-contained file to store
     .diagnose()                 -> Promise([{name, ok, detail}])   what works on this phone
     .dispose(gltf)              free geometry, materials and textures
     .release()                  stop the decoder workers (call after an import)
   Needs the same Three.js instance (r128) and its GLTFLoader (+ optional DRACOLoader,
   KTX2Loader, meshopt_decoder.js). Works in a browser and (for the file handling part) in Node.
   ===================================================================== */
(function (root) {
  'use strict';

  var cfg = { renderer: null, base: 'decoders/', loaderUrl: 'GLTFLoader.js', log: null };
  var state = { support: null, draco: null, ktx2: null };

  /* ---------------------------------------------------------------- errors */
  function ImportError(code, title, detail, hint) {
    var e = new Error(title + (detail ? ': ' + detail : '') + (hint ? '\nWhat to do: ' + hint : ''));
    e.name = 'ImportError'; e.code = code; e.title = title; e.detail = detail || ''; e.hint = hint || '';
    return e;
  }
  function classify(err, ctx) {
    if (err && err.name === 'ImportError') return err;
    var m = (err && err.message) ? String(err.message) : String(err || ''), c = ctx || {};
    if (/No DRACOLoader instance/i.test(m)) return ImportError('MissingDecoder', 'Missing decoder (Draco)', 'This model uses Draco compression but the Draco decoder is not available.', 'Check "Importer check" in Characters. The decoder files must be inside the app (decoders/draco).');
    if (/setMeshoptDecoder|MeshoptDecoder.*(must|not)/i.test(m)) return ImportError('MissingDecoder', 'Missing decoder (Meshopt)', 'This model uses Meshopt compression but the Meshopt decoder is not available.', 'Check "Importer check" in Characters (meshopt_decoder.js).');
    if (/setKTX2Loader|KTX2Loader instance/i.test(m)) return ImportError('MissingDecoder', 'Missing decoder (KTX2 / Basis)', 'This model has KTX2 textures but the KTX2 decoder is not available.', 'Check "Importer check" in Characters (KTX2Loader.js and decoders/basis).');
    if (/No suitable compressed texture format|compressed texture format/i.test(m)) return ImportError('GPUFormat', 'KTX2 texture cannot be used on this phone', 'The phone GPU supports none of the formats the texture can be turned into.', 'Use the same model with normal PNG / JPEG textures.');
    if (/Unexpected token|Unexpected end of JSON|JSON\.parse|not valid JSON|is not valid JSON/i.test(m)) return ImportError('Corrupted', 'Corrupted file', 'The model description inside the file cannot be read (damaged JSON).', 'Download the file again.');
    if (/Unsupported asset|glTF versions? < ?2/i.test(m)) return ImportError('InvalidGLTF', 'Unsupported glTF version', m, 'Only glTF 2.0 is supported. Export the model again as glTF 2.0 / GLB.');
    if (/out of memory|Array buffer allocation|Invalid array length|allocation failed|WebGL.*context.*lost/i.test(m) || (err && err.name === 'RangeError' && /length|size|allocat/i.test(m))) return ImportError('MemoryLimit', 'Not enough memory', 'The phone ran out of memory while loading this model.', 'Close other apps, choose a lower "Texture quality", or use a lighter model.');
    if (/Failed to load buffer|Couldn't load texture|Could not load|Failed to fetch|NetworkError|Load failed|404|Not Found/i.test(m)) return c.external ? ImportError('MissingTexture', 'Missing file', m, 'Select the .gltf together with its .bin file and all texture images in the same import.') : ImportError('Network', 'A part of the model could not be loaded', m, 'Try again. If it repeats, the file is damaged.');
    if (/Invalid typed array length|Offset is outside|out of range|bufferView|accessor|byteLength|Index out of/i.test(m)) return ImportError('Corrupted', 'Corrupted file', m, 'The file is damaged or incomplete. Download it again.');
    if (/material|shader|Program Info Log|THREE\.WebGLProgram/i.test(m)) return ImportError('UnsupportedMaterial', 'Material problem', m, 'Try the same model exported with standard PBR materials.');
    return ImportError('Unknown', 'Import failed', m || 'unknown reason', 'Open "Importer check" in Characters and send the report.');
  }

  /* ---------------------------------------------------------------- small helpers */
  function T() { return root.THREE; }
  function now() { return (root.performance && performance.now) ? performance.now() : Date.now(); }
  function tick() {
    return new Promise(function (res) {
      if (typeof MessageChannel !== 'undefined') { var c = new MessageChannel(); c.port1.onmessage = function () { try { c.port1.close(); c.port2.close(); } catch (e) { } res(); }; c.port2.postMessage(0); } else setTimeout(res, 0);
    });
  }
  function log(s) { try { if (cfg.log) cfg.log(s); } catch (e) { } }
  function basename(u) { return decodeURIComponent(String(u).split('?')[0].split('#')[0]).replace(/\\/g, '/').split('/').pop().toLowerCase(); }
  function u8(buf) { return buf instanceof Uint8Array ? buf : new Uint8Array(buf.buffer ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) : buf); }
  function mimeOf(name, bytes) {
    var n = String(name || '').toLowerCase();
    if (/\.png$/.test(n)) return 'image/png'; if (/\.jpe?g$/.test(n)) return 'image/jpeg'; if (/\.webp$/.test(n)) return 'image/webp'; if (/\.ktx2$/.test(n)) return 'image/ktx2';
    if (bytes && bytes.length > 12) {
      if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png'; if (bytes[0] === 0xFF && bytes[1] === 0xD8) return 'image/jpeg';
      if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57) return 'image/webp'; if (bytes[0] === 0xAB && bytes[1] === 0x4B && bytes[2] === 0x54) return 'image/ktx2';
    }
    return 'application/octet-stream';
  }
  function b64(s) {
    if (typeof atob === 'function') { var bin = atob(s), a = new Uint8Array(bin.length), i; for (i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }
    return new Uint8Array(Buffer.from(s, 'base64'));
  }
  function dataUri(uri) {
    var m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(uri); if (!m) return null;
    return { mime: m[1], bytes: m[2] ? b64(m[3]) : new TextEncoder().encode(decodeURIComponent(m[3])) };
  }
  function decodeText(bytes) { return new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, ''); }

  /* ---------------------------------------------------------------- reading the container */
  /* returns {container:'glb'|'gltf', json, bin:Uint8Array|null} or throws ImportError */
  function readContainer(buffer) {
    var bytes = u8(buffer);
    if (bytes.length < 12) throw ImportError('Invalid', 'Invalid file', 'The file is empty or too small (' + bytes.length + ' bytes).', 'Choose a .glb or .gltf file.');
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (dv.getUint32(0, true) === 0x46546C67) {                 /* "glTF" */
      var ver = dv.getUint32(4, true), total = dv.getUint32(8, true);
      if (ver !== 2) throw ImportError('InvalidGLTF', 'Unsupported GLB version', 'This is GLB version ' + ver + '.', 'Only glTF 2.0 is supported. Export the model again as glTF 2.0 / GLB.');
      if (total > bytes.length) throw ImportError('Corrupted', 'Corrupted file', 'The file is cut: it should be ' + total + ' bytes but only ' + bytes.length + ' arrived.', 'Download the file again.');
      var off = 12, json = null, bin = null;
      while (off + 8 <= total) {
        var len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true), s = off + 8, e = s + len;
        if (e > bytes.length) throw ImportError('Corrupted', 'Corrupted file', 'A data block of the file is cut short.', 'Download the file again.');
        if (type === 0x4E4F534A && json === null) { try { json = JSON.parse(decodeText(bytes.subarray(s, e))); } catch (er) { throw ImportError('Corrupted', 'Corrupted file', 'The model description inside the file cannot be read (damaged JSON).', 'Download the file again.'); } }
        else if (type === 0x004E4942 && bin === null) bin = bytes.subarray(s, e);
        off = e + ((4 - (len % 4)) % 4);
      }
      if (!json) throw ImportError('Invalid', 'Invalid GLB file', 'The file has no model description (JSON block).', 'This is not a valid GLB. Export it again.');
      return { container: 'glb', json: json, bin: bin };
    }
    var head = decodeText(bytes.subarray(0, Math.min(bytes.length, 64))).trim();
    if (head.charAt(0) === '{') {
      var j; try { j = JSON.parse(decodeText(bytes)); } catch (er2) { throw ImportError('Corrupted', 'Corrupted file', 'The .gltf text cannot be read (damaged JSON).', 'Download the file again.'); }
      return { container: 'gltf', json: j, bin: null };
    }
    throw ImportError('Invalid', 'Invalid GLB file', 'This is not a GLB or glTF file (it does not start with the glTF signature).', 'Choose a file that ends with .glb or .gltf. Files like .fbx / .obj / .blend must be converted first.');
  }

  /* ---------------------------------------------------------------- checking the structure */
  function validate(json, binLen) {
    var errs = [], a = json.asset, i;
    if (!a || !a.version) errs.push('The "asset" block is missing');
    else if (String(a.version).charAt(0) !== '2') return [{ code: 'InvalidGLTF', msg: 'glTF version ' + a.version + ' is not supported (only 2.0)' }];
    var acc = json.accessors || [], bv = json.bufferViews || [], buf = json.buffers || [], nodes = json.nodes || [], meshes = json.meshes || [], mats = json.materials || [], texs = json.textures || [], imgs = json.images || [];
    function chk(cond, msg) { if (!cond && errs.length < 8) errs.push(msg); }
    for (i = 0; i < acc.length; i++) { var ac = acc[i]; if (ac.bufferView !== undefined) chk(ac.bufferView >= 0 && ac.bufferView < bv.length, 'accessor ' + i + ' points to a missing bufferView'); }
    for (i = 0; i < bv.length; i++) {
      var v = bv[i], ext = v.extensions && v.extensions.EXT_meshopt_compression, bi = ext ? ext.buffer : v.buffer, bo = ext ? (ext.byteOffset || 0) : (v.byteOffset || 0), bl = ext ? ext.byteLength : v.byteLength;
      chk(bi >= 0 && bi < buf.length, 'bufferView ' + i + ' points to a missing buffer');
      if (bi === 0 && binLen != null && buf[0] && buf[0].uri === undefined && !(buf[0].extensions && buf[0].extensions.EXT_meshopt_compression)) chk(bo + bl <= binLen + 3, 'bufferView ' + i + ' reaches outside the data of the file (file damaged or cut)');
    }
    for (i = 0; i < nodes.length; i++) {
      var n = nodes[i]; (n.children || []).forEach(function (c) { chk(c >= 0 && c < nodes.length, 'node ' + i + ' has a missing child'); });
      if (n.mesh !== undefined) chk(n.mesh < meshes.length, 'node ' + i + ' uses a missing mesh');
      if (n.skin !== undefined) chk(n.skin < (json.skins || []).length, 'node ' + i + ' uses a missing skin');
    }
    (json.scenes || []).forEach(function (s, si) { (s.nodes || []).forEach(function (nn) { chk(nn >= 0 && nn < nodes.length, 'scene ' + si + ' uses a missing node'); }); });
    meshes.forEach(function (me, mi) {
      (me.primitives || []).forEach(function (p) {
        var at = p.attributes || {}; Object.keys(at).forEach(function (k) { chk(at[k] < acc.length, 'mesh ' + mi + ' uses a missing accessor'); });
        if (p.material !== undefined) chk(p.material < mats.length, 'mesh ' + mi + ' uses a missing material');
        if (p.indices !== undefined) chk(p.indices < acc.length, 'mesh ' + mi + ' has missing indices');
      });
    });
    texs.forEach(function (t, ti) {
      var src = t.source; if (src === undefined && t.extensions) { var e2 = t.extensions.KHR_texture_basisu || t.extensions.EXT_texture_webp; if (e2) src = e2.source; }
      chk(src === undefined || (src >= 0 && src < imgs.length), 'texture ' + ti + ' uses a missing image');
    });
    return errs.map(function (m) { return { code: 'InvalidGLTF', msg: m }; });
  }

  /* what is inside (for the report and for choosing the decoders) */
  function analyze(json, c) {
    var used = json.extensionsUsed || [], req = json.extensionsRequired || [];
    function has(n) { return used.indexOf(n) >= 0 || req.indexOf(n) >= 0; }
    var r = {
      generator: (json.asset && json.asset.generator) || '', extensionsUsed: used.slice(), extensionsRequired: req.slice(),
      compression: { draco: has('KHR_draco_mesh_compression'), meshopt: has('EXT_meshopt_compression'), ktx2: has('KHR_texture_basisu'), webp: has('EXT_texture_webp') },
      counts: { scenes: (json.scenes || []).length, nodes: (json.nodes || []).length, meshes: (json.meshes || []).length, materials: (json.materials || []).length, textures: (json.textures || []).length, images: (json.images || []).length, animations: (json.animations || []).length, skins: (json.skins || []).length },
      triangles: 0, vertices: 0, external: [], imageTypes: {}, morphMeshes: 0
    };
    var acc = json.accessors || [];
    (json.meshes || []).forEach(function (m) {
      var hasMorph = false;
      (m.primitives || []).forEach(function (p) {
        var pos = p.attributes && acc[p.attributes.POSITION], idx = p.indices !== undefined ? acc[p.indices] : null, mode = p.mode === undefined ? 4 : p.mode;
        if (pos) r.vertices += pos.count || 0;
        if (mode === 4) { var cnt = idx ? idx.count : (pos ? pos.count : 0); r.triangles += Math.floor((cnt || 0) / 3); }
        if (p.targets && p.targets.length) hasMorph = true;
        if (p.extensions && p.extensions.KHR_draco_mesh_compression && !pos) r.dracoHidden = true;
      });
      if (hasMorph) r.morphMeshes++;
    });
    (json.buffers || []).forEach(function (b) { if (b.uri && !/^data:/.test(b.uri)) r.external.push(b.uri); });
    (json.images || []).forEach(function (im) {
      if (im.uri && !/^data:/.test(im.uri)) r.external.push(im.uri);
      var mt = im.mimeType || (im.uri ? mimeOf(im.uri) : '');
      if (mt) r.imageTypes[mt] = (r.imageTypes[mt] || 0) + 1;
    });
    r.animations = (json.animations || []).map(function (a, i) {
      var d = 0; (a.samplers || []).forEach(function (s) { var ac = acc[s.input]; if (ac && ac.max && ac.max[0] > d) d = ac.max[0]; });
      return { name: a.name || ('clip_' + (i + 1)), channels: (a.channels || []).length, duration: +d.toFixed(2) };
    });
    r.skinJoints = (json.skins || []).map(function (s) { return (s.joints || []).length; });
    return r;
  }

  /* extensions the installed GLTFLoader knows: read from its own file, so it stays right after a Three.js upgrade */
  var FALLBACK_EXT = ['KHR_binary_glTF', 'KHR_draco_mesh_compression', 'KHR_lights_punctual', 'KHR_materials_clearcoat', 'KHR_materials_pbrSpecularGlossiness', 'KHR_materials_transmission', 'KHR_materials_unlit', 'KHR_mesh_quantization', 'KHR_texture_basisu', 'KHR_texture_transform', 'EXT_meshopt_compression', 'MSFT_texture_dds'];
  function detectSupport() {
    if (state.support) return state.support;
    state.support = (function () {
      if (typeof fetch !== 'function') return Promise.resolve(toSet(FALLBACK_EXT, 'built-in list'));
      return fetch(cfg.loaderUrl).then(function (r) { if (!r.ok) throw new Error('x'); return r.text(); }).then(function (src) {
        var found = {}, re = /["']((?:KHR|EXT|MSFT|ADOBE)_[A-Za-z0-9_]+)["']/g, m, n = 0;
        while ((m = re.exec(src)) !== null) { found[m[1]] = 1; n++; }
        return n ? { set: found, from: 'read from GLTFLoader' } : toSet(FALLBACK_EXT, 'built-in list');
      }).catch(function () { return toSet(FALLBACK_EXT, 'built-in list'); });
    })();
    return state.support;
  }
  function toSet(list, from) { var o = {}; list.forEach(function (n) { o[n] = 1; }); return { set: o, from: from }; }

  /* ---------------------------------------------------------------- decoders */
  function head(url) { return (typeof fetch === 'function') ? fetch(url, { method: 'GET' }).then(function (r) { return r.ok; }, function () { return false; }) : Promise.resolve(false); }
  function meshoptObj() { return root.MeshoptDecoder || (T() && T().MeshoptDecoder) || null; }

  async function makeLoader(needs, report, P) {
    var th = T(), loader = new th.GLTFLoader(), mgr = loader.manager;
    if (needs.draco) {
      P('Loading decoder', 0.25, 'Draco');
      if (!th.DRACOLoader) throw ImportError('MissingDecoder', 'Missing decoder (Draco)', 'DRACOLoader.js is not loaded in the app.', 'The app build is missing DRACOLoader.js. Update the app.');
      var okd = await head(cfg.base + 'draco/draco_decoder.wasm') || await head(cfg.base + 'draco/draco_decoder.js');
      if (!okd) throw ImportError('MissingDecoder', 'Missing decoder (Draco)', 'The decoder files were not found in ' + cfg.base + 'draco/.', 'The app build is missing the Draco decoder files. Update the app.');
      if (!state.draco) { state.draco = new th.DRACOLoader(); state.draco.setDecoderPath(cfg.base + 'draco/'); try { state.draco.setWorkerLimit && state.draco.setWorkerLimit(2); } catch (e) { } }
      try { state.draco.preload && state.draco.preload(); if (state.draco.decoderPending) await state.draco.decoderPending; } catch (e) { throw ImportError('MissingDecoder', 'Draco decoder did not start', e && e.message, 'Update the app. If it repeats, send the Importer check report.'); }
      loader.setDRACOLoader(state.draco); report.decoders.push('Draco');
    }
    if (needs.meshopt) {
      P('Loading decoder', 0.35, 'Meshopt');
      var md = meshoptObj();
      if (!md) throw ImportError('MissingDecoder', 'Missing decoder (Meshopt)', 'meshopt_decoder.js is not loaded in the app.', 'The app build is missing meshopt_decoder.js. Update the app.');
      if (md.supported === false) throw ImportError('MissingDecoder', 'Meshopt decoder not supported', 'This phone / browser cannot run the Meshopt decoder (WebAssembly missing).', 'Use an uncompressed or Draco version of the model.');
      try { if (md.ready) await md.ready; } catch (e) { throw ImportError('MissingDecoder', 'Meshopt decoder did not start', e && e.message, 'Update the app.'); }
      loader.setMeshoptDecoder(md); report.decoders.push('Meshopt');
    }
    if (needs.ktx2) {
      P('Loading decoder', 0.4, 'KTX2 / Basis');
      if (!th.KTX2Loader) throw ImportError('MissingDecoder', 'Missing decoder (KTX2 / Basis)', 'KTX2Loader.js is not loaded in the app.', 'The app build is missing KTX2Loader.js. Update the app.');
      var okb = await head(cfg.base + 'basis/basis_transcoder.wasm');
      if (!okb) throw ImportError('MissingDecoder', 'Missing decoder (KTX2 / Basis)', 'basis_transcoder files were not found in ' + cfg.base + 'basis/.', 'The app build is missing the Basis files. Update the app.');
      if (!cfg.renderer) throw ImportError('MissingDecoder', 'KTX2 needs the renderer', 'The importer was not given the renderer, so it cannot check the GPU texture formats.', 'Update the app.');
      if (!state.ktx2) { state.ktx2 = new th.KTX2Loader(); state.ktx2.setTranscoderPath(cfg.base + 'basis/'); try { state.ktx2.setWorkerLimit && state.ktx2.setWorkerLimit(2); } catch (e) { } state.ktx2.detectSupport(cfg.renderer); }
      loader.setKTX2Loader(state.ktx2); report.decoders.push('KTX2 / Basis');
    }
    return { loader: loader, manager: mgr };
  }

  /* ---------------------------------------------------------------- after loading: make it ready for video work */
  var TEX_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'lightMap', 'bumpMap', 'displacementMap', 'specularMap', 'clearcoatMap', 'clearcoatRoughnessMap', 'clearcoatNormalMap', 'transmissionMap', 'sheenColorMap', 'sheenRoughnessMap', 'thicknessMap'];
  function texSize(t) { var im = t && t.image; if (!im) return null; var w = im.width || im.videoWidth || 0, h = im.height || im.videoHeight || 0; return (w && h) ? [w, h] : null; }
  function planTextures(list, quality) {
    var cap = ({ low: 512, medium: 1024, high: 2048, original: Infinity })[quality]; if (cap === undefined) cap = 2048;
    var budget = quality === 'original' ? Infinity : ({ low: 6e6, medium: 12e6, high: 24e6 })[quality] || 24e6;
    var items = list.map(function (x) { return { x: x, s: Math.min(1, cap / Math.max(x.w, x.h)) }; });
    function px(i) { return (i.x.w * i.s) * (i.x.h * i.s); }
    function total() { var a = 0; items.forEach(function (i) { a += px(i); }); return a; }
    var guard = 0;
    while (total() > budget && guard++ < 60) {
      var big = items[0]; items.forEach(function (i) { if (px(i) > px(big)) big = i; });
      if (big.x.w * big.s <= 128 && big.x.h * big.s <= 128) break; big.s *= 0.5;
    }
    return items.map(function (i) { return { tex: i.x.tex, w: Math.max(2, Math.round(i.x.w * i.s)), h: Math.max(2, Math.round(i.x.h * i.s)), from: [i.x.w, i.x.h], shrink: i.s < 1 }; });
  }
  function shrinkTexture(tex, nw, nh) {
    try {
      var c = document.createElement('canvas'); c.width = nw; c.height = nh; var g = c.getContext('2d');
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(tex.image, 0, 0, nw, nh);
      if (tex.image && typeof tex.image.close === 'function') { try { tex.image.close(); } catch (e) { } }
      tex.image = c; tex.needsUpdate = true; return true;
    } catch (e) { return false; }
  }
  function eachMaterial(scene, fn) {
    var seen = new Set();
    scene.traverse(function (o) {
      if (!o.material) return;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) { if (m && !seen.has(m)) { seen.add(m); fn(m, o); } });
    });
  }

  function finish(gltf, rep, opts, support) {
    var th = T(), scene = gltf.scene || (gltf.scenes && gltf.scenes[0]);
    if (!scene) throw ImportError('InvalidGLTF', 'Invalid glTF structure', 'The file has no scene to show.', 'Export the model again with a scene.');
    gltf.scene = scene;
    /* lights / cameras that come with the model would change the look of the film */
    var rm = [], lights = 0, cams = 0;
    scene.traverse(function (o) { if (o.isLight) { rm.push(o); lights++; } else if (o.isCamera) { rm.push(o); cams++; } });
    if (opts.keepLights !== true) rm.forEach(function (o) { if (o.parent) o.parent.remove(o); }); else lights = 0;
    rep.lightsRemoved = lights; rep.camerasRemoved = cams;
    /* materials: keep the original look */
    var mats = 0, shims = [], tx = new Map();
    eachMaterial(scene, function (m) {
      mats++;
      if (opts.keepShine !== false) { m.userData = m.userData || {}; m.userData.keepShine = true; }
      var ge = m.userData && m.userData.gltfExtensions;
      if (ge) {
        if (ge.KHR_materials_emissive_strength && ge.KHR_materials_emissive_strength.emissiveStrength != null && m.emissive) { m.emissiveIntensity = (m.emissiveIntensity == null ? 1 : m.emissiveIntensity) * ge.KHR_materials_emissive_strength.emissiveStrength; if (shims.indexOf('KHR_materials_emissive_strength') < 0) shims.push('KHR_materials_emissive_strength'); }
        if (ge.KHR_materials_ior && ge.KHR_materials_ior.ior != null && m.isMeshPhysicalMaterial && m.reflectivity != null) { var ior = ge.KHR_materials_ior.ior; m.reflectivity = Math.max(0, Math.min(1, (ior - 1) / (0.4 * (ior + 1)))); if (shims.indexOf('KHR_materials_ior') < 0) shims.push('KHR_materials_ior'); }
      }
      TEX_KEYS.forEach(function (k) {
        var t = m[k]; if (t && t.isTexture && !tx.has(t)) { var s = texSize(t); tx.set(t, { tex: t, key: k, size: s, compressed: !!t.isCompressedTexture }); }
      });
    });
    rep.counts.materialsLoaded = mats; rep.shims = shims;
    /* textures: fit to the phone memory */
    var plan = [], list = [], ktx = 0;
    tx.forEach(function (v) { if (v.compressed) ktx++; else if (v.size) list.push({ tex: v.tex, w: v.size[0], h: v.size[1] }); });
    plan = planTextures(list, opts.quality || 'high');
    var shrunk = 0, biggest = 0, aniso = 4;
    try { if (cfg.renderer && cfg.renderer.capabilities && cfg.renderer.capabilities.getMaxAnisotropy) aniso = Math.min(4, cfg.renderer.capabilities.getMaxAnisotropy()); } catch (e) { }
    plan.forEach(function (p) {
      biggest = Math.max(biggest, p.from[0], p.from[1]);
      if (p.shrink && shrinkTexture(p.tex, p.w, p.h)) shrunk++;
      if (p.tex.anisotropy !== undefined && aniso > 1) p.tex.anisotropy = aniso;
    });
    rep.textures = { total: tx.size, compressedKTX2: ktx, shrunk: shrunk, biggestOriginal: biggest, quality: opts.quality || 'high' };
    /* geometry, skeleton, morph targets */
    var meshes = 0, skinned = 0, bones = 0, morphs = {}, morphCount = 0, tri = 0;
    scene.traverse(function (o) {
      if (o.isMesh) {
        meshes++; if (o.isSkinnedMesh) { skinned++; o.frustumCulled = false; }
        var g = o.geometry; if (g) { var ix = g.index; tri += ix ? ix.count / 3 : (g.attributes.position ? g.attributes.position.count / 3 : 0); }
        if (o.morphTargetDictionary) { var ks = Object.keys(o.morphTargetDictionary); if (ks.length) { morphs[o.name || ('mesh' + meshes)] = ks; morphCount += ks.length; } }
      }
      if (o.isBone) bones++;
    });
    rep.model = { meshes: meshes, skinnedMeshes: skinned, bones: bones, triangles: Math.round(tri), morphTargets: morphCount };
    rep.morphs = morphs;
    var names = []; scene.traverse(function (o) { if (o.isBone) names.push(o.name); });
    var hum = ['hips|pelvis', 'spine', 'head', 'arm', 'leg|thigh|upleg', 'foot'].filter(function (re) { return names.some(function (n) { return new RegExp(re, 'i').test(n); }); }).length;
    rep.humanoid = bones >= 15 && hum >= 5;
    /* animations: clear unique names */
    var used = {}, clips = gltf.animations || [];
    clips.forEach(function (c, i) { var n = c.name || ('clip_' + (i + 1)); if (used[n]) n += '_' + (i + 1); used[n] = 1; c.name = n; });
    rep.clips = clips.map(function (c) { return { name: c.name, duration: +c.duration.toFixed(2), tracks: c.tracks.length }; });
    var unsup = [];
    (rep.extensionsUsed || []).forEach(function (n) { if (!support.set[n]) unsup.push(n); });
    rep.ignoredExtensions = unsup.filter(function (n) { return (rep.extensionsRequired || []).indexOf(n) < 0 && shims.indexOf(n) < 0; });
    rep.partialExtensions = unsup.filter(function (n) { return shims.indexOf(n) >= 0; });
    return gltf;
  }

  /* ---------------------------------------------------------------- the import */
  function progressFn(cb) { return function (stage, frac, detail) { try { if (cb) cb(stage, frac, detail || ''); } catch (e) { } log(stage + (detail ? ' (' + detail + ')' : '')); }; }

  async function importBuffer(buffer, name, opts) {
    opts = opts || {}; var P = progressFn(opts.onProgress), t0 = now(), rep = { name: name, decoders: [], warnings: [], timings: {} }, ctxErr = { external: false };
    try {
      if (!T() || !T().GLTFLoader) throw ImportError('MissingDecoder', 'GLTFLoader is missing', 'The model loader (GLTFLoader.js) is not loaded in the app.', 'Update the app.');
      P('Reading file', 0.02);
      var c = readContainer(buffer); rep.container = c.container; rep.sizeMB = +(u8(buffer).length / 1048576).toFixed(2);
      await tick();
      P('Detecting compression', 0.1);
      var bad = validate(c.json, c.bin ? c.bin.length : null);
      if (bad.length) throw ImportError('InvalidGLTF', 'Invalid glTF structure', bad.map(function (b) { return b.msg; }).join('; '), 'The file is damaged or was exported wrongly. Export it again.');
      var an = analyze(c.json, c); rep.extensionsUsed = an.extensionsUsed; rep.extensionsRequired = an.extensionsRequired; rep.compression = an.compression; rep.counts = an.counts; rep.fileTriangles = an.triangles; rep.fileVertices = an.vertices; rep.imageTypes = an.imageTypes;
      rep.generator = an.generator;
      ctxErr.external = an.external.length > 0;
      if (c.container === 'gltf' && an.external.length) throw ImportError('MissingTexture', 'Missing files', 'This .gltf needs: ' + an.external.slice(0, 6).join(', ') + (an.external.length > 6 ? ' ...' : ''), 'Select the .gltf together with its .bin and all texture files in one import.');
      var support = await detectSupport(); rep.extensionSupportFrom = support.from;
      var unsupReq = an.extensionsRequired.filter(function (n) { return !support.set[n]; });
      if (unsupReq.length && opts.force !== true) throw ImportError('UnsupportedExtension', 'Unsupported required extension', unsupReq.join(', '), 'This model cannot show correctly with this Three.js version (r' + (T().REVISION || '?') + '). Try another export of the model.');
      await tick();
      var needs = { draco: an.compression.draco, meshopt: an.compression.meshopt, ktx2: an.compression.ktx2 };
      var L = await makeLoader(needs, rep, P);
      /* texture progress from the loader */
      var total = 0, done = 0; L.manager.onStart = function (u, d, t) { total = t; };
      L.manager.onProgress = function (u, d, t) { done = d; total = t; P('Loading textures', 0.45 + 0.25 * (t ? d / t : 1), d + '/' + t); };
      P('Loading textures', 0.45);
      var data = c.container === 'glb' ? u8(buffer).buffer.slice(u8(buffer).byteOffset, u8(buffer).byteOffset + u8(buffer).byteLength) : decodeText(u8(buffer));
      var tp = now();
      var gltf = await new Promise(function (res, rej) { L.loader.parse(data, '', res, rej); });
      rep.timings.parse = Math.round(now() - tp);
      await tick();
      P('Processing geometry', 0.75);
      finish(gltf, rep, opts, support);
      await tick();
      P('Loading animations', 0.9, rep.clips.length + ' clip' + (rep.clips.length === 1 ? '' : 's'));
      if (rep.ignoredExtensions.length) rep.warnings.push('Parts of the look ignored (this Three.js version cannot show them): ' + rep.ignoredExtensions.join(', '));
      if (rep.textures.shrunk) rep.warnings.push(rep.textures.shrunk + ' texture(s) made smaller to fit the phone memory (quality: ' + rep.textures.quality + ').');
      if (rep.lightsRemoved) rep.warnings.push(rep.lightsRemoved + ' light(s) of the model removed (the film has its own lights).');
      if (!rep.model.meshes) rep.warnings.push('The model has no mesh to show.');
      rep.timings.total = Math.round(now() - t0);
      P('Adding character to scene', 0.97);
      P('Import completed', 1);
      return { gltf: gltf, report: rep };
    } catch (err) { var ce = classify(err, ctxErr); ce.report = rep; throw ce; }
  }

  /* ---------------------------------------------------------------- a .gltf with .bin / images -> ONE .glb */
  function pack(json, resolve) {
    var buffers = json.buffers || [], views = json.bufferViews || [], images = json.images || [], missing = [], data = [], i, bin0 = resolve('__glb_bin__');
    for (i = 0; i < buffers.length; i++) {
      var b = buffers[i], bytes = null;
      if (b.uri !== undefined) { var du = dataUri(b.uri); bytes = du ? du.bytes : resolve(b.uri); if (!bytes) missing.push(b.uri); }
      else if (i === 0 && bin0) bytes = bin0;
      data.push(bytes);
    }
    var imgBytes = images.map(function (im) {
      if (im.uri === undefined) return null;
      var du = dataUri(im.uri); if (du) return { bytes: du.bytes, mime: im.mimeType || du.mime };
      var r = resolve(im.uri); if (!r) { missing.push(im.uri); return null; }
      return { bytes: r, mime: im.mimeType || mimeOf(im.uri, r) };
    });
    if (missing.length) { var e = ImportError('MissingTexture', 'Missing files', missing.slice(0, 8).join(', ') + (missing.length > 8 ? ' ...' : ''), 'Select the .gltf together with its .bin file and all texture images in the same import.'); e.missing = missing; throw e; }
    var parts = [], cursor = 0, base = [], remap = [], newBuffers = [null];
    function add(bytes) { var pad = (4 - (cursor % 4)) % 4; if (pad) { parts.push(new Uint8Array(pad)); cursor += pad; } var at = cursor; parts.push(bytes); cursor += bytes.length; return at; }
    for (i = 0; i < buffers.length; i++) {
      if (data[i]) { base[i] = add(data[i]); remap[i] = 0; }
      else { remap[i] = newBuffers.length; var nb = {}; Object.keys(buffers[i]).forEach(function (k) { if (k !== 'uri') nb[k] = buffers[i][k]; }); newBuffers.push(nb); }
    }
    views.forEach(function (v) {
      var ext = v.extensions && v.extensions.EXT_meshopt_compression;
      if (data[v.buffer]) { v.byteOffset = (v.byteOffset || 0) + base[v.buffer]; }
      if (remap[v.buffer] !== undefined) v.buffer = remap[v.buffer];
      if (ext) { if (data[ext.buffer]) ext.byteOffset = (ext.byteOffset || 0) + base[ext.buffer]; if (remap[ext.buffer] !== undefined) ext.buffer = remap[ext.buffer]; }
    });
    images.forEach(function (im, k) {
      var ib = imgBytes[k]; if (!ib) return;
      var at = add(ib.bytes); views.push({ buffer: 0, byteOffset: at, byteLength: ib.bytes.length });
      delete im.uri; im.bufferView = views.length - 1; im.mimeType = ib.mime;
    });
    newBuffers[0] = { byteLength: cursor }; json.buffers = newBuffers; json.bufferViews = views;
    return glb(json, parts, cursor);
  }
  function glb(json, parts, binLen) {
    var js = new TextEncoder().encode(JSON.stringify(json)), jpad = (4 - (js.length % 4)) % 4, bpad = (4 - (binLen % 4)) % 4;
    var total = 12 + 8 + js.length + jpad + (binLen ? 8 + binLen + bpad : 0), out = new Uint8Array(total), dv = new DataView(out.buffer), p = 0, i;
    dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, js.length + jpad, true); dv.setUint32(16, 0x4E4F534A, true); out.set(js, 20); for (i = 0; i < jpad; i++) out[20 + js.length + i] = 0x20;
    p = 20 + js.length + jpad;
    if (binLen) { dv.setUint32(p, binLen + bpad, true); dv.setUint32(p + 4, 0x004E4942, true); p += 8; parts.forEach(function (b) { out.set(b, p); p += b.length; }); }
    return out.buffer;
  }

  /* files: [File | {name,data}] -> reads them, builds one GLB if needed, imports it */
  async function importFiles(files, opts) {
    opts = opts || {}; var P = progressFn(opts.onProgress);
    P('Reading file', 0.01);
    var map = {}, main = null, i, f;
    for (i = 0; i < files.length; i++) {
      f = files[i]; var nm = f.name, data;
      if (f.data) data = f.data; else if (f.arrayBuffer) data = await f.arrayBuffer(); else if (f.size === 0) data = new ArrayBuffer(0);
      else throw ImportError('Invalid', 'Cannot read the file', nm, 'Choose the file again.');
      map[basename(nm)] = { name: nm, data: u8(data) };
      if (/\.(glb|gltf)$/i.test(nm) && (!main || /\.glb$/i.test(nm))) main = map[basename(nm)];
      await tick();
    }
    if (!main) throw ImportError('Invalid', 'No model file', 'No .glb or .gltf file was selected.', 'Choose a .glb or a .gltf (with its .bin and textures).');
    var c = readContainer(main.data), glbBuf;
    if (c.container === 'gltf') {
      P('Detecting compression', 0.05, 'packing glTF files into one GLB');
      glbBuf = pack(c.json, function (uri) {
        if (uri === '__glb_bin__') return null;
        var hit = map[basename(uri)]; return hit ? hit.data : null;
      });
    } else glbBuf = main.data.buffer.slice(main.data.byteOffset, main.data.byteOffset + main.data.byteLength);
    var nameOut = main.name.replace(/\.(glb|gltf)$/i, '');
    var r = await importBuffer(glbBuf, nameOut, opts);
    r.glb = glbBuf; r.report.sourceFile = main.name; r.report.packed = c.container === 'gltf'; r.report.filesRead = files.length;
    return r;
  }

  /* ---------------------------------------------------------------- memory */
  function dispose(gltf) {
    if (!gltf || !gltf.scene) return;
    var seenT = new Set();
    gltf.scene.traverse(function (o) {
      if (o.geometry && o.geometry.dispose) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) {
        if (!m) return;
        TEX_KEYS.forEach(function (k) { var t = m[k]; if (t && t.isTexture && !seenT.has(t)) { seenT.add(t); try { if (t.image && typeof t.image.close === 'function') t.image.close(); } catch (e) { } t.dispose(); } });
        if (m.dispose) m.dispose();
      });
      if (o.skeleton && o.skeleton.dispose) o.skeleton.dispose();
    });
    gltf.animations = [];
  }
  function release() {
    try { if (state.draco && state.draco.dispose) state.draco.dispose(); } catch (e) { } state.draco = null;
    try { if (state.ktx2 && state.ktx2.dispose) state.ktx2.dispose(); } catch (e) { } state.ktx2 = null;
  }

  /* ---------------------------------------------------------------- "Importer check" report */
  async function diagnose() {
    var out = [], th = T();
    function add(name, ok, detail) { out.push({ name: name, ok: ok, detail: detail || '' }); }
    add('Three.js', !!th, th ? 'r' + th.REVISION : 'not loaded');
    add('GLTFLoader', !!(th && th.GLTFLoader), '');
    add('WebAssembly', typeof WebAssembly === 'object', '');
    add('Web Workers', typeof Worker !== 'undefined', '');
    var sup = await detectSupport(), names = Object.keys(sup.set).sort();
    add('Extensions this loader knows', names.length > 0, names.length + ' (' + sup.from + '): ' + names.join(', '));
    add('Draco loader script', !!(th && th.DRACOLoader), '');
    add('Draco decoder files', await head(cfg.base + 'draco/draco_decoder.wasm'), cfg.base + 'draco/');
    add('Meshopt decoder', !!meshoptObj() && meshoptObj().supported !== false, meshoptObj() ? '' : 'meshopt_decoder.js not loaded');
    try { var md = meshoptObj(); if (md && md.ready) { await md.ready; add('Meshopt decoder starts', true, ''); } } catch (e) { add('Meshopt decoder starts', false, e && e.message); }
    add('KTX2 loader script', !!(th && th.KTX2Loader), '');
    add('KTX2 zstd helper', typeof root.ZSTDDecoder !== 'undefined', typeof root.ZSTDDecoder !== 'undefined' ? '' : 'zstddec.js not loaded (only needed for some KTX2 files)');
    add('Basis transcoder files', await head(cfg.base + 'basis/basis_transcoder.wasm'), cfg.base + 'basis/');
    try {
      var gl = cfg.renderer && cfg.renderer.extensions, f = [];
      ['WEBGL_compressed_texture_astc', 'WEBGL_compressed_texture_etc', 'WEBGL_compressed_texture_etc1', 'WEBGL_compressed_texture_s3tc', 'WEBGL_compressed_texture_pvrtc', 'EXT_texture_compression_bptc'].forEach(function (n) { try { if (gl && gl.has && gl.has(n)) f.push(n.replace(/^(WEBGL|EXT)_(compressed_texture_|texture_compression_)?/, '')); } catch (e) { } });
      add('GPU compressed textures (for KTX2)', f.length > 0, f.length ? f.join(', ') : 'none found');
    } catch (e) { add('GPU compressed textures (for KTX2)', false, 'renderer not given'); }
    add('Max texture size', !!(cfg.renderer), cfg.renderer && cfg.renderer.capabilities ? String(cfg.renderer.capabilities.maxTextureSize) : '');
    return out;
  }

  root.UniversalGLBImporter = {
    version: '1.0', config: function (o) { for (var k in o) cfg[k] = o[k]; return this; },
    importBuffer: importBuffer, importFiles: importFiles, diagnose: diagnose, dispose: dispose, release: release,
    classify: classify, _internals: { readContainer: readContainer, validate: validate, analyze: analyze, pack: pack, planTextures: planTextures, finish: finish, detectSupport: detectSupport, glb: glb }
  };
})(typeof window !== 'undefined' ? window : globalThis);
