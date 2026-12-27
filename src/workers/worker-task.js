const Corestore = require("corestore");
const b4a = require("b4a");
const debounce = require("debounceify");
const Hyperswarm = require("hyperswarm");
const ReadyResource = require("ready-resource");

const ChatRoom = require("./chat-room");

const RETRY_INTERVAL = 30_000;

class WorkerTask extends ReadyResource {
  constructor(pipe, storage, opts = {}) {
    super();

    this.pipe = pipe;
    this.storage = storage;
    this.invite = opts.invite;
    this.name = opts.name || `User ${Date.now()}`;
    this.saveName = opts.saveName;
    this.nameUpdate = Promise.resolve();
    this.peers = new Map();
    this.events = [];
    this.phase = { state: "opening", text: "Opening local room storage", at: Date.now() };
    this.discovery = null;
    this.roomDiscovery = null;
    this.roomId = null;
    this.retryTimer = null;
    this.retryAt = null;

    this.store = new Corestore(storage);
    this.swarm = new Hyperswarm();
    this.swarm.on("connection", (conn, info) => {
      const id = b4a.toString(info.publicKey, "hex");
      const direction = info.client ? "Outgoing" : "Incoming";
      this.peers.set(conn, { id, direction, at: Date.now() });
      conn.on("error", (err) => this._record(`Peer ${id.slice(0, 12)}: ${err.message}`));
      conn.once("close", () => {
        this.peers.delete(conn);
        this._record(`Peer ${id.slice(0, 12)} disconnected`);
      });
      this.store.replicate(conn);
      this._record(`${direction} connection to peer ${id.slice(0, 12)}`);
    });
    this.swarm.on("update", () => this._sendConnectionStatus());
    this.swarm.dht.on("ready", () => this._record("DHT bootstrap complete"));
    this.swarm.dht.on("network-update", () => this._sendConnectionStatus());

    this.room = new ChatRoom(this.store, this.swarm, this.invite);
    this.debounceMessages = debounce(() => this._messages());
    this.room.on("update", () => this.debounceMessages());
    this.room.on("phase", (state, text) => this._setPhase(state, text));
    this.room.on("discovery", (discovery) => {
      this.roomDiscovery = discovery;
      this.roomId = b4a.toString(discovery.topic, "hex").slice(0, 12);
      this._findPeers("Initial");
    });
    this.pipe.on("data", (data) => this._onMessage(data));
  }

  async _open() {
    this._record(this.phase.text);
    await this.store.ready();
    this._sendProfile();
    await this.room.ready();

    // Push the room invite so the renderer can show its "copy invite" button.
    this.roomInvite = await this.room.getInvite();
    this.pipe.write(JSON.stringify({ type: "invite", invite: this.roomInvite }));
    this._sendProfile();
    await this.debounceMessages();
    this._setPhase("ready", "Room is ready");
  }

  _onMessage(data) {
    let message;
    try {
      message = JSON.parse(data);
    } catch {
      return;
    }
    if (message?.type === "connection-status") {
      this._sendConnectionStatus();
      this._sendProfile();
    } else if (message?.type === "set-name") {
      this.nameUpdate = this.nameUpdate.then(() => this._setName(message.name));
    } else if (message?.type === "retry-discovery") this._findPeers("Manual");
    else if (message?.type === "add-message") {
      Promise.all([this.ready(), this.nameUpdate])
        .then(() => this.room.addMessage(message.text, { name: this.name, at: Date.now() }))
        .catch((err) => this._record(`Could not send message: ${err.message}`));
    }
  }

  async _close() {
    clearTimeout(this.retryTimer);
    await this.nameUpdate;
    await this.room.close();
    await this.swarm.destroy();
    await this.store.close();
  }

  _sendProfile(saveStatus) {
    if (this.closing || this.pipe.destroying || this.pipe.destroyed) return;
    const writerKey = this.room.base?.local?.key;
    this.pipe.write(
      JSON.stringify({
        type: "profile",
        name: this.name,
        writerId: writerKey ? b4a.toString(writerKey, "hex") : null,
        saveStatus,
      }),
    );
  }

