/**
 * Codebase Scanner
 * Recursively scans a directory and builds a dependency graph
 */

const fs = require('fs');
const path = require('path');
const { glob } = require('glob');
const { minimatch } = require('minimatch');
const { Parser } = require('./parser');

// Default patterns to ignore
const DEFAULT_IGNORED = [
  'node_modules/**',
  '.git/**',
  'dist/**',
  'build/**',
  '__pycache__/**',
  '.venv/**',
  'venv/**',
  '.env/**',
  'env/**',
  '.idea/**',
  '.vscode/**',
  '*.min.js',
  '*.min.css',
  '*.map',
  '.DS_Store',
  'Thumbs.db',
  '*.lock',
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  '.cache/**',
  'coverage/**',
  '.nyc_output/**',
  '.pytest_cache/**',
  '.tox/**',
  '*.pyc',
  '*.pyo',
  '*.class',
  '*.o',
  '*.obj',
  '*.exe',
  '*.dll',
  '*.so',
  '*.dylib',
  'target/**',
  'vendor/**',
  'bower_components/**'
];

// File extensions to process for imports
const SUPPORTED_EXTENSIONS = [
  '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.c', '.cpp', '.h', '.hpp',
  '.rb',
  '.php'
];

// All extensions to include as nodes
const ALL_CODE_EXTENSIONS = [
  ...SUPPORTED_EXTENSIONS,
  '.css', '.scss', '.sass', '.less',
  '.html', '.htm', '.vue', '.svelte',
  '.json', '.yaml', '.yml', '.toml',
  '.md', '.mdx',
  '.sql',
  '.sh', '.bash', '.zsh',
  '.xml',
  '.graphql', '.gql'
];

class Scanner {
  constructor(rootPath, options = {}) {
    this.rootPath = path.resolve(rootPath);
    this.options = {
      ignored: [...DEFAULT_IGNORED, ...(options.ignored || [])],
      maxFiles: options.maxFiles || 10000,
      maxFileSize: options.maxFileSize || 1024 * 1024, // 1MB
      followSymlinks: options.followSymlinks || false,
      ...options
    };
    this.parser = new Parser(this.rootPath);
    this.progressCallback = null;
    this.gitignorePatterns = [];
  }

  /**
   * Set progress callback
   */
  onProgress(callback) {
    this.progressCallback = callback;
  }

  /**
   * Load .gitignore patterns
   */
  loadGitignore() {
    const gitignorePath = path.join(this.rootPath, '.gitignore');
    if (fs.existsSync(gitignorePath)) {
      try {
        const content = fs.readFileSync(gitignorePath, 'utf-8');
        this.gitignorePatterns = content
          .split('\n')
          .map(line => line.trim())
          .filter(line => line && !line.startsWith('#'))
          .map(pattern => {
            // Convert gitignore patterns to glob patterns
            if (pattern.startsWith('/')) {
              return pattern.slice(1);
            }
            if (!pattern.includes('/')) {
              return `**/${pattern}`;
            }
            return pattern;
          });
      } catch (error) {
        console.warn('Failed to load .gitignore:', error.message);
      }
    }
  }

  /**
   * Check if a path should be ignored
   */
  shouldIgnore(relativePath) {
    const allPatterns = [...this.options.ignored, ...this.gitignorePatterns];

    for (const pattern of allPatterns) {
      if (minimatch(relativePath, pattern, { dot: true })) {
        return true;
      }
    }
    return false;
  }

