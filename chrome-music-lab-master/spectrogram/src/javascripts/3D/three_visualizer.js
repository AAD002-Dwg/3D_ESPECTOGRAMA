'use strict';

/**
 * ThreeVisualizer — Persistent 3D Spectrogram with Premium Visuals (Bloom, Stars)
 */
var ThreeVisualizer = function(canvas) {
    if (!window.THREE) {
        console.error('Three.js not loaded!');
        return;
    }
    this.THREE = window.THREE;
    this.canvas = canvas;
    this.init();
};

ThreeVisualizer.prototype.init = function() {
    var THREE = this.THREE;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020205);
    this.scene.fog = new THREE.FogExp2(0x020205, 0.005);

    // Perspective camera
    this.perspCamera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 5000);
    this.perspCamera.position.set(0, 15, 35);
    this.perspCamera.lookAt(0, 0, 0);

    // Orthographic camera
    var aspect = window.innerWidth / window.innerHeight;
    var frustumSize = 35;
    this.orthoFrustum = frustumSize;
    this.orthoCamera = new THREE.OrthographicCamera(
        -frustumSize * aspect / 2, frustumSize * aspect / 2,
        frustumSize / 2, -frustumSize / 2,
        0.01, 5000
    );

    this.camera = this.perspCamera;
    this.viewMode = 'free';
    this.autoFollow = false;

    // Follow camera offsets (adjustable by user)
    this.followDistance = 35;
    this.followAngleX = -0.35;
    this.followAngleY = 0.6;
    this.followHeight = 20;

    this.renderer = new THREE.WebGLRenderer({ 
        canvas: this.canvas, 
        antialias: true,
        preserveDrawingBuffer: true 
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    // --- Performance Geometry ---
    this.widthRows = 128;
    this.maxSlices = 3000;
    this.currentSlice = 0;
    this.sliceSpacing = 0.45;
    this.widthScale = 0.18;
    this.heightScale = 7;
    this.frameSkip = 0;
    this.frameSkipMax = 2;
    
    // Store raw values to quickly recalculate colors/heights on settings change
    this.amplitudes = new Uint8Array(this.maxSlices * this.widthRows);
    
    this.maxIndices = (this.maxSlices - 1) * (this.widthRows - 1) * 6;
    this.indexArray = new Uint32Array(this.maxIndices);
    this.indexCount = 0;
    
    this.geometry = new THREE.BufferGeometry();
    this.positions = new Float32Array(this.maxSlices * this.widthRows * 3);
    this.colors = new Float32Array(this.maxSlices * this.widthRows * 3);
    
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colorAttr = new THREE.BufferAttribute(this.colors, 3);
    this.colorAttr.setUsage(THREE.DynamicDrawUsage);
    
    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('color', this.colorAttr);
    
    this.material = new THREE.MeshBasicMaterial({ 
        vertexColors: true, 
        side: THREE.DoubleSide
    });
    
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    
    // --- Starfield (Space Background) ---
    var starsGeometry = new THREE.BufferGeometry();
    var starCount = 4000;
    var starPositions = new Float32Array(starCount * 3);
    for (var i = 0; i < starCount * 3; i += 3) {
        starPositions[i] = (Math.random() - 0.5) * 1500;
        starPositions[i + 1] = (Math.random() - 0.5) * 1500;
        starPositions[i + 2] = (Math.random() - 0.5) * 1500;
    }
    starsGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    var starsMaterial = new THREE.PointsMaterial({ color: 0xffffff, size: 0.8, transparent: true, opacity: 0.5 });
    this.stars = new THREE.Points(starsGeometry, starsMaterial);
    this.scene.add(this.stars);

    // Subtle grid
    var gridHelper = new THREE.GridHelper(500, 50, 0x111122, 0x111122);
    gridHelper.position.y = -0.5;
    this.scene.add(gridHelper);

    // Controls
    this.keys = {};
    window.addEventListener('keydown', function(e) { this.keys[e.code] = true; }.bind(this));
    window.addEventListener('keyup', function(e) { this.keys[e.code] = false; }.bind(this));
    
    this.rotation = { x: -0.35, y: 0 };
    this.isMouseDown = false;
    this.orthoZoom = 1;
    
    this.canvas.addEventListener('mousemove', this.onMouseMove.bind(this));
    this.canvas.addEventListener('mousedown', function(e) { if (e.button === 0) this.isMouseDown = true; }.bind(this));
    this.canvas.addEventListener('mouseup', function() { this.isMouseDown = false; }.bind(this));
    this.canvas.addEventListener('wheel', this.onWheel.bind(this), { passive: false });
    
    window.addEventListener('resize', this.onResize.bind(this));

    // Pre-compute LUTs for various themes
    this.settings = {
        sensitivity: 1.0,
        freqMin: 0.0,
        freqMax: 1.0,
        theme: 'neon'
    };

    var themes = {
        neon: function(v) { return { h: 0.55 + v * 0.35, s: 1.0, l: 0.15 + v * 0.55 }; },
        cyberpunk: function(v) { return { h: 0.85 + v * 0.30, s: 1.0, l: 0.15 + v * 0.65 }; },
        magma: function(v) { return { h: v * 0.15, s: 1.0, l: v * 0.6 + (v > 0.8 ? (v-0.8)*2 : 0) }; },
        ice: function(v) { return { h: 0.6 - v * 0.1, s: 1.0 - v * 0.3, l: 0.2 + v * 0.8 }; },
        mono: function(v) { return { h: 0, s: 0, l: v }; }
    };

    this._colorLUTs = {};
    for (var t in themes) {
        this._colorLUTs[t] = new Float32Array(256 * 3);
        var fn = themes[t];
        for (var i = 0; i < 256; i++) {
            var val = i / 255;
            var hsl = fn(val);
            var c = new THREE.Color();
            c.setHSL(hsl.h, hsl.s, hsl.l);
            this._colorLUTs[t][i*3] = c.r;
            this._colorLUTs[t][i*3+1] = c.g;
            this._colorLUTs[t][i*3+2] = c.b;
        }
    }
    this._activeLUT = this._colorLUTs[this.settings.theme];
    
    this.isRendering = true;
    this._lastSliceZ = 0;
};

ThreeVisualizer.prototype.updateSettings = function(newSettings) {
    var oldSens = this.settings.sensitivity;
    var oldTheme = this.settings.theme;
    var oldSym = this.settings.symmetry;
    
    for (var key in newSettings) {
        this.settings[key] = newSettings[key];
    }
    this._activeLUT = this._colorLUTs[this.settings.theme];

    // Retroactively apply sensitivity, theme, and symmetry to existing mesh
    if (oldSens !== this.settings.sensitivity || oldTheme !== this.settings.theme || oldSym !== this.settings.symmetry) {
        var vertexCount = this.currentSlice * this.widthRows;
        var sym = this.settings.symmetry || 'linear';
        for (var j = 0; j < vertexCount; j++) {
            var sliceIndex = Math.floor(j / this.widthRows);
            var i = j % this.widthRows;
            
            var rawVal = this.amplitudes[j];
            var scaledVal = Math.min(255, rawVal * this.settings.sensitivity);
            
            var bx = (i - this.widthRows / 2) * this.widthScale;
            var by = (scaledVal / 255) * this.heightScale;
            var bz = -sliceIndex * this.sliceSpacing;
            
            var tx = bx, ty = by, tz = bz;
            if (sym === 'cylinder') {
                var angle = (i / this.widthRows) * Math.PI * 2;
                var radius = 8 + (by * 1.2);
                tx = radius * Math.cos(angle);
                ty = radius * Math.sin(angle);
            } else if (sym === 'spiral') {
                var angle = sliceIndex * 0.05;
                var radius = (i * this.widthScale) + by;
                tx = radius * Math.cos(angle);
                tz = radius * Math.sin(angle);
            } else if (sym === 'mirrored') {
                var dist = Math.abs(i - this.widthRows/2) / (this.widthRows/2);
                tx = (i > this.widthRows/2 ? 1 : -1) * (1.0 - dist) * (this.widthRows/2) * this.widthScale;
            }
            
            this.positions[j*3] = tx;
            this.positions[j*3 + 1] = ty;
            this.positions[j*3 + 2] = tz;
            
            var lutIdx = Math.floor(scaledVal) * 3;
            this.colors[j*3] = this._activeLUT[lutIdx];
            this.colors[j*3 + 1] = this._activeLUT[lutIdx + 1];
            this.colors[j*3 + 2] = this._activeLUT[lutIdx + 2];
        }
        this.posAttr.needsUpdate = true;
        this.colorAttr.needsUpdate = true;
        this.geometry.computeBoundingBox();
        this.geometry.computeBoundingSphere();
    }
};

ThreeVisualizer.prototype.onResize = function() {
    var w = window.innerWidth;
    var h = window.innerHeight;
    var aspect = w / h;
    this.perspCamera.aspect = aspect;
    this.perspCamera.updateProjectionMatrix();
    var f = this.orthoFrustum * this.orthoZoom;
    this.orthoCamera.left = -f * aspect / 2;
    this.orthoCamera.right = f * aspect / 2;
    this.orthoCamera.top = f / 2;
    this.orthoCamera.bottom = -f / 2;
    this.orthoCamera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
};

ThreeVisualizer.prototype.onWheel = function(e) {
    if (this.viewMode === 'free') {
        var dir = new this.THREE.Vector3(0, 0, -1);
        dir.applyQuaternion(this.perspCamera.quaternion);
        this.perspCamera.position.addScaledVector(dir, -e.deltaY * 0.05);
    } else if (this.viewMode === 'follow') {
        this.followDistance += e.deltaY * 0.03;
        this.followDistance = Math.max(5, Math.min(120, this.followDistance));
    } else {
        this.orthoZoom += e.deltaY * 0.001;
        this.orthoZoom = Math.max(0.1, Math.min(10, this.orthoZoom));
        this.onResize();
    }
};

ThreeVisualizer.prototype.onMouseMove = function(e) {
    if (this.isMouseDown && this.viewMode === 'free') {
        this.rotation.y -= (e.movementX || 0) * 0.004;
        this.rotation.x -= (e.movementY || 0) * 0.004;
        this.rotation.x = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, this.rotation.x));
    } else if (this.isMouseDown && this.viewMode === 'follow') {
        this.followAngleY -= (e.movementX || 0) * 0.005;
        this.followAngleX -= (e.movementY || 0) * 0.005;
        this.followAngleX = Math.max(-1.2, Math.min(1.2, this.followAngleX));
    } else if (this.isMouseDown) {
        var panSpeed = 0.05 * this.orthoZoom;
        this.orthoCamera.position.x -= (e.movementX || 0) * panSpeed;
        this.orthoCamera.position.y += (e.movementY || 0) * panSpeed;
    }
};

