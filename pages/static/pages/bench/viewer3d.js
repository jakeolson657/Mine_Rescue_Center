/*
 * A small WebGL viewer for the benching trainer's part models (.glb).
 *
 * It reads the subset of glTF 2.0 that bench_pipeline/build_bg4_models.py writes: one mesh of
 * triangle primitives with POSITION / NORMAL / TEXCOORD_0, base-colour factor and texture, and
 * BLEND for see-through materials. Drag to turn the part, wheel or pinch to zoom, right-drag,
 * shift-drag or two fingers to slide it, double-click to reset.
 *
 *   var v = BenchViewer3D.create(containerElement);
 *   v.load(url).then(...);  v.zoomBy(1.25);  v.reset();  v.dispose();
 */
(function () {
    'use strict';

    var VS = [
        'attribute vec3 aPos; attribute vec3 aNrm; attribute vec2 aUv;',
        'uniform mat4 uProj; uniform mat4 uView;',
        'varying vec3 vN; varying vec3 vP; varying vec2 vUv;',
        'void main() {',
        '  vec4 p = uView * vec4(aPos, 1.0);',
        '  vP = p.xyz; vN = mat3(uView) * aNrm; vUv = aUv;',
        '  gl_Position = uProj * p;',
        '}'].join('\n');
    var FS = [
        'precision mediump float;',
        'uniform vec4 uColor; uniform sampler2D uTex; uniform float uHasTex;',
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
        '  gl_FragColor = vec4(c, base.a);',
        '}'].join('\n');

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
        var prims = [];
        json.meshes[0].primitives.forEach(function (p) {
            var pos = accessor(p.attributes.POSITION);
            prims.push({
                pos: pos.data, min: pos.min, max: pos.max,
                nrm: p.attributes.NORMAL != null ? accessor(p.attributes.NORMAL).data : null,
                uv: p.attributes.TEXCOORD_0 != null ? accessor(p.attributes.TEXCOORD_0).data : null,
                idx: accessor(p.indices).data,
                mat: json.materials ? json.materials[p.material] : null,
            });
        });
        return { json: json, prims: prims };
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

    function create(container, opts) {
        opts = opts || {};
        var canvas = document.createElement('canvas');
        canvas.className = 'bv3d-canvas';
        container.appendChild(canvas);
        var glOpts = { antialias: true, preserveDrawingBuffer: !!opts.preserve };   // preserve: lets a frame be copied out
        var gl = canvas.getContext('webgl2', glOpts) || canvas.getContext('webgl', glOpts);
        if (!gl) { canvas.remove(); return null; }
        var gl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
        var uintIdx = gl2 || !!gl.getExtension('OES_element_index_uint');

        function shader(type, src) {
            var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
            return s;
        }
        var prog = gl.createProgram();
        gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
        gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
        gl.linkProgram(prog);
        var loc = {};
        ['aPos', 'aNrm', 'aUv'].forEach(function (n) { loc[n] = gl.getAttribLocation(prog, n); });
        ['uProj', 'uView', 'uColor', 'uTex', 'uHasTex'].forEach(function (n) { loc[n] = gl.getUniformLocation(prog, n); });

        var bg = [0.96, 0.95, 0.92];
        var m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(getComputedStyle(container).backgroundColor || '');
        if (m) bg = [m[1] / 255, m[2] / 255, m[3] / 255];

        var draws = [], textures = {}, buffers = [];
        var center = [0, 0, 0], radius = 1;
        var cam = { yaw: 0.6, pitch: 0.35, dist: 3, target: [0, 0, 0] };
        var home = null, dirty = true, alive = true, loadToken = 0;

        function texture(uri, base) {
            var key = new URL(uri, new URL(base, location.href)).href;
            if (textures[key]) return textures[key];
            var t = { tex: gl.createTexture(), ready: false };
            textures[key] = t;
            var img = new Image();
            img.onload = function () {
                if (!alive) return;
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
                t.ready = true; dirty = true;
            };
            img.src = key;
            return t;
        }

        function clearModel() {
            buffers.forEach(function (b) { gl.deleteBuffer(b); });
            buffers = []; draws = [];
        }

        function upload(model, url) {
            clearModel();
            var lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
            model.prims.forEach(function (p) {
                for (var k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p.min[k]); hi[k] = Math.max(hi[k], p.max[k]); }
                var idx = p.idx;
                if (idx instanceof Uint32Array && !uintIdx) return;   // too big for this old device
                function buf(target, data) {
                    var b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW);
                    buffers.push(b); return b;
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
            center = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
            radius = Math.max(Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2, 1e-4);
            draws.sort(function (a, b) { return a.blend - b.blend; });
            home = { yaw: 0.6, pitch: 0.35, dist: radius * 3.4, target: center.slice() };   // whole part in view
            reset();
        }

        function reset() {
            if (!home) return;
            cam = { yaw: home.yaw, pitch: home.pitch, dist: home.dist, target: home.target.slice() };
            dirty = true;
        }

        function eye() {
            var cp = Math.cos(cam.pitch);
            return [cam.target[0] + cam.dist * cp * Math.sin(cam.yaw),
                cam.target[1] + cam.dist * Math.sin(cam.pitch),
                cam.target[2] + cam.dist * cp * Math.cos(cam.yaw)];
        }

        function frame() {
            if (!alive) return;
            requestAnimationFrame(frame);
            var dpr = Math.min(window.devicePixelRatio || 1, 2);
            var w = Math.max(1, Math.round(canvas.clientWidth * dpr)), hgt = Math.max(1, Math.round(canvas.clientHeight * dpr));
            if (canvas.width !== w || canvas.height !== hgt) { canvas.width = w; canvas.height = hgt; dirty = true; }
            if (!dirty) return;
            dirty = false;
            gl.viewport(0, 0, w, hgt);
            gl.clearColor(bg[0], bg[1], bg[2], 1);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            if (!draws.length) return;
            gl.enable(gl.DEPTH_TEST);
            gl.useProgram(prog);
            gl.uniformMatrix4fv(loc.uProj, false, perspective(0.62, w / hgt, cam.dist / 100, cam.dist + radius * 4));
            gl.uniformMatrix4fv(loc.uView, false, lookAt(eye(), cam.target, [0, 1, 0]));
            gl.uniform1i(loc.uTex, 0);
            draws.forEach(function (d) {
                if (d.blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE); }
                else { gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.CULL_FACE); }
                gl.bindBuffer(gl.ARRAY_BUFFER, d.pos); gl.enableVertexAttribArray(loc.aPos); gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);
                gl.bindBuffer(gl.ARRAY_BUFFER, d.nrm); gl.enableVertexAttribArray(loc.aNrm); gl.vertexAttribPointer(loc.aNrm, 3, gl.FLOAT, false, 0, 0);
                if (d.uv && loc.aUv >= 0) { gl.bindBuffer(gl.ARRAY_BUFFER, d.uv); gl.enableVertexAttribArray(loc.aUv); gl.vertexAttribPointer(loc.aUv, 2, gl.FLOAT, false, 0, 0); }
                else if (loc.aUv >= 0) { gl.disableVertexAttribArray(loc.aUv); gl.vertexAttrib2f(loc.aUv, 0, 0); }
                var useTex = d.tex && d.tex.ready;
                if (useTex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, d.tex.tex); }
                gl.uniform1f(loc.uHasTex, useTex ? 1 : 0);
                gl.uniform4fv(loc.uColor, d.color);
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, d.idx);
                gl.drawElements(gl.TRIANGLES, d.count, d.type, 0);
            });
            gl.depthMask(true);
        }
        requestAnimationFrame(frame);

        // ------------------------------------------------------------ input
        var pointers = {}, gesture = null;
        function pan(dx, dy) {
            var e = eye(), f = norm(sub(cam.target, e)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
            var s = cam.dist * 0.0018 * 1.4;
            for (var k = 0; k < 3; k++) cam.target[k] += (-r[k] * dx + u[k] * dy) * s;
        }
        function zoomBy(f) {
            cam.dist = Math.min(Math.max(cam.dist / f, radius * 0.5), radius * 8);
            dirty = true;
        }
        canvas.addEventListener('pointerdown', function (e) {
            e.preventDefault();
            try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* no active pointer */ }
            pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
            var ids = Object.keys(pointers);
            if (ids.length === 1) gesture = { mode: e.button === 2 || e.shiftKey ? 'pan' : 'turn' };
            else if (ids.length === 2) {
                var a = pointers[ids[0]], b = pointers[ids[1]];
                gesture = { mode: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
            }
            container.classList.add('drag');
        });
        canvas.addEventListener('pointermove', function (e) {
            var p = pointers[e.pointerId];
            if (!p || !gesture) return;
            var dx = e.clientX - p.x, dy = e.clientY - p.y;
            pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
            if (gesture.mode === 'turn') {
                cam.yaw -= dx * 0.009;
                cam.pitch = Math.min(Math.max(cam.pitch + dy * 0.009, -1.5), 1.5);
            } else if (gesture.mode === 'pan') {
                pan(dx, dy);
            } else if (gesture.mode === 'pinch') {
                var ids = Object.keys(pointers);
                if (ids.length < 2) return;
                var a = pointers[ids[0]], b = pointers[ids[1]];
                var d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
                zoomBy(d / gesture.d);
                pan(mx - gesture.mx, my - gesture.my);
                gesture.d = d; gesture.mx = mx; gesture.my = my;
            }
            dirty = true;
            if (onInteract) onInteract();
        });
        function up(e) {
            delete pointers[e.pointerId];
            var n = Object.keys(pointers).length;
            if (n === 1) gesture = { mode: 'turn' };
            if (!n) { gesture = null; container.classList.remove('drag'); }
        }
        canvas.addEventListener('pointerup', up);
        canvas.addEventListener('pointercancel', up);
        canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        canvas.addEventListener('wheel', function (e) { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15); if (onInteract) onInteract(); }, { passive: false });
        canvas.addEventListener('dblclick', reset);

        var onInteract = null;
        return {
            canvas: canvas,
            load: function (url) {
                var token = ++loadToken;
                return fetchGlb(url).then(function (buf) {
                    if (!alive || token !== loadToken) return;
                    upload(parseGlb(buf), url);
                });
            },
            zoomBy: zoomBy,
            reset: reset,
            onInteract: function (fn) { onInteract = fn; },
            dispose: function () {
                alive = false;
                clearModel();
                Object.keys(textures).forEach(function (k) { gl.deleteTexture(textures[k].tex); });
                var lose = gl.getExtension('WEBGL_lose_context');
                if (lose) lose.loseContext();
                canvas.remove();
            },
        };
    }

    window.BenchViewer3D = { create: create, supported: function () {
        try { var c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
    } };
})();
