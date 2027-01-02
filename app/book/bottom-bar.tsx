"use client";

import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import "./bottom-bar.css";
import { TabCheckIcon } from "./tabcheck-icons";
import type { TodayView } from "./tabcheck-today-model.mjs";
import { TodayViewPopup, useHoldTodayButton } from "./today-view-switcher";

export type BottomBarTab = "today" | "plan";

export interface BottomBarProps {
  // null on pages that are neither (Profile, Books, Report), so no item reads as current.
  active: BottomBarTab | null;
  todayView: TodayView;
  onToday: () => void;
  onTodayView: (view: TodayView) => void;
  onAddSpend: () => void;
  onAddBudget: () => void;
  onAddIncome: () => void;
  onPlan: () => void;
}

// Three items and only Today, Add and Plan: Today (hold for Cards or Bubbles), + (tap to add
// a spend, hold for budget or income) and Plan. The hold length is HOLD_GESTURE_MS.
export function BottomBar({
  active, todayView, onToday, onTodayView, onAddSpend, onAddBudget, onAddIncome, onPlan,
}: BottomBarProps) {
  const [menu, setMenu] = useState<"today" | "add" | null>(null);
  const today = useHoldTodayButton({ onTap: onToday, onOpenMenu: () => setMenu("today") });
  const add = useHoldTodayButton({ onTap: onAddSpend, onOpenMenu: () => setMenu("add") });
  const closeMenu = () => setMenu(null);

  return (
    <>
      <nav className="tcb-bar" aria-label="Main">
        <button
          type="button"
          className="tcb-item"
          aria-current={active === "today" ? "page" : undefined}
          aria-haspopup="menu"
          aria-describedby="tcb-today-hint"
          {...today}
        >
          <TabCheckIcon name="nav-today" size={24} />
          <span>Today</span>
        </button>
        <button
          type="button"
          className="tcb-add"
          aria-label="Add a spend"
          aria-haspopup="menu"
          aria-describedby="tcb-add-hint"
          {...add}
        >
          <TabCheckIcon name="nav-quick-add" size={26} />
        </button>
        <button
          type="button"
          className="tcb-item"
          aria-current={active === "plan" ? "page" : undefined}
          onClick={onPlan}
        >
          <TabCheckIcon name="nav-plan" size={24} />
          <span>Plan</span>
        </button>
        <span id="tcb-today-hint" className="tcb-hint">Hold for Cards or Bubbles</span>
        <span id="tcb-add-hint" className="tcb-hint">Hold to add a budget or income</span>
      </nav>
      <div className="tcb-popup-host">
        <TodayViewPopup open={menu === "today"} currentView={todayView} onSelect={onTodayView} onClose={closeMenu} />
        {menu === "add" ? (
          <AddMenu
            onClose={closeMenu}
            onAddBudget={() => { closeMenu(); onAddBudget(); }}
            onAddIncome={() => { closeMenu(); onAddIncome(); }}
          />
        ) : null}
      </div>
    </>
  );
}

function AddMenu({ onClose, onAddBudget, onAddIncome }: { onClose: () => void; onAddBudget: () => void; onAddIncome: () => void }) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  // Move focus into the menu that the hold just opened.
  useEffect(() => {
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
  }, []);
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    event.preventDefault();
    items[(at + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
  };
  return (
    <>
      <div className="tc-today-popup-backdrop" aria-hidden="true" onClick={onClose} />
      <div ref={menuRef} role="menu" tabIndex={-1} aria-label="Add" className="tc-today-popup tcb-add-menu" onKeyDown={onKeyDown}>
        <div className="tc-today-popup-title">Add</div>
        <button type="button" role="menuitem" className="tc-today-popup-item" onClick={onAddBudget}>
          <TabCheckIcon name="money-budget" size={20} />
          <span style={{ flex: 1 }}>Budget</span>
        </button>
        <button type="button" role="menuitem" className="tc-today-popup-item" onClick={onAddIncome}>
          <TabCheckIcon name="money-income" size={20} />
          <span style={{ flex: 1 }}>Income</span>
        </button>
      </div>
    </>
  );
}
