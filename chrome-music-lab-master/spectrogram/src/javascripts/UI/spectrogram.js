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

'use strict'
var Util = require('../util/util.js');
var Player = require('../UI/player');
var AnalyserView = require('../3D/three_visualizer');


var spec3D = {
  cxRot: 90,
  drawingMode: false,
  prevX: 0,
  handleTrack: function(e) {
    switch(e.type){
      case 'mousedown':
      case 'touchstart':
        // START: MOUSEDOWN ---------------------------------------------
        spec3D.prevX = Number(e.pageX) || Number(e.originalEvent.touches[0].pageX)
        $(e.currentTarget).on('mousemove',spec3D.handleTrack)
        $(e.currentTarget).on('touchmove',spec3D.handleTrack)

        if (spec3D.drawingMode == false) return false
        var freq = spec3D.yToFreq(Number(e.pageY) || Number(e.originalEvent.touches[0].pageY));

        if (spec3D.isPlaying()) spec3D.player.setBandpassFrequency(freq);
        else spec3D.player.playTone(freq);
        return false;
        break;
      case 'mousemove' :
      case 'touchmove' :
        // TRACK --------------------------------------------------------
        var ddx = (Number(e.pageX) || Number(e.originalEvent.touches[0].pageX)) - spec3D.prevX;
        spec3D.prevX = Number(e.pageX) || Number(e.originalEvent.touches[0].pageX)

        if(spec3D.drawingMode){

          var y = Number(e.pageY) || Number(e.originalEvent.touches[0].pageY);
          var freq = spec3D.yToFreq(y);
          // console.log('%f px maps to %f Hz', y, freq);

          if (spec3D.isPlaying()) spec3D.player.setBandpassFrequency(freq);
          else spec3D.player.playTone(freq);

        } else if (spec3D.isPlaying()) {

          spec3D.cxRot += (ddx * .2)

          if (spec3D.cxRot < 0) spec3D.cxRot = 0;
          else if ( spec3D.cxRot > 90) spec3D.cxRot = 90;

          // spec3D.analyserView.cameraController.yRot = spec3D.easeInOutCubic(spec3D.cxRot / 90, 180 , 90 , 1);
          // spec3D.analyserView.cameraController.zT = spec3D.easeInOutCubic(spec3D.cxRot / 90,-2,-1,1);
          // console.log(spec3D.cxRot / 90);
          // spec3D.analyserView.cameraController.zT = -6 + ((spec3D.cxRot / 90) * 4);
        }
        return false;
        break;
      case 'mouseup' :
      case 'touchend':
      // END: MOUSEUP -------------------------------------------------
        $(e.currentTarget).off('mousemove',spec3D.handleTrack)
        $(e.currentTarget).off('touchmove',spec3D.handleTrack)
        if (spec3D.drawingMode == false) return false

        if (spec3D.isPlaying()) spec3D.player.setBandpassFrequency(null);
        else spec3D.player.stopTone();
        return false;
        break;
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
    spec3D.player.playUserAudio(src)
  },

  init_: function() {
    // Initialize everything.
    var player = new Player();
    var analyserNode = player.getAnalyserNode();

    var analyserView = new AnalyserView(this.canvas);
    analyserView.setAnalyserNode(analyserNode);

    spec3D.player = player;
    spec3D.analyserView = analyserView;
    $('#spectrogram')
      .on('mousedown',this.handleTrack)
      .on('touchstart',this.handleTrack)
      .on('mouseup',this.handleTrack)
      .on('touchend',this.handleTrack)

    spec3D.setupSettings_();
    spec3D.setupWaveform_();

    // Export OBJ
    $('#downloadOBJ').on('click', function() {
      spec3D.analyserView.exportToOBJ();
    });

    // Screenshot
    $('#screenshotObj').on('click', function() {
      spec3D.analyserView.exportToPNG();
    });

    // Play/Pause
    $('#playbackCtrl').on('click', function() {
      var ctx = spec3D.player.context;
      var icon = $(this).find('.material-icons');
      if (ctx.state === 'running') {
        ctx.suspend().then(function() {
          icon.text('play_arrow');
        });
      } else {
        ctx.resume().then(function() {
          icon.text('pause');
        });
      }
    });

    // Instant Process
    $('#instantProcess').on('click', function() {
      if (spec3D.currentBuffer) {
        spec3D.processFullAudio(spec3D.currentBuffer);
      }
    });

    // Audio upload
    $('#audioUpload').on('change', function(e) {
      var file = e.target.files[0];
      if (!file) return;

      spec3D.stop();
      $('.music-box__buttons__button').removeClass('selected');
      $('#loadingMessage').text(file.name);
      $('#loadingSound').show(0);
      $('#instantProcess').hide();

      var reader = new FileReader();
      reader.onload = function(fileEvent) {
        var ctx = spec3D.player.context;
        ctx.decodeAudioData(fileEvent.target.result, function(buffer) {
          spec3D.currentBuffer = buffer;
          $('#loadingSound').hide();
          $('#instantProcess').fadeIn().css('display', 'flex');
          
          // Auto-start real-time as before, but now we have the option to process
          var source = ctx.createBufferSource();
          source.buffer = buffer;
          source.loop = true;
          source.connect(spec3D.player.mix);
          spec3D.player.source = source;
          source.start(0);
          spec3D.startRender();
        }, function(err) {
          console.error('Error decoding audio:', err);
          $('#loadingSound').hide();
        });
      };
      reader.readAsArrayBuffer(file);
    });
  },

  setupSettings_: function() {
    var $panel = $('#settingsPanel');
    var $toggle = $('#settingsToggle');
    var $close = $('#closeSettings');
    
    // Toggle Panel
    $toggle.on('click', function() {
      $panel.fadeToggle();
    });
    $close.on('click', function() {
      $panel.fadeOut();
    });

    // Elements
    var $theme = $('#themeSelect');
    var $sym = $('#symSelect');
    var $sens = $('#sensSlider');
    var $sensVal = $('#sensValue');
    var $minFreq = $('#freqMinSlider');
    var $maxFreq = $('#freqMaxSlider');
    var $minVal = $('#freqMinVal');
    var $maxVal = $('#freqMaxVal');

    // Camera view buttons
    $('.toolbar__views .toolbar__btn').on('click', function() {
      $('.toolbar__views .toolbar__btn').removeClass('toolbar__btn--active');
      $(this).addClass('toolbar__btn--active');
      var view = $(this).data('view');
      if (spec3D.analyserView && spec3D.analyserView.setView) {
        spec3D.analyserView.setView(view);
      }
      // Ensure AudioContext resumes upon interaction
      if (spec3D.player && spec3D.player.context.state === 'suspended') {
        spec3D.player.context.resume();
      }
    });

    // Instruments Toggle
    $('.music-box__buttons__toggle').on('click', function(e) {
      e.stopPropagation();
      var $bar = $('.music-box__buttons');
      $bar.toggleClass('is-hidden');
    });

    // Load Settings
    var savedSettings = localStorage.getItem('spectrogram3D_settings');
    var currentSettings = { theme: 'neon', symmetry: 'linear', sensitivity: 1.0, freqMin: 0.0, freqMax: 1.0 };
    if (savedSettings) {
      try { currentSettings = JSON.parse(savedSettings); } catch(e){}
    }

    // Apply UI from loaded
    $theme.val(currentSettings.theme);
    $sym.val(currentSettings.symmetry || 'linear');
    $sens.val(currentSettings.sensitivity);
    $sensVal.text(parseFloat(currentSettings.sensitivity).toFixed(1) + 'x');
    $minFreq.val(currentSettings.freqMin * 100);
    $minVal.text(Math.round(currentSettings.freqMin * 100));
    $maxFreq.val(currentSettings.freqMax * 100);
    $maxVal.text(Math.round(currentSettings.freqMax * 100));

    // Update function
    var updateSettings = function() {
      // Ensure min < max
      var minV = parseInt($minFreq.val(), 10) / 100;
      var maxV = parseInt($maxFreq.val(), 10) / 100;
      if (minV >= maxV) {
        if ($(this).attr('id') === 'freqMinSlider') { maxV = minV + 0.01; $maxFreq.val(maxV * 100); }
        else { minV = maxV - 0.01; $minFreq.val(minV * 100); }
      }

      currentSettings.theme = $theme.val();
      currentSettings.symmetry = $sym.val();
      currentSettings.sensitivity = parseFloat($sens.val());
      currentSettings.freqMin = minV;
      currentSettings.freqMax = maxV;

      $sensVal.text(currentSettings.sensitivity.toFixed(1) + 'x');
      $minVal.text(Math.round(minV * 100));
      $maxVal.text(Math.round(maxV * 100));

      localStorage.setItem('spectrogram3D_settings', JSON.stringify(currentSettings));
      if (spec3D.analyserView && spec3D.analyserView.updateSettings) {
        spec3D.analyserView.updateSettings(currentSettings);
      }
    };

    $theme.on('change', updateSettings);
    $sym.on('change', updateSettings);
    $sens.on('input', updateSettings);
    $minFreq.on('input', updateSettings);
    $maxFreq.on('input', updateSettings);

    // Initial apply
    if (spec3D.analyserView && spec3D.analyserView.updateSettings) {
      spec3D.analyserView.updateSettings(currentSettings);
    }

    // Presets — only change frequency range and sensitivity, never theme/symmetry
    $('.preset-btn').on('click', function() {
      var p = $(this).data('preset');
      if (p === 'default') { currentSettings.sensitivity = 1.0; currentSettings.freqMin = 0.0; currentSettings.freqMax = 1.0; }
      else if (p === 'bass') { currentSettings.freqMin = 0.0; currentSettings.freqMax = 0.25; currentSettings.sensitivity = 1.5; }
      else if (p === 'highs') { currentSettings.freqMin = 0.5; currentSettings.freqMax = 1.0; currentSettings.sensitivity = 2.0; }
      else if (p === 'extreme') { currentSettings.sensitivity = 4.0; currentSettings.freqMin = 0.0; currentSettings.freqMax = 1.0; }

      $sens.val(currentSettings.sensitivity);
      $minFreq.val(currentSettings.freqMin * 100);
      $maxFreq.val(currentSettings.freqMax * 100);
      updateSettings();
    });
  },

  // ─── Waveform Timeline ──────────────────────────────────
  setupWaveform_: function() {
    var self = spec3D;
    var $panel = $('#waveformPanel');
    var $track = $panel.find('.waveform-panel__track');
    var $sel = $panel.find('.waveform-panel__selection');
    var $handleS = $panel.find('.waveform-panel__handle--start');
    var $handleE = $panel.find('.waveform-panel__handle--end');
    var $startLabel = $('#waveSelStart');
    var $endLabel = $('#waveSelEnd');
    var $durLabel = $('#waveDuration');
    var $title = $('#waveTitle');
    
    self._waveSelStart = 0; // 0..1 fraction
    self._waveSelEnd = 1;
    
    function formatTime(sec) {
      var m = Math.floor(sec / 60);
      var s = sec % 60;
      return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
    }
    
    function updateSelectionUI() {
      var w = $track.width();
      var left = self._waveSelStart * w;
      var right = self._waveSelEnd * w;
      $sel.css({ left: left + 'px', width: (right - left) + 'px' });
      $handleS.css('left', (left - 4) + 'px');
      $handleE.css('left', (right - 4) + 'px');
      
      if (self._waveBuffer) {
        var dur = self._waveBuffer.duration;
        $startLabel.text(formatTime(self._waveSelStart * dur));
        $endLabel.text(formatTime(self._waveSelEnd * dur));
      }
    }
    
    // Dragging handles
    var dragging = null;
    
    $handleS.on('mousedown', function(e) { e.preventDefault(); dragging = 'start'; });
    $handleE.on('mousedown', function(e) { e.preventDefault(); dragging = 'end'; });
    
    $(document).on('mousemove', function(e) {
      if (!dragging) return;
      var rect = $track[0].getBoundingClientRect();
      var frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      if (dragging === 'start') {
        self._waveSelStart = Math.min(frac, self._waveSelEnd - 0.01);
      } else {
        self._waveSelEnd = Math.max(frac, self._waveSelStart + 0.01);
      }
      updateSelectionUI();
    });
    
    $(document).on('mouseup', function() { dragging = null; });
    
    // Click on track to set playhead / selection
    $track.on('mousedown', function(e) {
      if (dragging) return;
      var rect = $track[0].getBoundingClientRect();
      var frac = (e.clientX - rect.left) / rect.width;
      // If clicking outside selection, create a new selection starting here
      if (frac < self._waveSelStart || frac > self._waveSelEnd) {
        self._waveSelStart = frac;
        self._waveSelEnd = Math.min(1, frac + 0.1);
        updateSelectionUI();
      }
    });
    
    // Render button
    $('#waveRenderBtn').on('click', function() {
      if (!self._waveBuffer) return;
      self.processFullAudio(self._waveBuffer, self._waveSelStart, self._waveSelEnd);
    });
    
    // Close button
    $('#waveCloseBtn').on('click', function() {
      $panel.removeClass('is-visible');
      $('.music-box__buttons').show();
    });
    
    // Resize handler
    $(window).on('resize', function() {
      if (self._waveBuffer && $panel.hasClass('is-visible')) {
        self.drawWaveform(self._waveBuffer);
        updateSelectionUI();
      }
    });
    
    self._updateSelectionUI = updateSelectionUI;
  },
  
  showWaveform: function(buffer, filename) {
    var self = spec3D;
    self._waveBuffer = buffer;
    self._waveSelStart = 0;
    self._waveSelEnd = 1;
    
    var $panel = $('#waveformPanel');
    $('#waveTitle').text(filename || 'Audio');
    var dur = buffer.duration;
    var m = Math.floor(dur / 60);
    var s = Math.floor(dur % 60);
    $('#waveDuration').text(m + ':' + (s < 10 ? '0' : '') + s);
    
    // Hide instrument bar, show waveform
    $('.music-box__buttons').hide();
    $panel.addClass('is-visible');
    
    // Draw after a brief delay to let CSS layout settle
    setTimeout(function() {
      self.drawWaveform(buffer);
      if (self._updateSelectionUI) self._updateSelectionUI();
    }, 50);
    
    // Show instant button
    $('#instantProcess').show();
  },
  
  drawWaveform: function(buffer) {
    var canvas = document.getElementById('waveformCanvas');
    if (!canvas) return;
    var track = canvas.parentElement;
    canvas.width = track.offsetWidth * (window.devicePixelRatio || 1);
    canvas.height = track.offsetHeight * (window.devicePixelRatio || 1);
    canvas.style.width = track.offsetWidth + 'px';
    canvas.style.height = track.offsetHeight + 'px';
    
    var ctx = canvas.getContext('2d');
    var w = canvas.width;
    var h = canvas.height;
    var data = buffer.getChannelData(0);
    var step = Math.max(1, Math.floor(data.length / w));
    
    ctx.clearRect(0, 0, w, h);
    
    // Background gradient
    var bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, 'rgba(20, 20, 30, 1)');
    bgGrad.addColorStop(1, 'rgba(10, 10, 20, 1)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);
    
    // Center line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
    
    // Waveform with gradient fill
    var waveGrad = ctx.createLinearGradient(0, 0, 0, h);
    waveGrad.addColorStop(0, 'rgba(59, 193, 111, 0.8)');
    waveGrad.addColorStop(0.5, 'rgba(100, 140, 255, 0.6)');
    waveGrad.addColorStop(1, 'rgba(59, 193, 111, 0.8)');
    
    ctx.fillStyle = waveGrad;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    
    for (var x = 0; x < w; x++) {
      var idx = Math.floor(x * step);
      var min = 0, max = 0;
      for (var s = 0; s < step && (idx + s) < data.length; s++) {
        var val = data[idx + s];
        if (val < min) min = val;
        if (val > max) max = val;
      }
      var yTop = (1 - max) * h / 2;
      var yBot = (1 - min) * h / 2;
      ctx.lineTo(x, yTop);
    }
    // Return back along bottom
    for (var x = w - 1; x >= 0; x--) {
      var idx = Math.floor(x * step);
      var min = 0;
      for (var s = 0; s < step && (idx + s) < data.length; s++) {
        var val = data[idx + s];
        if (val < min) min = val;
      }
      var yBot = (1 - min) * h / 2;
      ctx.lineTo(x, yBot);
    }
    ctx.closePath();
    ctx.fill();
    
    // RMS envelope line (brighter)
    ctx.strokeStyle = 'rgba(59, 193, 111, 0.9)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var x = 0; x < w; x++) {
      var idx = Math.floor(x * step);
      var rms = 0;
      var count = Math.min(step, data.length - idx);
      for (var s = 0; s < count; s++) {
        rms += data[idx + s] * data[idx + s]; 
      }
      rms = Math.sqrt(rms / count);
      var yTop = h / 2 - rms * h / 2;
      if (x === 0) ctx.moveTo(x, yTop);
      else ctx.lineTo(x, yTop);
    }
    ctx.stroke();
    
    // Time markers
    var dur = buffer.duration;
    var interval = dur < 30 ? 5 : dur < 120 ? 10 : 30;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.font = (10 * (window.devicePixelRatio || 1)) + 'px Roboto, sans-serif';
    for (var t = interval; t < dur; t += interval) {
      var tx = (t / dur) * w;
      ctx.fillRect(tx, 0, 1, h);
      var label = Math.floor(t / 60) + ':' + (t % 60 < 10 ? '0' : '') + Math.floor(t % 60);
      ctx.fillText(label, tx + 3, 12 * (window.devicePixelRatio || 1));
    }
  },

  onResize_: function() {
    console.log('onResize_');
    var canvas = $('#spectrogram')[0];
    spec3D.canvas = canvas;

    // access sibling or parent elements here
    canvas.width = $(window).width();
    canvas.height = $(window).height();

    // Also size the legend canvas.
    var legend = $('#legend')[0];
    legend.width = $(window).width();
    legend.height = $(window).height() - 158;

    spec3D.drawLegend_();
  },

  draw_: function() {
    if (!spec3D.isRendering) {
      console.log('stopped draw_');
      return;
    }

    spec3D.analyserView.doFrequencyAnalysis();
    requestAnimationFrame(spec3D.draw_.bind(spec3D));
  },

  drawLegend_: function() {
    // Draw a simple legend.
    var canvas = $('#legend')[0];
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

  /**
   * Convert between frequency and the offset on the canvas (in screen space).
   * For now, we fudge this...
   *
   * TODO(smus): Make this work properly with WebGL.
   */
  freqStart: 20,
  freqEnd: 20000,
  padding: 30,
  yToFreq: function(y) {
    var padding = spec3D.padding;
    var height = $('#spectrogram').height();

    if (height < 2*padding || // The spectrogram isn't tall enough
        y < padding || // Y is out of bounds on top.
        y > height - padding) { // Y is out of bounds on the bottom.
      return null;
    }
    var percentFromBottom = 1 - (y - padding) / (height - padding);
    var freq = spec3D.freqStart + (spec3D.freqEnd - spec3D.freqStart)* percentFromBottom;
    return Util.lin2log(freq);
  },

  // Just an inverse of yToFreq.
  freqToY: function(logFreq) {
    // Go from logarithmic frequency to linear.
    var freq = Util.log2lin(logFreq);
    var height = $('#spectrogram').height();
    var padding = spec3D.padding;
    // Get the frequency percentage.
    var percent = (freq - spec3D.freqStart) / (spec3D.freqEnd - spec3D.freqStart);
    // Apply padding, etc.
    return spec3D.padding + percent * (height - 2*padding);
  },
  processFullAudio: function(buffer) {
    var fftSize = 2048; // match WebAudio default AnalyserNode fftSize
    var data = buffer.getChannelData(0);
    var sampleRate = buffer.sampleRate;
    var totalSamples = data.length;
    var duration = totalSamples / sampleRate;
    
    // Match the live mode timing: ~60fps with frameSkipMax=2 => ~20 slices/sec
    // Use hop = fftSize/2 for good overlap like WebAudio
    var hop = Math.floor(fftSize / 2);
    var numSlices = Math.floor((totalSamples - fftSize) / hop);
    
    // Cap at maxSlices to avoid memory issues on very long audio
    var maxSlices = spec3D.analyserView ? spec3D.analyserView.maxSlices - 1 : 2999;
    if (numSlices > maxSlices) {
      hop = Math.floor((totalSamples - fftSize) / maxSlices);
      numSlices = maxSlices;
    }
    
    spec3D.stop();
    spec3D.analyserView.reset();
    
    // Store audio info for timeline
    spec3D._instantBuffer = buffer;
    spec3D._instantNumSlices = numSlices;
    spec3D._instantHop = hop;
    spec3D._instantFftSize = fftSize;
    
    $('#batchProgress').addClass('is-visible');
    var progressBar = $('.batch-progress__bar');
    var progressText = $('.batch-progress__text');
    
    // Pre-compute Hann window (matches WebAudio AnalyserNode windowing)
    var hannWindow = new Float32Array(fftSize);
    for (var w = 0; w < fftSize; w++) {
      hannWindow[w] = 0.5 * (1 - Math.cos(2 * Math.PI * w / fftSize));
    }
    
    // Exponential smoothing buffer to mimic AnalyserNode.smoothingTimeConstant (0.8)
    var smoothing = 0.8;
    var prevMagnitudes = null;
    
    var sliceIdx = 0;
    function processChunk() {
        var limit = Math.min(sliceIdx + 80, numSlices);
        for (; sliceIdx < limit; sliceIdx++) {
            var start = sliceIdx * hop;
            var end = start + fftSize;
            if (end > totalSamples) break;
            
            var chunk = new Float32Array(fftSize);
            for (var ci = 0; ci < fftSize; ci++) {
              chunk[ci] = data[start + ci] * hannWindow[ci];
            }
            var rawMags = spec3D.simpleFFT(chunk);
            
            // Apply smoothing like WebAudio
            if (!prevMagnitudes) {
              prevMagnitudes = new Float32Array(rawMags.length);
              for (var m = 0; m < rawMags.length; m++) prevMagnitudes[m] = rawMags[m];
            } else {
              for (var m = 0; m < rawMags.length; m++) {
                prevMagnitudes[m] = smoothing * prevMagnitudes[m] + (1 - smoothing) * rawMags[m];
              }
            }
            
            // Convert smoothed magnitudes to dB byte values
            var spectrum = new Uint8Array(rawMags.length);
            for (var k = 0; k < rawMags.length; k++) {
              var db = 20 * Math.log10(Math.max(prevMagnitudes[k], 1e-10));
              var val = 255 * (db - (-100)) / (-30 - (-100));
              spectrum[k] = Math.max(0, Math.min(255, val));
            }
            spec3D.analyserView.addSlice(spectrum, true);
        }
        
        var pct = Math.floor((sliceIdx / numSlices) * 100);
        progressBar.css('width', pct + '%');
        var elapsedSec = ((sliceIdx * hop) / sampleRate).toFixed(1);
        progressText.text('Processing... ' + elapsedSec + 's / ' + duration.toFixed(1) + 's (' + pct + '%)');
        
        if (sliceIdx < numSlices) {
            requestAnimationFrame(processChunk);
        } else {
            spec3D.analyserView.finalizeBatch();
            $('#batchProgress').removeClass('is-visible');
            progressBar.css('width', '0%');
        }
    }
    processChunk();
  },

  // Radix-2 Cooley-Tukey FFT — returns Float32Array of magnitudes (not bytes)
  simpleFFT: function(buffer) {
    var n = buffer.length;
    var real = new Float32Array(n);
    var imag = new Float32Array(n);
    for (var i = 0; i < n; i++) real[i] = buffer[i];

    // Bit-reversal permutation
    for (var i = 1, j = 0; i < n; i++) {
        var bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) {
            var temp = real[i]; real[i] = real[j]; real[j] = temp;
        }
    }

    // Butterfly computations
    for (var len = 2; len <= n; len <<= 1) {
        var ang = 2 * Math.PI / len;
        var wlen_real = Math.cos(ang);
        var wlen_imag = -Math.sin(ang);
        for (var i = 0; i < n; i += len) {
            var w_real = 1, w_imag = 0;
            for (var j = 0; j < len / 2; j++) {
                var u_real = real[i + j], u_imag = imag[i + j];
                var v_real = real[i + j + len / 2] * w_real - imag[i + j + len / 2] * w_imag;
                var v_imag = real[i + j + len / 2] * w_imag + imag[i + j + len / 2] * w_real;
                real[i + j] = u_real + v_real;
                imag[i + j] = u_imag + v_imag;
                real[i + j + len / 2] = u_real - v_real;
                imag[i + j + len / 2] = u_imag - v_imag;
                var next_w_real = w_real * wlen_real - w_imag * wlen_imag;
                w_imag = w_real * wlen_imag + w_imag * wlen_real;
                w_real = next_w_real;
            }
        }
    }

    // Return raw magnitudes (normalized), not bytes — smoothing done in caller
    var mags = new Float32Array(n / 2);
    for (var k = 0; k < n / 2; k++) {
        mags[k] = Math.sqrt(real[k] * real[k] + imag[k] * imag[k]) * 2 / n;
    }
    return mags;
  },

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


module.exports = spec3D;
