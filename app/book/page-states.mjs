export const entryCopy = {
  emptyTitle: "Your first entry starts here.",
  emptyBody: "Big purchases, small coffees, future plans. They all belong.",
  filteredTitle: "Nothing in this view yet.",
  filteredBody: "Try All, or log one when you’re ready.",
  loadingTitle: "Opening book…",
  loadingBody: "Your entries will show here in a moment.",
};

export const activityCopy = {
  emptyTitle: "No activity yet",
  emptyBody: "Create a book and save a change to start its audit trail.",
  quietTitle: "No changes recorded yet.",
  quietBody: "Saved edits and membership changes will appear here.",
  filteredTitle: "No activity for these filters",
  filteredBody: "Try everyone and all categories to see the full trail.",
  loadingTitle: "Opening book…",
  loadingBody: "Your activity will show here in a moment.",
};

export const booksCopy = {
  emptyTitle: "A place for your next chapter.",
  emptyBody: "Create a book, then give its first project a budget.",
  loadingTitle: "Opening book…",
  loadingBody: "Your books will show here in a moment.",
};

export const profileCopy = {
  noBook: "Create a book to see its members.",
  loadingTitle: "Opening book…",
  loadingBody: "Your profile will finish opening in a moment.",
};

export function friendlyStorageError(raw = "") {
  const text = String(raw);
  if (/could not open|not been overwritten|protected/i.test(text)) {
    return "This browser couldn’t open your saved book, and nothing was overwritten. Download the saved copy, then restore it when you’re ready.";
  }
  return "This browser couldn’t store that change. It’s still on this page. Download a backup before you leave.";
}
