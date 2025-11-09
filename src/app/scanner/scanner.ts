import { Component, ViewChild } from '@angular/core';
import { ZXingScannerComponent, ZXingScannerModule } from '@zxing/ngx-scanner';
import { BrowserMultiFormatReader } from '@zxing/library';
import { HttpClient, HttpClientModule } from '@angular/common/http';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-scanner',
  standalone: true,
  imports: [CommonModule, ZXingScannerModule, HttpClientModule],
  templateUrl: './scanner.html',
  styleUrls: ['./scanner.css'],
})
export class Scanner {
  @ViewChild('scanner', { static: false }) scanner!: ZXingScannerComponent;

  devices: MediaDeviceInfo[] = [];
  currentDeviceIndex = 0;
  currentDevice: MediaDeviceInfo | undefined = undefined;
  hasCamera = false;
  lastScanned: string | null = null;

  // status feedback for last send attempt
  lastSendStatus: string | null = null;
  lastSendError = false;

  reader = new BrowserMultiFormatReader();

  // dedupe for repeated scan events
  private lastScanText: string | null = null;
  private lastScanTime = 0;
  private SCAN_DEBOUNCE_MS = 1200;

  // avoid overlapping sends
  private sending = false;
  // small cooldown between sends for same value (ms)
  private SEND_COOLDOWN_MS = 2000;
  private lastSentText: string | null = null;
  private lastSentTime = 0;

  // backend URL - change if needed
  private backendUrl = 'http://localhost:3000/guid/scan';

  constructor(private http: HttpClient) {}

  onCamerasFound(devices: MediaDeviceInfo[]) {
    this.devices = devices || [];
    this.hasCamera = this.devices.length > 0;
    if (this.hasCamera) {
      this.currentDevice = this.devices[this.currentDeviceIndex] || this.devices[0];
    } else {
      this.currentDevice = undefined;
    }
  }

  onCamerasNotFound() {
    this.hasCamera = false;
    this.devices = [];
    this.currentDevice = undefined;
    console.warn('No cameras found');
  }

  onPermissionResponse(hasPermission: boolean) {
    if (!hasPermission) console.warn('Camera permission denied');
  }

  toggleCameraList() {
    if (!this.devices?.length) return;
    this.currentDeviceIndex = (this.currentDeviceIndex + 1) % this.devices.length;
    this.currentDevice = this.devices[this.currentDeviceIndex];
  }

  selectDeviceByIndex(evt: Event) {
    const target = evt?.target as HTMLSelectElement | null;
    const value = target?.value;
    if (!value) return;
    const idx = parseInt(value, 10);
    if (!isNaN(idx) && this.devices[idx]) {
      this.currentDeviceIndex = idx;
      this.currentDevice = this.devices[idx];
    }
  }

  handleScan(result: string) {
    const now = Date.now();
    if (result === this.lastScanText && now - this.lastScanTime < this.SCAN_DEBOUNCE_MS) {
      // ignore duplicate scan
      return;
    }
    this.lastScanText = result;
    this.lastScanTime = now;

    console.log('scan result', result);
    this.lastScanned = result;

    // attempt auto-send (non-blocking)
    this.autoSendIfAllowed(result);
  }

  async onFilePicked(evt: Event) {
    const input = evt.target as HTMLInputElement;
    if (!input?.files || input.files.length === 0) return;
    const file = input.files[0];
    try {
      const result = await this.decodeFile(file);
      this.lastScanned = result;
      // auto-send decoded result
      this.autoSendIfAllowed(result);
    } catch (err) {
      console.error('decode image error', err);
      this.lastSendStatus = 'Could not decode QR from this image';
      this.lastSendError = true;
    } finally {
      input.value = '';
    }
  }

  decodeFile(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = async () => {
        const img = new Image();
        img.onload = async () => {
          try {
            const decodeResult = await this.reader.decodeFromImageElement(img);
            if (typeof decodeResult === 'string') {
              resolve(decodeResult);
            } else if (decodeResult && typeof (decodeResult as any).getText === 'function') {
              resolve((decodeResult as any).getText());
            } else if (decodeResult && (decodeResult as any).text) {
              resolve((decodeResult as any).text);
            } else {
              reject(new Error('No text found in decode result'));
            }
          } catch (e) {
            reject(e);
          }
        };
        img.onerror = (e) => reject(e);
        img.src = fr.result as string;
      };
      fr.onerror = (e) => reject(e);
      fr.readAsDataURL(file);
    });
  }

  // central auto-send helper: checks debounce, cooldown and sends
  private autoSendIfAllowed(text: string) {
    const now = Date.now();

    // don't send while a send is in progress
    if (this.sending) {
      console.debug('send in progress — skipping auto-send');
      return;
    }

    // if recently sent same text, skip
    if (text === this.lastSentText && now - this.lastSentTime < this.SEND_COOLDOWN_MS) {
      console.debug('recently sent same text — skipping auto-send');
      return;
    }

    // perform send
    this.sendScannedToBackend(text);
  }

  // send given scanned text to backend (updates status)
  private sendScannedToBackend(scannedText: string) {
    if (!scannedText) return;
    this.sending = true;
    this.lastSendStatus = 'Sending...';
    this.lastSendError = false;

    this.http.post(this.backendUrl, { guid: scannedText }).subscribe({
      next: () => {
        this.lastSendStatus = 'Sent to backend';
        this.lastSendError = false;
        this.lastSentText = scannedText;
        this.lastSentTime = Date.now();
        this.sending = false;
      },
      error: (err) => {
        console.error('Failed to send scanned guid', err);
        this.lastSendStatus = 'Failed to send to backend';
        this.lastSendError = true;
        this.sending = false;
      }
    });
  }
}
