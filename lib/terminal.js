/**
 * Terminal Manager
 * Manages PTY sessions for terminal emulation
 */

const pty = require('node-pty');
const os = require('os');

class TerminalManager {
  constructor() {
    this.sessions = new Map();
    // Use explicit path to avoid posix_spawnp issues
    this.shell = os.platform() === 'win32'
      ? 'powershell.exe'
      : '/bin/zsh';
  }

  /**
   * Create a new terminal session
   */
  createSession(socketId, options = {}) {
    // Destroy existing session if any
    this.destroySession(socketId);

    const { cols = 80, rows = 24, cwd = process.cwd() } = options;

    const ptyProcess = pty.spawn(this.shell, [], {
      name: 'xterm-256color',
      cols,
      rows,
      cwd,
      env: this.getSafeEnv()
    });

    this.sessions.set(socketId, {
      pty: ptyProcess,
      cwd
    });

    return ptyProcess;
  }

  /**
   * Write data to terminal
   */
  write(socketId, data) {
    const session = this.sessions.get(socketId);
    if (session && session.pty) {
      session.pty.write(data);
    }
  }

  /**
   * Resize terminal
   */
  resize(socketId, cols, rows) {
    const session = this.sessions.get(socketId);
    if (session && session.pty) {
      try {
        session.pty.resize(cols, rows);
      } catch (e) {
        // Ignore resize errors
      }
    }
  }

  /**
   * Destroy a terminal session
   */
  destroySession(socketId) {
    const session = this.sessions.get(socketId);
    if (session && session.pty) {
      try {
        session.pty.kill();
      } catch (e) {
        // Ignore kill errors
      }
      this.sessions.delete(socketId);
    }
  }

  /**
   * Get safe environment variables
   */
  getSafeEnv() {
    const { PATH, HOME, SHELL, LANG, USER, LOGNAME } = process.env;
    return {
      PATH,
      HOME,
      SHELL,
      LANG: LANG || 'en_US.UTF-8',
      USER,
      LOGNAME,
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor'
    };
  }

  /**
   * Get session count
   */
  getSessionCount() {
    return this.sessions.size;
  }

  /**
   * Destroy all sessions
   */
  destroyAll() {
    for (const socketId of this.sessions.keys()) {
      this.destroySession(socketId);
    }
  }
}

module.exports = { TerminalManager };
