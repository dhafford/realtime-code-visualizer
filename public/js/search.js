/**
 * Search & Filter Handler
 * Handles file search and filtering functionality
 */

class SearchHandler {
  constructor() {
    this.searchInput = document.getElementById('search-input');
    this.filterSelect = document.getElementById('filter-select');

    this.searchTimeout = null;
    this.debounceMs = 200;

    // Search results
    this.results = [];
    this.currentIndex = -1;

    // Initialize
    this.init();
  }

  /**
   * Initialize search handlers
   */
  init() {
    // Search input handler
    this.searchInput.addEventListener('input', (e) => {
      this.debounceSearch(e.target.value);
    });

    // Clear search on escape
    this.searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.clearSearch();
        this.searchInput.blur();
      } else if (e.key === 'Enter') {
        this.selectNextResult();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.selectNextResult();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.selectPrevResult();
      }
    });

    // Filter select handler
    this.filterSelect.addEventListener('change', (e) => {
      this.applyFilter(e.target.value);
    });

    // Focus search on / key
    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && !this.isInputFocused()) {
        e.preventDefault();
        this.focusSearch();
      }
    });
  }

  /**
   * Check if any input is focused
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
   * Focus search input
   */
  focusSearch() {
    this.searchInput.focus();
    this.searchInput.select();
  }

  /**
   * Debounced search
   */
  debounceSearch(query) {
    if (this.searchTimeout) {
      clearTimeout(this.searchTimeout);
    }

    this.searchTimeout = setTimeout(() => {
      this.performSearch(query);
    }, this.debounceMs);
  }

  /**
   * Perform search
   */
  performSearch(query) {
    const trimmedQuery = query.trim();

    if (!trimmedQuery) {
      this.clearSearchHighlight();
      this.results = [];
      this.currentIndex = -1;
      return;
    }

    // Search in graph nodes
    if (window.graph) {
      window.graph.highlightSearch(trimmedQuery);

      // Get matching nodes
      this.results = window.graph.nodes.filter(node => {
        const lowerQuery = trimmedQuery.toLowerCase();
        return node.name.toLowerCase().includes(lowerQuery) ||
               node.path.toLowerCase().includes(lowerQuery);
      });

      this.currentIndex = this.results.length > 0 ? 0 : -1;

      // Focus first result
      if (this.results.length > 0) {
        window.graph.focusOnNode(this.results[0]);
      }
    }
  }

  /**
   * Clear search
   */
  clearSearch() {
    this.searchInput.value = '';
    this.clearSearchHighlight();
    this.results = [];
    this.currentIndex = -1;
  }

  /**
   * Clear search highlight
   */
  clearSearchHighlight() {
    if (window.graph) {
      window.graph.highlightSearch('');
    }
  }

  /**
   * Select next search result
   */
  selectNextResult() {
    if (this.results.length === 0) return;

    this.currentIndex = (this.currentIndex + 1) % this.results.length;
    const node = this.results[this.currentIndex];

    if (window.graph) {
      window.graph.selectNodeByPath(node.id);
      window.graph.focusOnNode(node);
    }
  }

  /**
   * Select previous search result
   */
  selectPrevResult() {
    if (this.results.length === 0) return;

    this.currentIndex = this.currentIndex - 1;
    if (this.currentIndex < 0) this.currentIndex = this.results.length - 1;

    const node = this.results[this.currentIndex];

    if (window.graph) {
      window.graph.selectNodeByPath(node.id);
      window.graph.focusOnNode(node);
    }
  }

  /**
   * Apply file type filter
   */
  applyFilter(filterValue) {
    if (!filterValue) {
      // Show all
      if (window.graph) {
        window.graph.applyFilter(null);
      }
      return;
    }

    // Parse filter value (comma-separated extensions)
    const extensions = filterValue.split(',').map(e => e.trim());

    if (window.graph) {
      window.graph.applyFilter(extensions);
    }
  }

  /**
   * Get current search query
   */
  getQuery() {
    return this.searchInput.value.trim();
  }

  /**
   * Get current filter value
   */
  getFilter() {
    return this.filterSelect.value;
  }

  /**
   * Get search results count
   */
  getResultsCount() {
    return this.results.length;
  }

  /**
   * Fuzzy match score
   */
  fuzzyScore(query, text) {
    const lowerQuery = query.toLowerCase();
    const lowerText = text.toLowerCase();

    // Exact match
    if (lowerText === lowerQuery) return 100;

    // Starts with
    if (lowerText.startsWith(lowerQuery)) return 90;

    // Contains
    if (lowerText.includes(lowerQuery)) return 70;

    // Fuzzy match
    let score = 0;
    let queryIndex = 0;

    for (let i = 0; i < lowerText.length && queryIndex < lowerQuery.length; i++) {
      if (lowerText[i] === lowerQuery[queryIndex]) {
        score += 10;
        queryIndex++;

        // Bonus for consecutive matches
        if (i > 0 && lowerText[i - 1] === lowerQuery[queryIndex - 2]) {
          score += 5;
        }
      }
    }

    // Did we match all characters?
    if (queryIndex === lowerQuery.length) {
      return Math.min(score, 60);
    }

    return 0;
  }

  /**
   * Advanced search with fuzzy matching
   */
  advancedSearch(query, nodes) {
    const results = [];

    for (const node of nodes) {
      const nameScore = this.fuzzyScore(query, node.name);
      const pathScore = this.fuzzyScore(query, node.path);
      const maxScore = Math.max(nameScore, pathScore);

      if (maxScore > 0) {
        results.push({ node, score: maxScore });
      }
    }

    // Sort by score
    results.sort((a, b) => b.score - a.score);

    return results.map(r => r.node);
  }
}

// Create global instance
window.search = new SearchHandler();
