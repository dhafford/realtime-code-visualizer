#!/usr/bin/env node

/**
 * Claude Code Visualizer Hook
 * Sends Claude Code activity events to the visualizer server
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

// Configuration
const VISUALIZER_HOST = 'localhost';
const VISUALIZER_PORT = 3333;
const TIMEOUT_MS = 1000;

/**
 * Parse the most recent user prompt from transcript
 */
function parseTranscript(transcriptPath) {
  try {
    if (!transcriptPath || !fs.existsSync(transcriptPath)) {
      return { userPrompt: null, claudeReasoning: null };
    }

    const content = fs.readFileSync(transcriptPath, 'utf-8');
    const lines = content.trim().split('\n').filter(Boolean);

    let userPrompt = null;
    let claudeReasoning = null;

    // Read from end to find most recent messages
    for (let i = lines.length - 1; i >= 0; i--) {
      try {
        const entry = JSON.parse(lines[i]);

        if (entry.type === 'human' && !userPrompt) {
          // Extract text from human message
          if (typeof entry.message === 'string') {
            userPrompt = entry.message;
          } else if (entry.message?.content) {
            if (typeof entry.message.content === 'string') {
              userPrompt = entry.message.content;
            } else if (Array.isArray(entry.message.content)) {
              const textPart = entry.message.content.find(p => p.type === 'text');
              userPrompt = textPart?.text || null;
            }
          }
        }

        if (entry.type === 'assistant' && !claudeReasoning) {
          // Extract reasoning from assistant message
          if (typeof entry.message === 'string') {
            claudeReasoning = entry.message.substring(0, 500);
          } else if (entry.message?.content) {
            if (typeof entry.message.content === 'string') {
              claudeReasoning = entry.message.content.substring(0, 500);
            } else if (Array.isArray(entry.message.content)) {
              const textPart = entry.message.content.find(p => p.type === 'text');
              claudeReasoning = textPart?.text?.substring(0, 500) || null;
            }
          }
        }

        if (userPrompt && claudeReasoning) break;
      } catch (e) {
        // Skip malformed lines
      }
    }

    return { userPrompt, claudeReasoning };
  } catch (e) {
    return { userPrompt: null, claudeReasoning: null };
  }
}

/**
 * Send event to visualizer
 */
function sendEvent(data) {
  return new Promise((resolve) => {
    const payload = JSON.stringify(data);

    const req = http.request({
      hostname: VISUALIZER_HOST,
      port: VISUALIZER_PORT,
      path: '/api/claude-code/event',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      },
      timeout: TIMEOUT_MS
    });

    req.on('error', () => {
      // Silently ignore errors - don't block Claude Code
      resolve();
    });

    req.on('timeout', () => {
      req.destroy();
      resolve();
    });

    req.on('response', () => {
      resolve();
    });

    req.write(payload);
    req.end();
  });
}

/**
 * Main function
 */
async function main() {
  let input = '';

  // Read JSON from stdin
  process.stdin.setEncoding('utf8');

  for await (const chunk of process.stdin) {
    input += chunk;
  }

  try {
    const data = JSON.parse(input);

    // Get transcript context
    const { userPrompt, claudeReasoning } = parseTranscript(data.transcript_path);

    // Build event payload
    const payload = {
      eventType: data.hook_event_name || 'unknown',
      sessionId: data.session_id || 'unknown',
      toolName: data.tool_name || null,
      toolInput: data.tool_input || {},
      toolResponse: data.tool_response || null,
      userPrompt,
      claudeReasoning,
      cwd: data.cwd || process.cwd(),
      timestamp: new Date().toISOString()
    };

    // Send to visualizer
    await sendEvent(payload);

    // Exit successfully
    process.exit(0);
  } catch (e) {
    // Exit without error even if parsing fails
    process.exit(0);
  }
}

main();
