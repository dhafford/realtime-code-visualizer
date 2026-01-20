/**
 * Code Visualizer Application
 * Main application logic and initialization
 */

class App {
  constructor() {
    // State
    this.currentPath = null;
    this.watching = false;
    this.changesCount = 0;

    // Elements
    this.pathInput = document.getElementById('path-input');
    this.scanBtn = document.getElementById('scan-btn');

    // Layout buttons
    this.layoutForce = document.getElementById('layout-force');
    this.layoutRadial = document.getElementById('layout-radial');
    this.layoutHierarchical = document.getElementById('layout-hierarchical');

    // Initialize
    this.init();
  }

  /**
   * Initialize the application
   */
  init() {
    // Set up socket connection
    window.socketHandler.connect();
    this.setupSocketListeners();

    // Set up UI event listeners
    this.setupUIListeners();

    // Set up keyboard shortcuts
    this.setupKeyboardShortcuts();

    // Check for auto-scan from server
    this.checkInitialScan();

    // Initialize new handlers
    if (window.terminalHandler) {
      window.terminalHandler.init();
    }
    if (window.githubHandler) {
      window.githubHandler.init();
    }
    if (window.claudeActivityHandler) {
      window.claudeActivityHandler.init();
    }
  }

  /**
   * Set up socket event listeners
   */
  setupSocketListeners() {
    const socket = window.socketHandler;

    // Connection events
    socket.on('connected', () => {
      console.log('Socket connected');
    });

    socket.on('disconnected', (reason) => {
      window.ui.showToast('warning', 'Disconnected', reason);
    });

    socket.on('reconnected', () => {
      window.ui.showToast('success', 'Reconnected', 'Connection restored');
    });

    // Stats update
    socket.on('stats', (stats) => {
      window.ui.updateStats(
        stats.filesWatched,
        window.graph.getLinkCount(),
        stats.changesDetected
      );
      this.changesCount = stats.changesDetected;
    });

    // Scan events
    socket.on('scan:start', (data) => {
      window.ui.showLoading('Scanning ' + data.path);
      this.currentPath = data.path;
      this.pathInput.value = data.path;
    });

    socket.on('scan:progress', (progress) => {
      const percent = Math.round((progress.current / progress.total) * 100);
      window.ui.updateProgress(percent, progress.message);
    });

    socket.on('scan:complete', (data) => {
      window.ui.hideLoading();
      window.graph.setData(data);
      window.ui.updateStats(data.nodes.length, data.edges.length, this.changesCount);
      window.ui.showToast('success', 'Scan Complete', `${data.nodes.length} files, ${data.edges.length} connections`);

      // Auto-start watching
      this.startWatching();
    });

    socket.on('scan:error', (data) => {
      window.ui.hideLoading();
      window.ui.showToast('error', 'Scan Error', data.error);
    });

    // File change events
    socket.on('file:added', (data) => {
      console.log('File added:', data.path);
      this.changesCount++;
      window.graph.addNode(data);
      window.ui.addLogEntry('add', data);
      window.ui.updateStats(window.graph.getNodeCount(), window.graph.getLinkCount(), this.changesCount);
      window.ui.showToast('success', 'File Added', data.path, 2000);
    });

    socket.on('file:changed', (data) => {
      console.log('File changed:', data.path);
      this.changesCount++;
      window.graph.updateNode(data);
      window.ui.addLogEntry('change', data);
      window.ui.updateStats(window.graph.getNodeCount(), window.graph.getLinkCount(), this.changesCount);

      // Show diff if side panel is open with this file
      if (window.ui.currentFile && window.ui.currentFile.path === data.path && data.diff) {
        window.ui.showDiffView(data.diff);
      }

      window.ui.showToast('warning', 'File Modified', data.path, 2000);
    });

    socket.on('file:removed', (data) => {
      console.log('File removed:', data.path);
      this.changesCount++;
      window.graph.removeNode(data.path);
      window.ui.addLogEntry('unlink', data);
      window.ui.updateStats(window.graph.getNodeCount(), window.graph.getLinkCount(), this.changesCount);
      window.ui.showToast('error', 'File Deleted', data.path, 2000);
    });

    // Watcher events
    socket.on('watcher:error', (data) => {
      window.ui.showToast('error', 'Watcher Error', data.error);
    });

    // General errors
    socket.on('error', (data) => {
      window.ui.showToast('error', 'Error', data.message);
    });
  }

