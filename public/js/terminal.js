/**
 * Terminal Handler
 * Frontend terminal emulator using xterm.js
 */

class TerminalHandler {
  constructor() {
    this.terminal = null;
    this.fitAddon = null;
    this.isOpen = false;
    this.isConnected = false;
    this.container = null;
    this.panel = null;
  }

  /**
   * Initialize the terminal
   */
  init() {
    this.container = document.getElementById('terminal-content');
    this.panel = document.getElementById('terminal-panel');

    if (!this.container || !this.panel) {
      console.warn('Terminal panel elements not found');
      return;
    }

    // Create xterm instance
    this.terminal = new Terminal({
      theme: {
        background: '#0d1117',
        foreground: '#c9d1d9',
        cursor: '#58a6ff',
        cursorAccent: '#0d1117',
        selection: 'rgba(56, 139, 253, 0.3)',
        black: '#484f58',
        red: '#ff7b72',
        green: '#3fb950',
        yellow: '#d29922',
        blue: '#58a6ff',
        magenta: '#bc8cff',
        cyan: '#39c5cf',
        white: '#b1bac4',
        brightBlack: '#6e7681',
        brightRed: '#ffa198',
        brightGreen: '#56d364',
        brightYellow: '#e3b341',
        brightBlue: '#79c0ff',
        brightMagenta: '#d2a8ff',
        brightCyan: '#56d4dd',
        brightWhite: '#f0f6fc'
      },
      fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
      fontSize: 13,
      lineHeight: 1.2,
      cursorBlink: true,
      cursorStyle: 'block',
      scrollback: 10000,
      allowProposedApi: true
    });

    // Load addons
    this.fitAddon = new FitAddon.FitAddon();
    this.terminal.loadAddon(this.fitAddon);

    if (window.WebLinksAddon) {
      this.terminal.loadAddon(new WebLinksAddon.WebLinksAddon());
    }

    // Open terminal in container
    this.terminal.open(this.container);

    // Handle user input
    this.terminal.onData((data) => {
      if (this.isConnected) {
        window.socketHandler.send('terminal:input', data);
      }
    });

    // Handle resize
    window.addEventListener('resize', () => {
      if (this.isOpen) {
        this.fit();
      }
    });

    // Setup UI event listeners
    this.setupUIListeners();

    // Setup socket event listeners
    this.setupSocketListeners();
  }

  /**
   * Setup UI event listeners
   */
  setupUIListeners() {
    const toggleBtn = document.getElementById('terminal-toggle');
    const clearBtn = document.getElementById('terminal-clear');

    if (toggleBtn) {
      toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggle();
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.clear();
      });
    }

    // Click on header to toggle
    const header = this.panel?.querySelector('.terminal-header');
    if (header) {
      header.addEventListener('click', () => this.toggle());
    }

    // Click on terminal content to focus
    if (this.container) {
      this.container.addEventListener('click', () => {
        if (this.terminal && this.isOpen) {
          this.terminal.focus();
        }
      });
    }
  }

  /**
   * Setup socket event listeners
   */
  setupSocketListeners() {
    window.socketHandler.on('terminal:output', (data) => {
      if (this.terminal) {
        this.terminal.write(data);
      }
    });

    window.socketHandler.on('terminal:ready', (data) => {
      this.isConnected = true;
      console.log('Terminal ready, PID:', data.pid);
      this.terminal.write('\r\n\x1b[32mTerminal connected\x1b[0m\r\n\r\n');
    });

    window.socketHandler.on('terminal:exit', (data) => {
      this.isConnected = false;
      this.terminal.write(`\r\n\x1b[33m[Process exited with code ${data.code}]\x1b[0m\r\n`);
    });

    window.socketHandler.on('terminal:error', (data) => {
      this.terminal.write(`\r\n\x1b[31mError: ${data.message}\x1b[0m\r\n`);
    });
  }

  /**
   * Connect to server terminal
   */
  connect(cwd) {
    if (!this.terminal) return;

    const { cols, rows } = this.terminal;
    window.socketHandler.send('terminal:create', { cols, rows, cwd });
  }

  /**
   * Disconnect from server terminal
   */
  disconnect() {
    window.socketHandler.send('terminal:destroy');
    this.isConnected = false;
  }

  /**
   * Fit terminal to container
   */
  fit() {
    if (!this.fitAddon || !this.isOpen) return;

    try {
      this.fitAddon.fit();
      const { cols, rows } = this.terminal;
      if (this.isConnected) {
        window.socketHandler.send('terminal:resize', { cols, rows });
      }
    } catch (e) {
      // Ignore fit errors
    }
  }

  /**
   * Toggle terminal panel
   */
  toggle() {
    this.isOpen = !this.isOpen;

    if (this.panel) {
      this.panel.classList.toggle('open', this.isOpen);
    }

    if (this.isOpen) {
      // Connect if not connected
      if (!this.isConnected && window.socketHandler.isConnected()) {
        const currentPath = window.app?.currentPath || null;
        this.connect(currentPath);
      }

      // Fit and focus after a short delay
      setTimeout(() => {
        this.fit();
        if (this.terminal) {
          this.terminal.focus();
        }
      }, 150);
    }
  }

  /**
   * Show terminal
   */
  show() {
    if (!this.isOpen) {
      this.toggle();
    }
  }

  /**
   * Hide terminal
   */
  hide() {
    if (this.isOpen) {
      this.toggle();
    }
  }

  /**
   * Clear terminal
   */
  clear() {
    if (this.terminal) {
      this.terminal.clear();
    }
  }

  /**
   * Write to terminal
   */
  write(text) {
    if (this.terminal) {
      this.terminal.write(text);
    }
  }

  /**
   * Focus terminal
   */
  focus() {
    if (this.terminal) {
      this.terminal.focus();
    }
  }

  /**
   * Check if terminal is open
   */
  isTerminalOpen() {
    return this.isOpen;
  }
}

// Create global instance
window.terminalHandler = new TerminalHandler();
