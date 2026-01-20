/**
 * D3.js Force-Directed Graph Visualization
 * Interactive dependency graph with real-time updates
 */

class GraphVisualization {
  constructor(containerId) {
    this.containerId = containerId;
    this.container = document.getElementById(containerId);
    this.svg = d3.select('#graph-svg');
    this.canvas = document.getElementById('graph-canvas');

    // Graph data
    this.nodes = [];
    this.links = [];
    this.nodeMap = new Map();

    // D3 elements
    this.g = null;
    this.simulation = null;
    this.nodeElements = null;
    this.linkElements = null;
    this.labelElements = null;

    // State
    this.selectedNode = null;
    this.hoveredNode = null;
    this.pinnedNodes = new Set();
    this.hiddenNodes = new Set();
    this.simulationRunning = true;
    this.currentLayout = 'force';

    // Zoom
    this.zoom = null;
    this.currentTransform = d3.zoomIdentity;

    // Options
    this.options = {
      nodeRadius: { min: 6, max: 30 },
      linkDistance: 80,
      chargeStrength: -200,
      collisionRadius: 20,
      labelDistance: 12,
      showLabels: true,
      useCanvas: false,
      canvasThreshold: 500
    };

    // File type colors
    this.FILE_COLORS = {
      '.js': '#f7df1e',
      '.mjs': '#f7df1e',
      '.cjs': '#f7df1e',
      '.ts': '#3178c6',
      '.jsx': '#61dafb',
      '.tsx': '#3178c6',
      '.py': '#3776ab',
      '.go': '#00add8',
      '.rs': '#dea584',
      '.java': '#007396',
      '.rb': '#cc342d',
      '.php': '#777bb4',
      '.css': '#264de4',
      '.scss': '#c6538c',
      '.sass': '#c6538c',
      '.less': '#1d365d',
      '.html': '#e34c26',
      '.htm': '#e34c26',
      '.vue': '#42b883',
      '.svelte': '#ff3e00',
      '.json': '#292929',
      '.yaml': '#cb171e',
      '.yml': '#cb171e',
      '.toml': '#9c4221',
      '.md': '#083fa1',
      '.mdx': '#083fa1',
      '.sql': '#f29111',
      '.sh': '#4eaa25',
      '.bash': '#4eaa25',
      '.xml': '#f60',
      '.graphql': '#e535ab',
      '.gql': '#e535ab',
      'default': '#6e7681'
    };

    // Initialize
    this.init();
  }

  /**
   * Initialize the graph
   */
  init() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;

    // Set up SVG
    this.svg
      .attr('width', width)
      .attr('height', height);

    // Create main group for zoom/pan
    this.g = this.svg.append('g').attr('class', 'graph-group');

    // Create groups for links and nodes
    this.linkGroup = this.g.append('g').attr('class', 'links');
    this.nodeGroup = this.g.append('g').attr('class', 'nodes');

    // Define arrow marker
    this.svg.append('defs').append('marker')
      .attr('id', 'arrowhead')
      .attr('viewBox', '-0 -5 10 10')
      .attr('refX', 20)
      .attr('refY', 0)
      .attr('orient', 'auto')
      .attr('markerWidth', 6)
      .attr('markerHeight', 6)
      .append('path')
      .attr('d', 'M0,-5L10,0L0,5')
      .attr('class', 'link-arrow')
      .style('fill', '#30363d');

    // Set up zoom
    this.zoom = d3.zoom()
      .scaleExtent([0.1, 4])
      .on('zoom', (event) => {
        this.currentTransform = event.transform;
        this.g.attr('transform', event.transform);
        this.updateMinimap();
      });

    this.svg.call(this.zoom);

    // Set up simulation
    this.simulation = d3.forceSimulation()
      .force('link', d3.forceLink().id(d => d.id).distance(this.options.linkDistance))
      .force('charge', d3.forceManyBody().strength(this.options.chargeStrength))
      .force('center', d3.forceCenter(width / 2, height / 2))
      .force('collision', d3.forceCollide().radius(this.options.collisionRadius))
      .on('tick', () => this.tick());

    // Handle window resize
    window.addEventListener('resize', () => this.resize());

