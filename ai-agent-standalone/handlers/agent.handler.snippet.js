/**
 * Isolated AI Agent IPC Handler Snippet
 * --------------------------------------
 * Use this snippet to wire the agent into Electron's IPC layer whenever you wish
 * to re-enable or test the conversational AI agent in your application.
 *
 * Requirements:
 * - agentService: './services/agent.service'
 * - safeHandle: IPC wrapper utility
 */

function registerAgentHandlers(safeHandle, agentService) {
  // Direct interaction with the agent (multi-turn with tool calling)
  safeHandle('ai:askAgent', (event, payload) => agentService.askAgent(payload));

  // Two-phase commit: confirmation of destructive/write proposals
  safeHandle('ai:confirmAgentProposal', (event, payload) => agentService.confirmProposal(payload?.id));

  // Discard a pending proposal
  safeHandle('ai:discardAgentProposal', (event, payload) => agentService.rejectProposal(payload?.id));
}

module.exports = { registerAgentHandlers };