ThreeVisualizer.prototype.setView = function(mode) {
    this.viewMode = mode;
    var z = this._lastSliceZ;
    switch (mode) {
        case 'free': this.camera = this.perspCamera; this.autoFollow = false; break;
        case 'follow': this.camera = this.perspCamera; this.autoFollow = true; break;
        case 'top': this.camera = this.orthoCamera; this.orthoCamera.position.set(0, 100, z - 20); this.orthoCamera.rotation.set(-Math.PI / 2, 0, 0); this.autoFollow = true; break;
        case 'front': this.camera = this.orthoCamera; this.orthoCamera.position.set(0, 5, z + 50); this.orthoCamera.rotation.set(0, 0, 0); this.autoFollow = true; break;
        case 'left': this.camera = this.orthoCamera; this.orthoCamera.position.set(-80, 15, z - 5); this.orthoCamera.lookAt(0, 5, z - 5); this.autoFollow = true; break;
        case 'right': this.camera = this.orthoCamera; this.orthoCamera.position.set(80, 15, z - 5); this.orthoCamera.lookAt(0, 5, z - 5); this.autoFollow = true; break;
        case 'axo': this.camera = this.orthoCamera; this.orthoCamera.position.set(50, 50, z + 50); this.orthoCamera.lookAt(0, 0, z); this.autoFollow = true; break;
    }
    this.onResize();
};