  /**
   * Scan the directory and return the graph data
   */
  async scan() {
    this.loadGitignore();

    const startTime = Date.now();
    const nodes = [];
    const edges = [];
    const nodeMap = new Map();
    const directoryMap = new Map();

    // Get all files using glob
    const allFiles = await glob('**/*', {
      cwd: this.rootPath,
      nodir: true,
      dot: false,
      absolute: false,
      follow: this.options.followSymlinks
    });

    // Filter files
    const files = allFiles.filter(file => {
      if (this.shouldIgnore(file)) return false;

      const ext = path.extname(file).toLowerCase();
      if (ALL_CODE_EXTENSIONS.length > 0 && !ALL_CODE_EXTENSIONS.includes(ext)) {
        // Include files without extension if they look like code
        if (ext === '') {
          const basename = path.basename(file);
          const codeFiles = ['Makefile', 'Dockerfile', 'Vagrantfile', 'Rakefile', 'Gemfile'];
          return codeFiles.includes(basename);
        }
        return false;
      }
      return true;
    });

    // Limit files if needed
    const limitedFiles = files.slice(0, this.options.maxFiles);
    const totalFiles = limitedFiles.length;

    this.emitProgress({
      phase: 'scanning',
      current: 0,
      total: totalFiles,
      message: `Found ${totalFiles} files to scan`
    });

    // Process each file
    for (let i = 0; i < limitedFiles.length; i++) {
      const relativePath = limitedFiles[i];
      const absolutePath = path.join(this.rootPath, relativePath);

      try {
        const stats = fs.statSync(absolutePath);
        const extension = path.extname(relativePath).toLowerCase();
        const directory = path.dirname(relativePath);

        // Track directories
        if (!directoryMap.has(directory)) {
          directoryMap.set(directory, {
            path: directory,
            fileCount: 0,
            totalSize: 0
          });
        }
        const dirInfo = directoryMap.get(directory);
        dirInfo.fileCount++;
        dirInfo.totalSize += stats.size;

        // Create node
        const nodeId = relativePath;
        const node = {
          id: nodeId,
          path: relativePath,
          absolutePath,
          name: path.basename(relativePath),
          extension,
          directory,
          size: stats.size,
          modified: stats.mtime.toISOString(),
          lineCount: 0,
          imports: [],
          exports: []
        };

        // Get line count for text files
        if (stats.size < this.options.maxFileSize) {
          try {
            const content = fs.readFileSync(absolutePath, 'utf-8');
            node.lineCount = content.split('\n').length;
          } catch (e) {
            // Binary file, skip line count
          }
        }

        nodes.push(node);
        nodeMap.set(nodeId, node);

        // Emit progress every 50 files
        if (i % 50 === 0) {
          this.emitProgress({
            phase: 'scanning',
            current: i + 1,
            total: totalFiles,
            message: `Scanned ${i + 1}/${totalFiles} files`,
            currentFile: relativePath
          });
        }
      } catch (error) {
        console.warn(`Failed to process ${relativePath}:`, error.message);
      }
    }

    // Parse imports and build edges
    this.emitProgress({
      phase: 'parsing',
      current: 0,
      total: totalFiles,
      message: 'Parsing imports...'
    });

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const ext = node.extension.toLowerCase();

      if (SUPPORTED_EXTENSIONS.includes(ext)) {
        try {
          const absolutePath = path.join(this.rootPath, node.path);
          const stats = fs.statSync(absolutePath);

          if (stats.size < this.options.maxFileSize) {
            const content = fs.readFileSync(absolutePath, 'utf-8');
            const parseResult = this.parser.parse(content, node.path, ext);

            node.imports = parseResult.imports;
            node.exports = parseResult.exports;

            // Create edges for resolved imports
            for (const imp of parseResult.imports) {
              if (imp.resolved && nodeMap.has(imp.resolved)) {
                edges.push({
                  source: node.id,
                  target: imp.resolved,
                  type: imp.type || 'static',
                  importName: imp.name
                });
              }
            }
          }
        } catch (error) {
          // Skip files that can't be parsed
        }
      }

      // Emit progress every 100 files
      if (i % 100 === 0) {
        this.emitProgress({
          phase: 'parsing',
          current: i + 1,
          total: nodes.length,
          message: `Parsed ${i + 1}/${nodes.length} files`
        });
      }
    }

    const endTime = Date.now();
    const duration = endTime - startTime;

    // Build stats
    const stats = {
      totalFiles: nodes.length,
      totalEdges: edges.length,
      totalSize: nodes.reduce((sum, n) => sum + n.size, 0),
      totalLines: nodes.reduce((sum, n) => sum + n.lineCount, 0),
      directories: directoryMap.size,
      scanDuration: duration,
      filesByType: this.groupByExtension(nodes),
      truncated: files.length > this.options.maxFiles
    };

    this.emitProgress({
      phase: 'complete',
      current: totalFiles,
      total: totalFiles,
      message: `Scan complete: ${nodes.length} files, ${edges.length} connections`
    });

    return {
      nodes,
      edges,
      stats,
      rootPath: this.rootPath,
      directories: Array.from(directoryMap.values())
    };
  }

  /**
   * Group nodes by extension
   */
  groupByExtension(nodes) {
    const groups = {};
    for (const node of nodes) {
      const ext = node.extension || 'none';
      if (!groups[ext]) {
        groups[ext] = { count: 0, size: 0 };
      }
      groups[ext].count++;
      groups[ext].size += node.size;
    }
    return groups;
  }

  /**
   * Emit progress update
   */
  emitProgress(progress) {
    if (this.progressCallback) {
      this.progressCallback(progress);
    }
  }
}

module.exports = { Scanner, DEFAULT_IGNORED, SUPPORTED_EXTENSIONS };
