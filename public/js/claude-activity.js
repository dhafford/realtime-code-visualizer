/**
 * Claude Activity Handler
 * Shows real-time Claude Code activity with context (what & why)
 */

class ClaudeActivityHandler {
  constructor() {
    this.panel = null;
    this.isOpen = false;
    this.currentSession = null;
    this.activities = [];
    this.maxActivities = 100;
    this.sessionTimeout = null;
  }

  /**
   * Initialize the handler
   */
  init() {
    this.panel = document.getElementById('claude-panel');
    this.setupUIListeners();
    this.setupSocketListeners();
  }

  /**
   * Setup UI event listeners
   */
  setupUIListeners() {
    const toggleBtn = document.getElementById('claude-toggle');
    const clearBtn = document.getElementById('claude-clear');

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
    const header = this.panel?.querySelector('.claude-header');
    if (header) {
      header.addEventListener('click', () => this.toggle());
    }
  }

  /**
   * Setup socket event listeners
   */
  setupSocketListeners() {
    window.socketHandler.on('claude-code:activity', (data) => {
      this.handleActivity(data);
    });

    window.socketHandler.on('claude-code:session', (data) => {
      this.handleSession(data);
    });
  }

  /**
   * Handle incoming Claude Code activity
   */
  handleActivity(data) {
    // Update session indicator
    this.updateSessionIndicator(true);

    // Reset session timeout
    this.resetSessionTimeout();

    // Add to activities list
    this.activities.unshift({
      ...data,
      id: Date.now(),
      timestamp: data.timestamp || new Date().toISOString()
    });

    // Trim to max size
    if (this.activities.length > this.maxActivities) {
      this.activities = this.activities.slice(0, this.maxActivities);
    }

    // Update UI
    this.renderActivities();
    this.updateContext(data);

    // Highlight affected node in graph
    this.highlightGraphNode(data);

    // Show toast for significant events
    if (data.toolName === 'Write' || data.toolName === 'Edit') {
      const action = data.eventType === 'PreToolUse' ? 'editing' : 'edited';
      window.ui?.showToast('info', `Claude ${action}`, data.toolInput?.file_path || 'file');
    }
  }

  /**
   * Handle session start/end
   */
  handleSession(data) {
    if (data.active) {
      this.currentSession = data.sessionId;
      this.updateSessionIndicator(true);
    } else {
      this.currentSession = null;
      this.updateSessionIndicator(false);
    }
  }

  /**
   * Update session indicator in header
   */
  updateSessionIndicator(active) {
    let indicator = document.getElementById('claude-session-indicator');

    if (!indicator) {
      indicator = document.createElement('div');
      indicator.id = 'claude-session-indicator';
      indicator.className = 'claude-session-indicator';

      const headerLeft = document.querySelector('.control-bar-left');
      if (headerLeft) {
        headerLeft.appendChild(indicator);
      }
    }

    indicator.className = `claude-session-indicator ${active ? 'active' : 'inactive'}`;
    indicator.innerHTML = `
      <span class="claude-icon">&#x1F916;</span>
      <span class="claude-text">${active ? 'Claude Active' : 'No Session'}</span>
    `;
  }

  /**
   * Reset session timeout
   */
  resetSessionTimeout() {
    clearTimeout(this.sessionTimeout);
    this.sessionTimeout = setTimeout(() => {
      this.updateSessionIndicator(false);
    }, 30000); // 30 seconds of inactivity
  }

  /**
   * Update context panel with latest activity
   */
  updateContext(data) {
    const promptEl = document.getElementById('claude-prompt');
    const reasoningEl = document.getElementById('claude-reasoning');
    const changesEl = document.getElementById('claude-changes');

    // Update user prompt if available
    if (data.userPrompt && promptEl) {
      promptEl.textContent = data.userPrompt;
      promptEl.parentElement.style.display = 'block';
    }

    // Update reasoning if available
    if (data.claudeReasoning && reasoningEl) {
      reasoningEl.textContent = data.claudeReasoning;
      reasoningEl.parentElement.style.display = 'block';
    }

    // Update changes list
    if (changesEl) {
      this.renderChangesList(changesEl, data);
    }
  }

  /**
   * Render changes list
   */
  renderChangesList(container, data) {
    const filePath = data.toolInput?.file_path || data.toolInput?.path;
    if (!filePath) return;

    const existingItem = container.querySelector(`[data-path="${filePath}"]`);

    if (existingItem) {
      // Update existing entry
      existingItem.className = `change-item ${this.getChangeClass(data)}`;
      existingItem.querySelector('.change-status').textContent = this.getChangeIcon(data);
    } else {
      // Add new entry
      const item = document.createElement('div');
      item.className = `change-item ${this.getChangeClass(data)}`;
      item.dataset.path = filePath;
      item.innerHTML = `
        <span class="change-status">${this.getChangeIcon(data)}</span>
        <span class="change-path">${this.getRelativePath(filePath)}</span>
        <span class="change-detail">${this.getChangeDetail(data)}</span>
      `;

      item.addEventListener('click', () => {
        this.focusNode(filePath);
      });

      container.insertBefore(item, container.firstChild);

      // Limit items
      while (container.children.length > 20) {
        container.removeChild(container.lastChild);
      }
    }
  }

