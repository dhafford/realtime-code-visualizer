/**
 * UI Components Handler
 * Manages panels, modals, toasts, and other UI elements
 */

class UIHandler {
  constructor() {
    // Elements
    this.sidePanel = document.getElementById('side-panel');
    this.panelContent = document.getElementById('panel-content');
    this.panelTitle = document.getElementById('panel-title');
    this.activityLog = document.getElementById('activity-log');
    this.logContent = document.getElementById('log-content');
    this.logEntries = document.getElementById('log-entries');
    this.logEmpty = document.getElementById('log-empty');
    this.logCount = document.getElementById('log-count');
    this.toastContainer = document.getElementById('toast-container');
    this.shortcutsModal = document.getElementById('shortcuts-modal');
    this.legend = document.getElementById('legend');

    // State
    this.currentFile = null;
    this.logItems = [];
    this.maxLogItems = 100;

    // Initialize
    this.init();
  }

  /**
   * Initialize UI handlers
   */
  init() {
    // Side panel close
    document.getElementById('panel-close').addEventListener('click', () => {
      this.closeSidePanel();
    });

    // Activity log toggle
    document.getElementById('log-toggle').addEventListener('click', () => {
      this.toggleActivityLog();
    });

    document.querySelector('.log-header').addEventListener('click', (e) => {
      if (e.target.closest('.log-header-right')) return;
      this.toggleActivityLog();
    });

    // Log controls
    document.getElementById('log-clear').addEventListener('click', () => {
      this.clearLog();
    });

    document.getElementById('log-export').addEventListener('click', () => {
      this.exportLog();
    });

    document.getElementById('log-filter').addEventListener('change', (e) => {
      this.filterLog(e.target.value);
    });

    // Legend toggle
    document.getElementById('legend-toggle').addEventListener('click', () => {
      this.legend.classList.toggle('collapsed');
    });

    // Shortcuts modal
    document.getElementById('shortcuts-modal-close').addEventListener('click', () => {
      this.closeShortcutsModal();
    });

    document.querySelector('.modal-backdrop')?.addEventListener('click', () => {
      this.closeShortcutsModal();
    });

    // Node selection listener
    window.addEventListener('node:selected', (e) => {
      this.showFileDetails(e.detail);
    });

    // Click outside to close panel
    document.addEventListener('click', (e) => {
      if (this.sidePanel.classList.contains('open') &&
          !this.sidePanel.contains(e.target) &&
          !e.target.closest('.node')) {
        // Don't close when clicking in graph
        if (!e.target.closest('#graph-container')) {
          this.closeSidePanel();
        }
      }
    });
  }

  /**
   * Open side panel
   */
  openSidePanel() {
    this.sidePanel.classList.add('open');
  }

  /**
   * Close side panel
   */
  closeSidePanel() {
    this.sidePanel.classList.remove('open');
  }

  /**
   * Toggle side panel
   */
  toggleSidePanel() {
    this.sidePanel.classList.toggle('open');
  }

  /**
   * Show file details in side panel
   */
  async showFileDetails(node) {
    this.currentFile = node;
    this.openSidePanel();

    this.panelTitle.textContent = node.name;

    // Show loading state
    this.panelContent.innerHTML = `
      <div class="panel-loading">
        <div class="loading-spinner"></div>
        <p>Loading file...</p>
      </div>
    `;

    try {
      // Fetch file content
      const response = await fetch(`/api/file?path=${encodeURIComponent(node.path)}`);
      const fileData = await response.json();

      if (response.ok) {
        this.renderFileDetails(node, fileData);
      } else {
        this.panelContent.innerHTML = `
          <div class="panel-error">
            <p>Error loading file: ${fileData.error}</p>
          </div>
        `;
      }
    } catch (error) {
      this.panelContent.innerHTML = `
        <div class="panel-error">
          <p>Error loading file: ${error.message}</p>
        </div>
      `;
    }
  }

