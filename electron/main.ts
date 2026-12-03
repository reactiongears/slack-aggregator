import { app, BrowserWindow, ipcMain, Notification, shell } from "electron";
import * as path from "node:path";
import * as fs from "node:fs";
import type { DesktopNotificationItem } from "./shared-types";

// isPackaged keys off the executable name, which scripts/build-shell.sh keeps
// as "Electron" — so also treat anything running from an .app bundle as packaged.
const isDev = !app.isPackaged && !__dirname.includes(".app/Contents/Resources/");
const VITE_DEV_URL = "http://localhost:5173";

// Renderer source:
//  - "server" (default): load the Next.js app served by the launchd agent.
//    The server owns the DB + scheduler, so main must NOT boot them too
//    (two schedulers on one DB would double-send scheduled messages).
//  - "vite": the in-progress Electron-native renderer (migration work).
const RENDERER_MODE = process.env.SA_RENDERER === "vite" ? "vite" : "server";
const SERVER_URL = process.env.SA_SERVER_URL ?? `http://localhost:${process.env.SA_PORT ?? "3147"}`;
const SERVER_RETRY_MS = 3000;

// Above this many new messages in one poll, show a single summary
// notification instead of one per message.
const MAX_INDIVIDUAL_NOTIFICATIONS = 3;

function loadEnvFile(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const text = fs.readFileSync(filePath, "utf-8");
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

// ── Single instance ────────────────────────────────────────────────────
// A second launch (Dock click via a launcher script, `open -n`, etc.) must
// focus the existing window instead of starting another app.
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

const userDataDir = app.getPath("userData");
const legacyDataDir = path.join(process.cwd(), "data");
const dataDir = isDev && fs.existsSync(legacyDataDir) ? legacyDataDir : userDataDir;
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

process.env.SA_DATA_DIR = dataDir;
process.env.SA_DB_PATH = path.join(dataDir, "cache.db");

if (isDev) {
  loadEnvFile(path.join(process.cwd(), ".env.local"));
} else {
  // In a packaged app, env vars come from a user-editable file in userData.
  loadEnvFile(path.join(dataDir, ".env.local"));
}

let mainWindow: BrowserWindow | null = null;
let isQuitting = false;

// ── Dock badge: notifications received since the window was last focused ──
let missedCount = 0;

function setMissedCount(n: number): void {
  missedCount = n;
  app.setBadgeCount(n);
}

function isWindowActive(): boolean {
  return !!mainWindow && mainWindow.isVisible() && mainWindow.isFocused();
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    void createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

// Notifications must be referenced until dismissed, or GC drops their
// click handlers.
const liveNotifications = new Set<Notification>();

// Only Slack's own URL scheme may be opened from a notification click; the
// URL comes from the renderer, so never hand arbitrary schemes to the OS.
function isSlackUrl(url: unknown): url is string {
  return typeof url === "string" && url.startsWith("slack://");
}

function showNotification(title: string, body: string, subtitle?: string, url?: string): void {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, subtitle, body, silent: false });
  liveNotifications.add(n);
  const release = () => liveNotifications.delete(n);
  n.on("click", () => {
    release();
    if (isSlackUrl(url)) {
      // Jump straight to the conversation in the Slack app.
      void shell.openExternal(url);
    } else {
      showMainWindow();
    }
  });
  n.on("close", release);
  n.on("failed", release);
  n.show();
}

function handleNewMessages(items: DesktopNotificationItem[]): void {
  if (!Array.isArray(items) || items.length === 0) return;
  // Window in front: the user can already see the feed.
  if (isWindowActive()) return;

  setMissedCount(missedCount + items.length);

  if (items.length <= MAX_INDIVIDUAL_NOTIFICATIONS) {
    for (const item of items) {
      showNotification(item.title, item.body, item.subtitle, item.url);
    }
  } else {
    const first = items[0];
    showNotification(
      `${items.length} new messages`,
      `${first.title}: ${first.body}`,
      "Slack Aggregator",
    );
  }
}

ipcMain.on("notify:new-messages", (_event, items: DesktopNotificationItem[]) => {
  handleNewMessages(items);
});

async function bootServices() {
  const dbMod = await import("../src/lib/cache/db");
  dbMod.getDb();
  console.log(`[main] DB ready at ${process.env.SA_DB_PATH}`);

  const schedMod = await import("../src/lib/scheduler/engine");
  schedMod.startScheduler();
  console.log("[main] Scheduler started");
}

function isAppUrl(url: string): boolean {
  const base = RENDERER_MODE === "server" ? SERVER_URL : VITE_DEV_URL;
  return url.startsWith(base) || url.startsWith("file://");
}

async function loadServerWithRetry(win: BrowserWindow): Promise<void> {
  // The launchd agent may still be starting (e.g. right after login).
  for (;;) {
    if (win.isDestroyed()) return;
    try {
      await win.loadURL(SERVER_URL);
      return;
    } catch (err) {
      console.warn(`[main] ${SERVER_URL} unreachable, retrying:`, (err as Error).message);
      await new Promise((r) => setTimeout(r, SERVER_RETRY_MS));
    }
  }
}

async function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    backgroundColor: "#0f172a",
    title: "Slack Aggregator",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  mainWindow = win;

  win.on("focus", () => setMissedCount(0));

  // macOS convention: closing the window hides it; the app keeps running so
  // the badge and notifications keep working. Cmd+Q quits for real.
  win.on("close", (e) => {
    if (process.platform === "darwin" && !isQuitting) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null;
  });

  // Slack deep links and other external URLs open in the system handler,
  // never in a new Electron window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!isAppUrl(url)) {
      e.preventDefault();
      void shell.openExternal(url);
    }
  });

  if (RENDERER_MODE === "server") {
    await loadServerWithRetry(win);
  } else if (isDev) {
    await win.loadURL(VITE_DEV_URL);
  } else {
    await win.loadFile(path.join(__dirname, "..", "..", "dist-renderer", "index.html"));
  }
  if (isDev) win.webContents.openDevTools({ mode: "detach" });
}

app.on("second-instance", () => showMainWindow());

app.on("before-quit", () => {
  isQuitting = true;
});

app.whenReady().then(async () => {
  if (RENDERER_MODE === "vite") {
    try {
      await bootServices();
    } catch (err) {
      console.error("[main] Failed to boot services:", err);
    }
  }
  await createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => showMainWindow());
