import type { GlobalShortcut } from "@ipc/types";
import type { Config } from "@/web/Config";

// On Wayland the desktop owns the keys, the app only offers these actions.
// Chat commands and stash search are missing because they would type into
// whichever window has focus.
export function globalShortcuts(config: Config): GlobalShortcut[] {
  const shortcuts: GlobalShortcut[] = [
    {
      id: "price-check",
      name: "Price check",
      action: { type: "copy-item", target: "price-check", focusOverlay: true },
    },
    {
      id: "toggle-overlay",
      name: "Overlay",
      action: { type: "toggle-overlay" },
    },
    {
      id: "item-check",
      name: "Item info",
      action: { type: "copy-item", target: "item-check", focusOverlay: true },
    },
    {
      id: "open-wiki",
      name: "Open item on wiki",
      action: { type: "copy-item", target: "open-wiki" },
    },
    {
      id: "open-poedb",
      name: "Open item on PoEDB",
      action: { type: "copy-item", target: "open-poedb" },
    },
  ];
  if (config.language === "en") {
    shortcuts.push(
      {
        id: "open-craft-of-exile",
        name: "Open base item on Craft of Exile",
        action: { type: "copy-item", target: "open-craft-of-exile" },
      },
      {
        id: "open-filterblade",
        name: "Open item in FilterBlade.xyz",
        action: { type: "copy-item", target: "open-filterblade" },
      },
    );
  }
  if (config.enableAlphas && config.alphas.includes("library")) {
    shortcuts.push({
      id: "log-item",
      name: "Log item to csv",
      action: { type: "copy-item", target: "log-item" },
    });
  }
  for (const { wmType, wmId, wmTitle } of config.widgets) {
    if (wmType !== "timer") continue;
    const name = wmTitle || "Stopwatch";
    shortcuts.push(
      {
        id: `stopwatch-start-stop-${wmId}`,
        name: `${name}: start and pause`,
        action: {
          type: "trigger-event",
          target: `stopwatch-start-stop:${wmId}`,
        },
      },
      {
        id: `stopwatch-reset-${wmId}`,
        name: `${name}: reset`,
        action: { type: "trigger-event", target: `stopwatch-reset:${wmId}` },
      },
    );
  }
  return shortcuts;
}