ThreeVisualizer.prototype.updateCamera = function() {
    if (this.viewMode === 'free') {
        var speed = 0.5;
        var move = new this.THREE.Vector3(0, 0, 0);
        if (this.keys['KeyW']) move.z -= speed;
        if (this.keys['KeyS']) move.z += speed;
        if (this.keys['KeyA']) move.x -= speed;
        if (this.keys['KeyD']) move.x += speed;
        if (this.keys['Space']) move.y += speed;
        if (this.keys['ShiftLeft']) move.y -= speed;
        move.applyQuaternion(this.perspCamera.quaternion);
        this.perspCamera.position.add(move);
        this.perspCamera.rotation.set(this.rotation.x, this.rotation.y, 0, 'YXZ');
    } else if (this.autoFollow) {
        var z = this._lastSliceZ;
        if (this.viewMode === 'top') this.orthoCamera.position.z = z - 20;
        if (this.viewMode === 'left') { this.orthoCamera.position.set(-80, 15, z - 5); this.orthoCamera.lookAt(0, 5, z - 5); }
        if (this.viewMode === 'right') { this.orthoCamera.position.set(80, 15, z - 5); this.orthoCamera.lookAt(0, 5, z - 5); }
        if (this.viewMode === 'front') this.orthoCamera.position.z = z + 50;
        if (this.viewMode === 'axo') { this.orthoCamera.position.set(50, 50, z + 50); this.orthoCamera.lookAt(0, 0, z); }
        if (this.viewMode === 'follow') {
            var cx = this.followDistance * Math.sin(this.followAngleY) * Math.cos(this.followAngleX);
            var cy = this.followDistance * Math.sin(this.followAngleX) + this.followHeight;
            var cz = this.followDistance * Math.cos(this.followAngleY) * Math.cos(this.followAngleX);
            this.perspCamera.position.set(cx, cy, z + cz);
            this.perspCamera.lookAt(0, 2, z);
        }
    }
};

