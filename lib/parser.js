/**
 * Import/Dependency Parser
 * Extracts imports and exports from various programming languages
 */

const fs = require('fs');
const path = require('path');

class Parser {
  constructor(rootPath) {
    this.rootPath = rootPath;
  }

  /**
   * Parse a file and extract imports/exports
   */
  parse(content, filePath, extension) {
    const ext = extension.toLowerCase();

    switch (ext) {
      case '.js':
      case '.jsx':
      case '.mjs':
      case '.cjs':
        return this.parseJavaScript(content, filePath, false);

      case '.ts':
      case '.tsx':
        return this.parseJavaScript(content, filePath, true);

      case '.py':
        return this.parsePython(content, filePath);

      case '.go':
        return this.parseGo(content, filePath);

      case '.rs':
        return this.parseRust(content, filePath);

      case '.java':
        return this.parseJava(content, filePath);

      case '.c':
      case '.cpp':
      case '.h':
      case '.hpp':
        return this.parseCpp(content, filePath);

      case '.rb':
        return this.parseRuby(content, filePath);

      case '.php':
        return this.parsePHP(content, filePath);

      default:
        return { imports: [], exports: [] };
    }
  }

  /**
   * Parse JavaScript/TypeScript imports and exports
   */
  parseJavaScript(content, filePath, isTypeScript) {
    const imports = [];
    const exports = [];

    // Remove comments to avoid false matches
    const cleanContent = this.removeJSComments(content);

    // ES6 imports: import X from 'Y', import { X } from 'Y', import * as X from 'Y'
    const importRegex = /import\s+(?:(?:(\w+)(?:\s*,\s*)?)?(?:\{([^}]*)\})?(?:\*\s+as\s+(\w+))?)\s+from\s+['"]([^'"]+)['"]/g;
    let match;

    while ((match = importRegex.exec(cleanContent)) !== null) {
      const [, defaultImport, namedImports, namespaceImport, source] = match;
      const resolved = this.resolveJSImport(source, filePath);

      imports.push({
        source,
        resolved,
        type: 'static',
        name: defaultImport || namespaceImport || (namedImports ? namedImports.trim() : 'default')
      });
    }

    // Side-effect imports: import 'Y'
    const sideEffectRegex = /import\s+['"]([^'"]+)['"]/g;
    while ((match = sideEffectRegex.exec(cleanContent)) !== null) {
      const [, source] = match;
      // Skip if already matched as regular import
      if (!imports.some(i => i.source === source)) {
        const resolved = this.resolveJSImport(source, filePath);
        imports.push({
          source,
          resolved,
          type: 'side-effect',
          name: '*'
        });
      }
    }

