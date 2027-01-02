"use client";

// The one AI action card (docs/design/build3-contract.md §3.2). It is the only approval surface.
//   Ask state     who, what, before, after, Approve and Not now. Nothing is written until Approve.
//   Done state    the 5 s toast after a change was written, with Undo. The log keeps Undo afterwards.
//   Offer         "Always allow this", shown only for a small change. A budget or amount change never gets it.
// Props match the object that useActivityLog() returns, so L3 can mount <AiActionCard {...activityLog} />.

import { activityHeadline, type ActivityEntry, type AiActionRequest } from "./activity-model.mjs";
import { alwaysAllowEligible } from "./ai-permissions.mjs";
import type { ActivityLogApi } from "./use-activity-log";
import "./ai-action-card.css";

export type AiActionCardProps = Pick<ActivityLogApi,
  "pending" | "queued" | "toast" | "offer" | "error" | "approve" | "decline" | "undo" | "dismissToast" | "acceptAlwaysAllow" | "declineAlwaysAllow">;

const isMoney = (request: AiActionRequest) => request.amountChanged || request.budgetChanged;

function RequestBody({ request, queued }: { request: AiActionRequest; queued: number }) {
  return (
    <>
      <p className="ai-card-who">
        <span>{request.actor.label}</span> asks first{queued > 1 ? ` · ${queued - 1} more waiting` : ""}
      </p>
      <h2 className="ai-card-title" id="ai-card-title">{request.title}</h2>
      {isMoney(request) && (
        <p className="ai-card-money"><span aria-hidden="true">●</span> This changes money, so TabCheck always asks.</p>
      )}
      <ul className="ai-card-changes" id="ai-card-changes">
        {request.changes.map((change) => (
          <li key={change.field}>
            <span className="ai-card-field">{change.label}</span>
            <span className="ai-card-before"><small>Before</small>{change.before}</span>
            <span className="ai-card-after"><small>After</small>{change.after}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function AiActionCard({
  pending, queued, toast, offer, error, approve, decline, undo, dismissToast, acceptAlwaysAllow, declineAlwaysAllow,
}: AiActionCardProps) {
  const canOffer = Boolean(offer) && alwaysAllowEligible(offer!.request) && !isMoney(offer!.request);
  if (!pending && !toast && !canOffer && !error) return null;

  if (pending) {
    const restoring = Boolean(pending.undoOf);
    return (
      <section className="ai-action-card" role="alertdialog" aria-labelledby="ai-card-title" aria-describedby="ai-card-changes">
        <RequestBody request={pending} queued={queued} />
        <div className="ai-card-actions">
          <button type="button" className="ai-card-button primary" onClick={() => approve()}>{restoring ? "Restore this" : "Approve"}</button>
          <button type="button" className="ai-card-button" onClick={decline}>Not now</button>
        </div>
        {error && <p className="ai-card-error" role="alert">{error}</p>}
      </section>
    );
  }

  return (
    <section className="ai-action-card ai-action-done" role="status" aria-live="polite" aria-label="AI change">
      {toast && (
        <div className="ai-card-toast" style={{ ["--ai-toast-ms" as string]: `${Math.max(0, toast.expiresAt - toast.shownAt)}ms` }}>
          <p>{toast.label}</p>
          <div className="ai-card-actions">
            <button type="button" className="ai-card-button primary" onClick={() => undo(toast.logId)}>Undo</button>
            <button type="button" className="ai-card-button" onClick={dismissToast} aria-label="Dismiss">Done</button>
          </div>
          <span className="ai-card-timer" aria-hidden="true" />
        </div>
      )}
      {canOffer && (
        <div className="ai-card-offer">
          <p>You have approved this same small change several times. Always allow it?</p>
          <div className="ai-card-actions">
            <button type="button" className="ai-card-button" onClick={acceptAlwaysAllow}>Always allow this</button>
            <button type="button" className="ai-card-button" onClick={declineAlwaysAllow}>Keep asking</button>
          </div>
        </div>
      )}
      {error && <p className="ai-card-error" role="alert">{error}</p>}
    </section>
  );
}

const when = (at: string) => new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const tierLabel = (entry: ActivityEntry) => (entry.tier === "autonomous" ? "Done automatically" : entry.tier === "approved" ? (entry.ruleId ? "Always allowed" : "You approved") : "You");

/** The persistent activity log. Undo stays here after the toast closes. Always-allow rules can be revoked here. */
export function AiActivityLog({ log, currency, undo, rules, revokeRule }: Pick<ActivityLogApi, "log" | "currency" | "undo" | "rules" | "revokeRule">) {
  return (
    <section className="ai-activity-log" aria-label="Activity log">
      <h2>Activity</h2>
      {log.length === 0 ? <p className="ai-log-empty">No changes yet.</p> : (
        <ol>
          {log.map((entry) => {
            const canUndo = Boolean(entry.undoPayload) && !entry.undoneAt;
            return (
              <li key={entry.id} className={entry.undoneAt ? "undone" : undefined}>
                <div>
                  <p>{activityHeadline(entry, currency)}</p>
                  <small><time dateTime={entry.at}>{when(entry.at)}</time> · {entry.undoneAt ? "Undone" : tierLabel(entry)}</small>
                </div>
                {canUndo && <button type="button" className="ai-card-button" onClick={() => undo(entry.id)}>Undo</button>}
              </li>
            );
          })}
        </ol>
      )}
      {rules.length > 0 && (
        <div className="ai-log-rules">
          <h3>Always allowed</h3>
          <ul>
            {rules.map((rule) => (
              <li key={rule.id}>
                <span>{rule.scope.split(":").join(" · ")}</span>
                <button type="button" className="ai-card-button" onClick={() => revokeRule(rule.id)}>Revoke</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default AiActionCard;
