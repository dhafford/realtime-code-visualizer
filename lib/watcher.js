/**
 * File System Watcher
 * Watches for file changes and emits events with diff information
 */

const chokidar = require('chokidar');
const fs = require('fs');
const path = require('path');
const EventEmitter = require('events');
const { minimatch } = require('minimatch');

// Default patterns to ignore
const DEFAULT_IGNORED = [
  '**/node_modules/**',
  '**/.git/**',
  '**/dist/**',
  '**/build/**',
  '**/__pycache__/**',
  '**/.venv/**',
  '**/venv/**',
  '**/.env/**',
  '**/env/**',
  '**/.idea/**',
  '**/.vscode/**',
  '**/*.min.js',
  '**/*.min.css',
  '**/*.map',
  '**/.DS_Store',
  '**/Thumbs.db',
  '**/*.lock',
  '**/package-lock.json',
  '**/yarn.lock',
  '**/pnpm-lock.yaml',
  '**/.cache/**',
  '**/coverage/**',
  '**/.nyc_output/**',
  '**/.pytest_cache/**',
  '**/.tox/**',
  '**/*.pyc',
  '**/*.pyo',
  '**/*.class',
  '**/*.o',
  '**/*.obj',
  '**/*.exe',
  '**/*.dll',
  '**/*.so',
  '**/*.dylib',
  '**/target/**',
  '**/vendor/**',
  '**/bower_components/**'
];

// File extensions to watch
const WATCHED_EXTENSIONS = [
  '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.c', '.cpp', '.h', '.hpp',
  '.rb',
  '.php',
  '.css', '.scss', '.sass', '.less',
  '.html', '.htm', '.vue', '.svelte',
  '.json', '.yaml', '.yml', '.toml',
  '.md', '.mdx',
  '.sql',
  '.sh', '.bash', '.zsh',
  '.xml',
  '.graphql', '.gql'
];

class Watcher extends EventEmitter {
  constructor(rootPath, differ, options = {}) {
    super();
    this.rootPath = path.resolve(rootPath);
    this.differ = differ;
    this.options = {
      ignored: [...DEFAULT_IGNORED, ...(options.ignored || [])],
      debounceMs: options.debounceMs || 100,
      maxFileSize: options.maxFileSize || 1024 * 1024, // 1MB
      persistent: options.persistent !== false,
      ...options
    };

    this.watcher = null;
    this.fileContents = new Map(); // Store previous file contents for diffs
    this.debounceTimers = new Map(); // Debounce timers per file
    this.isRunning = false;
  }

