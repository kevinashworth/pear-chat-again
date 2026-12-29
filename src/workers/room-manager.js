const b4a = require("b4a");
const path = require("bare-path");

const ChatRoom = require("./chat-room");
const WorkerTask = require("./worker-task");

const JOIN_TIMEOUT = 60_000;

class RoomManager {
  constructor(pipe, directory, { name, saveName, saveSelection }) {
    this.pipe = pipe;
    this.directory = directory;
    this.profile = { name, saveName, update: Promise.resolve() };
    this.saveSelection = saveSelection;

    this.active = null;
    this.activeKey = null;
    this.roomVersion = 0;
    this.pending = null;
    this.retiring = null;
    this.status = "";
    this.closing = false;
    pipe.on("data", (data) => this._onData(data));
  }

  async open(key, invite) {
    this.activeKey = key;
    this.active = this._createTask(key, invite);
    await this.active.ready();
    this._sendRoomState();
  }

  async close() {
    this.closing = true;
    this._cancel("Join cancelled.");
    await Promise.allSettled([
      this.pending?.operation,
      this.active?.stop(),
      this.retiring,
      this.profile.update,
    ]);
    // If selection was already being saved, the ready room may have been adopted during close.
    await this.active?.stop();
    await this.retiring;
  }

  _onData(data) {
    let message;
    try {
      message = JSON.parse(data);
    } catch {
      return;
    }
    if (!message || !this.active || this.closing) return;

    switch (message.type) {
      case "connection-status":
        this._sendRoomState();
        this.active.sendSnapshot();
        break;
      case "set-name":
        this.profile.update = this.profile.update.then(() => this._setName(message.name));
        break;
      case "join-room":
        this._join(message.invite);
        break;
      case "return-to-original":
        if (this.activeKey !== null) this._startSwitch(null);
        else this._sendRoomState();
        break;
      case "cancel-join":
        this._cancel("Join cancelled.");
        break;
      case "add-message":
        if (message.roomVersion != null && message.roomVersion !== this.roomVersion) {
          this._send({
            type: "send-error",
            text: "The room changed before this message was sent.",
          });
          break;
        }
        this.active.onMessage(message);
        break;
      default:
        this.active.onMessage(message);
    }
  }

  _createTask(key, invite) {
    const storage = key
      ? path.join(this.directory, "joined-rooms", key)
      : path.join(this.directory, "corestore");
    const task = new WorkerTask(
      (event) => {
        if (task === this.active) this._send(event);
        else if (
          task === this.pending?.task &&
          !this.pending.cancelled &&
          !this.pending.committing &&
          event.type === "connection-status" &&
          event.phase.text !== this.status
        ) {
          this.status = event.phase.text;
          this._sendRoomState();
        }
      },
      storage,
      { invite, roomKey: key, profile: this.profile },
    );
    return task;
  }

  _join(text) {
    if (this.pending || !this.active.opened) {
      this._sendRoomState();
      return;
    }
    let invite;
    try {
      invite = ChatRoom.decodeInvite(text);
    } catch {
      this.status = "That is not a valid PearChat invite. Copy it again and retry.";
      this._sendRoomState();
      return;
    }

    const key = b4a.toString(invite.discoveryKey, "hex");
    if (b4a.equals(invite.discoveryKey, this.active.room.base.discoveryKey)) {
      this.status = "You are already in this room.";
      this._sendRoomState();
    } else if (invite.expires && invite.expires <= Date.now()) {
      this.status = "This invite has expired. Ask a room member for another invite.";
      this._sendRoomState();
    } else {
      this._startSwitch(key, invite.code);
    }
  }

  _startSwitch(key, invite) {
    if (this.pending || !this.active.opened) {
      this._sendRoomState();
      return;
    }
    const pending = { key, task: null, cancelled: null, committing: false };
    this.pending = pending;
    this.status = key ? "Opening invited room…" : "Opening original room…";
    pending.timer = setTimeout(() => {
      this._cancel(
        "The room did not become ready. Check that a room member is online and try again.",
      );
    }, JOIN_TIMEOUT);
    this._sendRoomState();
    pending.operation = this._switch(pending, invite);
  }

  async _switch(pending, invite) {
    try {
      await this.retiring;
      if (pending.cancelled) return;
      const next = this._createTask(pending.key, invite);
      pending.task = next;
      await next.ready();
      if (pending.cancelled) return;

      pending.committing = true;
      clearTimeout(pending.timer);
      this.status = "Switching rooms…";
      this._sendRoomState();
      await this.saveSelection(pending.key);

      const previous = this.active;
      this.active = next;
      this.activeKey = pending.key;
      this.roomVersion++;
      this._send({ type: "room-changed" });
      next.sendSnapshot();
      this.retiring = this._stop(previous);
      this.status = pending.key ? "Joined room." : "Returned to the original room.";
    } catch (err) {
      if (!pending.cancelled) {
        console.error("Could not switch rooms:", err);
        this.status = "Could not open that room. Your current room is still open.";
      }
    } finally {
      clearTimeout(pending.timer);
      if (pending.task && pending.task !== this.active) await this._stop(pending.task);
      if (pending.cancelled) this.status = pending.cancelled;
      this.pending = null;
      this._sendRoomState();
    }
  }

  _cancel(text) {
    const pending = this.pending;
    if (!pending || pending.committing || pending.cancelled) {
      this._sendRoomState();
      return;
    }
    pending.cancelled = text;
    clearTimeout(pending.timer);
    this.status = "Stopping the room change…";
    this._sendRoomState();
    if (pending.task) this._stop(pending.task);
  }

  _stop(task) {
    return task.stop().catch((err) => console.error("Could not close room:", err));
  }

  async _setName(value) {
    const name = typeof value === "string" ? value.trim() : "";
    if (!name || name.length > 64 || /[\r\n]/.test(name)) {
      this.active.sendProfile({ error: "Enter a display name of 1 to 64 characters on one line." });
      return;
    }
    try {
      if (name !== this.profile.name) await this.profile.saveName(name);
    } catch (err) {
      console.error("Could not save display name:", err);
      this.active.sendProfile({ error: "Could not save your display name. Try again." });
      return;
    }
    this.profile.name = name;
    this.active.sendProfile({ saved: true });
  }

  _sendRoomState() {
    this._send({
      type: "room-selection",
      ready: this.active.opened,
      canReturn: this.activeKey !== null,
      busy: !!this.pending,
      canCancel: !!this.pending && !this.pending.committing && !this.pending.cancelled,
      text: this.status,
    });
  }

  _send(event) {
    if (this.closing || this.pipe.destroying || this.pipe.destroyed) return;
    this.pipe.write(JSON.stringify({ ...event, roomVersion: this.roomVersion }));
  }
}

module.exports = RoomManager;
