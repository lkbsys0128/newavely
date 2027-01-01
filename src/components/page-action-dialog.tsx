"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useLanguage } from "./language-provider";
import { EditorCloseButton } from "./editor-close-button";

export function PageActionDialog({ title, pending = false, onClose, children }: {
  title: string;
  pending?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const { locale } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  function close() {
    if (!pending) onClose();
  }

  return (
    <dialog
      aria-labelledby="group-page-dialog-title"
      className="group-page-dialog"
      lang={locale}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}
      ref={dialog}
    >
      <div className="group-page-dialog-content">
        <header>
          <h2 id="group-page-dialog-title">{title}</h2>
          <EditorCloseButton disabled={pending} onClick={close} />
        </header>
        {children}
      </div>
    </dialog>
  );
}