  /**
   * Start watching the directory
   */
  async start() {
    if (this.isRunning) {
      return;
    }

    return new Promise((resolve, reject) => {
      try {
        this.watcher = chokidar.watch(this.rootPath, {
          ignored: (filePath, stats) => this.shouldIgnore(filePath),
          persistent: this.options.persistent,
          ignoreInitial: true,
          followSymlinks: false,
          depth: 99,
          awaitWriteFinish: {
            stabilityThreshold: 100,
            pollInterval: 100
          },
          usePolling: false,
          interval: 100,
          binaryInterval: 300
        });

        this.watcher
          .on('add', (filePath) => this.handleAdd(filePath))
          .on('change', (filePath) => this.handleChange(filePath))
          .on('unlink', (filePath) => this.handleUnlink(filePath))
          .on('error', (error) => this.emit('error', error))
          .on('ready', () => {
            this.isRunning = true;
            this.emit('ready');
            resolve();
          });
      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Stop watching
   */
  async stop() {
    if (!this.watcher) {
      return;
    }

    // Clear all debounce timers
    for (const timer of this.debounceTimers.values()) {
      clearTimeout(timer);
    }
    this.debounceTimers.clear();

    await this.watcher.close();
    this.watcher = null;
    this.isRunning = false;
    this.fileContents.clear();
    this.emit('stopped');
  }

  /**
   * Check if a file should be ignored
   */
  shouldIgnore(filePath) {
    const relativePath = path.relative(this.rootPath, filePath);

    // Check extension
    const ext = path.extname(filePath).toLowerCase();
    if (ext && !WATCHED_EXTENSIONS.includes(ext)) {
      // Allow files without extension that are known code files
      const basename = path.basename(filePath);
      const codeFiles = ['Makefile', 'Dockerfile', 'Vagrantfile', 'Rakefile', 'Gemfile'];
      if (!codeFiles.includes(basename)) {
        return true;
      }
    }

    // Check ignore patterns
    for (const pattern of this.options.ignored) {
      if (minimatch(relativePath, pattern, { dot: true }) ||
          minimatch(filePath, pattern, { dot: true })) {
        return true;
      }
    }

    return false;
  }

  /**
   * Handle file added
   */
  handleAdd(filePath) {
    this.debounce(filePath, () => {
      const relativePath = path.relative(this.rootPath, filePath);

      try {
        const stats = fs.statSync(filePath);
        const extension = path.extname(filePath).toLowerCase();

        let content = null;
        let lineCount = 0;

        if (stats.size < this.options.maxFileSize) {
          try {
            content = fs.readFileSync(filePath, 'utf-8');
            lineCount = content.split('\n').length;
            this.fileContents.set(filePath, content);
          } catch (e) {
            // Binary file
          }
        }

        this.emit('add', {
          type: 'add',
          path: relativePath,
          absolutePath: filePath,
          name: path.basename(filePath),
          extension,
          directory: path.dirname(relativePath),
          size: stats.size,
          modified: stats.mtime.toISOString(),
          lineCount,
          timestamp: new Date().toISOString()
        });
      } catch (error) {
        this.emit('error', error);
      }
    });
  }

  /**
   * Handle file changed
   */
  handleChange(filePath) {
    this.debounce(filePath, () => {
      const relativePath = path.relative(this.rootPath, filePath);

      try {
        const stats = fs.statSync(filePath);
        const extension = path.extname(filePath).toLowerCase();

        let content = null;
        let lineCount = 0;
        let diff = null;

        if (stats.size < this.options.maxFileSize) {
          try {
            content = fs.readFileSync(filePath, 'utf-8');
            lineCount = content.split('\n').length;

            // Generate diff if we have previous content
            const previousContent = this.fileContents.get(filePath);
            if (previousContent && this.differ) {
              diff = this.differ.generateDiff(previousContent, content, relativePath);
            }

            // Store new content
            this.fileContents.set(filePath, content);
          } catch (e) {
            // Binary file
          }
        }

        this.emit('change', {
          type: 'change',
          path: relativePath,
          absolutePath: filePath,
          name: path.basename(filePath),
          extension,
          directory: path.dirname(relativePath),
          size: stats.size,
          modified: stats.mtime.toISOString(),
          lineCount,
          diff,
          timestamp: new Date().toISOString()
        });
      } catch (error) {
        this.emit('error', error);
      }
    });
  }

  /**
   * Handle file deleted
   */
  handleUnlink(filePath) {
    this.debounce(filePath, () => {
      const relativePath = path.relative(this.rootPath, filePath);
      const extension = path.extname(filePath).toLowerCase();

      // Remove from content cache
      this.fileContents.delete(filePath);

      this.emit('unlink', {
        type: 'unlink',
        path: relativePath,
        absolutePath: filePath,
        name: path.basename(filePath),
        extension,
        directory: path.dirname(relativePath),
        timestamp: new Date().toISOString()
      });
    });
  }

  /**
   * Debounce file events
   */
  debounce(filePath, callback) {
    // Clear existing timer for this file
    if (this.debounceTimers.has(filePath)) {
      clearTimeout(this.debounceTimers.get(filePath));
    }

    // Set new timer
    const timer = setTimeout(() => {
      this.debounceTimers.delete(filePath);
      callback();
    }, this.options.debounceMs);

    this.debounceTimers.set(filePath, timer);
  }

  /**
   * Preload file contents for diffing
   */
  async preloadContent(filePath) {
    try {
      const stats = fs.statSync(filePath);
      if (stats.size < this.options.maxFileSize) {
        const content = fs.readFileSync(filePath, 'utf-8');
        this.fileContents.set(filePath, content);
      }
    } catch (error) {
      // Ignore errors
    }
  }

  /**
   * Get watched paths count
   */
  getWatchedCount() {
    if (!this.watcher) return 0;
    const watched = this.watcher.getWatched();
    let count = 0;
    for (const dir in watched) {
      count += watched[dir].length;
    }
    return count;
  }
}

module.exports = { Watcher, DEFAULT_IGNORED, WATCHED_EXTENSIONS };
