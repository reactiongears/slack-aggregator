"use client";

import { useEffect, useRef } from "react";
import type { UnreadMessage } from "@/lib/slack/types";
import type { DesktopBridge, DesktopNotificationItem } from "../../electron/shared-types";

const MAX_BODY_LENGTH = 180;

function getBridge(): DesktopBridge | undefined {
  if (typeof window === "undefined") return undefined;
  const api = (window as unknown as { api?: Partial<DesktopBridge> }).api;
  return api?.isDesktop ? (api as DesktopBridge) : undefined;
}

function toNotification(m: UnreadMessage): DesktopNotificationItem {
  const where = m.channelType === "dm" ? "Direct message" : `#${m.channelName}`;
  const body = m.text.length > MAX_BODY_LENGTH ? `${m.text.slice(0, MAX_BODY_LENGTH - 1)}…` : m.text;
  return {
    title: m.userName || "New message",
    subtitle: `${m.workspaceName} · ${where}`,
    body: body || "(no text)",
    url: m.deepLink,
  };
}

/**
 * Reports newly arrived messages to the Electron shell, which shows native
 * notifications and bumps the Dock badge while the window is unfocused.
 * No-op outside Electron.
 *
 * @param allMessages  every message in the current feed response (pre-filter);
 *                     used to remember what has already been seen
 * @param isVisible    whether a message passes the user's ignore rules
 * @param feedKey      identifies the feed query; the first response after it
 *                     changes (e.g. workspace switch) only seeds, never notifies
 */
export function useDesktopNotifications(
  allMessages: UnreadMessage[] | undefined,
  isVisible: (m: UnreadMessage) => boolean,
  feedKey: string,
) {
  const seenIds = useRef(new Set<string>());
  const seededKey = useRef<string | null>(null);

  useEffect(() => {
    if (!allMessages) return;
    const bridge = getBridge();

    const fresh = allMessages.filter((m) => !seenIds.current.has(m.id));
    for (const m of fresh) seenIds.current.add(m.id);

    // First load / feed switch: everything is "new" only because we just
    // started looking. Seed silently.
    if (seededKey.current !== feedKey) {
      seededKey.current = feedKey;
      return;
    }

    if (!bridge) return;
    const toNotify = fresh.filter(isVisible).sort((a, b) => a.timestamp - b.timestamp);
    if (toNotify.length > 0) bridge.notifyNewMessages(toNotify.map(toNotification));
    // isVisible is intentionally excluded: ignore-list changes must not
    // re-trigger notifications for messages already in the feed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allMessages, feedKey]);
}