ThreeVisualizer.prototype.reset = function() {
    this.currentSlice = 0;
    this.indexCount = 0;
    this.positions.fill(0);
    this.colors.fill(0);
    this.amplitudes.fill(0);
    this.geometry.setIndex(null);
    this.geometry.setDrawRange(0, 0);
    this._lastSliceZ = 0;
};

ThreeVisualizer.prototype.addSlice = function(freqData, skipBS) {
    if (this.currentSlice >= this.maxSlices - 1) return;
    var z = -this.currentSlice * this.sliceSpacing;
    this._lastSliceZ = z;
    var sliceOffset = this.currentSlice * this.widthRows;
    
    // Frequency cropping
    var minIdx = Math.floor(this.settings.freqMin * (freqData.length - 1));
    var maxIdx = Math.floor(this.settings.freqMax * (freqData.length - 1));
    if (maxIdx <= minIdx) maxIdx = minIdx + 1; // safety
    
    var dataRange = maxIdx - minIdx;
    var step = Math.max(1, dataRange / this.widthRows);

    var sym = this.settings.symmetry || 'linear';

    for (var i = 0; i < this.widthRows; i++) {
        var bx = (i - this.widthRows / 2) * this.widthScale;
        var dataIdx = Math.min(freqData.length - 1, Math.floor(minIdx + i * step));
        var rawOrig = freqData[dataIdx];
        
        // Save original amplitude for retroactive updates
        var absIdx = sliceOffset + i;
        this.amplitudes[absIdx] = rawOrig;       
        var scaledVal = Math.min(255, rawOrig * this.settings.sensitivity);
        var by = (scaledVal / 255) * this.heightScale;
        var bz = z;
        
        var tx = bx, ty = by, tz = bz;
        if (sym === 'cylinder') {
            var angle = (i / this.widthRows) * Math.PI * 2;
            var radius = 8 + (by * 1.2);
            tx = radius * Math.cos(angle);
            ty = radius * Math.sin(angle);
        } else if (sym === 'spiral') {
            var angle = this.currentSlice * 0.05;
            var radius = (i * this.widthScale) + by;
            tx = radius * Math.cos(angle);
            tz = radius * Math.sin(angle);
        } else if (sym === 'mirrored') {
            var dist = Math.abs(i - this.widthRows/2) / (this.widthRows/2);
            tx = (i > this.widthRows/2 ? 1 : -1) * (1.0 - dist) * (this.widthRows/2) * this.widthScale;
        }
        
        var idx = absIdx * 3;
        this.positions[idx] = tx; this.positions[idx + 1] = ty; this.positions[idx + 2] = tz;
        var lutIdx = Math.floor(scaledVal) * 3;
        this.colors[idx] = this._activeLUT[lutIdx]; 
        this.colors[idx + 1] = this._activeLUT[lutIdx + 1]; 
        this.colors[idx + 2] = this._activeLUT[lutIdx + 2];
        
        if (this.currentSlice > 0 && i < this.widthRows - 1) {
            var a = (this.currentSlice - 1) * this.widthRows + i, b = a + 1, c = absIdx, d = c + 1;
            this.indexArray[this.indexCount++] = a; this.indexArray[this.indexCount++] = b; this.indexArray[this.indexCount++] = d;
            this.indexArray[this.indexCount++] = a; this.indexArray[this.indexCount++] = d; this.indexArray[this.indexCount++] = c;
        }
    }
    
    // During batch, we only want to update attributes occasionally or at the end
    this.posAttr.needsUpdate = true; 
    this.geometry.attributes.color.needsUpdate = true;
    
    if (!skipBS) {
        this.geometry.setIndex(new this.THREE.BufferAttribute(this.indexArray.slice(0, this.indexCount), 1));
        this.geometry.setDrawRange(0, this.indexCount);
        this.geometry.computeBoundingSphere();
    }
    this.currentSlice++;
};

