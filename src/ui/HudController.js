export class HudController {
  constructor(handlers) {
    this.handlers = handlers;

    this.introCurtain = document.getElementById('intro-curtain');
    this.headerEl = document.getElementById('editorial-header');
    this.btnGesture = document.getElementById('btn-gesture');
    this.labelGesture = document.getElementById('label-gesture');
    this.btnUpload = document.getElementById('btn-upload');
    this.uploadInput = document.getElementById('photo-upload-input');
    this.btnMorph = document.getElementById('btn-morph');
    this.labelMorph = document.getElementById('label-morph');
    this.btnAudio = document.getElementById('btn-audio');
    this.iconAudioOff = document.getElementById('icon-audio-off');
    this.iconAudioOn = document.getElementById('icon-audio-on');
    this.labelAudio = document.getElementById('label-audio');

    this.inspectorBar = document.getElementById('photo-inspector-bar');
    this.captionInput = document.getElementById('photo-caption-input');
    this.dateInput = document.getElementById('photo-date-input');
    this.closeInspectorBtn = document.getElementById('photo-close-btn');
    this.toastEl = document.getElementById('toast-message');
    this.toastTimer = null;

    this._bindEvents();
    this._scheduleHeaderAutoDim();
  }

  _bindEvents() {
    this.btnGesture.addEventListener('click', () => {
      if (this.handlers.onToggleGesture) this.handlers.onToggleGesture();
    });

    this.btnUpload.addEventListener('click', () => {
      this.uploadInput.value = '';
      this.uploadInput.click();
    });

    this.uploadInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files.length > 0 && this.handlers.onUploadFiles) {
        this.handlers.onUploadFiles(e.target.files);
      }
    });

    this.btnMorph.addEventListener('click', () => {
      if (this.handlers.onToggleMorph) this.handlers.onToggleMorph();
    });

    this.btnAudio.addEventListener('click', () => {
      if (this.handlers.onToggleAudio) this.handlers.onToggleAudio();
    });

    const handleCaptionChange = () => {
      if (this.handlers.onCaptionChange) {
        this.handlers.onCaptionChange(this.captionInput.value, this.dateInput.value);
      }
    };

    this.captionInput.addEventListener('input', handleCaptionChange);
    this.dateInput.addEventListener('input', handleCaptionChange);

    this.closeInspectorBtn.addEventListener('click', () => {
      if (this.handlers.onClosePhoto) this.handlers.onClosePhoto();
    });

    // Keyboard shortcuts (ignored while typing inside inputs)
    window.addEventListener('keydown', (e) => {
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Escape') {
          document.activeElement.blur();
          if (this.handlers.onClosePhoto) this.handlers.onClosePhoto();
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (this.handlers.onToggleMorph) this.handlers.onToggleMorph();
      } else if (e.key === 'Escape') {
        if (this.handlers.onClosePhoto) this.handlers.onClosePhoto();
      }
    });
  }

  _scheduleHeaderAutoDim() {
    // Keep top title gracefully understated once the 3D scene breathes in
    setTimeout(() => {
      this.headerEl.classList.add('dimmed');
    }, 5200);
  }

  dismissIntro() {
    if (!this.introCurtain) return;
    requestAnimationFrame(() => {
      this.introCurtain.classList.add('fade-out');
      setTimeout(() => {
        this.introCurtain.classList.add('hidden');
      }, 1700);
    });
  }

  setMorphState(isNebula) {
    this.btnMorph.classList.toggle('is-active', isNebula);
    this.labelMorph.textContent = isNebula ? '聚树归位' : '星海舒展';
  }

  setGestureState(isActive) {
    this.btnGesture.classList.toggle('is-active', isActive);
    this.labelGesture.textContent = isActive ? '关闭手势' : '手势操控';
  }

  setAudioState(isEnabled) {
    this.btnAudio.classList.toggle('is-active', isEnabled);
    this.iconAudioOff.classList.toggle('hidden', isEnabled);
    this.iconAudioOn.classList.toggle('hidden', !isEnabled);
    this.labelAudio.textContent = isEnabled ? '乐音轻奏' : '冬日乐音';
  }

  showPhotoInspector(frameData) {
    if (!frameData) {
      this.inspectorBar.classList.add('hidden');
      this.headerEl.classList.remove('hidden-focus');
      return;
    }
    this.captionInput.value = frameData.caption || '';
    this.dateInput.value = frameData.date || '';
    this.inspectorBar.classList.remove('hidden');
    this.headerEl.classList.add('hidden-focus');
  }

  showToast(text, duration = 2600) {
    if (!this.toastEl) return;
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastEl.classList.add('hidden');
    }, duration);
  }
}