    // CommonJS require: require('Y')
    const requireRegex = /(?:const|let|var)\s+(?:(\w+)|\{([^}]*)\})\s*=\s*require\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
    while ((match = requireRegex.exec(cleanContent)) !== null) {
      const [, defaultReq, destructured, source] = match;
      const resolved = this.resolveJSImport(source, filePath);

      imports.push({
        source,
        resolved,
        type: 'commonjs',
        name: defaultReq || destructured || 'default'
      });
    }

    // Standalone require
    const standaloneRequireRegex = /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
    while ((match = standaloneRequireRegex.exec(cleanContent)) !== null) {
      const [, source] = match;
      if (!imports.some(i => i.source === source)) {
        const resolved = this.resolveJSImport(source, filePath);
        imports.push({
          source,
          resolved,
          type: 'commonjs',
          name: '*'
        });
      }
    }

    // Dynamic imports: import('Y')
    const dynamicRegex = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
    while ((match = dynamicRegex.exec(cleanContent)) !== null) {
      const [, source] = match;
      const resolved = this.resolveJSImport(source, filePath);

      imports.push({
        source,
        resolved,
        type: 'dynamic',
        name: '*'
      });
    }

    // TypeScript type imports
    if (isTypeScript) {
      const typeImportRegex = /import\s+type\s+(?:\{([^}]*)\}|(\w+))\s+from\s+['"]([^'"]+)['"]/g;
      while ((match = typeImportRegex.exec(cleanContent)) !== null) {
        const [, namedTypes, defaultType, source] = match;
        const resolved = this.resolveJSImport(source, filePath);

        imports.push({
          source,
          resolved,
          type: 'type',
          name: namedTypes || defaultType
        });
      }
    }

    // ES6 exports
    const exportRegex = /export\s+(?:(default)\s+)?(?:(const|let|var|function|class|interface|type|enum)\s+)?(\w+)?/g;
    while ((match = exportRegex.exec(cleanContent)) !== null) {
      const [, isDefault, keyword, name] = match;
      if (name || isDefault) {
        exports.push({
          name: isDefault ? 'default' : name,
          type: keyword || 'default'
        });
      }
    }

    // Re-exports: export { X } from 'Y'
    const reExportRegex = /export\s+\{([^}]*)\}\s+from\s+['"]([^'"]+)['"]/g;
    while ((match = reExportRegex.exec(cleanContent)) !== null) {
      const [, names, source] = match;
      const resolved = this.resolveJSImport(source, filePath);

      imports.push({
        source,
        resolved,
        type: 're-export',
        name: names.trim()
      });
    }

    return { imports, exports };
  }

  /**
   * Parse Python imports
   */
  parsePython(content, filePath) {
    const imports = [];
    const exports = [];

    // Remove comments
    const cleanContent = content.replace(/#.*$/gm, '');

    // import X, import X as Y, import X, Y
    const importRegex = /^import\s+([^\n]+)/gm;
    let match;

    while ((match = importRegex.exec(cleanContent)) !== null) {
      const [, modules] = match;
      const parts = modules.split(',').map(p => p.trim());

      for (const part of parts) {
        const asMatch = part.match(/(\S+)(?:\s+as\s+(\S+))?/);
        if (asMatch) {
          const [, moduleName] = asMatch;
          const resolved = this.resolvePythonImport(moduleName, filePath);
          imports.push({
            source: moduleName,
            resolved,
            type: 'import',
            name: moduleName
          });
        }
      }
    }

    // from X import Y, from . import Y, from ..module import Y
    const fromImportRegex = /^from\s+(\S+)\s+import\s+([^\n]+)/gm;
    while ((match = fromImportRegex.exec(cleanContent)) !== null) {
      const [, module, names] = match;
      const resolved = this.resolvePythonImport(module, filePath);

      imports.push({
        source: module,
        resolved,
        type: module.startsWith('.') ? 'relative' : 'from',
        name: names.trim()
      });
    }

    // __all__ exports
    const allMatch = content.match(/__all__\s*=\s*\[([^\]]+)\]/);
    if (allMatch) {
      const exportNames = allMatch[1].match(/['"](\w+)['"]/g) || [];
      for (const name of exportNames) {
        exports.push({ name: name.replace(/['"]/g, ''), type: 'all' });
      }
    }

    return { imports, exports };
  }

  /**
   * Parse Go imports
   */
  parseGo(content, filePath) {
    const imports = [];
    const exports = [];

    // Remove comments
    const cleanContent = this.removeGoComments(content);

    // Single import: import "X"
    const singleImportRegex = /import\s+(?:(\w+)\s+)?["']([^"']+)["']/g;
    let match;

    while ((match = singleImportRegex.exec(cleanContent)) !== null) {
      const [, alias, source] = match;
      const resolved = this.resolveGoImport(source, filePath);

      imports.push({
        source,
        resolved,
        type: alias === '_' ? 'side-effect' : 'import',
        name: alias || path.basename(source)
      });
    }

    // Grouped imports: import ( "X" "Y" )
    const groupImportRegex = /import\s*\(([\s\S]*?)\)/g;
    while ((match = groupImportRegex.exec(cleanContent)) !== null) {
      const [, group] = match;
      const lineRegex = /(?:(\w+)\s+)?["']([^"']+)["']/g;
      let lineMatch;

      while ((lineMatch = lineRegex.exec(group)) !== null) {
        const [, alias, source] = lineMatch;
        const resolved = this.resolveGoImport(source, filePath);

        imports.push({
          source,
          resolved,
          type: alias === '_' ? 'side-effect' : 'import',
          name: alias || path.basename(source)
        });
      }
    }

    // Exported functions/types (capitalized identifiers)
    const exportRegex = /^(?:func|type|var|const)\s+([A-Z]\w*)/gm;
    while ((match = exportRegex.exec(content)) !== null) {
      exports.push({ name: match[1], type: 'exported' });
    }

    return { imports, exports };
  }

  /**
   * Parse Rust imports
   */
  parseRust(content, filePath) {
    const imports = [];
    const exports = [];

    // Remove comments
    const cleanContent = this.removeRustComments(content);

    // use statements: use X, use X::Y, use X::{Y, Z}
    const useRegex = /use\s+(?:crate::)?([^;]+);/g;
    let match;

    while ((match = useRegex.exec(cleanContent)) !== null) {
      const [, usePath] = match;
      const resolved = this.resolveRustImport(usePath.trim(), filePath);

      imports.push({
        source: usePath.trim(),
        resolved,
        type: 'use',
        name: usePath.split('::').pop().replace(/[{}]/g, '').trim()
      });
    }

    // mod statements: mod X
    const modRegex = /mod\s+(\w+)\s*;/g;
    while ((match = modRegex.exec(cleanContent)) !== null) {
      const [, modName] = match;
      const resolved = this.resolveRustMod(modName, filePath);

      imports.push({
        source: modName,
        resolved,
        type: 'mod',
        name: modName
      });
    }

    // pub exports
    const pubRegex = /pub\s+(?:fn|struct|enum|trait|type|const|static|mod)\s+(\w+)/g;
    while ((match = pubRegex.exec(cleanContent)) !== null) {
      exports.push({ name: match[1], type: 'pub' });
    }

    return { imports, exports };
  }

  /**
   * Parse Java imports
   */
  parseJava(content, filePath) {
    const imports = [];
    const exports = [];

    // import statements: import X.Y.Z, import static X.Y.Z
    const importRegex = /import\s+(static\s+)?([^;]+);/g;
    let match;

    while ((match = importRegex.exec(content)) !== null) {
      const [, isStatic, importPath] = match;
      const resolved = this.resolveJavaImport(importPath.trim(), filePath);

      imports.push({
        source: importPath.trim(),
        resolved,
        type: isStatic ? 'static' : 'import',
        name: importPath.split('.').pop()
      });
    }

    // public class/interface/enum exports
    const exportRegex = /public\s+(?:abstract\s+)?(?:class|interface|enum)\s+(\w+)/g;
    while ((match = exportRegex.exec(content)) !== null) {
      exports.push({ name: match[1], type: 'public' });
    }

    return { imports, exports };
  }

  /**
   * Parse C/C++ includes
   */
  parseCpp(content, filePath) {
    const imports = [];
    const exports = [];

    // #include statements: #include <X> or #include "X"
    const includeRegex = /#include\s+([<"])([^>"]+)[>"]/g;
    let match;

    while ((match = includeRegex.exec(content)) !== null) {
      const [, bracket, includePath] = match;
      const resolved = this.resolveCppInclude(includePath, filePath, bracket === '"');

      imports.push({
        source: includePath,
        resolved,
        type: bracket === '"' ? 'local' : 'system',
        name: path.basename(includePath)
      });
    }

    return { imports, exports };
  }

  /**
   * Parse Ruby requires
   */
  parseRuby(content, filePath) {
    const imports = [];
    const exports = [];

    // require and require_relative
    const requireRegex = /require(?:_relative)?\s+['"]([^'"]+)['"]/g;
    let match;

    while ((match = requireRegex.exec(content)) !== null) {
      const [fullMatch, requirePath] = match;
      const isRelative = fullMatch.includes('require_relative');
      const resolved = this.resolveRubyRequire(requirePath, filePath, isRelative);

      imports.push({
        source: requirePath,
        resolved,
        type: isRelative ? 'relative' : 'require',
        name: path.basename(requirePath)
      });
    }

    return { imports, exports };
  }

  /**
   * Parse PHP includes/requires
   */
  parsePHP(content, filePath) {
    const imports = [];
    const exports = [];

    // require, require_once, include, include_once
    const includeRegex = /(?:require|include)(?:_once)?\s*\(?['"]([^'"]+)['"]\)?/g;
    let match;

    while ((match = includeRegex.exec(content)) !== null) {
      const [, includePath] = match;
      const resolved = this.resolvePHPInclude(includePath, filePath);

      imports.push({
        source: includePath,
        resolved,
        type: 'include',
        name: path.basename(includePath)
      });
    }

    // use statements: use Namespace\Class
    const useRegex = /use\s+([^;]+);/g;
    while ((match = useRegex.exec(content)) !== null) {
      const [, usePath] = match;
      imports.push({
        source: usePath.trim(),
        resolved: null, // PHP namespaces don't directly map to files
        type: 'use',
        name: usePath.split('\\').pop()
      });
    }

    return { imports, exports };
  }

  // === Resolution helpers ===

  /**
   * Resolve JavaScript/TypeScript import path
   */
  resolveJSImport(source, filePath) {
    // Skip external modules
    if (!source.startsWith('.') && !source.startsWith('/')) {
      return null;
    }

    const fileDir = path.dirname(filePath);
    let resolvedPath = path.normalize(path.join(fileDir, source));

    // Try various extensions
    const extensions = ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.json'];
    const indexFiles = extensions.map(ext => `index${ext}`);

    // Check exact path
    if (this.fileExists(resolvedPath)) {
      return resolvedPath;
    }

    // Try with extensions
    for (const ext of extensions) {
      if (this.fileExists(resolvedPath + ext)) {
        return resolvedPath + ext;
      }
    }

    // Try as directory with index file
    for (const indexFile of indexFiles) {
      const indexPath = path.join(resolvedPath, indexFile);
      if (this.fileExists(indexPath)) {
        return indexPath;
      }
    }

    return null;
  }

  /**
   * Resolve Python import
   */
  resolvePythonImport(module, filePath) {
    // Handle relative imports
    if (module.startsWith('.')) {
      const fileDir = path.dirname(filePath);
      const levels = (module.match(/^\.+/) || [''])[0].length;
      let baseDir = fileDir;

      for (let i = 1; i < levels; i++) {
        baseDir = path.dirname(baseDir);
      }

      const modulePath = module.replace(/^\.+/, '').replace(/\./g, '/');
      const fullPath = path.join(baseDir, modulePath);

      if (this.fileExists(fullPath + '.py')) {
        return fullPath + '.py';
      }
      if (this.fileExists(path.join(fullPath, '__init__.py'))) {
        return path.join(fullPath, '__init__.py');
      }
    }

    // Absolute import - try to find in project
    const modulePath = module.replace(/\./g, '/');
    if (this.fileExists(modulePath + '.py')) {
      return modulePath + '.py';
    }
    if (this.fileExists(path.join(modulePath, '__init__.py'))) {
      return path.join(modulePath, '__init__.py');
    }

    return null;
  }

  /**
   * Resolve Go import
   */
  resolveGoImport(source, filePath) {
    // Go imports are package paths, not file paths
    // Try to find local packages
    const parts = source.split('/');
    const localPath = parts.join('/');

    if (this.directoryExists(localPath)) {
      return localPath;
    }

    return null;
  }

  /**
   * Resolve Rust mod
   */
  resolveRustMod(modName, filePath) {
    const fileDir = path.dirname(filePath);

    // Try mod_name.rs
    const modFile = path.join(fileDir, `${modName}.rs`);
    if (this.fileExists(modFile)) {
      return modFile;
    }

    // Try mod_name/mod.rs
    const modDir = path.join(fileDir, modName, 'mod.rs');
    if (this.fileExists(modDir)) {
      return modDir;
    }

    return null;
  }

  /**
   * Resolve Rust import
   */
  resolveRustImport(usePath, filePath) {
    // Rust use paths are complex - simplified resolution
    const parts = usePath.split('::');
    if (parts[0] === 'crate' || parts[0] === 'super' || parts[0] === 'self') {
      // Local crate imports - would need cargo.toml parsing for proper resolution
      return null;
    }
    return null;
  }

  /**
   * Resolve Java import
   */
  resolveJavaImport(importPath, filePath) {
    // Convert package path to file path
    const javaPath = importPath.replace(/\./g, '/') + '.java';
    if (this.fileExists(javaPath)) {
      return javaPath;
    }

    // Try src/main/java prefix
    const srcPath = path.join('src', 'main', 'java', javaPath);
    if (this.fileExists(srcPath)) {
      return srcPath;
    }

    return null;
  }

  /**
   * Resolve C/C++ include
   */
  resolveCppInclude(includePath, filePath, isLocal) {
    if (isLocal) {
      const fileDir = path.dirname(filePath);
      const localPath = path.join(fileDir, includePath);
      if (this.fileExists(localPath)) {
        return localPath;
      }
    }

    // Try project root
    if (this.fileExists(includePath)) {
      return includePath;
    }

    // Try include directory
    const includeDir = path.join('include', includePath);
    if (this.fileExists(includeDir)) {
      return includeDir;
    }

    return null;
  }

  /**
   * Resolve Ruby require
   */
  resolveRubyRequire(requirePath, filePath, isRelative) {
    if (isRelative) {
      const fileDir = path.dirname(filePath);
      const fullPath = path.join(fileDir, requirePath + '.rb');
      if (this.fileExists(fullPath)) {
        return fullPath;
      }
    }

    // Try lib directory
    const libPath = path.join('lib', requirePath + '.rb');
    if (this.fileExists(libPath)) {
      return libPath;
    }

    return null;
  }

  /**
   * Resolve PHP include
   */
  resolvePHPInclude(includePath, filePath) {
    const fileDir = path.dirname(filePath);
    const fullPath = path.join(fileDir, includePath);

    if (this.fileExists(fullPath)) {
      return fullPath;
    }

    // Try from project root
    if (this.fileExists(includePath)) {
      return includePath;
    }

    return null;
  }

  // === Utility helpers ===

  /**
   * Check if file exists in project
   */
  fileExists(relativePath) {
    try {
      const fullPath = path.join(this.rootPath, relativePath);
      return fs.existsSync(fullPath) && fs.statSync(fullPath).isFile();
    } catch {
      return false;
    }
  }

  /**
   * Check if directory exists in project
   */
  directoryExists(relativePath) {
    try {
      const fullPath = path.join(this.rootPath, relativePath);
      return fs.existsSync(fullPath) && fs.statSync(fullPath).isDirectory();
    } catch {
      return false;
    }
  }

  /**
   * Remove JavaScript comments
   */
  removeJSComments(content) {
    // Remove single-line comments
    let result = content.replace(/\/\/.*$/gm, '');
    // Remove multi-line comments
    result = result.replace(/\/\*[\s\S]*?\*\//g, '');
    return result;
  }

  /**
   * Remove Go comments
   */
  removeGoComments(content) {
    let result = content.replace(/\/\/.*$/gm, '');
    result = result.replace(/\/\*[\s\S]*?\*\//g, '');
    return result;
  }

  /**
   * Remove Rust comments
   */
  removeRustComments(content) {
    let result = content.replace(/\/\/.*$/gm, '');
    result = result.replace(/\/\*[\s\S]*?\*\//g, '');
    return result;
  }
}

module.exports = { Parser };