ThreeVisualizer.prototype.finalizeBatch = function() {
    this.geometry.setIndex(new this.THREE.BufferAttribute(this.indexArray.slice(0, this.indexCount), 1));
    this.geometry.setDrawRange(0, this.indexCount);
    this.geometry.computeBoundingSphere();
};

ThreeVisualizer.prototype.doFrequencyAnalysis = function() {
    if (this.analyser) {
        this.frameSkip++;
        if (this.frameSkip >= this.frameSkipMax) {
            this.frameSkip = 0;
            if (!this._freqByteData || this._freqByteData.length !== this.analyser.frequencyBinCount) this._freqByteData = new Uint8Array(this.analyser.frequencyBinCount);
            this.analyser.getByteFrequencyData(this._freqByteData);
            this.addSlice(this._freqByteData);
        }
    }
    this.updateCamera();
    this.render();
};

ThreeVisualizer.prototype.setAnalyserNode = function(analyser) { this.analyser = analyser; };

ThreeVisualizer.prototype.render = function() {
    if (!this.isRendering) return;
    this.renderer.render(this.scene, this.camera);
};

ThreeVisualizer.prototype.exportToOBJ = function() {
    var positions = this.positions, vertexCount = this.currentSlice * this.widthRows, lines = ["# Spectrogram 3D Model", "# Vertices: " + vertexCount];
    for (var i = 0; i < vertexCount; i++) { var idx = i * 3; lines.push('v ' + positions[idx].toFixed(4) + ' ' + positions[idx+1].toFixed(4) + ' ' + positions[idx+2].toFixed(4)); }
    for (var i = 0; i < this.indexCount; i += 3) { lines.push('f ' + (this.indexArray[i]+1) + ' ' + (this.indexArray[i+1]+1) + ' ' + (this.indexArray[i+2]+1)); }
    this.downloadFile(lines.join('\n'), 'spectrogram_3d.obj', 'text/plain');
};

ThreeVisualizer.prototype.exportToPNG = function() {
    this.render();
    var dataURL = this.canvas.toDataURL('image/png');
    var link = document.createElement('a');
    link.download = 'spectrogram_snapshot.png';
    link.href = dataURL;
    link.click();
};

ThreeVisualizer.prototype.downloadFile = function(content, filename, type) {
    var blob = new Blob([content], { type: type });
    var url = window.URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    window.URL.revokeObjectURL(url); document.body.removeChild(a);
};

module.exports = ThreeVisualizer;
