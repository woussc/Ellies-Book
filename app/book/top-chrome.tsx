"use client";

import "./top-chrome.css";
import { TabCheckIcon } from "./tabcheck-icons";

export interface TopChromeProps {
  bookName: string;
  // Everything waiting on the reader: To check drafts, queued activity and Check-ins. Zero hides the badge.
  aiInboxCount: number;
  onOpenAi: () => void;
  onOpenBookSwitcher: () => void;
  onOpenProfile: () => void;
  // First letter of the profile name. Without it the profile shows a person glyph.
  profileInitial?: string;
}

// No solid bar: three floating controls over the page. AI corner top-left (it
// doubles as the inbox badge), book switcher in the centre, profile top-right.
export function TopChrome({
  bookName, aiInboxCount, onOpenAi, onOpenBookSwitcher, onOpenProfile, profileInitial,
}: TopChromeProps) {
  const aiLabel = aiInboxCount > 0 ? `AI, ${aiInboxCount} waiting` : "AI";
  return (
    <header className="tct-chrome">
      <button type="button" className="tct-control tct-ai" aria-label={aiLabel} aria-haspopup="dialog" onClick={onOpenAi}>
        <TabCheckIcon name="ai-agent" size={22} />
        {aiInboxCount > 0 ? (
          <span className="tct-badge" aria-hidden="true">{aiInboxCount > 99 ? "99+" : aiInboxCount}</span>
        ) : null}
      </button>
      <button
        type="button"
        className="tct-control tct-book"
        aria-label={`Switch book or project: ${bookName}`}
        onClick={onOpenBookSwitcher}
      >
        <span className="tct-book-name">{bookName}</span>
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <button type="button" className="tct-control tct-profile" aria-label="Open your profile" onClick={onOpenProfile}>
        {profileInitial ? <span aria-hidden="true">{profileInitial.slice(0, 1).toUpperCase()}</span> : <TabCheckIcon name="nav-profile" size={22} />}
      </button>
    </header>
  );
}
