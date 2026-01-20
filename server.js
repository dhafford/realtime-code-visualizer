#!/usr/bin/env node

/**
 * Code Visualizer Server
 * Real-time code visualization with Socket.io and Express
 */

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');

const { Scanner } = require('./lib/scanner');
const { Watcher } = require('./lib/watcher');
const { Differ } = require('./lib/differ');
const { TerminalManager } = require('./lib/terminal');
const { spawn } = require('child_process');

// Parse command line arguments
const args = process.argv.slice(2);
const isDev = args.includes('--dev');
const portArg = args.find(a => a.startsWith('--port='));
const PORT = portArg ? parseInt(portArg.split('=')[1]) : (process.env.PORT || 3333);

// Find the initial path argument (not a flag)
const initialPath = args.find(a => !a.startsWith('--') && !a.startsWith('-'));

// Initialize Express app
const app = express();
const server = http.createServer(app);

// Initialize Socket.io with CORS
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Enable CORS for development
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// State management
let scanner = null;
let watcher = null;
let currentScanPath = null;
let stats = {
  filesWatched: 0,
  changesDetected: 0,
  lastChange: null,
  scanning: false,
  watching: false
};

// Initialize differ
const differ = new Differ();

// Initialize terminal manager
const terminalManager = new TerminalManager();

// Claude Code session tracking
const claudeCodeSessions = new Map();

// REST API Endpoints

/**
 * GET /api/scan - Scan a repository
 */
