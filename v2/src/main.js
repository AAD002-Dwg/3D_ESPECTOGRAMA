/********************************************************
  3D Spectrogram — Modern Entry Point (Vite + ES Modules)
  Migrated from Chrome Music Lab legacy codebase.
*********************************************************/

import './styles/main.scss';
import spec3D from './lib/spectrogram.js';

// ─── Device Detection ─────────────────────────────────
window.isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
window.isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
window.isAndroid = /Android/.test(navigator.userAgent) && !window.MSStream;

// ─── App Bootstrap ─────────────────────────────────
document.addEventListener('DOMContentLoaded', function() {

  var startup = function () {
    var source = null;

    window.parent.postMessage('ready', '*');

    var sp = spec3D;
    sp.attached();

    // Hide initial modals
    var toolTip = document.querySelector('.music-box__tool-tip');
    if (toolTip) toolTip.style.display = 'none';
    var loadingSound = document.getElementById('loadingSound');
    if (loadingSound) loadingSound.style.display = 'none';

    // ─── Instrument Buttons ─────────────────────────────────
    document.querySelectorAll('.music-box__buttons__button').forEach(function(btn) {
      btn.addEventListener('click', function(e) {
        sp.startRender();
        
        var wasPlaying = sp.isPlaying();
        sp.stop();
        sp.drawingMode = false;
        
        if (this.classList.contains('selected')) {
          document.querySelectorAll('.music-box__buttons__button').forEach(function(b) { b.classList.remove('selected'); }); 
        } else {
          document.querySelectorAll('.music-box__buttons__button').forEach(function(b) { b.classList.remove('selected'); }); 
          this.classList.add('selected');

          if (this.hasAttribute('data-mic')) {
            if (window.isIOS) {
              window.parent.postMessage('error2', '*');
              this.classList.remove('selected');
            } else {
              var recordEl = document.getElementById('record');
              if (recordEl) {
                recordEl.style.display = 'flex';
                setTimeout(function() { recordEl.style.display = 'none'; }, 2000);
              }
              sp.live();
            }
          } else if (this.hasAttribute('data-draw')) {
            sp.drawingMode = true;
            var drawEl = document.getElementById('drawAnywhere');
            if (drawEl) {
              drawEl.style.display = 'flex';
              setTimeout(function() { drawEl.style.display = 'none'; }, 2000);
            }
          } else if (this.dataset.src) {
            sp.loopChanged(true);
            document.getElementById('loadingMessage').textContent = this.dataset.name;
            sp.play(this.dataset.src);
          }
        }
      });
    });
    
    var killSound = function() {
      sp.startRender();
      sp.stop();
      sp.drawingMode = false;
      document.querySelectorAll('.music-box__buttons__button').forEach(function(b) { b.classList.remove('selected'); }); 
    };

    window.addEventListener('blur', function() {
       killSound();
    });
    document.addEventListener('visibilitychange', function(){
        killSound();
    });

    // ─── File Drag & Drop ─────────────────────────────────
    var decodeBuffer = function(file) {
      var AudioContext = window.AudioContext || window.webkitAudioContext;
      var context = new AudioContext();
      var audioBuffer = null;
      var fileReader = new FileReader();

      fileReader.onload = function(fileEvent) {
        var data = fileEvent.target.result;
        context.decodeAudioData(data, function(buffer) {
          audioBuffer = buffer;
          source = context.createBufferSource();
          source.buffer = audioBuffer;
          source.loop = true;
          source.connect(context.destination);

          sp.startRender();
          sp.loopChanged(true);
          sp.userAudio(source);
          var ls = document.getElementById('loadingSound');
          if (ls) setTimeout(function() { ls.style.display = 'none'; }, 500);
        }, function(e) {
          console.log('Error decoding file', e);
        });
      };
      fileReader.readAsArrayBuffer(file);
    };

    var fileDrop = function() {
      var fileDropEl = document.getElementById('fileDrop');
      var description = document.querySelector('.file-overlay-description');

      window.addEventListener('dragover', function(e) {
        e.preventDefault();
        e.stopPropagation();
        description.textContent = 'Drop your sound file here.';
        fileDropEl.classList.add('active');
      });

      window.addEventListener('dragleave', function(e) {
        e.preventDefault();
        e.stopPropagation();
        fileDropEl.classList.remove('active');
      });

      window.addEventListener('drop', function(e) {
        e.preventDefault();
        e.stopPropagation();
        fileDropEl.classList.add('pointer-events');
        killSound();

        var droppedFiles = e.dataTransfer;
        if (droppedFiles && droppedFiles.files.length && droppedFiles.items[0] && droppedFiles.items[0].type !== 'audio/midi') {
          Array.from(droppedFiles.files).forEach(function(file) {
            if (file.type.indexOf('audio') > -1) {
              document.getElementById('loadingMessage').textContent = file.name;
              document.getElementById('loadingSound').style.display = 'flex';
              decodeBuffer(file);
              fileDropEl.classList.remove('active');
              fileDropEl.classList.remove('pointer-events');
            } else {
              description.textContent = 'Only sound files will work here.';
            }
          });
        } else {
          description.textContent = 'Only sound files will work here.';
        }
      });

      fileDropEl.addEventListener('click', function() {
        fileDropEl.classList.remove('active');
        fileDropEl.classList.remove('pointer-events');
      });
    };

    fileDrop();
  };

  // ─── iOS handling ─────────────────────────────────
  var iosBtn = document.getElementById('iosButton');
  if (!window.isIOS) {
    if (iosBtn) iosBtn.classList.add('hide');
    startup();
  } else {
    window.parent.postMessage('loaded', '*');
    if (iosBtn) {
      iosBtn.addEventListener('touchend', function(e) {
        iosBtn.classList.add('hide');
        startup();
      }, false);
    }
  }
});
