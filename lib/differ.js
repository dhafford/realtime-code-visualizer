/**
 * Diff Generator
 * Generates diffs between file versions using the 'diff' library
 */

const Diff = require('diff');

class Differ {
  constructor(options = {}) {
    this.options = {
      contextLines: options.contextLines || 3,
      maxDiffSize: options.maxDiffSize || 100000, // 100KB
      ...options
    };
  }

  /**
   * Generate a unified diff between two content strings
   */
  generateDiff(oldContent, newContent, fileName = 'file') {
    if (!oldContent && !newContent) {
      return null;
    }

    // Handle new file
    if (!oldContent) {
      const lines = newContent.split('\n');
      return {
        type: 'new',
        fileName,
        additions: lines.length,
        deletions: 0,
        changes: [{
          type: 'add',
          content: newContent,
          lineStart: 1,
          lineEnd: lines.length
        }],
        unified: this.createUnifiedDiff('', newContent, fileName),
        summary: `New file with ${lines.length} lines`
      };
    }

    // Handle deleted file
    if (!newContent) {
      const lines = oldContent.split('\n');
      return {
        type: 'deleted',
        fileName,
        additions: 0,
        deletions: lines.length,
        changes: [{
          type: 'remove',
          content: oldContent,
          lineStart: 1,
          lineEnd: lines.length
        }],
        unified: this.createUnifiedDiff(oldContent, '', fileName),
        summary: `File deleted (${lines.length} lines)`
      };
    }

    // Skip diff for very large files
    if (oldContent.length > this.options.maxDiffSize || newContent.length > this.options.maxDiffSize) {
      return {
        type: 'modified',
        fileName,
        additions: -1,
        deletions: -1,
        changes: [],
        unified: '// Diff skipped: file too large',
        summary: 'File modified (diff skipped due to size)',
        truncated: true
      };
    }

    // Generate line-by-line diff
    const lineDiff = Diff.diffLines(oldContent, newContent);
    const changes = [];
    let additions = 0;
    let deletions = 0;
    let currentLine = 1;

    for (const part of lineDiff) {
      const lineCount = part.count || part.value.split('\n').length - (part.value.endsWith('\n') ? 1 : 0);

      if (part.added) {
        additions += lineCount;
        changes.push({
          type: 'add',
          content: part.value,
          lineStart: currentLine,
          lineEnd: currentLine + lineCount - 1
        });
        currentLine += lineCount;
      } else if (part.removed) {
        deletions += lineCount;
        changes.push({
          type: 'remove',
          content: part.value,
          lineStart: currentLine,
          lineEnd: currentLine + lineCount - 1
        });
      } else {
        currentLine += lineCount;
      }
    }

    // Generate unified diff format
    const unified = this.createUnifiedDiff(oldContent, newContent, fileName);

    // Create summary
    const summary = this.createSummary(additions, deletions, changes);

    return {
      type: 'modified',
      fileName,
      additions,
      deletions,
      changes,
      unified,
      summary,
      hunks: this.createHunks(lineDiff)
    };
  }

  /**
   * Create unified diff format
   */
  createUnifiedDiff(oldContent, newContent, fileName) {
    const patch = Diff.createPatch(
      fileName,
      oldContent,
      newContent,
      'Previous',
      'Current',
      { context: this.options.contextLines }
    );

    return patch;
  }

