/**
 * GitHub Handler
 * Handles GitHub repository cloning and syncing
 */

class GitHubHandler {
  constructor() {
    this.modal = null;
    this.isCloning = false;
    this.recentRepos = this.loadRecentRepos();
    this.activeTab = 'clone';
  }

  /**
   * Load recent repos from localStorage
   */
  loadRecentRepos() {
    try {
      return JSON.parse(localStorage.getItem('recentRepos') || '[]');
    } catch {
      return [];
    }
  }

  /**
   * Save recent repos to localStorage
   */
  saveRecentRepos() {
    localStorage.setItem('recentRepos', JSON.stringify(this.recentRepos));
  }

  /**
   * Add a repo to recent list
   */
  addRecentRepo(url, path) {
    // Remove if already exists
    this.recentRepos = this.recentRepos.filter(r => r.path !== path);
    // Add to front
    this.recentRepos.unshift({
      url,
      path,
      name: path.split('/').pop(),
      timestamp: Date.now()
    });
    // Keep only last 10
    this.recentRepos = this.recentRepos.slice(0, 10);
    this.saveRecentRepos();
    this.renderRecentRepos();
  }

  /**
   * Initialize the GitHub handler
   */
  init() {
    this.modal = document.getElementById('github-modal');
    this.setupUIListeners();
    this.setupSocketListeners();
  }