  /**
   * Render file details in panel
   */
  renderFileDetails(node, fileData) {
    const ext = node.extension?.replace('.', '') || 'plaintext';
    const language = this.getLanguageForExtension(ext);

    // Format file size
    const formatSize = (bytes) => {
      if (bytes < 1024) return bytes + ' B';
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
      return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    };

    // Format date
    const formatDate = (date) => {
      return new Date(date).toLocaleString();
    };

    // Get file icon
    const getFileIcon = (ext) => {
      const icons = {
        '.js': '📜', '.ts': '📘', '.jsx': '⚛️', '.tsx': '⚛️',
        '.py': '🐍', '.go': '🔵', '.rs': '🦀', '.java': '☕',
        '.rb': '💎', '.php': '🐘', '.css': '🎨', '.html': '🌐',
        '.json': '📋', '.md': '📝', '.sql': '🗃️'
      };
      return icons[ext] || '📄';
    };

    let html = `
      <div class="file-info">
        <div class="file-info-header">
          <div class="file-icon">${getFileIcon(node.extension)}</div>
          <div class="file-name">${fileData.name}</div>
        </div>
        <div class="file-path">${fileData.path}</div>
        <div class="file-meta">
          <div class="file-meta-item">
            <div class="file-meta-value">${formatSize(fileData.size)}</div>
            <div class="file-meta-label">Size</div>
          </div>
          <div class="file-meta-item">
            <div class="file-meta-value">${fileData.lineCount || 0}</div>
            <div class="file-meta-label">Lines</div>
          </div>
          <div class="file-meta-item">
            <div class="file-meta-value">${node.extension || 'none'}</div>
            <div class="file-meta-label">Type</div>
          </div>
        </div>
      </div>
    `;

    // Imports section
    if (node.imports && node.imports.length > 0) {
      html += `
        <div class="imports-exports">
          <div class="imports-exports-title">Imports (${node.imports.length})</div>
          <ul class="import-list">
            ${node.imports.map(imp => `
              <li class="import-item ${imp.resolved ? 'resolved' : 'unresolved'}"
                  data-path="${imp.resolved || ''}"
                  title="${imp.source}">
                <span class="import-type">${imp.type}</span>
                <span>${imp.source}</span>
              </li>
            `).join('')}
          </ul>
        </div>
      `;
    }

    // Exports section
    if (node.exports && node.exports.length > 0) {
      html += `
        <div class="imports-exports">
          <div class="imports-exports-title">Exports (${node.exports.length})</div>
          <ul class="import-list">
            ${node.exports.map(exp => `
              <li class="import-item">
                <span class="import-type">${exp.type}</span>
                <span>${exp.name}</span>
              </li>
            `).join('')}
          </ul>
        </div>
      `;
    }

    // Code preview
    if (fileData.content && !fileData.truncated) {
      const highlightedCode = this.highlightCode(fileData.content, language);

      html += `
        <div class="code-preview">
          <div class="code-preview-header">
            <div class="code-preview-title">Preview</div>
            <div class="code-preview-actions">
              <button class="code-preview-btn" id="copy-code" title="Copy code">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="9" y="9" width="13" height="13" rx="2"/>
                  <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                </svg>
              </button>
            </div>
          </div>
          <div class="code-block">
            <pre><code class="hljs language-${language}">${highlightedCode}</code></pre>
          </div>
        </div>
      `;
    }

    this.panelContent.innerHTML = html;

    // Add event listeners
    // Copy code button
    const copyBtn = document.getElementById('copy-code');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        navigator.clipboard.writeText(fileData.content);
        this.showToast('success', 'Copied', 'Code copied to clipboard');
      });
    }

    // Import click handlers
    this.panelContent.querySelectorAll('.import-item.resolved').forEach(item => {
      item.addEventListener('click', () => {
        const path = item.dataset.path;
        if (path) {
          window.graph.selectNodeByPath(path);
        }
      });
    });
  }

  /**
   * Show diff view in panel
   */
  showDiffView(diff) {
    if (!diff || !this.currentFile) return;

    const diffHtml = `
      <div class="diff-view">
        <div class="diff-summary">
          <span class="diff-stat additions">+${diff.additions}</span>
          <span class="diff-stat deletions">-${diff.deletions}</span>
          <span>${diff.summary}</span>
        </div>
        <div class="diff-content">
          ${this.renderDiffContent(diff)}
        </div>
      </div>
    `;

    // Find or create diff container
    let diffContainer = this.panelContent.querySelector('.diff-view');
    if (diffContainer) {
      diffContainer.outerHTML = diffHtml;
    } else {
      const codePreview = this.panelContent.querySelector('.code-preview');
      if (codePreview) {
        codePreview.insertAdjacentHTML('beforebegin', diffHtml);
      }
    }
  }

  /**
   * Render diff content
   */
  renderDiffContent(diff) {
    if (!diff.hunks || diff.hunks.length === 0) {
      return '<div class="diff-empty">No changes to display</div>';
    }

    let html = '';
    for (const hunk of diff.hunks) {
      html += `<div class="diff-hunk-header">@@ -${hunk.oldStart},${hunk.oldCount} +${hunk.newStart},${hunk.newCount} @@</div>`;

      for (const line of hunk.lines) {
        const prefix = line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' ';
        const className = `diff-line diff-${line.type}`;
        const content = this.escapeHtml(line.content);
        html += `<div class="${className}"><span class="diff-prefix">${prefix}</span><span class="diff-content">${content}</span></div>`;
      }
    }

    return html;
  }

  /**
   * Get language name for syntax highlighting
   */
  getLanguageForExtension(ext) {
    const map = {
      'js': 'javascript',
      'mjs': 'javascript',
      'cjs': 'javascript',
      'jsx': 'javascript',
      'ts': 'typescript',
      'tsx': 'typescript',
      'py': 'python',
      'rb': 'ruby',
      'go': 'go',
      'rs': 'rust',
      'java': 'java',
      'c': 'c',
      'cpp': 'cpp',
      'h': 'c',
      'hpp': 'cpp',
      'php': 'php',
      'css': 'css',
      'scss': 'scss',
      'sass': 'scss',
      'less': 'less',
      'html': 'html',
      'htm': 'html',
      'vue': 'html',
      'svelte': 'html',
      'json': 'json',
      'yaml': 'yaml',
      'yml': 'yaml',
      'toml': 'toml',
      'md': 'markdown',
      'mdx': 'markdown',
      'sql': 'sql',
      'sh': 'bash',
      'bash': 'bash',
      'zsh': 'bash',
      'xml': 'xml',
      'graphql': 'graphql',
      'gql': 'graphql'
    };
    return map[ext] || 'plaintext';
  }

  /**
   * Highlight code using highlight.js
   */
  highlightCode(code, language) {
    if (typeof hljs !== 'undefined') {
      try {
        const result = hljs.highlight(code, { language, ignoreIllegals: true });
        return result.value;
      } catch {
        return this.escapeHtml(code);
      }
    }
    return this.escapeHtml(code);
  }

  /**
   * Toggle activity log
   */
  toggleActivityLog() {
    this.activityLog.classList.toggle('open');
  }

  /**
   * Open activity log
   */
  openActivityLog() {
    this.activityLog.classList.add('open');
  }

  /**
   * Close activity log
   */
  closeActivityLog() {
    this.activityLog.classList.remove('open');
  }

  /**
   * Add entry to activity log
   */
  addLogEntry(type, data) {
    const entry = {
      type,
      path: data.path,
      timestamp: data.timestamp || new Date().toISOString(),
      data
    };

    this.logItems.unshift(entry);

    // Trim to max items
    if (this.logItems.length > this.maxLogItems) {
      this.logItems = this.logItems.slice(0, this.maxLogItems);
    }

    this.renderLogEntries();
    this.updateLogCount();

    // Show log empty state or entries
    this.logEmpty.style.display = this.logItems.length === 0 ? 'flex' : 'none';
  }

  /**
   * Render log entries
   */
  renderLogEntries() {
    const filter = document.getElementById('log-filter').value;
    const filtered = filter
      ? this.logItems.filter(item => item.type === filter)
      : this.logItems;

    const html = filtered.map(entry => {
      const icon = this.getLogIcon(entry.type);
      const time = this.formatLogTime(entry.timestamp);

      return `
        <div class="log-entry ${entry.type}" data-path="${entry.path}">
          <div class="log-entry-icon">${icon}</div>
          <div class="log-entry-path">${entry.path}</div>
          <div class="log-entry-time">${time}</div>
        </div>
      `;
    }).join('');

    this.logEntries.innerHTML = html;

    // Add click handlers
    this.logEntries.querySelectorAll('.log-entry').forEach(el => {
      el.addEventListener('click', () => {
        const path = el.dataset.path;
        if (path) {
          window.graph.selectNodeByPath(path);
        }
      });
    });
  }

  /**
   * Get icon SVG for log entry type
   */
  getLogIcon(type) {
    const icons = {
      add: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14m-7-7h14"/></svg>',
      change: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
      unlink: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>'
    };
    return icons[type] || icons.change;
  }

  /**
   * Format timestamp for log
   */
  formatLogTime(timestamp) {
    const date = new Date(timestamp);
    return date.toLocaleTimeString();
  }

  /**
   * Update log count display
   */
  updateLogCount() {
    this.logCount.textContent = `${this.logItems.length} event${this.logItems.length === 1 ? '' : 's'}`;
  }

  /**
   * Filter log by type
   */
  filterLog(type) {
    this.renderLogEntries();
  }

  /**
   * Clear activity log
   */
  clearLog() {
    this.logItems = [];
    this.renderLogEntries();
    this.updateLogCount();
    this.logEmpty.style.display = 'flex';
  }

  /**
   * Export activity log
   */
  exportLog() {
    const content = this.logItems.map(entry => {
      return `[${entry.timestamp}] ${entry.type.toUpperCase()}: ${entry.path}`;
    }).join('\n');

    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `code-visualizer-log-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);

    this.showToast('success', 'Exported', 'Activity log exported');
  }

  /**
   * Show toast notification
   */
  showToast(type, title, message, duration = 3000) {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    const icon = this.getToastIcon(type);

    toast.innerHTML = `
      <div class="toast-icon">${icon}</div>
      <div class="toast-content">
        <div class="toast-title">${title}</div>
        ${message ? `<div class="toast-message">${message}</div>` : ''}
      </div>
    `;

    this.toastContainer.appendChild(toast);

    // Click to dismiss
    toast.addEventListener('click', () => {
      this.dismissToast(toast);
    });

    // Auto dismiss
    if (duration > 0) {
      setTimeout(() => {
        this.dismissToast(toast);
      }, duration);
    }

    return toast;
  }

  /**
   * Get toast icon SVG
   */
  getToastIcon(type) {
    const icons = {
      success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
      warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
      error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
      info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'
    };
    return icons[type] || icons.info;
  }

  /**
   * Dismiss toast
   */
  dismissToast(toast) {
    toast.classList.add('toast-exit');
    setTimeout(() => {
      toast.remove();
    }, 300);
  }

  /**
   * Show shortcuts modal
   */
  showShortcutsModal() {
    this.shortcutsModal.style.display = 'flex';
  }

  /**
   * Close shortcuts modal
   */
  closeShortcutsModal() {
    this.shortcutsModal.style.display = 'none';
  }

  /**
   * Update stats display
   */
  updateStats(files, connections, changes) {
    document.getElementById('stat-files').textContent = files;
    document.getElementById('stat-connections').textContent = connections;
    document.getElementById('stat-changes').textContent = changes;
  }

  /**
   * Show loading state
   */
  showLoading(message = 'Loading...') {
    document.getElementById('empty-state').style.display = 'none';
    document.getElementById('loading-state').style.display = 'block';
    document.querySelector('.loading-text').textContent = message;
  }

  /**
   * Hide loading state
   */
  hideLoading() {
    document.getElementById('loading-state').style.display = 'none';
  }

  /**
   * Update loading progress
   */
  updateProgress(percent, message) {
    document.getElementById('progress-fill').style.width = percent + '%';
    document.getElementById('progress-text').textContent = message || (percent + '%');
  }

  /**
   * Escape HTML special characters
   */
  escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
}

// Create global instance
window.ui = new UIHandler();
