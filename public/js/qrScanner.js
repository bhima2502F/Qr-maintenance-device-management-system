/**
 * Live camera + uploaded image QR scanner using native BarcodeDetector or jsQR.
 */
export class QrScannerController {
  constructor({ videoEl, canvasEl, onDetected, onError }) {
    this.videoEl = videoEl;
    this.canvasEl = canvasEl;
    this.ctx = canvasEl.getContext('2d', { willReadFrequently: true });
    this.onDetected = onDetected;
    this.onError = onError;
    this.stream = null;
    this.rafId = null;
    this.scanning = false;
    this.detector =
      typeof window.BarcodeDetector === 'function'
        ? new window.BarcodeDetector({ formats: ['qr_code'] })
        : null;
  }

  async startCamera() {
    if (this.scanning) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Camera API is unavailable in this browser context. Use Upload QR Image or manual lookup.');
    }

    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
      audio: false
    });

    this.videoEl.srcObject = this.stream;
    await this.videoEl.play();
    this.scanning = true;
    this._scanLoop();
  }

  stopCamera() {
    this.scanning = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    this.videoEl.srcObject = null;
  }

  async _scanLoop() {
    if (!this.scanning) return;

    try {
      if (this.videoEl.readyState === this.videoEl.HAVE_ENOUGH_DATA) {
        if (this.detector) {
          const codes = await this.detector.detect(this.videoEl);
          if (codes.length > 0 && codes[0].rawValue) {
            this.stopCamera();
            this.onDetected(codes[0].rawValue);
            return;
          }
        } else if (typeof window.jsQR === 'function') {
          this.canvasEl.width = this.videoEl.videoWidth;
          this.canvasEl.height = this.videoEl.videoHeight;
          this.ctx.drawImage(this.videoEl, 0, 0, this.canvasEl.width, this.canvasEl.height);
          const imageData = this.ctx.getImageData(0, 0, this.canvasEl.width, this.canvasEl.height);
          const code = window.jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: 'dontInvert'
          });
          if (code && code.data) {
            this.stopCamera();
            this.onDetected(code.data);
            return;
          }
        }
      }
    } catch (err) {
      if (this.onError) this.onError(err);
    }

    this.rafId = requestAnimationFrame(() => this._scanLoop());
  }

  async decodeImageFile(file) {
    if (!file) return null;
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(file);
    });

    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      image.src = dataUrl;
    });

    this.canvasEl.width = img.width;
    this.canvasEl.height = img.height;
    this.ctx.drawImage(img, 0, 0, img.width, img.height);

    if (this.detector) {
      const codes = await this.detector.detect(this.canvasEl);
      if (codes.length > 0 && codes[0].rawValue) {
        return codes[0].rawValue;
      }
    }

    if (typeof window.jsQR === 'function') {
      const imageData = this.ctx.getImageData(0, 0, this.canvasEl.width, this.canvasEl.height);
      const code = window.jsQR(imageData.data, imageData.width, imageData.height);
      if (code && code.data) {
        return code.data;
      }
    }

    throw new Error('No QR code was detected in the uploaded image.');
  }
}
