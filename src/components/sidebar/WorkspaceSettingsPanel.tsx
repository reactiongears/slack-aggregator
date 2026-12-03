"use client";

import { useState } from "react";
import { WorkspaceSummary } from "@/lib/slack/types";
import { WorkspaceIcon } from "../ui/WorkspaceIcon";

interface WorkspaceSettingsPanelProps {
  workspace: WorkspaceSummary;
  onReauth: () => void;
  onRemove: (id: string) => Promise<void>;
  onClose: () => void;
}

export function WorkspaceSettingsPanel({
  workspace,
  onReauth,
  onRemove,
  onClose,
}: WorkspaceSettingsPanelProps) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);

  const handleRemove = async () => {
    setRemoving(true);
    try {
      await onRemove(workspace.id);
      onClose();
    } catch {
      setRemoving(false);
    }
  };

  const hasAuthError = workspace.error?.includes("invalid_auth");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="bg-gray-900 border border-gray-800 rounded-xl w-full max-w-md mx-4 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-800">
          <h2 className="text-sm font-semibold text-gray-200">Workspace Settings</h2>
          <button
            onClick={onClose}
            className="p-1 text-gray-500 hover:text-gray-300 transition-colors"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Workspace Info */}
        <div className="p-4 space-y-4">
          <div className="flex items-center gap-3">
            <WorkspaceIcon name={workspace.name} color={workspace.color} icon={workspace.icon} size={10} />
            <div className="flex-1 min-w-0">
              <p className="text-base font-medium text-gray-100 truncate">{workspace.name}</p>
              <p className="text-xs text-gray-500">{workspace.teamId}</p>
            </div>
            {hasAuthError ? (
              <span className="text-[10px] font-semibold text-red-400 bg-red-400/10 px-2 py-1 rounded">
                Expired
              </span>
            ) : workspace.error ? (
              <span className="text-[10px] font-semibold text-yellow-400 bg-yellow-400/10 px-2 py-1 rounded">
                Error
              </span>
            ) : (
              <span className="text-[10px] font-semibold text-green-400 bg-green-400/10 px-2 py-1 rounded">
                Connected
              </span>
            )}
          </div>

          {/* Stats */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-gray-800/50 rounded-lg p-3">
              <p className="text-xs text-gray-500">Unread Messages</p>
              <p className="text-lg font-semibold text-gray-200">{workspace.unreadCount}</p>
            </div>
            <div className="bg-gray-800/50 rounded-lg p-3">
              <p className="text-xs text-gray-500">Active Channels</p>
              <p className="text-lg font-semibold text-gray-200">{workspace.channelsWithUnreads}</p>
            </div>
          </div>

          {/* Actions */}
          <div className="space-y-2 pt-2">
            <button
              onClick={() => { onReauth(); onClose(); }}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm rounded-lg transition-colors"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M1 4v6h6M23 20v-6h-6" />
                <path d="M20.49 9A9 9 0 005.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 013.51 15" />
              </svg>
              Re-authenticate
            </button>

            {/* Remove */}
            {!confirmRemove ? (
              <button
                onClick={() => setConfirmRemove(true)}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-red-400 hover:bg-red-400/10 text-sm rounded-lg transition-colors"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
                </svg>
                Remove Workspace
              </button>
            ) : (
              <div className="bg-red-400/5 border border-red-400/20 rounded-lg p-3">
                <p className="text-xs text-red-300 mb-3">
                  Remove <strong>{workspace.name}</strong>? This will delete the saved token and cookie. You can re-add it anytime.
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={handleRemove}
                    disabled={removing}
                    className="flex-1 px-3 py-2 bg-red-600 hover:bg-red-500 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
                  >
                    {removing ? "Removing..." : "Yes, Remove"}
                  </button>
                  <button
                    onClick={() => setConfirmRemove(false)}
                    className="flex-1 px-3 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm rounded-lg transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
