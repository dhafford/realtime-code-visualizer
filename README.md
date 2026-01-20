# Code Visualizer

Real-time visualization of your codebase, designed to work with Claude Code.

![Code Visualizer](https://img.shields.io/badge/version-1.0.0-blue.svg)
![Node.js](https://img.shields.io/badge/node-%3E%3D16.0.0-green.svg)
![License](https://img.shields.io/badge/license-MIT-blue.svg)

## Overview

Code Visualizer is an interactive tool that creates a real-time dependency graph of any codebase. It watches for file changes and updates the visualization instantly, making it perfect for use alongside Claude Code to see what's being modified during coding sessions.

## Features

- **Codebase Scanning**: Recursively scan a repository and build a complete dependency/import graph
- **Interactive Visualization**: D3.js force-directed graph showing files as nodes and imports/dependencies as edges
- **Real-Time File Watching**: Detect file changes instantly using chokidar and highlight modified files
- **Live Updates via WebSocket**: Push changes to the browser in real-time without refresh
- **File Content Preview**: Click any node to see file contents with syntax highlighting
- **Change Diff View**: Show what changed when a file is modified
- **Filter & Search**: Filter by file type, search for specific files/modules
- **Activity Log**: Scrolling log of all file system events with timestamps

## Quick Start

```bash
# Navigate to the project directory
cd code-visualizer

# Install dependencies
npm install

# Start the server
npm start /path/to/your/repo
```

Open http://localhost:3333 in your browser.

## Installation

```bash
# Clone or copy the code-visualizer directory
cd code-visualizer

# Install dependencies
npm install

# Start in development mode
npm run dev
```

## Usage

### Basic Usage

```bash
# Scan and visualize a specific repository
node server.js /path/to/your/project

# Or just start the server and enter the path in the UI
node server.js
```

### With Custom Port

```bash
node server.js --port=8080 /path/to/your/project
```

### Usage with Claude Code

1. Start the visualizer pointing to your project:
   ```bash
   npm start /path/to/your/project
   ```

2. Open http://localhost:3333 in your browser

3. Open the same project in Claude Code

4. Watch the visualization update in real-time as Claude makes changes!

## Keyboard Shortcuts

### Navigation
| Key | Action |
|-----|--------|
| `Space` | Pause/resume force simulation |
| `R` | Reset zoom to fit all nodes |
| `F` | Focus on selected node |
| `+` / `-` | Zoom in/out |

### Panels
| Key | Action |
|-----|--------|
| `S` | Toggle side panel |
| `L` | Toggle activity log |
| `/` | Focus search input |
| `Esc` | Close panels/deselect |

### Graph Interaction
| Action | Effect |
|--------|--------|
| Click | Select node |
| Double-click | Pin/unpin node position |
| Right-click | Open context menu |
| Drag | Move node |
| Scroll | Zoom in/out |
| Drag background | Pan view |

### Other
| Key | Action |
|-----|--------|
| `?` | Show keyboard shortcuts |
| `Ctrl+S` | Rescan directory |

## Supported Languages

The visualizer can parse imports/dependencies from:

- **JavaScript/TypeScript**: `.js`, `.jsx`, `.ts`, `.tsx`, `.mjs`, `.cjs`
- **Python**: `.py`
- **Go**: `.go`
- **Rust**: `.rs`
- **Java**: `.java`
- **C/C++**: `.c`, `.cpp`, `.h`, `.hpp`
- **Ruby**: `.rb`
- **PHP**: `.php`

Other file types are included in the visualization but without dependency edges.

## File Type Colors

| Color | File Type |
|-------|-----------|
| Yellow (#f7df1e) | JavaScript |
| Blue (#3178c6) | TypeScript |
| Cyan (#61dafb) | React (JSX) |
| Blue (#3776ab) | Python |
| Cyan (#00add8) | Go |
| Orange (#dea584) | Rust |
| Blue (#007396) | Java |
| Red (#cc342d) | Ruby |
| Purple (#777bb4) | PHP |
| Blue (#264de4) | CSS |
| Orange (#e34c26) | HTML |
| Gray (#6e7681) | Other |

## API Endpoints

### REST API

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/scan?path=<path>` | Scan a directory |
| `GET` | `/api/file?path=<path>` | Get file contents |
| `POST` | `/api/watch` | Start watching directory |
| `POST` | `/api/unwatch` | Stop watching |
| `GET` | `/api/stats` | Get current statistics |
| `GET` | `/api/rescan` | Rescan current directory |

### WebSocket Events

| Event | Direction | Description |
|-------|-----------|-------------|
| `scan:start` | Server → Client | Scan started |
| `scan:progress` | Server → Client | Scan progress update |
| `scan:complete` | Server → Client | Scan completed with data |
| `file:added` | Server → Client | New file detected |
| `file:changed` | Server → Client | File modified |
| `file:removed` | Server → Client | File deleted |

## Configuration

### Ignored Patterns

By default, the following patterns are ignored:
- `node_modules/**`
- `.git/**`
- `dist/**`, `build/**`
- `__pycache__/**`, `.venv/**`
- `*.min.js`, `*.map`
- Lock files (`package-lock.json`, `yarn.lock`, etc.)

### Performance

- Initial scan: < 5s for 1000 files
- Real-time update latency: < 100ms
- Smooth 60fps graph animations
- Memory usage: < 500MB for large repos

For very large repositories (> 500 nodes), consider using canvas mode for better performance.

## Project Structure

```
code-visualizer/
├── package.json          # Dependencies and scripts
├── server.js             # Express + Socket.io server
├── lib/
│   ├── scanner.js        # Codebase scanning & dependency extraction
│   ├── watcher.js        # File system watcher with debouncing
│   ├── parser.js         # Import/export parsing for various languages
│   └── differ.js         # Diff generation for changed files
├── public/
│   ├── index.html        # Main HTML file
│   ├── css/
│   │   └── styles.css    # Complete styling with dark theme
│   └── js/
│       ├── app.js        # Main application logic
│       ├── graph.js      # D3.js visualization
│       ├── socket.js     # Socket.io client handling
│       ├── ui.js         # UI components
│       └── search.js     # Search & filter functionality
└── README.md             # This file
```

## Dependencies

- **express**: Web server framework
- **socket.io**: Real-time WebSocket communication
- **chokidar**: Cross-platform file system watching
- **diff**: Text diff generation
- **glob**: File pattern matching
- **minimatch**: Glob pattern matching

Frontend libraries (loaded from CDN):
- **D3.js v7**: Data visualization
- **Socket.io Client**: WebSocket client
- **Highlight.js**: Syntax highlighting

## Troubleshooting

### Server won't start
- Make sure port 3333 is not in use
- Check Node.js version (requires >= 16.0.0)

### Files not being detected
- Check if the file type is in the supported extensions list
- Make sure the file is not in an ignored directory (node_modules, .git, etc.)

### Graph is slow
- For large repositories, the graph may take a moment to stabilize
- Press `Space` to pause the simulation if needed
- Use file type filters to reduce the number of visible nodes

### WebSocket disconnects
- Check browser console for errors
- The client will automatically attempt to reconnect

## License

MIT License - feel free to use this tool for any purpose.

## Contributing

Contributions are welcome! Feel free to submit issues and pull requests.

---

Built with Node.js, D3.js, and Socket.io for real-time code visualization.