  /**
   * Get change class for styling
   */
  getChangeClass(data) {
    const tool = data.toolName?.toLowerCase();
    if (tool === 'read' || tool === 'glob' || tool === 'grep') return 'reading';
    if (tool === 'write') return data.eventType === 'PreToolUse' ? 'writing' : 'written';
    if (tool === 'edit') return data.eventType === 'PreToolUse' ? 'editing' : 'edited';
    return '';
  }

  /**
   * Get change icon
   */
  getChangeIcon(data) {
    const tool = data.toolName?.toLowerCase();
    if (tool === 'read' || tool === 'glob' || tool === 'grep') return '&#128214;'; // Book
    if (tool === 'write') return data.eventType === 'PreToolUse' ? '&#9998;' : '&#10004;'; // Pencil / Check
    if (tool === 'edit') return data.eventType === 'PreToolUse' ? '&#9998;' : '&#10004;';
    return '&#8226;';
  }

  /**
   * Get change detail text
   */
  getChangeDetail(data) {
    const tool = data.toolName?.toLowerCase();
    if (tool === 'read') return '(reading)';
    if (tool === 'write') return data.eventType === 'PreToolUse' ? '(writing...)' : '(created)';
    if (tool === 'edit') return data.eventType === 'PreToolUse' ? '(editing...)' : '(modified)';
    if (tool === 'glob') return '(searching)';
    if (tool === 'grep') return '(searching)';
    return '';
  }

  /**
   * Get relative path from absolute
   */
  getRelativePath(filePath) {
    const currentPath = window.app?.currentPath;
    if (currentPath && filePath.startsWith(currentPath)) {
      return filePath.slice(currentPath.length + 1);
    }
    return filePath;
  }

  /**
   * Highlight affected node in graph
   */
  highlightGraphNode(data) {
    const filePath = data.toolInput?.file_path || data.toolInput?.path;
    if (!filePath || !window.graph) return;

    const relativePath = this.getRelativePath(filePath);
    const tool = data.toolName?.toLowerCase();

    if (tool === 'read' || tool === 'glob' || tool === 'grep') {
      window.graph.markClaudeReading?.(relativePath);
    } else if (tool === 'write' || tool === 'edit') {
      const isPreWrite = data.eventType === 'PreToolUse';
      window.graph.markClaudeWriting?.(relativePath, isPreWrite);
    }
  }

  /**
   * Focus on a node in the graph
   */
  focusNode(filePath) {
    const relativePath = this.getRelativePath(filePath);
    window.graph?.focusOnNode?.(relativePath);
  }

  /**
   * Render activities list
   */
  renderActivities() {
    const listEl = document.getElementById('claude-activity-list');
    if (!listEl) return;

    // Only show latest 10 in compact view
    const recentActivities = this.activities.slice(0, 10);

    listEl.innerHTML = recentActivities.map(activity => `
      <div class="claude-activity-item ${this.getChangeClass(activity)}">
        <span class="activity-icon">${this.getToolIcon(activity.toolName)}</span>
        <span class="activity-tool">${activity.toolName}</span>
        <span class="activity-path">${this.getRelativePath(activity.toolInput?.file_path || activity.toolInput?.path || '')}</span>
        <span class="activity-time">${this.formatTime(activity.timestamp)}</span>
      </div>
    `).join('');
  }

  /**
   * Get tool icon
   */
  getToolIcon(toolName) {
    const icons = {
      'Read': '&#128214;',
      'Write': '&#128221;',
      'Edit': '&#9998;',
      'Glob': '&#128269;',
      'Grep': '&#128270;',
      'Bash': '&#62;_'
    };
    return icons[toolName] || '&#8226;';
  }

  /**
   * Format timestamp
   */
  formatTime(timestamp) {
    const date = new Date(timestamp);
    return date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  }

  /**
   * Toggle panel visibility
   */
  toggle() {
    this.isOpen = !this.isOpen;
    if (this.panel) {
      this.panel.classList.toggle('open', this.isOpen);
    }
  }

  /**
   * Show panel
   */
  show() {
    if (!this.isOpen) {
      this.toggle();
    }
  }

  /**
   * Hide panel
   */
  hide() {
    if (this.isOpen) {
      this.toggle();
    }
  }

  /**
   * Clear activities
   */
  clear() {
    this.activities = [];
    this.renderActivities();

    const changesEl = document.getElementById('claude-changes');
    if (changesEl) {
      changesEl.innerHTML = '<p class="claude-empty">No changes yet</p>';
    }
  }
}

// Create global instance
window.claudeActivityHandler = new ClaudeActivityHandler();
