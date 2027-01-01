/**
 * Agents and automation tools that drive Posthive over MCP or the REST API.
 * They call us — there is no bespoke integration per tool.
 *
 * Shown on the landing page (platforms section + Pro plan card) and on
 * /pricing, so it lives here rather than being copied into each page.
 * `iconUrl` overrides the favicon lookup where the favicon is poor quality.
 */
export interface AgentTool {
  name: string;
  domain: string;
  iconUrl?: string;
}

export const AGENT_TOOLS: AgentTool[] = [
  { name: "Claude", domain: "claude.ai" },
  { name: "ChatGPT", domain: "chatgpt.com" },
  { name: "Cursor", domain: "cursor.com" },
  { name: "Gemini", domain: "gemini.google.com" },
  { name: "Grok", domain: "grok.com", iconUrl: "/grok.svg" },
  { name: "Manus", domain: "manus.im", iconUrl: "/manus.svg" },
  { name: "Muse", domain: "muse.ai", iconUrl: "/muse.svg" },
  { name: "OpenClaw", domain: "openclaw.ai" },
  { name: "Windsurf", domain: "windsurf.com" },
  { name: "n8n", domain: "n8n.io" },
];

/** Favicon fallback for tools without a bundled icon. */
export function agentToolIcon(tool: AgentTool): string {
  return tool.iconUrl ?? `https://www.google.com/s2/favicons?domain=${tool.domain}&sz=64`;
}
