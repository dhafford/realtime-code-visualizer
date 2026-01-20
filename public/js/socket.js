/**
 * Socket.io Client Handler
 * Manages WebSocket connection and real-time events
 */

class SocketHandler {
  constructor() {
    this.socket = null;
    this.connected = false;
    this.eventQueue = [];
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 10;
    this.listeners = new Map();
  }

  /**
   * Initialize socket connection
   */
  connect() {
    // Connect to the same host
    this.socket = io({
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      reconnectionAttempts: this.maxReconnectAttempts,
      timeout: 10000
    });

    this.setupEventHandlers();
    return this;
  }

  /**
   * Set up socket event handlers
   */
  setupEventHandlers() {
    // Connection events
    this.socket.on('connect', () => {
      console.log('Connected to server');
      this.connected = true;
      this.reconnectAttempts = 0;
      this.updateConnectionStatus('connected');
      this.emit('connected');

      // Process queued events
      this.processQueue();
    });

    this.socket.on('disconnect', (reason) => {
      console.log('Disconnected:', reason);
      this.connected = false;
      this.updateConnectionStatus('disconnected');
      this.emit('disconnected', reason);
    });

    this.socket.on('connect_error', (error) => {
      console.error('Connection error:', error);
      this.reconnectAttempts++;
      this.updateConnectionStatus('error');
      this.emit('error', error);
    });

    this.socket.on('reconnect', (attemptNumber) => {
      console.log('Reconnected after', attemptNumber, 'attempts');
      this.connected = true;
      this.updateConnectionStatus('connected');
      this.emit('reconnected', attemptNumber);
    });

    this.socket.on('reconnect_attempt', (attemptNumber) => {
      console.log('Reconnection attempt', attemptNumber);
      this.updateConnectionStatus('reconnecting');
    });

    // Application events
    this.socket.on('stats', (stats) => {
      this.emit('stats', stats);
    });

    this.socket.on('scan:start', (data) => {
      this.emit('scan:start', data);
    });

    this.socket.on('scan:progress', (data) => {
      this.emit('scan:progress', data);
    });

    this.socket.on('scan:complete', (data) => {
      this.emit('scan:complete', data);
    });

    this.socket.on('scan:error', (data) => {
      this.emit('scan:error', data);
    });

    this.socket.on('file:added', (data) => {
      this.emit('file:added', data);
    });

    this.socket.on('file:changed', (data) => {
      this.emit('file:changed', data);
    });

    this.socket.on('file:removed', (data) => {
      this.emit('file:removed', data);
    });

    this.socket.on('file:content', (data) => {
      this.emit('file:content', data);
    });

    this.socket.on('watcher:error', (data) => {
      this.emit('watcher:error', data);
    });

    this.socket.on('error', (data) => {
      this.emit('error', data);
    });

    // Terminal events
    this.socket.on('terminal:ready', (data) => {
      this.emit('terminal:ready', data);
    });

    this.socket.on('terminal:output', (data) => {
      this.emit('terminal:output', data);
    });

    this.socket.on('terminal:exit', (data) => {
      this.emit('terminal:exit', data);
    });

    this.socket.on('terminal:error', (data) => {
      this.emit('terminal:error', data);
    });

    // GitHub events
    this.socket.on('github:clone:start', (data) => {
      this.emit('github:clone:start', data);
    });

    this.socket.on('github:clone:progress', (data) => {
      this.emit('github:clone:progress', data);
    });

    this.socket.on('github:clone:complete', (data) => {
      this.emit('github:clone:complete', data);
    });

    this.socket.on('github:clone:error', (data) => {
      this.emit('github:clone:error', data);
    });

    // Claude Code events
    this.socket.on('claude-code:activity', (data) => {
      this.emit('claude-code:activity', data);
    });

    this.socket.on('claude-code:session', (data) => {
      this.emit('claude-code:session', data);
    });
  }

  /**
   * Update connection status in UI
   */
  updateConnectionStatus(status) {
    const statusEl = document.getElementById('connection-status');
    if (!statusEl) return;

    statusEl.className = 'connection-status ' + status;
    const textEl = statusEl.querySelector('.status-text');

    switch (status) {
      case 'connected':
        textEl.textContent = 'Connected';
        break;
      case 'disconnected':
        textEl.textContent = 'Disconnected';
        break;
      case 'reconnecting':
        textEl.textContent = 'Reconnecting...';
        break;
      case 'error':
        textEl.textContent = 'Connection Error';
        break;
      default:
        textEl.textContent = 'Connecting...';
    }
  }

  /**
   * Add event listener
   */
  on(event, callback) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }
    this.listeners.get(event).push(callback);
    return this;
  }

  /**
   * Remove event listener
   */
  off(event, callback) {
    if (!this.listeners.has(event)) return this;

    if (callback) {
      const callbacks = this.listeners.get(event);
      const index = callbacks.indexOf(callback);
      if (index > -1) {
        callbacks.splice(index, 1);
      }
    } else {
      this.listeners.delete(event);
    }
    return this;
  }

  /**
   * Emit event to listeners
   */
  emit(event, data) {
    if (!this.listeners.has(event)) return;

    for (const callback of this.listeners.get(event)) {
      try {
        callback(data);
      } catch (error) {
        console.error('Error in event listener:', error);
      }
    }
  }

  /**
   * Send event to server
   */
  send(event, data) {
    if (this.connected) {
      this.socket.emit(event, data);
    } else {
      // Queue event for when connection is restored
      this.eventQueue.push({ event, data });
    }
    return this;
  }

  /**
   * Process queued events
   */
  processQueue() {
    while (this.eventQueue.length > 0) {
      const { event, data } = this.eventQueue.shift();
      this.socket.emit(event, data);
    }
  }

  /**
   * Request scan via socket
   */
  requestScan(path) {
    this.send('scan:request', path);
  }

  /**
   * Request file content via socket
   */
  requestFile(path) {
    this.send('file:request', path);
  }

  /**
   * Disconnect from server
   */
  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
      this.connected = false;
    }
  }

  /**
   * Check if connected
   */
  isConnected() {
    return this.connected;
  }
}

// Create global instance
window.socketHandler = new SocketHandler();