  /**
   * Set up UI event listeners
   */
  setupUIListeners() {
    // Scan button
    this.scanBtn.addEventListener('click', () => {
      this.scan();
    });

    // Path input enter key
    this.pathInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        this.scan();
      }
    });

    // Layout buttons
    this.layoutForce.addEventListener('click', () => {
      this.setLayout('force');
    });

    this.layoutRadial.addEventListener('click', () => {
      this.setLayout('radial');
    });

    this.layoutHierarchical.addEventListener('click', () => {
      this.setLayout('hierarchical');
    });
  }

  /**
   * Set up keyboard shortcuts
   */
  setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      // Ignore when typing in inputs
      if (this.isInputFocused()) return;

      // Handle shortcuts
      switch (e.key) {
        case ' ':
          e.preventDefault();
          this.toggleSimulation();
          break;

        case 'r':
        case 'R':
          if (!e.ctrlKey && !e.metaKey) {
            window.graph.resetZoom();
          }
          break;

        case 'f':
        case 'F':
          if (!e.ctrlKey && !e.metaKey) {
            const selected = window.graph.getSelectedNode();
            if (selected) {
              window.graph.focusOnNode(selected);
            }
          }
          break;

        case 's':
        case 'S':
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            this.rescan();
          } else {
            window.ui.toggleSidePanel();
          }
          break;

        case 'l':
        case 'L':
          window.ui.toggleActivityLog();
          break;

        case 't':
        case 'T':
          if (window.terminalHandler) {
            window.terminalHandler.toggle();
          }
          break;

        case 'c':
        case 'C':
          if (!e.ctrlKey && !e.metaKey && window.claudeActivityHandler) {
            window.claudeActivityHandler.toggle();
          }
          break;

        case '?':
          window.ui.showShortcutsModal();
          break;

        case 'Escape':
          window.ui.closeSidePanel();
          window.ui.closeShortcutsModal();
          window.search.clearSearch();
          if (window.terminalHandler) {
            window.terminalHandler.hide();
          }
          if (window.claudeActivityHandler) {
            window.claudeActivityHandler.hide();
          }
          if (window.githubHandler) {
            window.githubHandler.hideModal();
          }
          break;

        case '+':
        case '=':
          window.graph.zoomIn();
          break;

        case '-':
          window.graph.zoomOut();
          break;
      }
    });
  }

  /**
   * Check if any input element is focused
   */
  isInputFocused() {
    const active = document.activeElement;
    return active && (
      active.tagName === 'INPUT' ||
      active.tagName === 'TEXTAREA' ||
      active.contentEditable === 'true'
    );
  }

  /**
   * Check for initial scan from server
   */
  async checkInitialScan() {
    try {
      const response = await fetch('/api/stats');
      const stats = await response.json();

      if (stats.currentPath) {
        this.currentPath = stats.currentPath;
        this.pathInput.value = stats.currentPath;
        this.changesCount = stats.changesDetected;

        // Fetch current graph data
        const scanResponse = await fetch(`/api/rescan`);
        if (scanResponse.ok) {
          const data = await scanResponse.json();
          window.graph.setData(data);
          window.ui.updateStats(data.nodes.length, data.edges.length, this.changesCount);
        }
      }
    } catch (error) {
      console.log('No initial scan available');
    }
  }

  /**
   * Scan a directory
   */
  async scan() {
    const path = this.pathInput.value.trim();

    if (!path) {
      window.ui.showToast('warning', 'Path Required', 'Please enter a directory path');
      return;
    }

    try {
      window.ui.showLoading('Scanning ' + path);

      const response = await fetch(`/api/scan?path=${encodeURIComponent(path)}`);
      const data = await response.json();

      if (response.ok) {
        this.currentPath = path;
        window.graph.setData(data);
        window.ui.hideLoading();
        window.ui.updateStats(data.nodes.length, data.edges.length, 0);
        window.ui.showToast('success', 'Scan Complete', `${data.nodes.length} files, ${data.edges.length} connections`);

        // Start watching
        this.startWatching();
      } else {
        window.ui.hideLoading();
        window.ui.showToast('error', 'Scan Error', data.error);
      }
    } catch (error) {
      window.ui.hideLoading();
      window.ui.showToast('error', 'Scan Error', error.message);
    }
  }

  /**
   * Rescan current directory
   */
  async rescan() {
    if (!this.currentPath) {
      window.ui.showToast('warning', 'No Path', 'No directory has been scanned yet');
      return;
    }

    try {
      window.ui.showLoading('Rescanning...');

      const response = await fetch('/api/rescan');
      const data = await response.json();

      if (response.ok) {
        window.graph.setData(data);
        window.ui.hideLoading();
        window.ui.updateStats(data.nodes.length, data.edges.length, this.changesCount);
        window.ui.showToast('success', 'Rescan Complete', `${data.nodes.length} files`);
      } else {
        window.ui.hideLoading();
        window.ui.showToast('error', 'Rescan Error', data.error);
      }
    } catch (error) {
      window.ui.hideLoading();
      window.ui.showToast('error', 'Rescan Error', error.message);
    }
  }

  /**
   * Start watching the directory
   */
  async startWatching() {
    if (!this.currentPath || this.watching) return;

    try {
      const response = await fetch('/api/watch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: this.currentPath })
      });

      const data = await response.json();

      if (response.ok) {
        this.watching = true;
        console.log('Watching started:', data.path);
      } else {
        console.error('Failed to start watching:', data.error);
      }
    } catch (error) {
      console.error('Failed to start watching:', error);
    }
  }

  /**
   * Stop watching
   */
  async stopWatching() {
    if (!this.watching) return;

    try {
      const response = await fetch('/api/unwatch', {
        method: 'POST'
      });

      if (response.ok) {
        this.watching = false;
        console.log('Watching stopped');
      }
    } catch (error) {
      console.error('Failed to stop watching:', error);
    }
  }

  /**
   * Toggle graph simulation
   */
  toggleSimulation() {
    const running = window.graph.toggleSimulation();
    window.ui.showToast('info', running ? 'Simulation Resumed' : 'Simulation Paused');
  }

  /**
   * Set graph layout
   */
  setLayout(type) {
    // Update button states
    this.layoutForce.classList.toggle('active', type === 'force');
    this.layoutRadial.classList.toggle('active', type === 'radial');
    this.layoutHierarchical.classList.toggle('active', type === 'hierarchical');

    // Apply layout
    window.graph.setLayout(type);
  }

  /**
   * Get current path
   */
  getCurrentPath() {
    return this.currentPath;
  }

  /**
   * Check if watching
   */
  isWatching() {
    return this.watching;
  }
}

// Initialize application when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  window.app = new App();
});