  /**
   * Setup UI event listeners
   */
  setupUIListeners() {
    const githubBtn = document.getElementById('github-btn');
    const closeBtn = document.getElementById('github-modal-close');
    const backdrop = this.modal?.querySelector('.modal-backdrop');
    const cloneBtn = document.getElementById('github-clone-btn');
    const urlInput = document.getElementById('github-url');

    if (githubBtn) {
      githubBtn.addEventListener('click', () => this.showModal());
    }

    if (closeBtn) {
      closeBtn.addEventListener('click', () => this.hideModal());
    }

    if (backdrop) {
      backdrop.addEventListener('click', () => this.hideModal());
    }

    if (cloneBtn) {
      cloneBtn.addEventListener('click', () => this.handleClone());
    }

    if (urlInput) {
      urlInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
          this.handleClone();
        }
      });
    }

    // Tab switching
    const tabClone = document.getElementById('github-tab-clone');
    const tabRecent = document.getElementById('github-tab-recent');

    if (tabClone) {
      tabClone.addEventListener('click', () => this.switchTab('clone'));
    }
    if (tabRecent) {
      tabRecent.addEventListener('click', () => this.switchTab('recent'));
    }
  }

  /**
   * Switch between tabs
   */
  switchTab(tab) {
    this.activeTab = tab;

    const tabClone = document.getElementById('github-tab-clone');
    const tabRecent = document.getElementById('github-tab-recent');
    const contentClone = document.getElementById('github-content-clone');
    const contentRecent = document.getElementById('github-content-recent');

    if (tab === 'clone') {
      tabClone?.classList.add('active');
      tabRecent?.classList.remove('active');
      contentClone.style.display = 'block';
      contentRecent.style.display = 'none';
    } else {
      tabClone?.classList.remove('active');
      tabRecent?.classList.add('active');
      contentClone.style.display = 'none';
      contentRecent.style.display = 'block';
      this.renderRecentRepos();
    }
  }

  /**
   * Render recent repos list
   */
  renderRecentRepos() {
    const container = document.getElementById('github-recent-list');
    if (!container) return;

    if (this.recentRepos.length === 0) {
      container.innerHTML = '<p class="github-empty">No recent repositories</p>';
      return;
    }

    container.innerHTML = this.recentRepos.map(repo => `
      <div class="recent-repo-item" data-path="${repo.path}">
        <div class="recent-repo-info">
          <span class="recent-repo-name">${repo.name}</span>
          <span class="recent-repo-path">${repo.path}</span>
        </div>
        <button class="recent-repo-btn" data-path="${repo.path}" title="Open">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M5 12h14M12 5l7 7-7 7"/>
          </svg>
        </button>
      </div>
    `).join('');

    // Add click handlers
    container.querySelectorAll('.recent-repo-item').forEach(item => {
      item.addEventListener('click', () => {
        const path = item.dataset.path;
        this.openRecentRepo(path);
      });
    });
  }

  /**
   * Open a recent repo
   */
  openRecentRepo(path) {
    this.hideModal();
    document.getElementById('path-input').value = path;
    document.getElementById('scan-btn').click();
  }

  /**
   * Setup socket event listeners
   */
  setupSocketListeners() {
    window.socketHandler.on('github:clone:start', () => {
      this.setCloning(true);
      this.updateProgress('Starting clone...', 0);
    });

    window.socketHandler.on('github:clone:progress', (data) => {
      this.updateProgress(data.message, data.progress);
    });

    window.socketHandler.on('github:clone:complete', (data) => {
      this.setCloning(false);
      this.updateProgress('Clone complete!', 100);
      window.ui?.showToast('success', 'Repository cloned', data.path);

      // Save to recent repos
      const urlInput = document.getElementById('github-url');
      if (urlInput && data.path) {
        this.addRecentRepo(urlInput.value, data.path);
      }

      // Auto-scan the cloned repo
      setTimeout(() => {
        this.hideModal();
        if (data.path) {
          document.getElementById('path-input').value = data.path;
          document.getElementById('scan-btn').click();
        }
      }, 1000);
    });

    window.socketHandler.on('github:clone:error', (data) => {
      this.setCloning(false);
      this.updateProgress(`Error: ${data.error}`, 0);
      window.ui?.showToast('error', 'Clone failed', data.error);
    });
  }

  /**
   * Show the GitHub modal
   */
  showModal() {
    if (this.modal) {
      this.modal.style.display = 'flex';
      document.getElementById('github-url')?.focus();
    }
  }

  /**
   * Hide the GitHub modal
   */
  hideModal() {
    if (this.modal) {
      this.modal.style.display = 'none';
      this.resetModal();
    }
  }

  /**
   * Reset modal state
   */
  resetModal() {
    const urlInput = document.getElementById('github-url');
    const progressContainer = document.getElementById('github-progress');
    const progressText = document.getElementById('github-progress-text');
    const progressBar = document.getElementById('github-progress-fill');

    if (urlInput) urlInput.value = '';
    if (progressContainer) progressContainer.style.display = 'none';
    if (progressText) progressText.textContent = '';
    if (progressBar) progressBar.style.width = '0%';
    this.isCloning = false;
  }

  /**
   * Set cloning state
   */
  setCloning(cloning) {
    this.isCloning = cloning;
    const cloneBtn = document.getElementById('github-clone-btn');
    const urlInput = document.getElementById('github-url');
    const progressContainer = document.getElementById('github-progress');

    if (cloneBtn) {
      cloneBtn.disabled = cloning;
      cloneBtn.textContent = cloning ? 'Cloning...' : 'Clone';
    }

    if (urlInput) {
      urlInput.disabled = cloning;
    }

    if (progressContainer) {
      progressContainer.style.display = cloning ? 'block' : 'none';
    }
  }

  /**
   * Update progress display
   */
  updateProgress(message, percent) {
    const progressText = document.getElementById('github-progress-text');
    const progressBar = document.getElementById('github-progress-fill');
    const progressContainer = document.getElementById('github-progress');

    if (progressContainer) {
      progressContainer.style.display = 'block';
    }

    if (progressText) {
      progressText.textContent = message;
    }

    if (progressBar && percent !== undefined) {
      progressBar.style.width = `${percent}%`;
    }
  }

  /**
   * Handle clone button click
   */
  handleClone() {
    if (this.isCloning) return;

    const urlInput = document.getElementById('github-url');
    const url = urlInput?.value?.trim();

    if (!url) {
      window.ui?.showToast('warning', 'URL required', 'Please enter a repository URL');
      return;
    }

    // Validate URL format
    if (!this.isValidGitUrl(url)) {
      window.ui?.showToast('warning', 'Invalid URL', 'Please enter a valid GitHub URL');
      return;
    }

    // Get optional branch
    const branchInput = document.getElementById('github-branch');
    const branch = branchInput?.value?.trim() || null;

    // Send clone request
    window.socketHandler.send('github:clone', { url, branch });
  }

  /**
   * Validate GitHub URL
   */
  isValidGitUrl(url) {
    // Accept HTTPS, SSH, or shorthand formats
    const patterns = [
      /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+(\.git)?$/,
      /^git@github\.com:[\w.-]+\/[\w.-]+(\.git)?$/,
      /^[\w.-]+\/[\w.-]+$/ // Shorthand: owner/repo
    ];

    return patterns.some(pattern => pattern.test(url));
  }

  /**
   * Convert shorthand to full URL
   */
  normalizeUrl(url) {
    // If shorthand, convert to full HTTPS URL
    if (/^[\w.-]+\/[\w.-]+$/.test(url)) {
      return `https://github.com/${url}`;
    }
    return url;
  }
}

// Create global instance
window.githubHandler = new GitHubHandler();
