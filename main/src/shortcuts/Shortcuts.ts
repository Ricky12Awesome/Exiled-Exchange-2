import { screen } from "electron";
import { copyWaylandItem, initWaylandCopy } from "../wayland";
import { WaylandShortcuts } from "./WaylandShortcut";
import { stashSearch } from "./text-box";
import { HostClipboard } from "./HostClipboard";
import type { GlobalShortcut } from "../../../ipc/types";
import type { Logger } from "../RemoteLogger";
import type { OverlayWindow } from "../windowing/OverlayWindow";
import type { ServerEvents } from "../server";

export class Shortcuts {
  private registeredIds?: string;
  private portal?: WaylandShortcuts;
  private isCopying = false;
  private clipboard = new HostClipboard();

  constructor(
    private logger: Logger,
    private overlay: OverlayWindow,
    private server: ServerEvents,
  ) {
    this.server.onEventAnyClient("CLIENT->MAIN::user-action", (e) => {
      if (e.action === "stash-search") {
        stashSearch(e.text, this.clipboard, this.overlay);
      }
    });
  }

  update(shortcuts: GlobalShortcut[], restoreClipboard: boolean) {
    this.clipboard.updateOptions(restoreClipboard);
    this.register(shortcuts);
  }

  private register(shortcuts: GlobalShortcut[]) {
    const ids = shortcuts.map(({ id }) => id).join(", ");
    if (this.registeredIds === ids) return;
    this.registeredIds = ids;
    this.portal?.close();

    const failed = (err: Error) => {
      this.logger.write(
        `error [Wayland] Shortcut registration failed: ${err.message}`,
      );
    };
    // Give the compositor time to discover the keyboard before the first press.
    try {
      initWaylandCopy();
    } catch (err) {
      this.logger.write(
        `error [Wayland] Copying items is unavailable: ${(err as Error).message}`,
      );
    }
    this.portal = new WaylandShortcuts(failed);
    this.portal
      .bind(
        shortcuts.map(({ id, name, action }) => ({
          id,
          name,
          activate: () => {
            this.activate(action);
          },
        })),
      )
      .then(() => {
        this.logger.write(`info [Wayland] Registered shortcuts: ${ids}`);
      }, failed);
  }

  private activate(action: GlobalShortcut["action"]) {
    if (action.type === "toggle-overlay") {
      this.overlay.toggleActiveState();
    } else if (action.type === "trigger-event") {
      this.server.sendEventTo("broadcast", {
        name: "MAIN->CLIENT::widget-action",
        payload: { target: action.target },
      });
    } else {
      this.copyItem(action.target, Boolean(action.focusOverlay));
    }
  }

  private async copyItem(target: string, focusOverlay: boolean) {
    if (this.isCopying) return;
    if (this.overlay.isInteractable) {
      this.overlay.assertGameActive();
      return;
    }
    const position = screen.getCursorScreenPoint();
    this.isCopying = true;
    const copied = await copyWaylandItem().catch((err: Error) => {
      this.logger.write(`warn [Wayland] ${err.message}`);
      return null;
    });
    this.isCopying = false;
    if (copied) {
      this.logger.write(
        `debug [Wayland] Copied item text in ${copied.elapsed}ms (attempt ${copied.attempts})`,
      );
    } else if (target !== "price-check") {
      return; // only price check can show that the copy failed
    }
    this.server.sendEventTo("last-active", {
      name: "MAIN->CLIENT::item-text",
      payload: {
        target,
        clipboard: copied?.item ?? "",
        position,
        focusOverlay,
      },
    });
    if (focusOverlay && this.overlay.wasUsedRecently) {
      this.overlay.assertOverlayActive();
    }
  }
}