  async _setName(value) {
    const name = typeof value === "string" ? value.trim() : "";
    if (!name || name.length > 64 || /[\r\n]/.test(name)) {
      this._sendProfile({ error: "Enter a display name of 1 to 64 characters on one line." });
      return;
    }
    try {
      if (name !== this.name) await this.saveName(name);
    } catch (err) {
      console.error("Could not save display name:", err);
      this._sendProfile({ error: "Could not save your display name. Try again." });
      return;
    }
    this.name = name;
    this._sendProfile({ saved: true });
  }

  _setPhase(state, text) {
    this.phase = { state, text, at: Date.now() };
    this._record(text);
  }

  get canRetry() {
    return (
      !!(this.roomDiscovery || this.phase.state === "pairing") &&
      this.discovery?.state !== "running"
    );
  }

  async _findPeers(source) {
    // Joining the room can supersede an in-flight invite retry.
    if (this.closing) return;
    if (source !== "Initial" && !this.canRetry) {
      this._sendConnectionStatus();
      return;
    }
    const roomDiscovery = this.roomDiscovery;
    const operation = {
      state: "running",
      text: `${source} ${roomDiscovery ? "DHT room search" : "invite retry"}`,
      at: Date.now(),
    };
    this.discovery = operation;
    this._record(`${operation.text} started`);

    let state = "complete";
    let text;
    try {
      if (!roomDiscovery) {
        await this.room.pairing.refresh();
        text = "Invite retry requested; waiting for a response";
      } else {
        if (source !== "Initial") {
          // Also wake the host's invite polling without holding up the room search.
          this.room.pairing.refresh().catch((err) => this._record(`Invite retry: ${err.message}`));
        }
        const complete = await (source === "Initial"
          ? roomDiscovery.flushed()
          : roomDiscovery.refresh());
        // A refresh that joins an already-running search can resolve without a value.
        if (complete === false || this.swarm.suspended) {
          state = "failed";
          text = `${operation.text} did not complete`;
        } else {
          text = `${operation.text} finished`;
        }
      }
    } catch (err) {
      state = "failed";
      text = `${operation.text} failed: ${err.message}`;
    }
    if (this.closing || this.discovery !== operation) return;
    this.discovery = { state, text, at: Date.now(), startedAt: operation.at };
    this._record(text);
  }

  _scheduleRetry() {
    const waiting =
      this.canRetry &&
      (this.peers.size === 0 || this.phase.state === "pairing" || this.phase.state === "syncing");
    if (!waiting) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
      this.retryAt = null;
    } else if (!this.retryTimer) {
      this.retryAt = Date.now() + RETRY_INTERVAL;
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        this.retryAt = null;
        this._findPeers("Automatic");
      }, RETRY_INTERVAL);
    }
  }

  _record(text) {
    this.events.unshift({ text, at: Date.now() });
    if (this.events.length > 12) this.events.pop();
    this._sendConnectionStatus();
  }

  _sendConnectionStatus() {
    if (this.closing || this.pipe.destroying || this.pipe.destroyed) return;
    this._scheduleRetry();
    const { attempted, opened } = this.swarm.stats.connects.client;
    this.pipe.write(
      JSON.stringify({
        type: "connection-status",
        phase: this.phase,
        discovery: this.discovery,
        roomId: this.roomId,
        canRetry: this.canRetry,
        retryAt: this.retryAt,
        bootstrapped: this.swarm.dht.bootstrapped,
        online: this.swarm.dht.online,
        connecting: this.swarm.connecting,
        attempted,
        unopened: Math.max(0, attempted - opened - this.swarm.connecting),
        peers: [...this.peers.values()],
        events: this.events,
      }),
    );
  }

  async _messages() {
    const messages = await this.room.getMessages();
    messages.sort((a, b) => a.info.at - b.info.at);
    this.pipe.write(JSON.stringify({ type: "messages", messages }));
  }
}

module.exports = WorkerTask;
