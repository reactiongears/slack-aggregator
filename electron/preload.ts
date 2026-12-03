import { contextBridge, ipcRenderer } from "electron";
import type { DesktopBridge, DesktopNotificationItem } from "./shared-types";

const api: DesktopBridge = {
  ping: () => "pong",
  isDesktop: true,
  notifyNewMessages: (items: DesktopNotificationItem[]) => {
    ipcRenderer.send("notify:new-messages", items);
  },
};

contextBridge.exposeInMainWorld("api", api);
