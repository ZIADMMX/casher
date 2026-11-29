'use strict';
const { logWarn } = require('../logger.service');
const { logInfo } = require('../logInfo');

/**
 * LanEventSubscriber
 * ------------------
 * Real-Time Client WebSocket Subscriber for Cashier Terminals.
 * Runs on Remote Cashier terminals to connect to the Master LAN Server over TLS/WSS.
 *
 * Key Capabilities:
 * 1. Automatic URL normalization (https://... -> wss://.../ws).
 * 2. Self-signed certificate resilience in local LAN environments.
 * 3. Exponential backoff auto-reconnect (1s, 2s, 4s, max 10s) on Wi-Fi drops.
 * 4. Dispatch received real-time events to:
 *    - Registered JS callbacks (for testing and direct service access)
 *    - Main Electron eventBus
 *    - Local Electron renderer windows (via IPC 'lan:realtime-event')
 * 5. Dormant in Standalone mode: zero network activity when not paired.
 */

const WebSocket = require('ws');

class LanEventSubscriber {
  constructor() {
    this.ws = null;
    this.targetBaseUrl = null;
    this.wsUrl = null;
    this.isConnected = false;
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this._isManuallyStopped = true;
    this._listeners = new Set();
  }

  /**
   * Convert HTTP/S Base URL into WSS WebSocket URL
   * e.g. https://192.168.1.10:5443 -> wss://192.168.1.10:5443/ws
   *
   * @param {string} baseUrl
   * @returns {string}
   */
  static normalizeWsUrl(baseUrl) {
    if (!baseUrl || typeof baseUrl !== 'string') return '';
    try {
      const parsed = new URL(baseUrl.trim());
      const protocol = parsed.protocol === 'http:' ? 'ws:' : 'wss:';
      const port = parsed.port || (protocol === 'ws:' ? '5000' : '5443');
      return `${protocol}//${parsed.hostname}:${port}/ws`;
    } catch {
      return '';
    }
  }

  /**
   * Start subscriber and connect to the Master LAN Server
   *
   * @param {string} baseUrl HTTPS or WSS address of Master LAN Server
   */
  start(baseUrl) {
    const wsUrl = LanEventSubscriber.normalizeWsUrl(baseUrl);
    if (!wsUrl) {
      this.stop();
      return;
    }

    // If already connected to the same URL, do nothing
    if (this.wsUrl === wsUrl && this.isConnected && this.ws && this.ws.readyState === WebSocket.OPEN) {
      return;
    }

    this.stop();
    this.targetBaseUrl = baseUrl;
    this.wsUrl = wsUrl;
    this._isManuallyStopped = false;
    this.reconnectAttempts = 0;

    this._connect();
  }

  /**
   * Internal connection routine
   *
   * @private
   */
  _connect() {
    if (this._isManuallyStopped || !this.wsUrl) return;

    try {
      this.ws = new WebSocket(this.wsUrl, {
        rejectUnauthorized: false, // Allow local self-signed LAN certificates
        handshakeTimeout: 5000,
      });

      this.ws.on('open', () => {
        this.isConnected = true;
        this.reconnectAttempts = 0;
        logInfo(`[LanEventSubscriber] ✅ Connected to Master Server WebSocket: ${this.wsUrl}`);
        this._dispatchInternal({ type: 'SUBSCRIBER_CONNECTED', data: { wsUrl: this.wsUrl } });
      });

      this.ws.on('message', (message) => {
        try {
          const parsed = JSON.parse(message.toString('utf8'));
          this._handleIncomingEvent(parsed);
        } catch {
          // Ignore malformed frames
        }
      });

      this.ws.on('close', () => {
        this.isConnected = false;
        if (!this._isManuallyStopped) {
          this._scheduleReconnect();
        }
      });

      this.ws.on('error', (err) => {
        this.isConnected = false;
        logWarn(`[LanEventSubscriber] WebSocket error:`, err?.message || err);
      });
    } catch (err) {
      this.isConnected = false;
      this._scheduleReconnect();
    }
  }

  /**
   * Handle parsed event from Master Server
   *
   * @private
   * @param {Object} event
   */
  _handleIncomingEvent(event) {
    if (!event || !event.type) return;

    // Dispatch to registered JS listeners
    for (const listener of this._listeners) {
      try {
        listener(event);
      } catch (err) {
        logWarn('[LanEventSubscriber] Listener error:', err);
      }
    }

    // Forward to local Electron renderer windows
    this._dispatchToLocalWindows(event);

    // Also notify internal eventBus if available
    try {
      const eventBus = require('../eventBus.service');
      eventBus.emit('lan:realtime-event', event);
    } catch {}
  }

  /**
   * Dispatch event to all local Electron renderer windows
   *
   * @private
   * @param {Object} event
   */
  _dispatchToLocalWindows(event) {
    try {
      const { BrowserWindow } = require('electron');
      const windows = BrowserWindow?.getAllWindows ? BrowserWindow.getAllWindows() : [];
      for (const win of windows) {
        if (win && !win.isDestroyed()) {
          win.webContents.send('lan:realtime-event', event);
        }
      }
    } catch {
      // Headless / non-electron environment
    }
  }

  /**
   * Dispatch internal subscriber state change
   *
   * @private
   * @param {Object} event
   */
  _dispatchInternal(event) {
    for (const listener of this._listeners) {
      try {
        listener(event);
      } catch {}
    }
  }

  /**
   * Exponential backoff reconnect
   *
   * @private
   */
  _scheduleReconnect() {
    if (this._isManuallyStopped) return;

    this.reconnectAttempts++;
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts - 1), 10000);

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
    }

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this._isManuallyStopped) {
        this._connect();
      }
    }, delay);

    if (this.reconnectTimer.unref) {
      this.reconnectTimer.unref();
    }
  }

  /**
   * Register a listener for incoming events
   *
   * @param {Function} callback
   * @returns {Function} Unsubscribe function
   */
  addListener(callback) {
    if (typeof callback === 'function') {
      this._listeners.add(callback);
    }
    return () => {
      this._listeners.delete(callback);
    };
  }

  /**
   * Stop subscriber and close connection
   */
  stop() {
    this._isManuallyStopped = true;
    this.isConnected = false;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.ws) {
      try {
        this.ws.terminate();
      } catch {}
      this.ws = null;
    }

    this.wsUrl = null;
    this.targetBaseUrl = null;
  }

  /**
   * Get current subscriber status
   */
  getStatus() {
    return {
      isConnected: this.isConnected,
      wsUrl: this.wsUrl,
      targetBaseUrl: this.targetBaseUrl,
      reconnectAttempts: this.reconnectAttempts,
      isStopped: this._isManuallyStopped,
    };
  }
}

// Global Singleton
const lanEventSubscriber = new LanEventSubscriber();

module.exports = lanEventSubscriber;
module.exports.LanEventSubscriber = LanEventSubscriber;
