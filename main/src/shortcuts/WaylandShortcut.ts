import { Message, sessionBus, Variant } from "@particle/dbus-next";
import { app } from "electron";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { GLOBAL_SHORTCUTS_APP_ID as id } from "../../../ipc/GlobalShortcuts";

const destination = "org.freedesktop.portal.Desktop";
const path = "/org/freedesktop/portal/desktop";
const shortcuts = "org.freedesktop.portal.GlobalShortcuts";
const text = (s: string) => new Variant("s", s);

// The portal requires a matching desktop entry, including for unpackaged builds.
function ensureDesktopEntry() {
  const dir = join(
    process.env.XDG_DATA_HOME || join(homedir(), ".local/share"),
    "applications",
  );
  mkdirSync(dir, { recursive: true });
  const executable = process.env.APPIMAGE || process.execPath;
  const args = app.isPackaged ? [executable] : [executable, app.getAppPath()];
  const command = args
    .map(
      (arg) =>
        '"' + arg.replace(/["`$\\]/g, "\\$&").replaceAll("%", "%%") + '"',
    )
    .join(" ");
  try {
    writeFileSync(
      join(dir, id + ".desktop"),
      `[Desktop Entry]\nType=Application\nName=Exiled Exchange 2\nNoDisplay=true\nExec=${command}\n`,
      { flag: "wx" },
    );
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
  }
}

export interface PortalShortcut {
  id: string;
  name: string;
  activate: () => void;
}

export class WaylandShortcuts {
  private bus = sessionBus();

  constructor(onError: (error: Error) => void) {
    this.bus.on("error", onError);
  }

  close() {
    // The portal releases the session when its owning connection closes.
    this.bus.disconnect();
  }

  async bind(entries: PortalShortcut[]) {
    ensureDesktopEntry();
    // Electron registers as org.chromium.Chromium, which may have no desktop
    // entry. Register our own connection before making any other portal call.
    const registry = await this.bus.call(
      new Message({
        destination,
        path,
        interface: "org.freedesktop.host.portal.Registry",
        member: "Register",
        signature: "sa{sv}",
        body: [id, {}],
      }),
    );
    const owner = registry!.sender;
    const portal = await this.bus.getProxyObject(destination, path);
    const service = portal.getInterface(shortcuts);
    const session = (
      await this.request(
        owner,
        "create",
        async () =>
          await service.CreateSession({
            handle_token: text("create"),
            session_handle_token: text("ee2"),
          }),
      )
    ).session_handle.value;
    service.on("Activated", (handle: string, name: string) => {
      if (handle !== session) return;
      entries.find((entry) => entry.id === name)?.activate();
    });
    await this.request(
      owner,
      "bind",
      async () =>
        await service.BindShortcuts(
          session,
          entries.map(({ id, name }) => [id, { description: text(name) }]),
          "",
          { handle_token: text("bind") },
        ),
    );
  }

  private async request(
    owner: string,
    token: string,
    send: () => Promise<string>,
  ) {
    // A portal can send Response before the method reply arrives.
    const bus = this.bus as typeof this.bus & { name: string };
    const sender = bus.name.slice(1).replaceAll(".", "_");
    const expected = `${path}/request/${sender}/${token}`;
    let listener: (message: Message) => void;
    const response = new Promise<Message>((resolve) => {
      listener = (m) => {
        if (
          m.sender === owner &&
          m.path === expected &&
          m.interface === "org.freedesktop.portal.Request" &&
          m.member === "Response"
        )
          resolve(m);
      };
      bus.on("message", listener);
    });
    try {
      if ((await send()) !== expected)
        throw new Error("Unexpected portal request path");
      const { body } = await response;
      if (body[0] !== 0)
        throw new Error(`Portal rejected ${token} request (${body[0]})`);
      return body[1] as Record<string, Variant<string>>;
    } finally {
      bus.off("message", listener!);
    }
  }
}
