import { autoUpdater } from "electron-updater";
import type { ServerEvents } from "./server";
import type { UpdateInfo } from "../../ipc/types";

export class AppUpdater {
  private _info: UpdateInfo = { state: "initial" };

  get info() {
    return this._info;
  }

  set info(info: UpdateInfo) {
    this._info = info;
    this.server.sendEventTo("broadcast", {
      name: "MAIN->CLIENT::updater-state",
      payload: info,
    });
  }

  constructor(private server: ServerEvents) {
    this.server.onEventAnyClient("CLIENT->MAIN::user-action", ({ action }) => {
      if (action === "check-for-update") {
        this.check();
      }
    });

    // Releases are looked up in the upstream repo, whose builds lack this fork's
    // Wayland support. Only check on request, and never download or install.
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;

    autoUpdater.on("checking-for-update", () => {
      this.info = { state: "checking-for-update" };
    });
    autoUpdater.on("update-available", (info: { version: string }) => {
      this.info = {
        state: "update-available",
        version: info.version,
        noDownloadReason: "not-supported",
      };
    });
    autoUpdater.on("update-not-available", () => {
      this.info = { state: "update-not-available", checkedAt: Date.now() };
    });
    autoUpdater.on("error", () => {
      this.info = { state: "error", checkedAt: Date.now() };
    });
  }

  private check = async () => {
    try {
      await autoUpdater.checkForUpdates();
    } catch {
      // handled by event
    }
  };
}
