import { DynamicTool } from '@langchain/core/tools';
import { CodebaseIndexer } from '../ai/rag.js';

// Singleton indexer
let indexer = null;

function getIndexer() {
  if (!indexer) {
    indexer = new CodebaseIndexer(process.cwd());
  }
  return indexer;
}

/**
 * Available Google Generative AI tools configuration
 */
export const availableTools = [
  {
    id: 'google_search',
    name: 'Google Search',
    description: 'Access the latest information using Google search. (Native Gemini Tool)',
    getTool: () => null, // Native
    native: { googleSearch: {} },
    enabled: true,
  },
  {
    id: 'code_execution',
    name: 'Code Execution',
    description: 'Generate and execute Python code. (Native Gemini Tool)',
    getTool: () => null, // Native
    native: { codeExecution: {} },
    enabled: true,
  },
  {
    id: 'search_codebase',
    name: 'Search Codebase',
    description: 'Search the local project codebase for code snippets, functions, or logic.',
    getTool: () => new DynamicTool({
      name: "search_codebase",
      description: "Search the local project codebase for code snippets, functions, or logic. Input should be a search query string.",
      func: async (query) => {
        try {
          const idx = getIndexer();
          const results = await idx.search(query);
          return JSON.stringify(results, null, 2);
        } catch (error) {
          return "Error searching codebase: " + error.message;
        }
      }
    }),
    enabled: true,
  }
];

/**
 * Get enabled tools as a tools object for LangChain
 */
export function getEnabledTools() {
  const tools = [];
  availableTools.forEach(t => {
    if (t.enabled && t.getTool) {
      const toolInstance = t.getTool();
      if (toolInstance) tools.push(toolInstance);
    }
  });

  return tools.length > 0 ? tools : [];
}

/**
 * Get enabled Gemini built-in tools (Google Search, code execution)
 */
export function getEnabledNativeTools() {
  return availableTools.filter(t => t.enabled && t.native).map(t => t.native);
}

/**
 * Toggle a tool's enabled state
 */
export function toggleTool(toolId) {
  const tool = availableTools.find(t => t.id === toolId);
  if (tool) {
    tool.enabled = !tool.enabled;
    return tool.enabled;
  }
  return false;
}

/**
 * Enable specific tools
 */
export function enableTools(toolIds) {

  availableTools.forEach(tool => {
    tool.enabled = toolIds.includes(tool.id);
  });

}

/**
 * Get all enabled tool names
 */
export function getEnabledToolNames() {
  const names = availableTools.filter(t => t.enabled).map(t => t.name);
  return names;
}

/**
 * Reset all tools (disable all)
 */
export function resetTools() {
  availableTools.forEach(tool => {
    tool.enabled = false;
  });
}