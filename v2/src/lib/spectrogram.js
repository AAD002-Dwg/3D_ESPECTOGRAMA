/********************************************************
Copyright 2016 Google Inc. All Rights Reserved.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
*********************************************************/

'use strict';
import Util from './util.js';
import Player from './player.js';
import AnalyserView from './three-visualizer.js';
import WaveSurfer from 'wavesurfer.js';
import RegionsPlugin from 'wavesurfer.js/dist/plugins/regions.esm.js';
import TimelinePlugin from 'wavesurfer.js/dist/plugins/timeline.esm.js';

// Helper: fade in/out using CSS transitions
function fadeIn(el, duration) {
  if (!el) return;
  el.style.display = 'flex';
  el.style.opacity = '0';
  el.style.transition = 'opacity ' + (duration || 300) + 'ms';
  requestAnimationFrame(() => { el.style.opacity = '1'; });
}
function fadeOut(el, duration, cb) {
  if (!el) return;
  el.style.transition = 'opacity ' + (duration || 300) + 'ms';
  el.style.opacity = '0';
  setTimeout(() => { el.style.display = 'none'; if (cb) cb(); }, duration || 300);
}

var spec3D = {
  cxRot: 90,
  drawingMode: false,
  prevX: 0,
  handleTrack: function(e) {
    var pageX, pageY;
    if (e.touches && e.touches.length > 0) {
      pageX = e.touches[0].pageX;
      pageY = e.touches[0].pageY;
    } else {
      pageX = e.pageX;
      pageY = e.pageY;
    }

    switch(e.type){
      case 'mousedown':
      case 'touchstart':
        spec3D.prevX = pageX;
        spec3D.canvas.addEventListener('mousemove', spec3D.handleTrack);
        spec3D.canvas.addEventListener('touchmove', spec3D.handleTrack);

        if (spec3D.drawingMode == false) { e.preventDefault(); return false; }
        var freq = spec3D.yToFreq(pageY);

        if (spec3D.isPlaying()) spec3D.player.setBandpassFrequency(freq);
        else spec3D.player.playTone(freq);
        e.preventDefault();
        return false;
      case 'mousemove' :
      case 'touchmove' :
        var ddx = pageX - spec3D.prevX;
        spec3D.prevX = pageX;

        if(spec3D.drawingMode){
          var freq = spec3D.yToFreq(pageY);
          if (spec3D.isPlaying()) spec3D.player.setBandpassFrequency(freq);
          else spec3D.player.playTone(freq);
        } else if (spec3D.isPlaying()) {
          spec3D.cxRot += (ddx * .2);
          if (spec3D.cxRot < 0) spec3D.cxRot = 0;
          else if ( spec3D.cxRot > 90) spec3D.cxRot = 90;
        }
        e.preventDefault();
        return false;
      case 'mouseup' :
      case 'touchend':
        spec3D.canvas.removeEventListener('mousemove', spec3D.handleTrack);
        spec3D.canvas.removeEventListener('touchmove', spec3D.handleTrack);
        if (spec3D.drawingMode == false) { e.preventDefault(); return false; }

        if (spec3D.isPlaying()) spec3D.player.setBandpassFrequency(null);
        else spec3D.player.stopTone();
        e.preventDefault();
        return false;
    }
  },

  attached: function() {
    console.log('spectrogram-3d attached');
    Util.setLogScale(20, 20, 20000, 20000);
    spec3D.onResize_();
    spec3D.init_();

    window.addEventListener('resize', spec3D.onResize_.bind(spec3D));
  },

  stop: function() {
    spec3D.player.stop();
  },

  isPlaying: function() {
    return !!this.player.source;
  },

  stopRender: function() {
    spec3D.isRendering = false;
  },

  startRender: function() {
    if (spec3D.isRendering) {
      return;
    }
    spec3D.isRendering = true;
    spec3D.draw_();
  },

  loopChanged: function(loop) {
    spec3D.player.setLoop(loop);
  },

  play: function(src) {
    spec3D.src = src;
    spec3D.player.playSrc(src);
  },

  live: function() {
    spec3D.player.live();
  },

  userAudio: function(src) {
    spec3D.player.playUserAudio(src);
  },

  init_: function() {
    // Initialize everything.
    var player = new Player();
    var analyserNode = player.getAnalyserNode();

    var analyserView = new AnalyserView(this.canvas);
    analyserView.setAnalyserNode(analyserNode);

    spec3D.player = player;
    spec3D.analyserView = analyserView;

    var canvas = document.getElementById('spectrogram');
    canvas.addEventListener('mousedown', this.handleTrack);
    canvas.addEventListener('touchstart', this.handleTrack);
    canvas.addEventListener('mouseup', this.handleTrack);
    canvas.addEventListener('touchend', this.handleTrack);

    spec3D.setupSettings_();
    spec3D.setupWaveform_();

    // Export OBJ
    document.getElementById('downloadOBJ').addEventListener('click', function() {
      spec3D.analyserView.exportToOBJ();
    });

    // Screenshot
    document.getElementById('screenshotObj').addEventListener('click', function() {
      spec3D.analyserView.exportToPNG();
    });

    // Play/Pause
    document.getElementById('playbackCtrl').addEventListener('click', function() {
      var ctx = spec3D.player.context;
      var icon = this.querySelector('.material-icons');
      if (ctx.state === 'running') {
        ctx.suspend().then(function() {
          icon.textContent = 'play_arrow';
        });
      } else {
        ctx.resume().then(function() {
          icon.textContent = 'pause';
        });
      }
    });

    // Instant Process — renders the wavesurfer region selection
    document.getElementById('instantProcess').addEventListener('click', function() {
      if (spec3D.currentBuffer) {
        var startFrac = 0, endFrac = 1;
        if (spec3D._wsRegion) {
          var dur = spec3D.currentBuffer.duration;
          startFrac = spec3D._wsRegion.start / dur;
          endFrac = spec3D._wsRegion.end / dur;
        }
        spec3D.processFullAudio(spec3D.currentBuffer, startFrac, endFrac);
      }
    });

    // Audio upload
    document.getElementById('audioUpload').addEventListener('change', function(e) {
      var file = e.target.files[0];
      if (!file) return;

      spec3D.stop();
      document.querySelectorAll('.music-box__buttons__button').forEach(function(b) { b.classList.remove('selected'); });
      document.getElementById('loadingMessage').textContent = file.name;
      document.getElementById('loadingSound').style.display = 'flex';
      document.getElementById('instantProcess').style.display = 'none';

      var reader = new FileReader();
      reader.onload = function(fileEvent) {
        var ctx = spec3D.player.context;
        ctx.decodeAudioData(fileEvent.target.result, function(buffer) {
          spec3D.currentBuffer = buffer;
          document.getElementById('loadingSound').style.display = 'none';
          var ipBtn = document.getElementById('instantProcess');
          ipBtn.style.display = 'flex';

          // Show waveform timeline
          spec3D.showWaveform(buffer, file.name);
          
          // Auto-start real-time
          var source = ctx.createBufferSource();
          source.buffer = buffer;
          source.loop = true;
          source.connect(spec3D.player.mix);
          spec3D.player.source = source;
          source.start(0);
          spec3D.startRender();
        }, function(err) {
          console.error('Error decoding audio:', err);
          document.getElementById('loadingSound').style.display = 'none';
        });
      };
      reader.readAsArrayBuffer(file);
    });
  },

  setupSettings_: function() {
    var panel = document.getElementById('settingsPanel');
    var toggle = document.getElementById('settingsToggle');
    var close = document.getElementById('closeSettings');
    
    // Toggle Panel
    toggle.addEventListener('click', function() {
      if (panel.style.display === 'none' || panel.style.display === '') {
        panel.style.display = 'flex';
      } else {
        panel.style.display = 'none';
      }
    });
    close.addEventListener('click', function() {
      panel.style.display = 'none';
    });

    // Elements
    var themeSelect = document.getElementById('themeSelect');
    var symSelect = document.getElementById('symSelect');
    var sensSlider = document.getElementById('sensSlider');
    var sensValue = document.getElementById('sensValue');
    var minFreqSlider = document.getElementById('freqMinSlider');
    var maxFreqSlider = document.getElementById('freqMaxSlider');
    var minVal = document.getElementById('freqMinVal');
    var maxVal = document.getElementById('freqMaxVal');

    // Camera view buttons
    document.querySelectorAll('.toolbar__views .toolbar__btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        document.querySelectorAll('.toolbar__views .toolbar__btn').forEach(function(b) { b.classList.remove('toolbar__btn--active'); });
        this.classList.add('toolbar__btn--active');
        var view = this.dataset.view;
        if (spec3D.analyserView && spec3D.analyserView.setView) {
          spec3D.analyserView.setView(view);
        }
        if (spec3D.player && spec3D.player.context.state === 'suspended') {
          spec3D.player.context.resume();
        }
      });
    });

    // Instruments Toggle
    var toggleBar = document.querySelector('.music-box__buttons__toggle');
    if (toggleBar) {
      toggleBar.addEventListener('click', function(e) {
        e.stopPropagation();
        document.querySelector('.music-box__buttons').classList.toggle('is-hidden');
      });
    }

    // Load Settings
    var savedSettings = localStorage.getItem('spectrogram3D_settings');
    var currentSettings = { theme: 'neon', symmetry: 'linear', sensitivity: 1.0, freqMin: 0.0, freqMax: 1.0 };
    if (savedSettings) {
      try { currentSettings = JSON.parse(savedSettings); } catch(e){}
    }

    // Apply UI from loaded
    themeSelect.value = currentSettings.theme;
    symSelect.value = currentSettings.symmetry || 'linear';
    sensSlider.value = currentSettings.sensitivity;
    sensValue.textContent = parseFloat(currentSettings.sensitivity).toFixed(1) + 'x';
    minFreqSlider.value = currentSettings.freqMin * 100;
    minVal.textContent = Math.round(currentSettings.freqMin * 100);
    maxFreqSlider.value = currentSettings.freqMax * 100;
    maxVal.textContent = Math.round(currentSettings.freqMax * 100);

    // Update function
    var updateSettings = function(evt) {
      var minV = parseInt(minFreqSlider.value, 10) / 100;
      var maxV = parseInt(maxFreqSlider.value, 10) / 100;
      if (minV >= maxV) {
        if (evt && evt.target && evt.target.id === 'freqMinSlider') { maxV = minV + 0.01; maxFreqSlider.value = maxV * 100; }
        else { minV = maxV - 0.01; minFreqSlider.value = minV * 100; }
      }

      currentSettings.theme = themeSelect.value;
      currentSettings.symmetry = symSelect.value;
      currentSettings.sensitivity = parseFloat(sensSlider.value);
      currentSettings.freqMin = minV;
      currentSettings.freqMax = maxV;

      sensValue.textContent = currentSettings.sensitivity.toFixed(1) + 'x';
      minVal.textContent = Math.round(minV * 100);
      maxVal.textContent = Math.round(maxV * 100);

      localStorage.setItem('spectrogram3D_settings', JSON.stringify(currentSettings));
      if (spec3D.analyserView && spec3D.analyserView.updateSettings) {
        spec3D.analyserView.updateSettings(currentSettings);
      }
    };

    themeSelect.addEventListener('change', updateSettings);
    symSelect.addEventListener('change', updateSettings);
    sensSlider.addEventListener('input', updateSettings);
    minFreqSlider.addEventListener('input', updateSettings);
    maxFreqSlider.addEventListener('input', updateSettings);

    // Initial apply
    if (spec3D.analyserView && spec3D.analyserView.updateSettings) {
      spec3D.analyserView.updateSettings(currentSettings);
    }

    // Presets
    document.querySelectorAll('.preset-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var p = this.dataset.preset;
        if (p === 'default') { currentSettings.sensitivity = 1.0; currentSettings.freqMin = 0.0; currentSettings.freqMax = 1.0; }
        else if (p === 'bass') { currentSettings.freqMin = 0.0; currentSettings.freqMax = 0.25; currentSettings.sensitivity = 1.5; }
        else if (p === 'highs') { currentSettings.freqMin = 0.5; currentSettings.freqMax = 1.0; currentSettings.sensitivity = 2.0; }
        else if (p === 'extreme') { currentSettings.sensitivity = 4.0; currentSettings.freqMin = 0.0; currentSettings.freqMax = 1.0; }

        sensSlider.value = currentSettings.sensitivity;
        minFreqSlider.value = currentSettings.freqMin * 100;
        maxFreqSlider.value = currentSettings.freqMax * 100;
        updateSettings();
      });
    });
  },

  // ─── Waveform Timeline (wavesurfer.js) ──────────────────────

  setupWaveform_: function() {
    var self = spec3D;
    self._wavesurfer = null;
    self._wsRegions = null;
    self._wsRegion = null;

    // Render button
    var renderBtn = document.getElementById('waveRenderBtn');
    if (renderBtn) {
      renderBtn.addEventListener('click', function() {
        if (!self._wsRegion) return;
        spec3D.stop();
        if (spec3D.analyserView) spec3D.analyserView.reset();
        
        // This will route through our Web Audio analyser automatically!
        self._wsRegion.play();
        spec3D.startRender();
      });
    }

    // Play selection button
    var playBtn = document.getElementById('wavePlayBtn');
    if (playBtn) {
      playBtn.addEventListener('click', function() {
        if (!self._wavesurfer) return;
        if (self._wavesurfer.isPlaying()) {
          self._wavesurfer.pause();
          this.querySelector('.material-icons').textContent = 'play_arrow';
        } else {
          if (self._wsRegion) {
            self._wsRegion.play();
          } else {
            self._wavesurfer.play();
          }
          this.querySelector('.material-icons').textContent = 'pause';
        }
      });
    }

    // Zoom slider
    var zoomSlider = document.getElementById('waveZoomSlider');
    if (zoomSlider) {
      zoomSlider.addEventListener('input', function() {
        if (self._wavesurfer) {
          self._wavesurfer.zoom(Number(this.value));
        }
      });
    }

    // Close button
    var closeBtn = document.getElementById('waveCloseBtn');
    if (closeBtn) {
      closeBtn.addEventListener('click', function() {
        var panel = document.getElementById('waveformPanel');
        panel.classList.remove('is-visible');
        document.querySelector('.music-box__buttons').style.display = '';
        if (self._wavesurfer) {
          self._wavesurfer.pause();
        }
      });
    }
  },

  // Helper to format seconds as m:ss.t
  _formatTime: function(sec) {
    if (sec == null || isNaN(sec)) return '0:00.0';
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  },

  showWaveform: function(buffer, filename) {
    var self = spec3D;
    self._waveBuffer = buffer;

    var panel = document.getElementById('waveformPanel');
    var waveContainer = document.getElementById('waveformContainer');
    document.getElementById('waveTitle').textContent = filename || 'Audio';
    var dur = buffer.duration;
    var m = Math.floor(dur / 60);
    var s = Math.floor(dur % 60);
    document.getElementById('waveDuration').textContent = m + ':' + (s < 10 ? '0' : '') + s;

    // Hide instrument bar, show waveform
    document.querySelector('.music-box__buttons').style.display = 'none';
    panel.classList.add('is-visible');
    document.getElementById('instantProcess').style.display = 'flex';

    // Destroy previous instance
    if (self._wavesurfer) {
      self._wavesurfer.destroy();
      self._wavesurfer = null;
    }

    // Create an AudioBuffer blob URL for wavesurfer
    var audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    var offlineCtx = new OfflineAudioContext(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
    var src = offlineCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(offlineCtx.destination);
    src.start(0);

    offlineCtx.startRendering().then(function(renderedBuffer) {
      // Convert to WAV blob for wavesurfer
      var wavBlob = self._bufferToWavBlob(renderedBuffer);
      var blobUrl = URL.createObjectURL(wavBlob);

      // Create Regions plugin
      var wsRegions = RegionsPlugin.create();
      self._wsRegions = wsRegions;

      // Create timeline plugin
      var wsTimeline = TimelinePlugin.create({
        container: '#waveformTimeline',
        primaryLabelInterval: dur < 30 ? 5 : dur < 120 ? 10 : 30,
        secondaryLabelInterval: dur < 30 ? 1 : dur < 120 ? 5 : 10,
        style: {
          fontSize: '11px',
          color: 'rgba(255,255,255,0.35)'
        }
      });

      if (!self._wsMediaEl) { 
        self._wsMediaEl = new Audio();
        // Route audio from the HTMLMediaElement into our visualizer's Web Audio graph
        self._wsMediaSource = self.player.context.createMediaElementSource(self._wsMediaEl);
        self._wsMediaSource.connect(self.player.mix);
      }

      // Create WaveSurfer instance
      var ws = WaveSurfer.create({
        container: '#waveformContainer',
        media: self._wsMediaEl,
        waveColor: 'rgba(59, 193, 111, 0.4)',
        progressColor: 'rgba(59, 193, 111, 0.7)',
        cursorColor: '#fff',
        cursorWidth: 2,
        barWidth: 2,
        barGap: 1,
        barRadius: 2,
        height: 90,
        normalize: true,
        fillParent: true,
        minPxPerSec: 50,
        autoScroll: true,
        autoCenter: true,
        hideScrollbar: false,
        plugins: [wsRegions, wsTimeline]
      });

      self._wavesurfer = ws;

      ws.on('ready', function() {
        // Create default region spanning full audio
        var region = wsRegions.addRegion({
          start: 0,
          end: ws.getDuration(),
          color: 'rgba(59, 193, 111, 0.12)',
          drag: true,
          resize: true
        });
        self._wsRegion = region;
        self._updateTimeLabels();

        // Allow creating new regions by dragging on empty areas
        wsRegions.enableDragSelection({
          color: 'rgba(100, 140, 255, 0.15)'
        });
      });

      // Update time labels when region changes
      wsRegions.on('region-updated', function(region) {
        self._wsRegion = region;
        self._updateTimeLabels();
      });

      // When a new region is created, remove old ones and keep the latest
      wsRegions.on('region-created', function(region) {
        // Remove all other regions
        var allRegions = wsRegions.getRegions();
        allRegions.forEach(function(r) {
          if (r.id !== region.id) r.remove();
        });
        self._wsRegion = region;
        self._updateTimeLabels();
      });

      // Update current time display during playback  
      ws.on('audioprocess', function() {
        var ct = ws.getCurrentTime();
        document.getElementById('waveCurrentTime').textContent = self._formatTime(ct);
      });

      ws.on('pause', function() {
        var btn = document.getElementById('wavePlayBtn');
        if (btn) btn.querySelector('.material-icons').textContent = 'play_arrow';
        self.stop();
      });

      ws.on('play', function() {
        var btn = document.getElementById('wavePlayBtn');
        if (btn) btn.querySelector('.material-icons').textContent = 'pause';
        self.startRender();
      });

      ws.load(blobUrl);
    });
  },

  _updateTimeLabels: function() {
    var self = spec3D;
    if (!self._wsRegion) return;
    document.getElementById('waveSelStart').textContent = self._formatTime(self._wsRegion.start);
    document.getElementById('waveSelEnd').textContent = self._formatTime(self._wsRegion.end);
    var selDur = self._wsRegion.end - self._wsRegion.start;
    document.getElementById('waveSelDuration').textContent = self._formatTime(selDur);
  },

  // Convert AudioBuffer to WAV Blob for wavesurfer loading
  _bufferToWavBlob: function(buffer) {
    var numChannels = buffer.numberOfChannels;
    var sampleRate = buffer.sampleRate;
    var length = buffer.length;
    var bytesPerSample = 2; // 16-bit
    var blockAlign = numChannels * bytesPerSample;
    var byteRate = sampleRate * blockAlign;
    var dataSize = length * blockAlign;
    var headerSize = 44;
    var arrayBuffer = new ArrayBuffer(headerSize + dataSize);
    var view = new DataView(arrayBuffer);

    function writeString(offset, str) {
      for (var i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    }

    writeString(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeString(36, 'data');
    view.setUint32(40, dataSize, true);

    var channels = [];
    for (var ch = 0; ch < numChannels; ch++) {
      channels.push(buffer.getChannelData(ch));
    }
    var offset = headerSize;
    for (var i = 0; i < length; i++) {
      for (var ch = 0; ch < numChannels; ch++) {
        var sample = Math.max(-1, Math.min(1, channels[ch][i]));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7FFF, true);
        offset += 2;
      }
    }
    return new Blob([arrayBuffer], { type: 'audio/wav' });
  },

  onResize_: function() {
    var canvas = document.getElementById('spectrogram');
    spec3D.canvas = canvas;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    var legend = document.getElementById('legend');
    legend.width = window.innerWidth;
    legend.height = window.innerHeight - 158;

    spec3D.drawLegend_();
  },

  draw_: function() {
    if (!spec3D.isRendering) {
      return;
    }

    spec3D.analyserView.doFrequencyAnalysis();
    requestAnimationFrame(spec3D.draw_.bind(spec3D));
  },

  drawLegend_: function() {
    var canvas = document.getElementById('legend');
    var ctx = canvas.getContext('2d');
    var x = canvas.width - 10;

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '14px Roboto';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('20,000 Hz -', x, canvas.height - spec3D.freqToY(20000));
    ctx.fillText('2,000 Hz -', x, canvas.height - spec3D.freqToY(2000));
    ctx.fillText('200 Hz -', x, canvas.height - spec3D.freqToY(200));
    ctx.fillText('20 Hz -', x, canvas.height - spec3D.freqToY(20));
  },

  freqStart: 20,
  freqEnd: 20000,
  padding: 30,
  yToFreq: function(y) {
    var padding = spec3D.padding;
    var height = document.getElementById('spectrogram').offsetHeight;

    if (height < 2*padding || y < padding || y > height - padding) {
      return null;
    }
    var percentFromBottom = 1 - (y - padding) / (height - padding);
    var freq = spec3D.freqStart + (spec3D.freqEnd - spec3D.freqStart)* percentFromBottom;
    return Util.lin2log(freq);
  },

  freqToY: function(logFreq) {
    var freq = Util.log2lin(logFreq);
    var height = document.getElementById('spectrogram').offsetHeight;
    var padding = spec3D.padding;
    var percent = (freq - spec3D.freqStart) / (spec3D.freqEnd - spec3D.freqStart);
    return spec3D.padding + percent * (height - 2*padding);
  },

  // renderSelection has been removed as all audio now routes through wavesurfer -> player.mix

  easeInOutCubic: function (t, b, c, d) {
    if ((t/=d/2) < 1) return c/2*t*t*t + b;
    return c/2*((t-=2)*t*t + 2) + b;
  },
  easeInOutQuad: function (t, b, c, d) {
    if ((t/=d/2) < 1) return c/2*t*t + b;
    return -c/2 * ((--t)*(t-2) - 1) + b;
  },
  easeInOutQuint: function (t, b, c, d) {
    if ((t/=d/2) < 1) return c/2*t*t*t*t*t + b;
    return c/2*((t-=2)*t*t*t*t + 2) + b;
  },
  easeInOutExpo: function (t, b, c, d) {
    if (t==0) return b;
    if (t==d) return b+c;
    if ((t/=d/2) < 1) return c/2 * Math.pow(2, 10 * (t - 1)) + b;
    return c/2 * (-Math.pow(2, -10 * --t) + 2) + b;
  }
};

export default spec3D;