    // Set up context menu
    this.setupContextMenu();
  }

  /**
   * Set graph data
   */
  setData(data) {
    // Clear existing
    this.nodes = [];
    this.links = [];
    this.nodeMap.clear();

    // Process nodes
    for (const node of data.nodes) {
      const graphNode = {
        id: node.id,
        path: node.path,
        name: node.name,
        extension: node.extension,
        directory: node.directory,
        size: node.size,
        lineCount: node.lineCount,
        imports: node.imports || [],
        exports: node.exports || [],
        modified: node.modified,
        // Visual properties
        radius: this.calculateRadius(node.size),
        color: this.getFileColor(node.extension),
        // Physics properties
        x: undefined,
        y: undefined,
        vx: 0,
        vy: 0
      };

      this.nodes.push(graphNode);
      this.nodeMap.set(node.id, graphNode);
    }

    // Process edges
    for (const edge of data.edges) {
      if (this.nodeMap.has(edge.source) && this.nodeMap.has(edge.target)) {
        this.links.push({
          source: edge.source,
          target: edge.target,
          type: edge.type || 'static'
        });
      }
    }

    // Check if we should use canvas for large graphs
    if (this.nodes.length > this.options.canvasThreshold && !this.options.useCanvas) {
      console.log('Large graph detected, consider using canvas mode');
    }

    // Render
    this.render();
  }

  /**
   * Render the graph
   */
  render() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;

    // Update simulation
    this.simulation.nodes(this.nodes);
    this.simulation.force('link').links(this.links);
    this.simulation.force('center', d3.forceCenter(width / 2, height / 2));
    this.simulation.alpha(1).restart();

    // Render links
    this.linkElements = this.linkGroup.selectAll('.link')
      .data(this.links, d => `${d.source.id || d.source}-${d.target.id || d.target}`)
      .join(
        enter => enter.append('line')
          .attr('class', d => `link ${d.type === 'dynamic' ? 'dynamic' : ''}`)
          .attr('marker-end', 'url(#arrowhead)'),
        update => update,
        exit => exit.remove()
      );

    // Render nodes
    const nodeEnter = this.nodeGroup.selectAll('.node')
      .data(this.nodes.filter(n => !this.hiddenNodes.has(n.id)), d => d.id)
      .join(
        enter => {
          const g = enter.append('g')
            .attr('class', 'node')
            .call(this.drag())
            .on('click', (event, d) => this.handleNodeClick(event, d))
            .on('dblclick', (event, d) => this.handleNodeDoubleClick(event, d))
            .on('contextmenu', (event, d) => this.handleContextMenu(event, d))
            .on('mouseenter', (event, d) => this.handleNodeHover(event, d, true))
            .on('mouseleave', (event, d) => this.handleNodeHover(event, d, false));

          g.append('circle')
            .attr('r', d => d.radius)
            .attr('fill', d => d.color)
            .attr('stroke', d => d3.color(d.color).darker(0.5))
            .attr('stroke-width', 2);

          g.append('text')
            .attr('dy', d => d.radius + 12)
            .text(d => d.name)
            .attr('opacity', this.options.showLabels ? 1 : 0);

          return g;
        },
        update => update,
        exit => exit.remove()
      );

    this.nodeElements = this.nodeGroup.selectAll('.node');

    // Update minimap
    this.updateMinimap();

    // Hide empty state
    document.getElementById('empty-state').style.display = 'none';
  }

  /**
   * Simulation tick - update positions
   */
  tick() {
    if (this.linkElements) {
      this.linkElements
        .attr('x1', d => d.source.x)
        .attr('y1', d => d.source.y)
        .attr('x2', d => d.target.x)
        .attr('y2', d => d.target.y);
    }

    if (this.nodeElements) {
      this.nodeElements.attr('transform', d => `translate(${d.x},${d.y})`);
    }
  }

  /**
   * Set up drag behavior
   */
  drag() {
    return d3.drag()
      .on('start', (event, d) => {
        if (!event.active) this.simulation.alphaTarget(0.3).restart();
        d.fx = d.x;
        d.fy = d.y;
      })
      .on('drag', (event, d) => {
        d.fx = event.x;
        d.fy = event.y;
      })
      .on('end', (event, d) => {
        if (!event.active) this.simulation.alphaTarget(0);
        if (!this.pinnedNodes.has(d.id)) {
          d.fx = null;
          d.fy = null;
        }
      });
  }

  /**
   * Handle node click
   */
  handleNodeClick(event, node) {
    event.stopPropagation();

    // Deselect previous
    if (this.selectedNode) {
      this.nodeElements.filter(d => d.id === this.selectedNode.id)
        .classed('selected', false);
    }

    // Select new
    this.selectedNode = node;
    this.nodeElements.filter(d => d.id === node.id)
      .classed('selected', true);

    // Emit selection event
    window.dispatchEvent(new CustomEvent('node:selected', { detail: node }));
  }

  /**
   * Handle node double click - pin/unpin
   */
  handleNodeDoubleClick(event, node) {
    event.stopPropagation();

    if (this.pinnedNodes.has(node.id)) {
      this.pinnedNodes.delete(node.id);
      node.fx = null;
      node.fy = null;
      this.nodeElements.filter(d => d.id === node.id)
        .classed('pinned', false);
    } else {
      this.pinnedNodes.add(node.id);
      node.fx = node.x;
      node.fy = node.y;
      this.nodeElements.filter(d => d.id === node.id)
        .classed('pinned', true);
    }

    this.simulation.alpha(0.3).restart();
  }

  /**
   * Handle node hover
   */
  handleNodeHover(event, node, entering) {
    if (entering) {
      this.hoveredNode = node;

      // Highlight connected nodes and links
      const connectedIds = new Set([node.id]);
      this.links.forEach(link => {
        const sourceId = link.source.id || link.source;
        const targetId = link.target.id || link.target;
        if (sourceId === node.id) connectedIds.add(targetId);
        if (targetId === node.id) connectedIds.add(sourceId);
      });

      this.nodeElements.classed('dimmed', d => !connectedIds.has(d.id));
      this.linkElements.classed('dimmed', d => {
        const sourceId = d.source.id || d.source;
        const targetId = d.target.id || d.target;
        return sourceId !== node.id && targetId !== node.id;
      });
      this.linkElements.classed('highlighted', d => {
        const sourceId = d.source.id || d.source;
        const targetId = d.target.id || d.target;
        return sourceId === node.id || targetId === node.id;
      });
    } else {
      this.hoveredNode = null;
      this.nodeElements.classed('dimmed', false);
      this.linkElements.classed('dimmed', false);
      this.linkElements.classed('highlighted', false);
    }
  }

  /**
   * Set up context menu
   */
  setupContextMenu() {
    const menu = document.getElementById('context-menu');

    // Close on click outside
    document.addEventListener('click', () => {
      menu.style.display = 'none';
    });

    // Handle menu actions
    menu.querySelectorAll('.context-menu-item').forEach(item => {
      item.addEventListener('click', (e) => {
        const action = item.dataset.action;
        if (this.contextMenuNode) {
          this.handleContextAction(action, this.contextMenuNode);
        }
        menu.style.display = 'none';
      });
    });
  }

  /**
   * Handle context menu
   */
  handleContextMenu(event, node) {
    event.preventDefault();
    event.stopPropagation();

    this.contextMenuNode = node;
    const menu = document.getElementById('context-menu');

    menu.style.display = 'block';
    menu.style.left = event.pageX + 'px';
    menu.style.top = event.pageY + 'px';

    // Update pin button text
    const pinBtn = menu.querySelector('[data-action="pin"]');
    if (pinBtn) {
      pinBtn.innerHTML = this.pinnedNodes.has(node.id)
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v8m0 0l3-3m-3 3L9 7"/><circle cx="12" cy="14" r="4"/><path d="M12 18v4"/></svg>Unpin position'
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v8m0 0l3-3m-3 3L9 7"/><circle cx="12" cy="14" r="4"/><path d="M12 18v4"/></svg>Pin position';
    }
  }

  /**
   * Handle context menu action
   */
  handleContextAction(action, node) {
    switch (action) {
      case 'focus':
        this.focusOnNode(node);
        break;
      case 'copy':
        navigator.clipboard.writeText(node.path);
        window.ui?.showToast('info', 'Path Copied', node.path);
        break;
      case 'pin':
        this.handleNodeDoubleClick({ stopPropagation: () => {} }, node);
        break;
      case 'hide':
        this.hideNode(node.id);
        break;
    }
  }

  /**
   * Focus on a specific node
   */
  focusOnNode(node) {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;

    const scale = 1.5;
    const x = width / 2 - node.x * scale;
    const y = height / 2 - node.y * scale;

    this.svg.transition().duration(750)
      .call(this.zoom.transform, d3.zoomIdentity.translate(x, y).scale(scale));
  }

  /**
   * Hide a node
   */
  hideNode(nodeId) {
    this.hiddenNodes.add(nodeId);
    this.render();
  }

  /**
   * Show all hidden nodes
   */
  showAllNodes() {
    this.hiddenNodes.clear();
    this.render();
  }

  /**
   * Add a new node (file added)
   */
  addNode(nodeData) {
    const graphNode = {
      id: nodeData.path,
      path: nodeData.path,
      name: nodeData.name,
      extension: nodeData.extension,
      directory: nodeData.directory,
      size: nodeData.size || 0,
      lineCount: nodeData.lineCount || 0,
      imports: [],
      exports: [],
      modified: nodeData.modified,
      radius: this.calculateRadius(nodeData.size || 0),
      color: this.getFileColor(nodeData.extension),
      // Start at center
      x: this.container.clientWidth / 2 + (Math.random() - 0.5) * 100,
      y: this.container.clientHeight / 2 + (Math.random() - 0.5) * 100
    };

    this.nodes.push(graphNode);
    this.nodeMap.set(graphNode.id, graphNode);

    this.render();

    // Animate the new node
    this.nodeElements.filter(d => d.id === graphNode.id)
      .classed('added', true);

    setTimeout(() => {
      this.nodeElements.filter(d => d.id === graphNode.id)
        .classed('added', false);
    }, 1000);
  }

  /**
   * Update a node (file changed)
   */
  updateNode(nodeData) {
    const node = this.nodeMap.get(nodeData.path);
    if (!node) return;

    // Update properties
    node.size = nodeData.size || node.size;
    node.lineCount = nodeData.lineCount || node.lineCount;
    node.modified = nodeData.modified;
    node.radius = this.calculateRadius(node.size);

    // Update visual
    this.nodeElements.filter(d => d.id === node.id)
      .select('circle')
      .attr('r', node.radius);

    // Animate modification
    this.nodeElements.filter(d => d.id === node.id)
      .classed('modified', true);

    setTimeout(() => {
      this.nodeElements.filter(d => d.id === node.id)
        .classed('modified', false);
    }, 1000);
  }

  /**
   * Remove a node (file deleted)
   */
  removeNode(nodeId) {
    // Animate removal
    this.nodeElements.filter(d => d.id === nodeId)
      .classed('removed', true);

    setTimeout(() => {
      // Remove from data
      const index = this.nodes.findIndex(n => n.id === nodeId);
      if (index > -1) {
        this.nodes.splice(index, 1);
      }
      this.nodeMap.delete(nodeId);

      // Remove connected links
      this.links = this.links.filter(l => {
        const sourceId = l.source.id || l.source;
        const targetId = l.target.id || l.target;
        return sourceId !== nodeId && targetId !== nodeId;
      });

      this.render();
    }, 500);
  }

  /**
   * Calculate node radius based on file size
   */
  calculateRadius(size) {
    const minSize = 100;
    const maxSize = 50000;
    const normalizedSize = Math.max(minSize, Math.min(maxSize, size));
    const scale = (normalizedSize - minSize) / (maxSize - minSize);
    return this.options.nodeRadius.min + scale * (this.options.nodeRadius.max - this.options.nodeRadius.min);
  }

  /**
   * Get color for file type
   */
  getFileColor(extension) {
    return this.FILE_COLORS[extension?.toLowerCase()] || this.FILE_COLORS.default;
  }

  /**
   * Toggle simulation
   */
  toggleSimulation() {
    if (this.simulationRunning) {
      this.simulation.stop();
    } else {
      this.simulation.alpha(0.3).restart();
    }
    this.simulationRunning = !this.simulationRunning;
    return this.simulationRunning;
  }

  /**
   * Reset zoom to fit all nodes
   */
  resetZoom() {
    if (this.nodes.length === 0) return;

    const width = this.container.clientWidth;
    const height = this.container.clientHeight;

    // Calculate bounds
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;

    this.nodes.forEach(node => {
      if (node.x !== undefined) {
        minX = Math.min(minX, node.x - node.radius);
        maxX = Math.max(maxX, node.x + node.radius);
        minY = Math.min(minY, node.y - node.radius);
        maxY = Math.max(maxY, node.y + node.radius);
      }
    });

    if (!isFinite(minX)) return;

    const graphWidth = maxX - minX;
    const graphHeight = maxY - minY;

    const scale = 0.9 * Math.min(width / graphWidth, height / graphHeight);
    const x = (width - graphWidth * scale) / 2 - minX * scale;
    const y = (height - graphHeight * scale) / 2 - minY * scale;

    this.svg.transition().duration(750)
      .call(this.zoom.transform, d3.zoomIdentity.translate(x, y).scale(scale));
  }

  /**
   * Zoom in
   */
  zoomIn() {
    this.svg.transition().duration(300)
      .call(this.zoom.scaleBy, 1.3);
  }

  /**
   * Zoom out
   */
  zoomOut() {
    this.svg.transition().duration(300)
      .call(this.zoom.scaleBy, 0.7);
  }

  /**
   * Apply filter to show only certain file types
   */
  applyFilter(extensions) {
    if (!extensions || extensions.length === 0) {
      this.nodeElements.style('display', null);
      this.linkElements.style('display', null);
      return;
    }

    const extSet = new Set(extensions.map(e => e.toLowerCase()));

    this.nodeElements.style('display', d =>
      extSet.has(d.extension?.toLowerCase()) ? null : 'none'
    );

    this.linkElements.style('display', d => {
      const sourceExt = (d.source.extension || '').toLowerCase();
      const targetExt = (d.target.extension || '').toLowerCase();
      return extSet.has(sourceExt) && extSet.has(targetExt) ? null : 'none';
    });
  }

  /**
   * Highlight nodes matching search
   */
  highlightSearch(query) {
    if (!query) {
      this.nodeElements.classed('dimmed', false);
      return;
    }

    const lowerQuery = query.toLowerCase();
    this.nodeElements.classed('dimmed', d =>
      !d.name.toLowerCase().includes(lowerQuery) &&
      !d.path.toLowerCase().includes(lowerQuery)
    );
  }

  /**
   * Select node by path
   */
  selectNodeByPath(path) {
    const node = this.nodeMap.get(path);
    if (node) {
      this.handleNodeClick({ stopPropagation: () => {} }, node);
      this.focusOnNode(node);
    }
  }

  /**
   * Change layout type
   */
  setLayout(type) {
    this.currentLayout = type;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;

    switch (type) {
      case 'force':
        this.simulation.force('center', d3.forceCenter(width / 2, height / 2));
        this.simulation.force('radial', null);
        this.simulation.alpha(1).restart();
        break;

      case 'radial':
        this.simulation.force('center', null);
        this.simulation.force('radial', d3.forceRadial(Math.min(width, height) / 3, width / 2, height / 2));
        this.simulation.alpha(1).restart();
        break;

      case 'hierarchical':
        this.applyHierarchicalLayout();
        break;
    }
  }

  /**
   * Apply hierarchical layout
   */
  applyHierarchicalLayout() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;

    // Group nodes by directory depth
    const depths = new Map();
    this.nodes.forEach(node => {
      const depth = (node.directory.match(/\//g) || []).length;
      if (!depths.has(depth)) depths.set(depth, []);
      depths.get(depth).push(node);
    });

    const maxDepth = Math.max(...depths.keys());
    const levelHeight = height / (maxDepth + 2);

    this.simulation.stop();

    depths.forEach((nodesAtDepth, depth) => {
      const y = (depth + 1) * levelHeight;
      const spacing = width / (nodesAtDepth.length + 1);

      nodesAtDepth.forEach((node, i) => {
        node.fx = (i + 1) * spacing;
        node.fy = y;
      });
    });

    this.tick();

    // Release after positioning
    setTimeout(() => {
      this.nodes.forEach(node => {
        if (!this.pinnedNodes.has(node.id)) {
          node.fx = null;
          node.fy = null;
        }
      });
    }, 100);
  }

  /**
   * Update minimap
   */
  updateMinimap() {
    const minimapSvg = d3.select('#minimap-svg');
    const viewport = document.getElementById('minimap-viewport');

    if (this.nodes.length === 0) return;

    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    const minimapWidth = 180;
    const minimapHeight = 120;

    // Calculate bounds
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;

    this.nodes.forEach(node => {
      if (node.x !== undefined) {
        minX = Math.min(minX, node.x);
        maxX = Math.max(maxX, node.x);
        minY = Math.min(minY, node.y);
        maxY = Math.max(maxY, node.y);
      }
    });

    if (!isFinite(minX)) return;

    const graphWidth = maxX - minX || 1;
    const graphHeight = maxY - minY || 1;
    const scale = Math.min(minimapWidth / graphWidth, minimapHeight / graphHeight) * 0.8;

    const offsetX = (minimapWidth - graphWidth * scale) / 2;
    const offsetY = (minimapHeight - graphHeight * scale) / 2;

    // Draw nodes on minimap
    minimapSvg.selectAll('circle')
      .data(this.nodes)
      .join('circle')
      .attr('cx', d => (d.x - minX) * scale + offsetX)
      .attr('cy', d => (d.y - minY) * scale + offsetY)
      .attr('r', 2)
      .attr('fill', d => d.color);

    // Update viewport rectangle
    const viewportX = (-this.currentTransform.x / this.currentTransform.k - minX) * scale + offsetX;
    const viewportY = (-this.currentTransform.y / this.currentTransform.k - minY) * scale + offsetY;
    const viewportWidth = (width / this.currentTransform.k) * scale;
    const viewportHeight = (height / this.currentTransform.k) * scale;

    viewport.style.left = Math.max(0, viewportX) + 'px';
    viewport.style.top = Math.max(0, viewportY) + 'px';
    viewport.style.width = Math.min(minimapWidth - viewportX, viewportWidth) + 'px';
    viewport.style.height = Math.min(minimapHeight - viewportY, viewportHeight) + 'px';
  }

  /**
   * Handle window resize
   */
  resize() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;

    this.svg.attr('width', width).attr('height', height);
    this.simulation.force('center', d3.forceCenter(width / 2, height / 2));
    this.simulation.alpha(0.3).restart();
  }

  /**
   * Get selected node
   */
  getSelectedNode() {
    return this.selectedNode;
  }

  /**
   * Get node count
   */
  getNodeCount() {
    return this.nodes.length;
  }

  /**
   * Get link count
   */
  getLinkCount() {
    return this.links.length;
  }

  /**
   * Clear the graph
   */
  clear() {
    this.nodes = [];
    this.links = [];
    this.nodeMap.clear();
    this.selectedNode = null;
    this.pinnedNodes.clear();
    this.hiddenNodes.clear();

    this.linkGroup.selectAll('*').remove();
    this.nodeGroup.selectAll('*').remove();

    document.getElementById('empty-state').style.display = 'block';
  }

  /**
   * Mark a node as being read by Claude Code
   */
  markClaudeReading(filePath) {
    const node = this.nodeMap.get(filePath);
    if (!node) return;

    this.nodeElements.filter(d => d.id === filePath)
      .classed('claude-reading', true)
      .select('circle')
      .transition()
      .duration(200)
      .attr('stroke', '#3fb950')
      .attr('stroke-width', 4);

    // Auto-remove after 2 seconds
    setTimeout(() => {
      this.nodeElements.filter(d => d.id === filePath)
        .classed('claude-reading', false)
        .select('circle')
        .transition()
        .duration(500)
        .attr('stroke', d => d3.color(d.color).darker(0.5))
        .attr('stroke-width', 2);
    }, 2000);
  }

  /**
   * Mark a node as being written/edited by Claude Code
   */
  markClaudeWriting(filePath, isPreWrite = true) {
    const node = this.nodeMap.get(filePath);
    if (!node) return;

    const color = isPreWrite ? '#d29922' : '#3fb950'; // Orange for pending, green for complete

    this.nodeElements.filter(d => d.id === filePath)
      .classed('claude-writing', true)
      .select('circle')
      .transition()
      .duration(200)
      .attr('stroke', color)
      .attr('stroke-width', 6)
      .attr('stroke-dasharray', isPreWrite ? '5,5' : null);

    if (!isPreWrite) {
      // Flash effect on successful write
      this.nodeElements.filter(d => d.id === filePath)
        .select('circle')
        .transition()
        .delay(200)
        .duration(1000)
        .attr('stroke', d => d3.color(d.color).darker(0.5))
        .attr('stroke-width', 2)
        .attr('stroke-dasharray', null);

      this.nodeElements.filter(d => d.id === filePath)
        .classed('claude-writing', false);
    }
  }

  /**
   * Focus on a node by path (string)
   */
  focusOnNodeByPath(filePath) {
    const node = this.nodeMap.get(filePath);
    if (node) {
      this.focusOnNode(node);
    }
  }
}

// Create global instance
window.graph = new GraphVisualization('graph-container');
