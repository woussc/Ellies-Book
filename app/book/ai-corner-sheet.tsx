"use client";

import type { ComponentProps } from "react";
import "./ai-corner-sheet.css";
import AskYourAi from "./ask-your-ai";
import { CheckInsBoard } from "./check-ins";
import { WorkspaceSheet } from "./project-switcher";

type AskProps = ComponentProps<typeof AskYourAi>;
type CheckInsProps = ComponentProps<typeof CheckInsBoard>;

export interface AiCornerSheetProps {
  budget: AskProps["budget"];
  onNotify: AskProps["onNotify"];
  onStage: AskProps["onStage"];
  // Drafts waiting in To check, month-close drafts included.
  toCheckCount: number;
  onOpenToCheck: () => void;
  checkIns: Omit<CheckInsProps, "onOpen" | "onSettings">;
  // Each of these also closes the sheet, so the page under it is the one the reader asked for.
  onOpenCheckIn: CheckInsProps["onOpen"];
  onOpenQuietHours: () => void;
  onClose: () => void;
}

// The AI corner's sheet: the three things that used to sit under the board. Ask your AI, To check, Check-ins.
export default function AiCornerSheet({
  budget, onNotify, onStage, toCheckCount, onOpenToCheck, checkIns, onOpenCheckIn, onOpenQuietHours, onClose,
}: AiCornerSheetProps) {
  return (
    <WorkspaceSheet title="AI" onClose={onClose} className="ai-corner-sheet">
      <div className="ai-corner-list">
        <AskYourAi compact budget={budget} onNotify={onNotify} onStage={onStage} />
        <button
          type="button"
          className="ai-corner-row"
          aria-label={toCheckCount > 0 ? `To check ${toCheckCount}` : "To check"}
          onClick={() => { onClose(); onOpenToCheck(); }}
        >
          To check {toCheckCount > 0 && <span>{toCheckCount}</span>}
        </button>
        <CheckInsBoard
          {...checkIns}
          onOpen={(alert) => { onClose(); onOpenCheckIn(alert); }}
          onSettings={() => { onClose(); onOpenQuietHours(); }}
        />
      </div>
    </WorkspaceSheet>
  );
}
