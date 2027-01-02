"use client";

import css from "./list-empty-state.module.css";

export function ListEmptyState({ message, action, onReset }: {
  message: string;
  action?: string;
  onReset?: () => void;
}) {
  return <div className={css.state}>
    <p role="status">{message}</p>
    {action && onReset && <button type="button" className={css.reset} onClick={onReset}>{action}</button>}
  </div>;
}
