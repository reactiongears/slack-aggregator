"use client";

import { useEffect, useRef } from "react";

interface WorkspaceContextMenuProps {
  x: number;
  y: number;
  workspaceName: string;
  onSettings: () => void;
  onReauth: () => void;
  onRemove: () => void;
  onClose: () => void;
}

export function WorkspaceContextMenu({
  x,
  y,
  workspaceName,
  onSettings,
  onReauth,
  onRemove,
  onClose,
}: WorkspaceContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [onClose]);

  // Keep menu on screen
  const menuHeight = 160;
  const menuWidth = 200;
  const adjustedY = y + menuHeight > window.innerHeight ? window.innerHeight - menuHeight - 8 : y;
  const adjustedX = x + menuWidth > window.innerWidth ? window.innerWidth - menuWidth - 8 : x;

  return (
    <div
      ref={ref}
      style={{ position: "fixed", left: adjustedX, top: adjustedY, zIndex: 100 }}
      className="bg-gray-800 border border-gray-700 rounded-lg shadow-xl py-1 min-w-[200px]"
    >
      <div className="px-3 py-1.5 text-xs text-gray-500 font-medium truncate">
        {workspaceName}
      </div>
      <div className="border-t border-gray-700 my-0.5" />
      <button
        onClick={() => { onSettings(); onClose(); }}
        className="w-full text-left px-3 py-2 text-sm text-gray-300 hover:bg-gray-700 hover:text-gray-100 transition-colors flex items-center gap-2.5"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="3" />
          <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
        </svg>
        Workspace Settings
      </button>
      <button
        onClick={() => { onReauth(); onClose(); }}
        className="w-full text-left px-3 py-2 text-sm text-gray-300 hover:bg-gray-700 hover:text-gray-100 transition-colors flex items-center gap-2.5"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M1 4v6h6M23 20v-6h-6" />
          <path d="M20.49 9A9 9 0 005.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 013.51 15" />
        </svg>
        Re-authenticate
      </button>
      <div className="border-t border-gray-700 my-0.5" />
      <button
        onClick={() => { onRemove(); onClose(); }}
        className="w-full text-left px-3 py-2 text-sm text-red-400 hover:bg-red-400/10 transition-colors flex items-center gap-2.5"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <polyline points="3 6 5 6 21 6" />
          <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
        </svg>
        Remove Workspace
      </button>
    </div>
  );
}