  /**
   * Create hunks from diff parts
   */
  createHunks(lineDiff) {
    const hunks = [];
    let currentHunk = null;
    let oldLine = 1;
    let newLine = 1;

    for (const part of lineDiff) {
      const lines = part.value.split('\n');
      // Remove trailing empty string from split
      if (lines[lines.length - 1] === '') {
        lines.pop();
      }

      if (part.added || part.removed) {
        if (!currentHunk) {
          currentHunk = {
            oldStart: oldLine,
            newStart: newLine,
            lines: []
          };
        }

        for (const line of lines) {
          if (part.added) {
            currentHunk.lines.push({ type: 'add', content: line, newLine: newLine++ });
          } else {
            currentHunk.lines.push({ type: 'remove', content: line, oldLine: oldLine++ });
          }
        }
      } else {
        // Context lines
        if (currentHunk) {
          // Add some context to the end of the hunk
          const contextCount = Math.min(lines.length, this.options.contextLines);
          for (let i = 0; i < contextCount; i++) {
            currentHunk.lines.push({
              type: 'context',
              content: lines[i],
              oldLine: oldLine + i,
              newLine: newLine + i
            });
          }

          // Finalize hunk
          currentHunk.oldCount = currentHunk.lines.filter(l => l.type !== 'add').length;
          currentHunk.newCount = currentHunk.lines.filter(l => l.type !== 'remove').length;
          hunks.push(currentHunk);
          currentHunk = null;
        }

        oldLine += lines.length;
        newLine += lines.length;
      }
    }

    // Finalize last hunk if exists
    if (currentHunk) {
      currentHunk.oldCount = currentHunk.lines.filter(l => l.type !== 'add').length;
      currentHunk.newCount = currentHunk.lines.filter(l => l.type !== 'remove').length;
      hunks.push(currentHunk);
    }

    return hunks;
  }

  /**
   * Create human-readable summary
   */
  createSummary(additions, deletions, changes) {
    const parts = [];

    if (additions > 0) {
      parts.push(`+${additions} line${additions === 1 ? '' : 's'}`);
    }
    if (deletions > 0) {
      parts.push(`-${deletions} line${deletions === 1 ? '' : 's'}`);
    }

    if (parts.length === 0) {
      return 'No changes';
    }

    return parts.join(', ');
  }

  /**
   * Generate word-level diff for a single line
   */
  diffWords(oldLine, newLine) {
    const wordDiff = Diff.diffWords(oldLine, newLine);
    return wordDiff.map(part => ({
      value: part.value,
      type: part.added ? 'add' : part.removed ? 'remove' : 'context'
    }));
  }

  /**
   * Generate character-level diff for a single line
   */
  diffChars(oldLine, newLine) {
    const charDiff = Diff.diffChars(oldLine, newLine);
    return charDiff.map(part => ({
      value: part.value,
      type: part.added ? 'add' : part.removed ? 'remove' : 'context'
    }));
  }

  /**
   * Check if two contents are identical
   */
  areIdentical(oldContent, newContent) {
    return oldContent === newContent;
  }

  /**
   * Get statistics about the diff
   */
  getStats(diffResult) {
    if (!diffResult) {
      return { additions: 0, deletions: 0, totalChanges: 0 };
    }

    return {
      additions: diffResult.additions,
      deletions: diffResult.deletions,
      totalChanges: diffResult.additions + diffResult.deletions,
      hunkCount: diffResult.hunks ? diffResult.hunks.length : 0
    };
  }

  /**
   * Format diff for HTML display
   */
  formatForHTML(diffResult) {
    if (!diffResult || !diffResult.hunks) {
      return '';
    }

    let html = '<div class="diff">';

    for (const hunk of diffResult.hunks) {
      html += `<div class="diff-hunk">`;
      html += `<div class="diff-hunk-header">@@ -${hunk.oldStart},${hunk.oldCount} +${hunk.newStart},${hunk.newCount} @@</div>`;

      for (const line of hunk.lines) {
        const prefix = line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' ';
        const className = `diff-line diff-${line.type}`;
        const escapedContent = this.escapeHTML(line.content);
        html += `<div class="${className}"><span class="diff-prefix">${prefix}</span><span class="diff-content">${escapedContent}</span></div>`;
      }

      html += '</div>';
    }

    html += '</div>';
    return html;
  }

  /**
   * Escape HTML special characters
   */
  escapeHTML(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}

module.exports = { Differ };