app.get('/api/scan', async (req, res) => {
  const targetPath = req.query.path;

  if (!targetPath) {
    return res.status(400).json({ error: 'Path parameter is required' });
  }

  const absolutePath = path.resolve(targetPath);

  if (!fs.existsSync(absolutePath)) {
    return res.status(404).json({ error: 'Path does not exist' });
  }

  const pathStats = fs.statSync(absolutePath);
  if (!pathStats.isDirectory()) {
    return res.status(400).json({ error: 'Path must be a directory' });
  }

  try {
    stats.scanning = true;
    io.emit('scan:start', { path: absolutePath });

    scanner = new Scanner(absolutePath);

    // Progress callback
    scanner.onProgress((progress) => {
      io.emit('scan:progress', progress);
    });

    const result = await scanner.scan();

    currentScanPath = absolutePath;
    stats.scanning = false;
    stats.filesWatched = result.nodes.length;

    io.emit('scan:complete', result);

    res.json(result);
  } catch (error) {
    stats.scanning = false;
    io.emit('scan:error', { error: error.message });
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/file - Get file contents
 */
app.get('/api/file', async (req, res) => {
  const filePath = req.query.path;

  if (!filePath) {
    return res.status(400).json({ error: 'Path parameter is required' });
  }

  const absolutePath = path.resolve(filePath);

  if (!fs.existsSync(absolutePath)) {
    return res.status(404).json({ error: 'File does not exist' });
  }

  try {
    const fileStats = fs.statSync(absolutePath);

    if (fileStats.isDirectory()) {
      return res.status(400).json({ error: 'Path is a directory' });
    }

    // Check file size (limit to 1MB for preview)
    if (fileStats.size > 1024 * 1024) {
      return res.json({
        path: absolutePath,
        content: '// File too large to preview (>1MB)',
        size: fileStats.size,
        truncated: true
      });
    }

    const content = fs.readFileSync(absolutePath, 'utf-8');
    const extension = path.extname(absolutePath);

    res.json({
      path: absolutePath,
      name: path.basename(absolutePath),
      content,
      size: fileStats.size,
      modified: fileStats.mtime,
      extension,
      lineCount: content.split('\n').length
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/watch - Start watching a directory
 */
app.post('/api/watch', async (req, res) => {
  const { path: targetPath } = req.body;
  const watchPath = targetPath || currentScanPath;

  if (!watchPath) {
    return res.status(400).json({ error: 'Path is required or no scan has been performed' });
  }

  const absolutePath = path.resolve(watchPath);

  if (!fs.existsSync(absolutePath)) {
    return res.status(404).json({ error: 'Path does not exist' });
  }

  try {
    // Stop existing watcher if any
    if (watcher) {
      await watcher.stop();
    }

    watcher = new Watcher(absolutePath, differ);

    // Set up event handlers
    watcher.on('add', (data) => {
      stats.changesDetected++;
      stats.lastChange = new Date();
      io.emit('file:added', data);
    });

    watcher.on('change', (data) => {
      stats.changesDetected++;
      stats.lastChange = new Date();
      io.emit('file:changed', data);
    });

    watcher.on('unlink', (data) => {
      stats.changesDetected++;
      stats.lastChange = new Date();
      io.emit('file:removed', data);
    });

    watcher.on('error', (error) => {
      io.emit('watcher:error', { error: error.message });
    });

    await watcher.start();
    stats.watching = true;

    res.json({
      success: true,
      message: `Now watching ${absolutePath}`,
      path: absolutePath
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/unwatch - Stop watching
 */
app.post('/api/unwatch', async (req, res) => {
  if (!watcher) {
    return res.json({ success: true, message: 'No active watcher' });
  }

  try {
    await watcher.stop();
    watcher = null;
    stats.watching = false;

    res.json({ success: true, message: 'Stopped watching' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/stats - Get current statistics
 */
app.get('/api/stats', (req, res) => {
  res.json({
    ...stats,
    currentPath: currentScanPath,
    uptime: process.uptime()
  });
});

/**
 * GET /api/rescan - Rescan current directory and get updated graph
 */
app.get('/api/rescan', async (req, res) => {
  if (!currentScanPath) {
    return res.status(400).json({ error: 'No directory has been scanned yet' });
  }

  try {
    scanner = new Scanner(currentScanPath);
    const result = await scanner.scan();
    stats.filesWatched = result.nodes.length;

    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/claude-code/event - Receive Claude Code hook events
 */
app.post('/api/claude-code/event', (req, res) => {
  const { eventType, sessionId, toolName, toolInput, toolResponse, userPrompt, claudeReasoning, timestamp } = req.body;

  // Store session state
  claudeCodeSessions.set(sessionId, {
    lastActivity: timestamp || new Date().toISOString(),
    active: true
  });

  // Emit to all connected clients
  io.emit('claude-code:activity', {
    eventType,
    sessionId,
    toolName,
    toolInput,
    toolResponse,
    userPrompt,
    claudeReasoning,
    timestamp: timestamp || new Date().toISOString()
  });

  res.json({ success: true });
});

/**
 * GET /api/claude-code/sessions - Get active Claude Code sessions
 */
app.get('/api/claude-code/sessions', (req, res) => {
  const activeSessions = [];
  const now = Date.now();

  claudeCodeSessions.forEach((session, id) => {
    if (now - new Date(session.lastActivity).getTime() < 60000) {
      activeSessions.push({ id, ...session });
    }
  });

  res.json({ sessions: activeSessions, count: activeSessions.length });
});

// Socket.io connection handling
io.on('connection', (socket) => {
  console.log(`Client connected: ${socket.id}`);

  // Send current stats on connection
  socket.emit('stats', stats);

  // Handle client requesting file content
  socket.on('file:request', async (filePath) => {
    try {
      const absolutePath = path.resolve(filePath);
      if (fs.existsSync(absolutePath)) {
        const content = fs.readFileSync(absolutePath, 'utf-8');
        const fileStats = fs.statSync(absolutePath);
        socket.emit('file:content', {
          path: absolutePath,
          content,
          size: fileStats.size,
          modified: fileStats.mtime
        });
      }
    } catch (error) {
      socket.emit('error', { message: error.message });
    }
  });

  // Handle scan request via socket
  socket.on('scan:request', async (targetPath) => {
    try {
      const absolutePath = path.resolve(targetPath);

      if (!fs.existsSync(absolutePath)) {
        socket.emit('error', { message: 'Path does not exist' });
        return;
      }

      stats.scanning = true;
      io.emit('scan:start', { path: absolutePath });

      scanner = new Scanner(absolutePath);
      scanner.onProgress((progress) => {
        socket.emit('scan:progress', progress);
      });

      const result = await scanner.scan();

      currentScanPath = absolutePath;
      stats.scanning = false;
      stats.filesWatched = result.nodes.length;

      socket.emit('scan:complete', result);
    } catch (error) {
      stats.scanning = false;
      socket.emit('scan:error', { error: error.message });
    }
  });

  // Terminal events
  socket.on('terminal:create', (options) => {
    try {
      const pty = terminalManager.createSession(socket.id, {
        ...options,
        cwd: currentScanPath || process.cwd()
      });

      pty.onData((data) => {
        socket.emit('terminal:output', data);
      });

      pty.onExit(({ exitCode }) => {
        socket.emit('terminal:exit', { code: exitCode });
        terminalManager.destroySession(socket.id);
      });

      socket.emit('terminal:ready', { pid: pty.pid });
    } catch (error) {
      socket.emit('terminal:error', { message: error.message });
    }
  });

  socket.on('terminal:input', (data) => {
    terminalManager.write(socket.id, data);
  });

  socket.on('terminal:resize', ({ cols, rows }) => {
    terminalManager.resize(socket.id, cols, rows);
  });

  socket.on('terminal:destroy', () => {
    terminalManager.destroySession(socket.id);
  });

  // GitHub events
  socket.on('github:clone', (data) => {
    const { url, branch } = data;

    // Normalize URL
    let gitUrl = url;
    if (/^[\w.-]+\/[\w.-]+$/.test(url)) {
      gitUrl = `https://github.com/${url}.git`;
    } else if (!url.endsWith('.git')) {
      gitUrl = url + '.git';
    }

    // Extract repo name for target directory
    const repoName = gitUrl.split('/').pop().replace('.git', '');
    const targetPath = path.join(process.cwd(), repoName);

    socket.emit('github:clone:start', { url: gitUrl, targetPath });

    // Build git clone command
    const args = ['clone', '--progress'];
    if (branch) {
      args.push('--branch', branch);
    }
    args.push(gitUrl, targetPath);

    const git = spawn('git', args);
    let progress = 0;

    git.stderr.on('data', (data) => {
      const output = data.toString();
      // Parse git progress output
      const match = output.match(/(\d+)%/);
      if (match) {
        progress = parseInt(match[1]);
      }
      socket.emit('github:clone:progress', { message: output.trim(), progress });
    });

    git.stdout.on('data', (data) => {
      socket.emit('github:clone:progress', { message: data.toString().trim(), progress });
    });

    git.on('close', (code) => {
      if (code === 0) {
        socket.emit('github:clone:complete', { path: targetPath });
      } else {
        socket.emit('github:clone:error', { error: `Git clone failed with code ${code}` });
      }
    });

    git.on('error', (error) => {
      socket.emit('github:clone:error', { error: error.message });
    });
  });

  socket.on('disconnect', () => {
    console.log(`Client disconnected: ${socket.id}`);
    terminalManager.destroySession(socket.id);
  });
});

// Graceful shutdown
function shutdown() {
  console.log('\nShutting down gracefully...');

  // Destroy all terminal sessions
  terminalManager.destroyAll();

  if (watcher) {
    watcher.stop().then(() => {
      console.log('Watcher stopped');
    });
  }

  io.close(() => {
    console.log('Socket.io closed');
  });

  server.close(() => {
    console.log('HTTP server closed');
    process.exit(0);
  });

  // Force exit after 5 seconds
  setTimeout(() => {
    console.log('Forcing exit...');
    process.exit(1);
  }, 5000);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// Start server
server.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════════════════════════╗
║                   Code Visualizer                          ║
║        Real-time code visualization for Claude Code        ║
╠════════════════════════════════════════════════════════════╣
║  Server running at: http://localhost:${PORT}                   ║
║  ${isDev ? 'Mode: Development' : 'Mode: Production'}                                     ║
╚════════════════════════════════════════════════════════════╝
  `);

  // Auto-scan if path provided
  if (initialPath) {
    const absolutePath = path.resolve(initialPath);
    console.log(`Auto-scanning: ${absolutePath}`);

    if (fs.existsSync(absolutePath)) {
      scanner = new Scanner(absolutePath);
      scanner.scan().then((result) => {
        currentScanPath = absolutePath;
        stats.filesWatched = result.nodes.length;
        console.log(`Scanned ${result.nodes.length} files`);

        // Auto-start watcher
        watcher = new Watcher(absolutePath, differ);
        watcher.on('add', (data) => {
          stats.changesDetected++;
          stats.lastChange = new Date();
          io.emit('file:added', data);
        });
        watcher.on('change', (data) => {
          stats.changesDetected++;
          stats.lastChange = new Date();
          io.emit('file:changed', data);
        });
        watcher.on('unlink', (data) => {
          stats.changesDetected++;
          stats.lastChange = new Date();
          io.emit('file:removed', data);
        });
        watcher.start().then(() => {
          stats.watching = true;
          console.log('Watcher started');
        });
      }).catch((error) => {
        console.error('Auto-scan failed:', error.message);
      });
    } else {
      console.error(`Path does not exist: ${absolutePath}`);
    }
  }
});

module.exports = { app, server, io };
