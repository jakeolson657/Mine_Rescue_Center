/*
 * A small WebGL viewer for the benching trainer's models (.glb).
 *
 * It reads the subset of glTF 2.0 that bench_pipeline/ writes: named meshes of triangle
 * primitives with POSITION / NORMAL / TEXCOORD_0, base-colour factor and texture, and
 * BLEND for see-through materials. Drag to turn, wheel or pinch to zoom, right-drag,
 * shift-drag or two fingers to slide, double-click to reset.
 *
 * One part:
 *   var v = BenchViewer3D.create(containerElement);
 *   v.load(url).then(...);  v.zoomBy(1.25);  v.reset();  v.dispose();
 *
 * A scene of named objects (the bench), each of which can be moved, tinted and clicked:
 *   var s = BenchViewer3D.createScene(containerElement, { focus: ['case'] });
 *   s.load(url).then(function (names) { ... });
 *   s.setPose(name, matrix, ms);  s.setTint(name, [r, g, b, amount]);  s.bounds(name);
 *   s.onPick(function (name) { ... });  s.onHover(function (name) { ... });
 */
(function () {
    'use strict';

    var VS = [
        'attribute vec3 aPos; attribute vec3 aNrm; attribute vec2 aUv;',
        'uniform mat4 uProj; uniform mat4 uView; uniform mat4 uModel;',
        'varying vec3 vN; varying vec3 vP; varying vec2 vUv;',
        'void main() {',
        '  mat4 mv = uView * uModel;',
        '  vec4 p = mv * vec4(aPos, 1.0);',
        '  vP = p.xyz; vN = mat3(mv) * aNrm; vUv = aUv;',
        '  gl_Position = uProj * p;',
        '}'].join('\n');
    var FS = [
        'precision mediump float;',
        'uniform vec4 uColor; uniform sampler2D uTex; uniform float uHasTex; uniform vec4 uTint;',
        'varying vec3 vN; varying vec3 vP; varying vec2 vUv;',
        'void main() {',
        '  vec4 base = uColor;',
        '  if (uHasTex > 0.5) base *= texture2D(uTex, vUv);',
        '  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;',
        '  vec3 v = normalize(-vP);',
        '  vec3 k = normalize(vec3(0.45, 0.65, 0.9)); vec3 f = normalize(vec3(-0.7, 0.15, 0.5));',
        '  float dk = max(dot(n, k), 0.0), df = max(dot(n, f), 0.0);',
        '  float hemi = 0.5 + 0.5 * n.y;',
        '  float spec = pow(max(dot(n, normalize(k + v)), 0.0), 40.0) * 0.22;',
        '  vec3 c = base.rgb * (0.28 + 0.16 * hemi + 0.62 * dk + 0.22 * df) + spec;',
        '  c = mix(c, uTint.rgb, uTint.a);',
        '  gl_FragColor = vec4(c, base.a);',
        '}'].join('\n');
    var FS_ID = [   // picking: each object drawn in a flat colour that encodes its index
        'precision mediump float;',
        'uniform vec4 uColor;',
        'void main() { gl_FragColor = uColor; }'].join('\n');

    // ------------------------------------------------------------ small matrix helpers (column-major)
    function perspective(fovy, aspect, near, far) {
        var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
        return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
    }
    function lookAt(eye, at, up) {
        var z = norm(sub(eye, at)), x = norm(cross(up, z)), y = cross(z, x);
        return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
            -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
    }
    function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
    function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
    function norm(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
    var IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

    var fileCache = {};   // url -> Promise<ArrayBuffer>, shared by every viewer on the page
    function fetchGlb(url) {
        if (!fileCache[url]) {
            fileCache[url] = fetch(url).then(function (r) {
                if (!r.ok) throw new Error('HTTP ' + r.status);
                return r.arrayBuffer();
            });
            fileCache[url].catch(function () { delete fileCache[url]; });
        }
        return fileCache[url];
    }

    function parseGlb(buf) {
        var dv = new DataView(buf);
        if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('not a .glb file');
        var jsonLen = dv.getUint32(12, true);
        var json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
        var binStart = 20 + jsonLen + 8;
        function accessor(i) {
            var a = json.accessors[i], view = json.bufferViews[a.bufferView];
            var off = binStart + (view.byteOffset || 0) + (a.byteOffset || 0);
            var comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
            var T = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Uint8Array }[a.componentType];
            return { data: new T(buf.slice(off, off + a.count * comps * T.BYTES_PER_ELEMENT)), min: a.min, max: a.max };
        }
        var meshes = json.meshes.map(function (mesh, mi) {
            return {
                name: mesh.name || 'mesh' + mi,
                prims: mesh.primitives.map(function (p) {
                    var pos = accessor(p.attributes.POSITION);
                    return {
                        pos: pos.data, min: pos.min, max: pos.max,
                        nrm: p.attributes.NORMAL != null ? accessor(p.attributes.NORMAL).data : null,
                        uv: p.attributes.TEXCOORD_0 != null ? accessor(p.attributes.TEXCOORD_0).data : null,
                        idx: accessor(p.indices).data,
                        mat: json.materials ? json.materials[p.material] : null,
                    };
                }),
            };
        });
        return { json: json, meshes: meshes };
    }

    function faceNormals(pos, idx) {
        var n = new Float32Array(pos.length);
        for (var i = 0; i < idx.length; i += 3) {
            var a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
            var e1 = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]];
            var e2 = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
            var f = cross(e1, e2);
            [a, b, c].forEach(function (k) { n[k] += f[0]; n[k + 1] += f[1]; n[k + 2] += f[2]; });
        }
        for (var j = 0; j < n.length; j += 3) {
            var l = Math.hypot(n[j], n[j + 1], n[j + 2]) || 1;
            n[j] /= l; n[j + 1] /= l; n[j + 2] /= l;
        }
        return n;
    }

    // ------------------------------------------------------------ the shared renderer
    // opts: pitch: [min, max], home: { yaw, pitch, distScale }, zoom: [minScale, maxScale],
    // picking: true to draw an id pass on demand.
    function core(container, opts) {
        var canvas = document.createElement('canvas');
        canvas.className = 'bv3d-canvas';
        container.appendChild(canvas);
        var glOpts = { antialias: true, preserveDrawingBuffer: !!opts.preserve };
        var gl = canvas.getContext('webgl2', glOpts) || canvas.getContext('webgl', glOpts);
        if (!gl) { canvas.remove(); return null; }
        var gl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
        var uintIdx = gl2 || !!gl.getExtension('OES_element_index_uint');

        function shader(type, src) {
            var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
            return s;
        }
        function program(fs, uniforms) {
            var p = gl.createProgram();
            gl.attachShader(p, shader(gl.VERTEX_SHADER, VS));
            gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
            gl.linkProgram(p);
            var loc = { prog: p };
            ['aPos', 'aNrm', 'aUv'].forEach(function (n) { loc[n] = gl.getAttribLocation(p, n); });
            uniforms.forEach(function (n) { loc[n] = gl.getUniformLocation(p, n); });
            return loc;
        }
        var main = program(FS, ['uProj', 'uView', 'uModel', 'uColor', 'uTex', 'uHasTex', 'uTint']);
        var idp = opts.picking ? program(FS_ID, ['uProj', 'uView', 'uModel', 'uColor']) : null;

        var bg = [0.96, 0.95, 0.92];
        var m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(getComputedStyle(container).backgroundColor || '');
        if (m) bg = [m[1] / 255, m[2] / 255, m[3] / 255];

        var R = {
            gl: gl, canvas: canvas, objects: [], textures: {}, buffers: [],
            center: [0, 0, 0], radius: 1, cam: { yaw: 0.6, pitch: 0.35, dist: 3, target: [0, 0, 0] },
            home: null, dirty: true, alive: true, onInteract: null, onFrame: null,
        };
        var pitchLo = opts.pitch ? opts.pitch[0] : -1.5, pitchHi = opts.pitch ? opts.pitch[1] : 1.5;
        var zoomLo = opts.zoom ? opts.zoom[0] : 0.5, zoomHi = opts.zoom ? opts.zoom[1] : 8;

        function texture(uri, base) {
            var key = new URL(uri, new URL(base, location.href)).href;
            if (R.textures[key]) return R.textures[key];
            var t = { tex: gl.createTexture(), ready: false };
            R.textures[key] = t;
            var img = new Image();
            img.onload = function () {
                if (!R.alive) return;
                gl.bindTexture(gl.TEXTURE_2D, t.tex);
                gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
                var pot = (img.width & (img.width - 1)) === 0 && (img.height & (img.height - 1)) === 0;
                if (gl2 || pot) {
                    gl.generateMipmap(gl.TEXTURE_2D);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
                } else {
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                }
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                t.ready = true; R.dirty = true;
            };
            img.src = key;
            return t;
        }

        R.clear = function () {
            R.buffers.forEach(function (b) { gl.deleteBuffer(b); });
            R.buffers = []; R.objects = [];
        };

        // Upload every mesh of a parsed file as one object each.
        R.upload = function (model, url) {
            R.clear();
            model.meshes.forEach(function (mesh) {
                var lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], draws = [];
                mesh.prims.forEach(function (p) {
                    for (var k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p.min[k]); hi[k] = Math.max(hi[k], p.max[k]); }
                    var idx = p.idx;
                    if (idx instanceof Uint32Array && !uintIdx) return;   // too big for this old device
                    function buf(target, data) {
                        var b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW);
                        R.buffers.push(b); return b;
                    }
                    var mat = p.mat || {}, pbr = mat.pbrMetallicRoughness || {};
                    var texInfo = pbr.baseColorTexture && model.json.textures ? model.json.textures[pbr.baseColorTexture.index] : null;
                    draws.push({
                        pos: buf(gl.ARRAY_BUFFER, p.pos),
                        nrm: buf(gl.ARRAY_BUFFER, p.nrm || faceNormals(p.pos, idx)),
                        uv: p.uv ? buf(gl.ARRAY_BUFFER, p.uv) : null,
                        idx: buf(gl.ELEMENT_ARRAY_BUFFER, idx),
                        count: idx.length,
                        type: idx instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
                        color: pbr.baseColorFactor || [1, 1, 1, 1],
                        tex: texInfo && p.uv ? texture(model.json.images[texInfo.source].uri, url) : null,
                        blend: mat.alphaMode === 'BLEND',
                    });
                });
                R.objects.push({ name: mesh.name, draws: draws, lo: lo, hi: hi,
                    model: IDENTITY.slice(), anim: null, tint: [0, 0, 0, 0], visible: true, pickable: true });
            });
        };

        // Frame the camera on the named objects (all when none are named).
        R.frameOn = function (names) {
            var lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
            R.objects.forEach(function (o) {
                if (names && names.indexOf(o.name) < 0) return;
                for (var k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], o.lo[k]); hi[k] = Math.max(hi[k], o.hi[k]); }
            });
            R.center = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
            R.radius = Math.max(Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2, 1e-4);
            var hm = opts.home || {};
            R.home = { yaw: hm.yaw != null ? hm.yaw : 0.6, pitch: hm.pitch != null ? hm.pitch : 0.35,
                dist: R.radius * (hm.distScale || 3.4), target: R.center.slice() };
            R.reset();
        };

        R.reset = function () {
            if (!R.home) return;
            R.cam = { yaw: R.home.yaw, pitch: R.home.pitch, dist: R.home.dist, target: R.home.target.slice() };
            R.dirty = true;
        };

        function eye() {
            var c = R.cam, cp = Math.cos(c.pitch);
            return [c.target[0] + c.dist * cp * Math.sin(c.yaw),
                c.target[1] + c.dist * Math.sin(c.pitch),
                c.target[2] + c.dist * cp * Math.cos(c.yaw)];
        }
        function matrices(w, hgt) {
            return {
                proj: perspective(0.62, w / hgt, R.cam.dist / 100, R.cam.dist + R.radius * 6),
                view: lookAt(eye(), R.cam.target, [0, 1, 0]),
            };
        }
        function bindGeometry(loc, d) {
            gl.bindBuffer(gl.ARRAY_BUFFER, d.pos); gl.enableVertexAttribArray(loc.aPos); gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);
            if (loc.aNrm >= 0) { gl.bindBuffer(gl.ARRAY_BUFFER, d.nrm); gl.enableVertexAttribArray(loc.aNrm); gl.vertexAttribPointer(loc.aNrm, 3, gl.FLOAT, false, 0, 0); }
            if (d.uv && loc.aUv >= 0) { gl.bindBuffer(gl.ARRAY_BUFFER, d.uv); gl.enableVertexAttribArray(loc.aUv); gl.vertexAttribPointer(loc.aUv, 2, gl.FLOAT, false, 0, 0); }
            else if (loc.aUv >= 0) { gl.disableVertexAttribArray(loc.aUv); gl.vertexAttrib2f(loc.aUv, 0, 0); }
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, d.idx);
        }

        function step(now) {   // advance pose animations
            var moving = false;
            R.objects.forEach(function (o) {
                if (!o.anim) return;
                var t = Math.min(1, (now - o.anim.t0) / o.anim.ms), e = t * t * (3 - 2 * t);
                for (var i = 0; i < 16; i++) o.model[i] = o.anim.from[i] + (o.anim.to[i] - o.anim.from[i]) * e;
                if (t >= 1) o.anim = null; else moving = true;
            });
            return moving;
        }

        function frame(now) {
            if (!R.alive) return;
            requestAnimationFrame(frame);
            if (step(now)) R.dirty = true;
            var dpr = Math.min(window.devicePixelRatio || 1, 2);
            var w = Math.max(1, Math.round(canvas.clientWidth * dpr)), hgt = Math.max(1, Math.round(canvas.clientHeight * dpr));
            if (canvas.width !== w || canvas.height !== hgt) { canvas.width = w; canvas.height = hgt; R.dirty = true; }
            if (!R.dirty) return;
            R.dirty = false;
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, w, hgt);
            gl.clearColor(bg[0], bg[1], bg[2], 1);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            if (!R.objects.length) return;
            var mx = matrices(w, hgt);
            gl.enable(gl.DEPTH_TEST);
            gl.disable(gl.CULL_FACE);
            gl.useProgram(main.prog);
            gl.uniformMatrix4fv(main.uProj, false, mx.proj);
            gl.uniformMatrix4fv(main.uView, false, mx.view);
            gl.uniform1i(main.uTex, 0);
            [false, true].forEach(function (blendPass) {   // opaque first, then see-through
                R.objects.forEach(function (o) {
                    if (!o.visible) return;
                    gl.uniformMatrix4fv(main.uModel, false, o.model);
                    gl.uniform4fv(main.uTint, o.tint);
                    o.draws.forEach(function (d) {
                        if (d.blend !== blendPass) return;
                        if (d.blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
                        else { gl.disable(gl.BLEND); gl.depthMask(true); }
                        bindGeometry(main, d);
                        var useTex = d.tex && d.tex.ready;
                        if (useTex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, d.tex.tex); }
                        gl.uniform1f(main.uHasTex, useTex ? 1 : 0);
                        gl.uniform4fv(main.uColor, d.color);
                        gl.drawElements(gl.TRIANGLES, d.count, d.type, 0);
                    });
                });
            });
            gl.depthMask(true);
            gl.disable(gl.BLEND);
            if (R.onFrame) R.onFrame(mx, w / dpr, hgt / dpr);
        }
        requestAnimationFrame(frame);

        // Which object is under a point of the canvas (CSS pixels), or null.
        var fbo = null;
        R.pick = function (cx, cy) {
            if (!idp || !R.objects.length) return null;
            var dpr = Math.min(window.devicePixelRatio || 1, 2);
            var w = canvas.width, hgt = canvas.height;
            if (!fbo || fbo.w !== w || fbo.h !== hgt) {
                if (fbo) { gl.deleteFramebuffer(fbo.fb); gl.deleteTexture(fbo.tex); gl.deleteRenderbuffer(fbo.depth); }
                fbo = { w: w, h: hgt, fb: gl.createFramebuffer(), tex: gl.createTexture(), depth: gl.createRenderbuffer() };
                gl.bindTexture(gl.TEXTURE_2D, fbo.tex);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, hgt, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
                gl.bindRenderbuffer(gl.RENDERBUFFER, fbo.depth);
                gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, hgt);
                gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.fb);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fbo.tex, 0);
                gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, fbo.depth);
            }
            var px = Math.round(cx * dpr), py = hgt - 1 - Math.round(cy * dpr);
            if (px < 0 || py < 0 || px >= w || py >= hgt) return null;
            gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.fb);
            gl.viewport(0, 0, w, hgt);
            gl.enable(gl.SCISSOR_TEST);
            gl.scissor(px, py, 1, 1);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            var mx = matrices(w, hgt);
            gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
            gl.useProgram(idp.prog);
            gl.uniformMatrix4fv(idp.uProj, false, mx.proj);
            gl.uniformMatrix4fv(idp.uView, false, mx.view);
            R.objects.forEach(function (o, i) {
                if (!o.visible) return;
                var id = o.pickable ? i + 1 : 0;   // unpickable objects still hide what is behind them
                gl.uniformMatrix4fv(idp.uModel, false, o.model);
                gl.uniform4fv(idp.uColor, [(id & 255) / 255, ((id >> 8) & 255) / 255, 0, 1]);
                o.draws.forEach(function (d) { bindGeometry(idp, d); gl.drawElements(gl.TRIANGLES, d.count, d.type, 0); });
            });
            var out = new Uint8Array(4);
            gl.readPixels(px, py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
            gl.disable(gl.SCISSOR_TEST);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            R.dirty = true;
            var hit = out[3] ? out[0] + (out[1] << 8) : 0;
            return hit ? R.objects[hit - 1].name : null;
        };

        // ------------------------------------------------------------ input
        var pointers = {}, gesture = null, press = null;
        function pan(dx, dy) {
            var e = eye(), f = norm(sub(R.cam.target, e)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
            var s = R.cam.dist * 0.0018 * 1.4;
            for (var k = 0; k < 3; k++) R.cam.target[k] += (-r[k] * dx + u[k] * dy) * s;
        }
        R.zoomBy = function (f) {
            R.cam.dist = Math.min(Math.max(R.cam.dist / f, R.radius * zoomLo), R.radius * zoomHi);
            R.dirty = true;
        };
        function local(e) { var r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
        canvas.addEventListener('pointerdown', function (e) {
            e.preventDefault();
            try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* no active pointer */ }
            pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
            var ids = Object.keys(pointers);
            if (ids.length === 1) {
                gesture = { mode: e.button === 2 || e.shiftKey ? 'pan' : 'turn' };
                press = { x: e.clientX, y: e.clientY, button: e.button };
            } else if (ids.length === 2) {
                var a = pointers[ids[0]], b = pointers[ids[1]];
                gesture = { mode: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
                press = null;
            }
            container.classList.add('drag');
        });
        canvas.addEventListener('pointermove', function (e) {
            var p = pointers[e.pointerId];
            if (!p || !gesture) {
                if (R.onHoverMove && !Object.keys(pointers).length) R.onHoverMove(local(e));
                return;
            }
            var dx = e.clientX - p.x, dy = e.clientY - p.y;
            pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
            if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5) press = null;   // a drag, not a click
            if (gesture.mode === 'turn') {
                R.cam.yaw -= dx * 0.009;
                R.cam.pitch = Math.min(Math.max(R.cam.pitch + dy * 0.009, pitchLo), pitchHi);
            } else if (gesture.mode === 'pan') {
                pan(dx, dy);
            } else if (gesture.mode === 'pinch') {
                var ids = Object.keys(pointers);
                if (ids.length < 2) return;
                var a = pointers[ids[0]], b = pointers[ids[1]];
                var d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
                R.zoomBy(d / gesture.d);
                pan(mx - gesture.mx, my - gesture.my);
                gesture.d = d; gesture.mx = mx; gesture.my = my;
            }
            R.dirty = true;
            if (R.onInteract) R.onInteract();
        });
        function up(e) {
            delete pointers[e.pointerId];
            var n = Object.keys(pointers).length;
            if (n === 1) gesture = { mode: 'turn' };
            if (!n) {
                gesture = null; container.classList.remove('drag');
                if (press && e.type === 'pointerup' && press.button === 0 && R.onClick) R.onClick(local(e));
                press = null;
            }
        }
        canvas.addEventListener('pointerup', up);
        canvas.addEventListener('pointercancel', up);
        canvas.addEventListener('pointerleave', function () { if (R.onHoverMove) R.onHoverMove(null); });
        canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        canvas.addEventListener('wheel', function (e) { e.preventDefault(); R.zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15); if (R.onInteract) R.onInteract(); }, { passive: false });
        canvas.addEventListener('dblclick', function () { R.reset(); });

        R.dispose = function () {
            R.alive = false;
            R.clear();
            Object.keys(R.textures).forEach(function (k) { gl.deleteTexture(R.textures[k].tex); });
            if (fbo) { gl.deleteFramebuffer(fbo.fb); gl.deleteTexture(fbo.tex); gl.deleteRenderbuffer(fbo.depth); }
            var lose = gl.getExtension('WEBGL_lose_context');
            if (lose) lose.loseContext();
            canvas.remove();
        };
        return R;
    }

    // ------------------------------------------------------------ one part
    function create(container, opts) {
        var R = core(container, opts || {});
        if (!R) return null;
        var loadToken = 0;
        return {
            canvas: R.canvas,
            load: function (url) {
                var token = ++loadToken;
                return fetchGlb(url).then(function (buf) {
                    if (!R.alive || token !== loadToken) return;
                    R.upload(parseGlb(buf), url);
                    R.frameOn(null);
                });
            },
            zoomBy: function (f) { R.zoomBy(f); },
            reset: function () { R.reset(); },
            onInteract: function (fn) { R.onInteract = fn; },
            dispose: function () { R.dispose(); },
        };
    }

    // ------------------------------------------------------------ a scene of named objects
    function createScene(container, opts) {
        opts = opts || {};
        var R = core(container, { picking: true, pitch: opts.pitch || [0.2, 1.5], zoom: opts.zoom || [0.45, 2.6],
            home: opts.home || { yaw: 0, pitch: 0.95, distScale: 2.1 } });
        if (!R) return null;
        var byName = {}, hoverName = null, onPick = null, onHover = null, lastHover = 0, pending = null;
        function obj(name) { return byName[name]; }
        R.onClick = function (pt) { var n = R.pick(pt[0], pt[1]); if (onPick) onPick(n); };
        R.onHoverMove = function (pt) {   // throttled: an id pass per move would be wasteful
            pending = pt;
            var now = performance.now();
            if (now - lastHover < 60) return;
            lastHover = now;
            setTimeout(function () {
                var n = pending ? R.pick(pending[0], pending[1]) : null;
                if (n !== hoverName) { hoverName = n; if (onHover) onHover(n); }
            }, 0);
        };
        return {
            canvas: R.canvas,
            load: function (url) {
                return fetchGlb(url).then(function (buf) {
                    if (!R.alive) return [];
                    R.upload(parseGlb(buf), url);
                    byName = {};
                    R.objects.forEach(function (o) { byName[o.name] = o; });
                    R.frameOn(opts.focus || null);
                    return R.objects.map(function (o) { return o.name; });
                });
            },
            // Move an object: matrix is column-major, applied to its vertices; ms > 0 animates.
            setPose: function (name, matrix, ms) {
                var o = obj(name);
                if (!o) return;
                if (ms) o.anim = { from: o.model.slice(), to: matrix.slice(), t0: performance.now(), ms: ms };
                else { o.anim = null; o.model = matrix.slice(); }
                R.dirty = true;
            },
            setTint: function (name, tint) { var o = obj(name); if (o) { o.tint = tint || [0, 0, 0, 0]; R.dirty = true; } },
            setPickable: function (name, on) { var o = obj(name); if (o) o.pickable = !!on; },
            bounds: function (name) { var o = obj(name); return o ? { lo: o.lo.slice(), hi: o.hi.slice() } : null; },
            onPick: function (fn) { onPick = fn; },
            onHover: function (fn) { onHover = fn; },
            onInteract: function (fn) { R.onInteract = fn; },
            zoomBy: function (f) { R.zoomBy(f); },
            reset: function () { R.reset(); },
            dispose: function () { R.dispose(); },
        };
    }

    window.BenchViewer3D = { create: create, createScene: createScene, supported: function () {
        try { var c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
    } };
})();
