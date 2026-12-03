"use client";

import { useState, useMemo, useCallback, useEffect } from "react";
import { useFeed } from "@/hooks/useFeed";
import { useWorkspaces } from "@/hooks/useWorkspaces";
import { useFavicon } from "@/hooks/useFavicon";
import { useDesktopNotifications } from "@/hooks/useDesktopNotifications";
import { FeedItem } from "./FeedItem";
import { FeedSkeleton } from "./FeedSkeleton";
import { EmptyState } from "./EmptyState";
import { ContextMenu } from "./ContextMenu";
import { WorkspaceList } from "../sidebar/WorkspaceList";
import { Header } from "../header/Header";
import { AddWorkspaceModal } from "../sidebar/AddWorkspaceModal";
import { IgnoreListPanel } from "../sidebar/IgnoreListPanel";
import { WorkspaceContextMenu } from "../sidebar/WorkspaceContextMenu";
import { WorkspaceSettingsPanel } from "../sidebar/WorkspaceSettingsPanel";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { getDateLabel } from "@/lib/utils/time";
import { UnreadMessage, WorkspaceSummary } from "@/lib/slack/types";

interface IgnoreEntry {
  type: "user" | "channel";
  id: string;
  name: string;
  workspaceId: string;
  workspaceName: string;
}

