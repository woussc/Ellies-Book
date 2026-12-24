import { agentProposalExpired } from "./agent-proposal-model.mjs";
import { InvalidAgentDraftError } from "./draft-queue-model.mjs";

export const desktopMcpHost = "127.0.0.1";
export const desktopMcpPort = 17381;
export const desktopMcpPath = "/proposals";

export async function receiveDesktopMcpDrafts({ token, projectId, period, projectRevision, seen, rejected, stage, signal, fetcher = fetch }) {
  const response = await fetcher(`http://${desktopMcpHost}:${desktopMcpPort}${desktopMcpPath}`, {
    headers: { Authorization: `Bearer ${token}` },
    redirect: "error",
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error("The local MCP connector is not available.");
  const inbox = await response.json();
  if (inbox.projectId !== projectId || inbox.period !== period)
    throw new Error("Use a backup of this project and period in Claude Desktop.");
  if (!Array.isArray(inbox.proposals) || inbox.proposals.length > 20)
    throw new Error("The local MCP inbox could not be read.");
  if (rejected.revision !== projectRevision) {
    rejected.ids.clear();
    rejected.revision = projectRevision;
  }
  let count = 0;
  let failure;
  for (const proposal of [...inbox.proposals].reverse()) {
    signal?.throwIfAborted();
    if (!proposal || typeof proposal.id !== "string") {
      rejected.ids.add("");
      continue;
    }
    if (seen.has(proposal.id) || rejected.ids.has(proposal.id) || agentProposalExpired(proposal)) continue;
    try {
      await stage({ kind: "agent", proposal: { ...proposal, provider: "Claude Desktop", model: proposal.model === "external-agent" ? "Model not reported" : proposal.model } });
      seen.add(proposal.id);
      count++;
    } catch (error) {
      if (error instanceof InvalidAgentDraftError) rejected.ids.add(proposal.id);
      else failure ??= error;
    }
  }
  if (failure) throw failure;
  return count;
}
