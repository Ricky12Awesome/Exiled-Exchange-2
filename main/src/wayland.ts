import { Socket } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { isPoeItem } from "./shortcuts/HostClipboard";

export const isWayland =
  process.platform === "linux" &&
  !process.argv.includes("--ozone-platform=x11") &&
  (process.env.XDG_SESSION_TYPE === "wayland" ||
    (!process.env.XDG_SESSION_TYPE && Boolean(process.env.WAYLAND_DISPLAY)));

interface WaylandCopy {
  start: () => void;
  reset: () => void;
  copyKey: (ctrl: boolean, down: boolean) => void;
  receive: () => number | undefined;
  stop: () => void;
}

export function initWaylandCopy() {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require("./wayland-copy.node") as WaylandCopy;
}

async function readOffer(fd: number) {
  const socket = new Socket({ fd, readable: true, writable: false });
  const timeout = setTimeout(() => socket.destroy(), 500);
  try {
    socket.setEncoding("utf8");
    let text = "";
    for await (const chunk of socket) {
      text += String(chunk);
      if (text.length > 65536) return "";
    }
    return text;
  } finally {
    clearTimeout(timeout);
    socket.destroy();
  }
}

// How long to wait for the item after each Ctrl+C. The first attempt is short
// because a press is lost if the user releases the shortcut's own Ctrl midway.
const ATTEMPTS = [150, 250, 400];
const POLL_DELAY = 8;

export async function copyWaylandItem() {
  const keyboard = initWaylandCopy();
  const startTime = performance.now();
  try {
    keyboard.start();
    for (const [index, timeout] of ATTEMPTS.entries()) {
      // Proton 10+ may not announce a new copy while it still owns the
      // clipboard, so take ownership away before every attempt.
      keyboard.reset();
      await delay(15);
      const item = await sendCopy(keyboard, timeout);
      if (item) {
        const elapsed = Math.round(performance.now() - startTime);
        return { item, elapsed, attempts: index + 1 };
      }
    }
    throw new Error("Timed out waiting for a copied item");
  } finally {
    keyboard.stop();
  }
}

async function sendCopy(keyboard: WaylandCopy, timeout: number) {
  keyboard.copyKey(true, true);
  try {
    // Give the game a frame to see Ctrl before pressing C.
    await delay(17);
    keyboard.copyKey(false, true);
    try {
      const item = await pollItem(keyboard, 34);
      if (item) return item;
    } finally {
      keyboard.copyKey(false, false);
    }
  } finally {
    keyboard.copyKey(true, false);
  }
  return await pollItem(keyboard, timeout);
}

async function pollItem(keyboard: WaylandCopy, timeout: number) {
  const deadline = performance.now() + timeout;
  do {
    const fd = keyboard.receive();
    if (fd !== undefined) {
      const text = await readOffer(fd).catch(() => "");
      if (isPoeItem(text)) return text;
    }
    await delay(POLL_DELAY);
  } while (performance.now() < deadline);
}