export function FeedContainer() {
  const [selectedWorkspace, setSelectedWorkspace] = useState<
    string | undefined
  >();
  const [filterType, setFilterType] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showAddWorkspace, setShowAddWorkspace] = useState(false);
  const [showIgnoreList, setShowIgnoreList] = useState(false);
  const [tryingCookies, setTryingCookies] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [markingRead, setMarkingRead] = useState(false);

  // Workspace context menu & settings
  const [wsContextMenu, setWsContextMenu] = useState<{
    x: number;
    y: number;
    workspace: WorkspaceSummary;
  } | null>(null);
  const [settingsWorkspace, setSettingsWorkspace] = useState<WorkspaceSummary | null>(null);
  const [confirmRemoveWs, setConfirmRemoveWs] = useState<WorkspaceSummary | null>(null);
  const [removingWs, setRemovingWs] = useState(false);
  const [orderOverride, setOrderOverride] = useState<string[] | null>(null);

  const handleWsContextMenu = useCallback(
    (e: React.MouseEvent, workspace: WorkspaceSummary) => {
      e.preventDefault();
      setWsContextMenu({ x: e.clientX, y: e.clientY, workspace });
    },
    []
  );

  // Ignore list
  const [ignores, setIgnores] = useState<IgnoreEntry[]>([]);

  const fetchIgnores = useCallback(async () => {
    try {
      const res = await fetch("/api/ignores");
      const data = await res.json();
      setIgnores(data.entries || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchIgnores();
  }, [fetchIgnores]);

  // Context menu state
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    message: UnreadMessage;
  } | null>(null);

  const handleContextMenu = useCallback(
    (e: React.MouseEvent, message: UnreadMessage) => {
      setContextMenu({ x: e.clientX, y: e.clientY, message });
    },
    []
  );

  const handleIgnoreUser = useCallback(async () => {
    if (!contextMenu) return;
    const { message } = contextMenu;
    await fetch("/api/ignores", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "user",
        id: message.userId,
        name: message.userName,
        workspaceId: message.workspaceId,
        workspaceName: message.workspaceName,
      }),
    });
    fetchIgnores();
  }, [contextMenu, fetchIgnores]);

  const handleIgnoreChannel = useCallback(async () => {
    if (!contextMenu) return;
    const { message } = contextMenu;
    await fetch("/api/ignores", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "channel",
        id: message.channelId,
        name: message.channelName,
        workspaceId: message.workspaceId,
        workspaceName: message.workspaceName,
      }),
    });
    fetchIgnores();
  }, [contextMenu, fetchIgnores]);

  const { feed, isLoading, isError, refresh, removeMessage } = useFeed(selectedWorkspace);
  const { workspaces: wsStatus, refresh: refreshWorkspaces } = useWorkspaces();

  // Messages with ignores applied (used for badge counts)
  const isNotIgnored = useCallback(
    (m: UnreadMessage) =>
      !ignores.some(
        (ig) =>
          ig.workspaceId === m.workspaceId &&
          ((ig.type === "user" && ig.id === m.userId) ||
            (ig.type === "channel" && ig.id === m.channelId))
      ),
    [ignores]
  );

  const feedMessages = feed?.messages;
  const messagesAfterIgnores = useMemo(() => {
    if (!feedMessages) return [];
    if (ignores.length === 0) return feedMessages;
    return feedMessages.filter(isNotIgnored);
  }, [feedMessages, ignores, isNotIgnored]);

  // Native notifications + Dock badge when running in the Electron shell
  useDesktopNotifications(feedMessages, isNotIgnored, selectedWorkspace ?? "all");

  // Merge workspace icons and adjust unread counts to exclude ignored messages
  const workspacesWithIcons = useMemo(() => {
    if (!feed?.workspaces) return [];
    const iconMap = new Map(wsStatus.map((ws) => [ws.id, ws.icon]));
    // Count messages per workspace after ignores
    const countByWs = new Map<string, number>();
    for (const m of messagesAfterIgnores) {
      countByWs.set(m.workspaceId, (countByWs.get(m.workspaceId) ?? 0) + 1);
    }
    const enriched: WorkspaceSummary[] = feed.workspaces.map((ws) => ({
      ...ws,
      icon: ws.icon || iconMap.get(ws.id) || "",
      unreadCount: countByWs.get(ws.id) ?? 0,
    }));
    if (!orderOverride) return enriched;
    const byId = new Map(enriched.map((w) => [w.id, w]));
    const reordered: WorkspaceSummary[] = [];
    for (const id of orderOverride) {
      const w = byId.get(id);
      if (w) reordered.push(w);
    }
    // Append any workspaces missing from the override (newly added)
    for (const w of enriched) {
      if (!orderOverride.includes(w.id)) reordered.push(w);
    }
    return reordered;
  }, [feed?.workspaces, wsStatus, messagesAfterIgnores, orderOverride]);

  const handleRemoveWorkspace = useCallback(async (id: string) => {
    await fetch(`/api/workspaces/${id}`, { method: "DELETE" });
    setOrderOverride((prev) => (prev ? prev.filter((x) => x !== id) : prev));
    refresh();
    refreshWorkspaces();
  }, [refresh, refreshWorkspaces]);

  const confirmRemove = useCallback(async () => {
    if (!confirmRemoveWs) return;
    setRemovingWs(true);
    try {
      await handleRemoveWorkspace(confirmRemoveWs.id);
      if (selectedWorkspace === confirmRemoveWs.id) setSelectedWorkspace(undefined);
      setConfirmRemoveWs(null);
    } finally {
      setRemovingWs(false);
    }
  }, [confirmRemoveWs, handleRemoveWorkspace, selectedWorkspace]);

  const handleReorderWorkspaces = useCallback(
    async (newIds: string[]) => {
      setOrderOverride(newIds);
      try {
        const res = await fetch("/api/workspaces/order", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: newIds }),
        });
        if (!res.ok) throw new Error("reorder failed");
        refresh();
        refreshWorkspaces();
      } catch {
        setOrderOverride(null);
      }
    },
    [refresh, refreshWorkspaces]
  );

  const handleMarkRead = useCallback(async () => {
    if (!contextMenu) return;
    const { message } = contextMenu;
    // Instantly remove from UI
    removeMessage(message.id);
    // Then tell Slack in the background
    fetch("/api/mark-read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId: message.workspaceId,
        channelId: message.channelId,
        ts: message.messageTs,
      }),
    });
  }, [contextMenu, removeMessage]);

  // Filter messages (type + search filters on top of ignores)
  const filteredMessages = useMemo(() => {
    let messages = messagesAfterIgnores;

    // Filter by type
    if (filterType === "mentions") {
      messages = messages.filter((m) => m.isMention);
    } else if (filterType === "dms") {
      messages = messages.filter((m) => m.isDirectMessage);
    } else if (filterType === "channels") {
      messages = messages.filter(
        (m) => !m.isDirectMessage && m.channelType !== "group_dm"
      );
    }

    // Filter by search
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      messages = messages.filter(
        (m) =>
          m.text.toLowerCase().includes(q) ||
          m.userName.toLowerCase().includes(q) ||
          m.channelName.toLowerCase().includes(q)
      );
    }

    return messages;
  }, [feed?.messages, filterType, searchQuery, ignores]);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    setSelectedIds(new Set(filteredMessages.map((m) => m.id)));
  }, [filteredMessages]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
    setSelectionMode(false);
  }, []);

  const handleBulkMarkRead = useCallback(async () => {
    if (selectedIds.size === 0 || markingRead) return;
    setMarkingRead(true);
    const messages = feed?.messages.filter((m) => selectedIds.has(m.id)) ?? [];
    // Remove from UI immediately
    for (const msg of messages) {
      removeMessage(msg.id);
    }
    // Mark read in background
    await Promise.all(
      messages.map((msg) =>
        fetch("/api/mark-read", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workspaceId: msg.workspaceId,
            channelId: msg.channelId,
            ts: msg.messageTs,
          }),
        }).catch(() => {})
      )
    );
    setSelectedIds(new Set());
    setSelectionMode(false);
    setMarkingRead(false);
  }, [selectedIds, markingRead, feed?.messages, removeMessage]);

  // Update page title and favicon with unread count (after ignores)
  const totalUnread = messagesAfterIgnores.length;
  useFavicon(totalUnread);
  if (typeof document !== "undefined") {
    document.title =
      totalUnread > 0
        ? `(${totalUnread}) Slack Aggregator`
        : "Slack Aggregator";
  }

  // Group by date for separators
  const groupedMessages = useMemo(() => {
    const groups: { label: string; messages: typeof filteredMessages }[] = [];
    let currentLabel = "";

    for (const msg of filteredMessages) {
      const label = getDateLabel(msg.timestamp);
      if (label !== currentLabel) {
        currentLabel = label;
        groups.push({ label, messages: [] });
      }
      groups[groups.length - 1].messages.push(msg);
    }

    return groups;
  }, [filteredMessages]);

  return (
    <div className="flex h-screen bg-gray-950 text-gray-100">
      {/* Sidebar */}
      <aside className="w-64 border-r border-gray-800 flex flex-col shrink-0">
        <div className="p-4 border-b border-gray-800">
          <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">
            Workspaces
          </h2>
        </div>
        <WorkspaceList
          workspaces={workspacesWithIcons}
          selectedWorkspace={selectedWorkspace}
          onSelect={setSelectedWorkspace}
          onAddWorkspace={() => setShowAddWorkspace(true)}
          onReauth={() => setShowAddWorkspace(true)}
          onWorkspaceContextMenu={handleWsContextMenu}
          onReorder={handleReorderWorkspaces}
        />
        <div className="p-3 border-t border-gray-800 space-y-1">
          <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-2">
            Filter
          </p>
          {[
            { key: "all", label: "All Messages" },
            { key: "mentions", label: "Mentions" },
            { key: "dms", label: "Direct Messages" },
            { key: "channels", label: "Channels" },
          ].map((f) => (
            <button
              key={f.key}
              onClick={() => setFilterType(f.key)}
              className={`block w-full text-left text-xs px-2 py-1.5 rounded transition-colors ${
                filterType === f.key
                  ? "bg-gray-800 text-gray-200"
                  : "text-gray-500 hover:text-gray-300 hover:bg-gray-800/50"
              }`}
            >
              {f.label}
            </button>
          ))}

          {/* Ignored list button */}
          <button
            onClick={() => setShowIgnoreList(true)}
            className={`flex items-center justify-between w-full text-left text-xs px-2 py-1.5 rounded transition-colors text-gray-500 hover:text-gray-300 hover:bg-gray-800/50`}
          >
            <span>Ignored</span>
            {ignores.length > 0 && (
              <span className="text-[10px] bg-gray-800 text-gray-500 px-1.5 py-0.5 rounded-full">
                {ignores.length}
              </span>
            )}
          </button>
        </div>
      </aside>

      {/* Main feed */}
      <main className="flex-1 flex flex-col min-w-0">
        <Header
          totalUnread={totalUnread}
          onRefresh={refresh}
          isLoading={isLoading}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        {/* Selection bar */}
        {selectionMode && (
          <div className="flex items-center gap-3 px-4 py-2 bg-indigo-500/10 border-b border-indigo-500/20">
            <button
              onClick={clearSelection}
              className="text-gray-400 hover:text-gray-200 transition-colors"
              title="Cancel selection"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
            <span className="text-sm text-gray-300">
              {selectedIds.size} selected
            </span>
            <button
              onClick={selectedIds.size === filteredMessages.length ? clearSelection : selectAll}
              className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors"
            >
              {selectedIds.size === filteredMessages.length ? "Deselect All" : "Select All"}
            </button>
            <div className="ml-auto">
              <button
                onClick={handleBulkMarkRead}
                disabled={markingRead}
                className="flex items-center gap-1.5 px-3 py-1 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                {markingRead ? "Marking..." : "Mark as Read"}
              </button>
            </div>
          </div>
        )}

        {/* Enter selection mode button */}
        {!selectionMode && filteredMessages.length > 0 && (
          <div className="flex items-center px-4 py-1.5 border-b border-gray-800/50">
            <button
              onClick={() => setSelectionMode(true)}
              className="text-xs text-gray-500 hover:text-gray-300 transition-colors flex items-center gap-1.5"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <polyline points="9 11 12 14 22 4" />
              </svg>
              Select
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          {isLoading && !feed ? (
            <FeedSkeleton />
          ) : isError ? (
            <div className="flex flex-col items-center justify-center py-20 text-gray-400">
              <div className="w-12 h-12 rounded-xl bg-gray-800 flex items-center justify-center mb-4">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-gray-500">
                  <path d="M12 9v4M12 17h.01" />
                  <circle cx="12" cy="12" r="10" />
                </svg>
              </div>
              <p className="text-lg font-medium text-gray-300">Connecting to server...</p>
              <p className="text-sm text-gray-500 mt-1">
                Retrying automatically every few seconds
              </p>
              <div className="w-5 h-5 border-2 border-gray-700 border-t-gray-400 rounded-full animate-spin mt-4" />
              <button
                onClick={refresh}
                className="mt-4 px-4 py-2 bg-gray-800 rounded-lg text-sm hover:bg-gray-700 transition-colors"
              >
                Retry now
              </button>
            </div>
          ) : feed && feed.workspaces.length > 0 && feed.workspaces.every((w) => w.error?.includes("invalid_auth")) ? (
            <div className="flex flex-col items-center justify-center py-20 text-center px-6">
              <div className="w-16 h-16 rounded-2xl bg-red-500/10 flex items-center justify-center mb-6">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-red-400">
                  <path d="M12 9v4M12 17h.01" />
                  <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                </svg>
              </div>
              <h2 className="text-xl font-semibold text-gray-200 mb-2">
                Session Expired
              </h2>
              <p className="text-sm text-gray-500 max-w-sm mb-6">
                Your Slack session tokens have expired. Click below to reconnect — we'll try existing cookies first.
              </p>
              <button
                disabled={tryingCookies}
                onClick={async () => {
                  setTryingCookies(true);
                  // Try each failing workspace against other cookies
                  const failing = feed!.workspaces.filter((w) => w.error?.includes("invalid_auth"));
                  let anyFixed = false;
                  for (const ws of failing) {
                    try {
                      const res = await fetch("/api/auth/try-refresh", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ workspaceId: ws.id }),
                      });
                      const data = await res.json();
                      if (data.ok) anyFixed = true;
                    } catch {}
                  }
                  setTryingCookies(false);
                  if (!anyFixed) {
                    setShowAddWorkspace(true);
                  }
                  // If any were fixed, feed will auto-refresh via SWR
                }}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors flex items-center gap-2"
              >
                {tryingCookies ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Trying cookies...
                  </>
                ) : (
                  <>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4" />
                      <polyline points="10 17 15 12 10 7" />
                      <line x1="15" y1="12" x2="3" y2="12" />
                    </svg>
                    Reconnect
                  </>
                )}
              </button>
            </div>
          ) : feed && feed.workspaces.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center px-6">
              <div className="w-16 h-16 rounded-2xl bg-indigo-500/10 flex items-center justify-center mb-6">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-indigo-400">
                  <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
                </svg>
              </div>
              <h2 className="text-xl font-semibold text-gray-200 mb-2">
                Welcome to Slack Aggregator
              </h2>
              <p className="text-sm text-gray-500 max-w-sm mb-6">
                See all your unread Slack messages from every workspace in one place.
                Add your first workspace to get started.
              </p>
              <button
                onClick={() => setShowAddWorkspace(true)}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium rounded-lg transition-colors flex items-center gap-2"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                Add Workspace
              </button>
            </div>
          ) : filteredMessages.length === 0 ? (
            <EmptyState />
          ) : (
            groupedMessages.map((group) => (
              <div key={group.label}>
                {/* Date separator */}
                <div className="sticky top-0 z-10 bg-gray-950/90 backdrop-blur-sm px-4 py-2 border-b border-gray-800/50">
                  <span className="text-xs font-semibold text-gray-500">
                    {group.label}
                  </span>
                </div>
                {group.messages.map((message) => (
                  <FeedItem
                    key={message.id}
                    message={message}
                    myNames={feed?.myNames ?? []}
                    onContextMenu={handleContextMenu}
                    selectionMode={selectionMode}
                    selected={selectedIds.has(message.id)}
                    onToggleSelect={toggleSelect}
                  />
                ))}
              </div>
            ))
          )}
        </div>

        {/* Footer status */}
        {feed && (
          <div className="px-4 py-2 border-t border-gray-800 text-xs text-gray-600 flex justify-between">
            <span>
              {filteredMessages.length} message
              {filteredMessages.length !== 1 ? "s" : ""}
              {filterType !== "all" ? ` (filtered)` : ""}
            </span>
            <span>
              Last updated:{" "}
              {new Date(feed.fetchedAt).toLocaleTimeString()}
            </span>
          </div>
        )}
      </main>

      {/* Context menu */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          userName={contextMenu.message.userName}
          channelName={contextMenu.message.channelName}
          onMarkRead={handleMarkRead}
          onIgnoreUser={handleIgnoreUser}
          onIgnoreChannel={handleIgnoreChannel}
          onClose={() => setContextMenu(null)}
        />
      )}

      {/* Modals */}
      {showAddWorkspace && (
        <AddWorkspaceModal
          onClose={() => setShowAddWorkspace(false)}
          onAdded={() => refresh()}
        />
      )}
      {showIgnoreList && (
        <IgnoreListPanel
          onClose={() => setShowIgnoreList(false)}
          onChanged={fetchIgnores}
        />
      )}

      {/* Workspace context menu */}
      {wsContextMenu && (
        <WorkspaceContextMenu
          x={wsContextMenu.x}
          y={wsContextMenu.y}
          workspaceName={wsContextMenu.workspace.name}
          onSettings={() => setSettingsWorkspace(wsContextMenu.workspace)}
          onReauth={() => setShowAddWorkspace(true)}
          onRemove={() => setConfirmRemoveWs(wsContextMenu.workspace)}
          onClose={() => setWsContextMenu(null)}
        />
      )}

      {/* Confirm workspace removal */}
      {confirmRemoveWs && (
        <ConfirmDialog
          title="Remove workspace?"
          message={
            <>
              Remove <strong className="text-gray-200">{confirmRemoveWs.name}</strong> from
              the sidebar? This deletes its saved token and cookie. You can re-add it anytime.
            </>
          }
          confirmLabel="Yes, Remove"
          destructive
          busy={removingWs}
          onConfirm={confirmRemove}
          onCancel={() => setConfirmRemoveWs(null)}
        />
      )}

      {/* Workspace settings panel */}
      {settingsWorkspace && (
        <WorkspaceSettingsPanel
          workspace={settingsWorkspace}
          onReauth={() => setShowAddWorkspace(true)}
          onRemove={handleRemoveWorkspace}
          onClose={() => setSettingsWorkspace(null)}
        />
      )}
    </div>
  );
}
