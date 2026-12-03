"use client";

import { useState } from "react";
import { WorkspaceSummary } from "@/lib/slack/types";
import { WorkspaceBadge } from "./WorkspaceBadge";
import { Badge } from "../ui/Badge";

interface WorkspaceListProps {
  workspaces: WorkspaceSummary[];
  selectedWorkspace?: string;
  onSelect: (id: string | undefined) => void;
  onAddWorkspace: () => void;
  onReauth?: () => void;
  onWorkspaceContextMenu?: (e: React.MouseEvent, workspace: WorkspaceSummary) => void;
  onReorder?: (newIds: string[]) => void;
}

export function WorkspaceList({
  workspaces,
  selectedWorkspace,
  onSelect,
  onAddWorkspace,
  onReauth,
  onWorkspaceContextMenu,
  onReorder,
}: WorkspaceListProps) {
  const totalUnread = workspaces.reduce((sum, w) => sum + w.unreadCount, 0);

  const [draggingId, setDraggingId] = useState<string | null>(null);
  // Index of the slot the cursor is hovering. 0 = before first, length = after last.
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  const reorderable = !!onReorder;

  const handleDragStart = (e: React.DragEvent, id: string) => {
    setDraggingId(id);
    e.dataTransfer.effectAllowed = "move";
    // Required for Firefox to actually start a drag
    e.dataTransfer.setData("text/plain", id);
  };

  const handleDragEnd = () => {
    setDraggingId(null);
    setDropIndex(null);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    if (!draggingId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    // Decide whether cursor is on top half (insert before) or bottom half (insert after)
    const rect = e.currentTarget.getBoundingClientRect();
    const offset = e.clientY - rect.top;
    const insertAfter = offset > rect.height / 2;
    const target = insertAfter ? index + 1 : index;
    setDropIndex(target);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (!draggingId || dropIndex === null || !onReorder) {
      handleDragEnd();
      return;
    }
    const fromIndex = workspaces.findIndex((w) => w.id === draggingId);
    if (fromIndex === -1) {
      handleDragEnd();
      return;
    }

    // Compute target index after removing the dragged item from its current slot
    let toIndex = dropIndex;
    if (fromIndex < dropIndex) toIndex = dropIndex - 1;

    if (toIndex === fromIndex) {
      handleDragEnd();
      return;
    }

    const newOrder = workspaces.slice();
    const [moved] = newOrder.splice(fromIndex, 1);
    newOrder.splice(toIndex, 0, moved);
    onReorder(newOrder.map((w) => w.id));
    handleDragEnd();
  };

  return (
    <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
      {/* All workspaces */}
      <button
        onClick={() => onSelect(undefined)}
        className={`flex items-center gap-3 w-full px-3 py-2.5 rounded-lg transition-colors ${
          !selectedWorkspace
            ? "bg-gray-800 text-gray-100"
            : "text-gray-400 hover:bg-gray-800/50 hover:text-gray-200"
        }`}
      >
        <div className="w-6 h-6 flex items-center justify-center rounded bg-gray-700 shrink-0">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <rect x="3" y="3" width="7" height="7" />
            <rect x="14" y="3" width="7" height="7" />
            <rect x="3" y="14" width="7" height="7" />
            <rect x="14" y="14" width="7" height="7" />
          </svg>
        </div>
        <span className="text-sm font-medium flex-1 text-left">All</span>
        <Badge count={totalUnread} />
      </button>

      {/* Individual workspaces (drag-and-drop reorderable) */}
      <div
        onDragLeave={(e) => {
          // Clear indicator when leaving the list area entirely
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setDropIndex(null);
          }
        }}
        onDrop={handleDrop}
      >
        {workspaces.map((workspace, index) => {
          const isDragging = draggingId === workspace.id;
          const showIndicatorAbove = dropIndex === index && draggingId !== null;
          const showIndicatorBelow =
            dropIndex === index + 1 && index === workspaces.length - 1 && draggingId !== null;
          return (
            <div
              key={workspace.id}
              draggable={reorderable}
              onDragStart={(e) => handleDragStart(e, workspace.id)}
              onDragEnd={handleDragEnd}
              onDragOver={(e) => handleDragOver(e, index)}
              className={`relative ${isDragging ? "opacity-40" : ""}`}
            >
              {showIndicatorAbove && (
                <div className="absolute left-2 right-2 -top-px h-0.5 bg-indigo-500 rounded-full pointer-events-none" />
              )}
              <WorkspaceBadge
                workspace={workspace}
                isSelected={selectedWorkspace === workspace.id}
                onClick={() =>
                  onSelect(
                    selectedWorkspace === workspace.id ? undefined : workspace.id
                  )
                }
                onReauth={onReauth}
                onContextMenu={onWorkspaceContextMenu}
              />
              {showIndicatorBelow && (
                <div className="absolute left-2 right-2 -bottom-px h-0.5 bg-indigo-500 rounded-full pointer-events-none" />
              )}
            </div>
          );
        })}
      </div>

      {/* Add workspace */}
      <button
        onClick={onAddWorkspace}
        className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-gray-500 hover:bg-gray-800/50 hover:text-gray-300 transition-colors mt-1"
      >
        <div className="w-6 h-6 flex items-center justify-center rounded border border-dashed border-gray-600 shrink-0">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </div>
        <span className="text-sm">Add Workspace</span>
      </button>
    </div>
  );
}
