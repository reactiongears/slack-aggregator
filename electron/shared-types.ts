// Shared between the Electron preload and the web renderer (src/).
// Keep this file free of Electron/Node imports.

export interface DesktopNotificationItem {
  title: string;
  subtitle?: string;
  body: string;
  /** slack:// deep link opened when the notification is clicked. */
  url?: string;
}

export interface DesktopBridge {
  ping: () => string;
  /** True when running inside the Electron shell. */
  isDesktop: true;
  /**
   * Report messages that just arrived. Main decides whether to notify and
   * bump the Dock badge (only while the window is not focused).
   */
  notifyNewMessages: (items: DesktopNotificationItem[]) => void;
}
