const bridge = window.bridge;
const decoder = new TextDecoder("utf-8");

const SPECIFIER = "/workers/index.js";

const messagesEl = document.getElementById("messages");
const emptyEl = document.getElementById("empty");
const peersEl = document.getElementById("peers");
const dotEl = document.getElementById("dot");
const usernameEl = document.getElementById("username");
const versionEl = document.getElementById("version");
const updateEl = document.getElementById("update");
const copyEl = document.getElementById("copy-invite");
const formEl = document.getElementById("composer");
const inputEl = document.getElementById("input");
const sendEl = document.getElementById("send");
const sendErrorEl = document.getElementById("send-error");
const joinEl = document.getElementById("join-room");
const openJoinEl = document.getElementById("open-join");
const closeJoinEl = document.getElementById("close-join");
const joinFormEl = document.getElementById("join-form");
const joinInviteEl = document.getElementById("join-invite");
const joinSubmitEl = document.getElementById("submit-join");
const cancelJoinEl = document.getElementById("cancel-join");
const returnEl = document.getElementById("return-to-original");
const joinStatusEl = document.getElementById("join-status");
const profileEl = document.getElementById("profile");
const openProfileEl = document.getElementById("open-profile");
const closeProfileEl = document.getElementById("close-profile");
const profileFormEl = document.getElementById("profile-form");
const profileNameEl = document.getElementById("profile-name");
const saveNameEl = document.getElementById("save-name");
const profileWriterIdEl = document.getElementById("profile-writer-id");
const copyWriterIdEl = document.getElementById("copy-writer-id");
const profileStatusEl = document.getElementById("profile-status");
const connectionToggleEl = document.getElementById("toggle-connection");
const connectionPanelEl = document.getElementById("connection-panel");
const connectionCloseEl = document.getElementById("close-connection");
const connectionSummaryEl = document.getElementById("connection-summary");
const connectionPhaseEl = document.getElementById("connection-phase");
const roomEl = document.getElementById("connection-room");
const networkEl = document.getElementById("connection-network");
const connectionDiscoveryEl = document.getElementById("connection-discovery");
const connectionAttemptsEl = document.getElementById("connection-attempts");
const retryEl = document.getElementById("retry-discovery");
const retryStatusEl = document.getElementById("connection-retry");
const connectionPeersEl = document.getElementById("connection-peers");
const connectionEventsEl = document.getElementById("connection-events");

let invite = null;
let roomVersion = null;
let roomSelection = null;
let requestingRoomChange = false;
let profile = null;
let savingName = false;
let connectionStatus = null;
let workerError = null;
let retryRequested = false;
let retryError = "";
const startedAt = Date.now();

versionEl.textContent = "v" + bridge.pkg().version;

function renderMessages(messages) {
  // children is a live collection, so snapshot it before removing nodes.
  const childElements = Array.from(messagesEl.children);
  for (const node of childElements) {
    if (node !== emptyEl) node.remove();
  }
  emptyEl.style.display = messages.length === 0 ? "" : "none";

  for (const message of messages) {
    const item = document.createElement("div");
    item.className = "rounded-2xl border border-neutral-800 bg-neutral-900 px-4 py-3";

    const meta = document.createElement("div");
    meta.className = "mb-1 flex items-baseline gap-2";

    const name = document.createElement("span");
    name.className = "text-sm font-medium text-neutral-200";
    name.textContent = message.info?.name ?? "unknown";

    const time = document.createElement("span");
    time.className = "text-xs text-neutral-500";
    const timeString = new Date(message.info?.at).toLocaleTimeString();
    const dateString = new Date(message.info?.at).toLocaleDateString();
    time.textContent = `${dateString} ${timeString}`;

    meta.append(name, time);

    const text = document.createElement("p");
    text.className = "text-sm text-neutral-100 break-words whitespace-pre-wrap";
    text.textContent = message.text;

    item.append(meta, text);
    messagesEl.append(item);
  }

  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function renderPeers(count) {
  peersEl.textContent = count + (count === 1 ? " peer" : " peers");
  dotEl.className = "size-2 rounded-full " + (count > 0 ? "bg-lime-400" : "bg-neutral-600");
}

function elapsed(at) {
  return `${Math.max(0, Math.floor((Date.now() - at) / 1000))}s`;
}

function renderConnectionSummary() {
  const { phase, discovery, retryAt, connecting, peers = [] } = connectionStatus ?? {};
  const searching = discovery?.state === "running";
  const retryIn = retryAt == null ? null : Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
  let summary = `Starting chat (${elapsed(startedAt)})`;
  if (workerError) summary = workerError;
  else if (phase && phase.state !== "ready") {
    summary = `${phase.text} (${elapsed(phase.at)})`;
  } else if (connecting > 0) {
    summary = `Connecting to ${connecting} ${connecting === 1 ? "peer" : "peers"}`;
  } else if (searching) {
    summary = `${discovery.text} (${elapsed(discovery.at)})`;
  } else if (discovery?.state === "failed" && peers.length === 0) {
    summary = discovery.text;
  } else if (phase) {
    summary = peers.length ? "Connected to swarm peers" : "Waiting for peers";
  }
  if (retryIn !== null && !workerError) summary += ` · retry in ${retryIn}s`;
  connectionSummaryEl.textContent = summary;
  if (workerError) return;
  if (searching) {
    connectionDiscoveryEl.textContent = `${discovery.text} in progress (${elapsed(discovery.at)})`;
  } else if (discovery) {
    const duration = Math.max(0, Math.floor((discovery.at - discovery.startedAt) / 1000));
    connectionDiscoveryEl.textContent = `${discovery.text} (${duration}s)`;
  }
  retryStatusEl.textContent = retryError;
  if (retryError) return;
  if (retryRequested || searching) retryStatusEl.textContent = "Discovery in progress";
  else if (retryIn !== null) retryStatusEl.textContent = `Next app retry in ${retryIn}s`;
  else if (phase?.state === "ready") retryStatusEl.textContent = "You can search again at any time";
}

function renderConnectionStatus(status) {
  retryRequested = false;
  connectionStatus = status;
  retryEl.disabled = !status.canRetry;
  renderConnectionSummary();
  renderPeers(status.peers.length);
  connectionPhaseEl.textContent = status.phase.text;
  roomEl.textContent = status.roomId ? `Room ID: ${status.roomId}` : "";
  let network = status.bootstrapped ? "DHT bootstrap complete" : "Bootstrapping the DHT";
  if (!status.online) network += " · DHT reports no network";
  networkEl.textContent = network;
  connectionAttemptsEl.textContent = `Outgoing connections this session: ${status.attempted} tried, ${status.connecting} in progress, ${status.unopened} ended before opening`;

  const peers = status.peers.map(({ id, direction, at }) => {
    const item = document.createElement("li");
    const key = document.createElement("code");
    key.className = "break-all";
    key.textContent = id;
    item.append(`${direction} since ${new Date(at).toLocaleTimeString()} — `, key);
    return item;
  });
  connectionPeersEl.replaceChildren(...peers);

  const events = status.events.map(({ text, at }) => {
    const item = document.createElement("li");
    item.textContent = `${new Date(at).toLocaleTimeString()} — ${text}`;
    return item;
  });
  connectionEventsEl.replaceChildren(...events);
}

function showWorkerError(text) {
  workerError = text;
  renderPeers(0);
  renderConnectionSummary();
  connectionPhaseEl.textContent = text;
  roomEl.textContent = "";
  networkEl.textContent = "";
  connectionDiscoveryEl.textContent = "";
  connectionAttemptsEl.textContent = "";
  retryEl.disabled = true;
  retryStatusEl.textContent = "Reopen the app to try again.";
  connectionPeersEl.replaceChildren();
  setNameSaving(false, "Reopen the app to edit your display name.");
  requestingRoomChange = false;
  renderRoomSelection("Reopen the app to join a room.");
}

setInterval(() => {
  if (!workerError) renderConnectionSummary();
}, 1000);

function setConnectionPanel(open) {
  connectionPanelEl.hidden = !open;
  connectionToggleEl.setAttribute("aria-expanded", String(open));
  if (open) connectionCloseEl.focus();
  else connectionToggleEl.focus();
}

connectionToggleEl.addEventListener("click", () => setConnectionPanel(connectionPanelEl.hidden));
connectionCloseEl.addEventListener("click", () => setConnectionPanel(false));
connectionPanelEl.addEventListener("keydown", (event) => {
  if (event.key === "Escape") setConnectionPanel(false);
});

function setNameSaving(saving, text) {
  savingName = saving;
  saveNameEl.disabled = profileNameEl.readOnly = saving || !!workerError;
  profileStatusEl.textContent = text;
}

function renderProfile(message) {
  profile = message;
  usernameEl.textContent = profile.name;
  openProfileEl.disabled = false;
  profileWriterIdEl.value = profile.writerId ?? "";
  copyWriterIdEl.disabled = !profile.writerId;
  if (profile.saveStatus?.saved) {
    profileNameEl.value = profile.name;
    setNameSaving(false, "Display name saved.");
  } else if (profile.saveStatus?.error) {
    setNameSaving(false, profile.saveStatus.error);
  }
}

openProfileEl.addEventListener("click", () => {
  if (!savingName) {
    profileNameEl.value = profile.name;
    if (!workerError) profileStatusEl.textContent = "";
  }
  profileEl.showModal();
});
closeProfileEl.addEventListener("click", () => profileEl.close());

profileFormEl.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (savingName || workerError) return;
  const name = profileNameEl.value.trim();
  if (!name) {
    setNameSaving(false, "Enter a display name.");
    return;
  }
  setNameSaving(true, "Saving display name…");
  try {
    await bridge.writeWorkerIPC(SPECIFIER, JSON.stringify({ type: "set-name", name }));
  } catch {
    if (!workerError) setNameSaving(false, "Could not save your display name. Try again.");
  }
});

copyWriterIdEl.addEventListener("click", async () => {
  if (!profile?.writerId) return;
  try {
    await bridge.writeClipboard(profile.writerId);
    profileStatusEl.textContent = "Writer ID copied.";
  } catch {
    profileStatusEl.textContent = "Could not copy the writer ID.";
  }
});

function renderRoomSelection(text = roomSelection?.text ?? "") {
  const busy = !!roomSelection?.busy || requestingRoomChange;
  const ready = roomSelection?.ready && !workerError;
  openJoinEl.disabled = !ready;
  openJoinEl.textContent = busy ? "Room change in progress…" : "Join room";
  joinSubmitEl.disabled = !ready || busy;
  joinInviteEl.readOnly = !ready || busy;
  cancelJoinEl.hidden = !busy;
  cancelJoinEl.disabled = !ready || requestingRoomChange || !roomSelection?.canCancel;
  returnEl.hidden = !roomSelection?.canReturn;
  returnEl.disabled = !ready || busy;
  joinStatusEl.textContent = text;
}

async function requestRoomChange(message) {
  requestingRoomChange = true;
  renderRoomSelection("Contacting chat worker…");
  try {
    await bridge.writeWorkerIPC(SPECIFIER, JSON.stringify(message));
  } catch {
    requestingRoomChange = false;
    if (!workerError) renderRoomSelection("Could not request a room change. Try again.");
  }
}

function clearRoomView() {
  renderMessages([]);
  invite = null;
  copyEl.disabled = true;
  copyEl.textContent = "Copy invite";
  joinInviteEl.value = "";
  inputEl.value = "";
  sendEl.disabled = true;
  sendErrorEl.hidden = true;
  profileWriterIdEl.value = "";
  copyWriterIdEl.disabled = true;
}

openJoinEl.addEventListener("click", () => joinEl.showModal());
closeJoinEl.addEventListener("click", () => joinEl.close());
joinFormEl.addEventListener("submit", (event) => {
  event.preventDefault();
  if (joinSubmitEl.disabled) return;
  const code = joinInviteEl.value.trim();
  if (!code) {
    renderRoomSelection("Paste an invite code first.");
    return;
  }
  requestRoomChange({ type: "join-room", invite: code });
});
cancelJoinEl.addEventListener("click", () => requestRoomChange({ type: "cancel-join" }));
returnEl.addEventListener("click", () => requestRoomChange({ type: "return-to-original" }));

retryEl.addEventListener("click", async () => {
  retryError = "";
  retryRequested = true;
  retryEl.disabled = true;
  renderConnectionSummary();
  try {
    await bridge.writeWorkerIPC(SPECIFIER, JSON.stringify({ type: "retry-discovery" }));
  } catch {
    if (workerError) return;
    retryError = "Could not request a retry";
    retryRequested = false;
    retryEl.disabled = !connectionStatus?.canRetry;
    renderConnectionSummary();
  }
});

inputEl.addEventListener("input", () => {
  sendEl.disabled = inputEl.value.trim() === "";
});

formEl.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = inputEl.value.trim();
  if (!text) return;
  sendErrorEl.hidden = true;
  bridge.writeWorkerIPC(SPECIFIER, JSON.stringify({ type: "add-message", text, roomVersion }));
  inputEl.value = "";
  sendEl.disabled = true;
});

copyEl.addEventListener("click", () => {
  if (!invite) return;
  bridge.writeClipboard(invite);
  copyEl.textContent = "Copied!";
  setTimeout(() => {
    copyEl.textContent = "Copy invite";
  }, 1500);
});

// OTA update banner, driven by the updater worker via pear:event:* (see electron/main.js).
updateEl.addEventListener("click", async () => {
  updateEl.disabled = true;
  updateEl.textContent = "restarting…";
  await bridge.applyUpdate().catch((err) => {
    updateEl.disabled = false;
    updateEl.textContent = "update failed";
    throw err;
  });
  await bridge.appAfterUpdate();
});
bridge.onPearEvent("updating", () => {
  versionEl.textContent = "updating…";
});
bridge.onPearEvent("updated", () => {
  updateEl.classList.remove("hidden");
});

const offWorkerIPC = bridge.onWorkerIPC(SPECIFIER, (data) => {
  let message;
  try {
    message = JSON.parse(decoder.decode(data));
  } catch {
    return;
  }
  if (typeof message.roomVersion === "number") roomVersion = message.roomVersion;
  if (message.type === "room-selection") {
    roomSelection = message;
    requestingRoomChange = false;
    renderRoomSelection();
  } else if (message.type === "room-changed") clearRoomView();
  else if (message.type === "send-error") {
    sendErrorEl.textContent = message.text;
    sendErrorEl.hidden = false;
  } else if (message.type === "messages") renderMessages(message.messages);
  else if (message.type === "connection-status" && !workerError) renderConnectionStatus(message);
  else if (message.type === "worker-error") showWorkerError(`Chat worker failed: ${message.text}`);
  else if (message.type === "profile" && !workerError) renderProfile(message);
  else if (message.type === "invite") {
    invite = message.invite;
    copyEl.disabled = false;
  }
});

const offWorkerExit = bridge.onWorkerExit(SPECIFIER, (code) => {
  if (!workerError)
    showWorkerError(`Chat worker stopped${code == null ? "" : ` (exit code ${code})`}`);
  offWorkerIPC();
  offWorkerExit();
});

bridge
  .startWorker(SPECIFIER)
  .then(() => bridge.writeWorkerIPC(SPECIFIER, JSON.stringify({ type: "connection-status" })))
  .catch((err) => {
    if (!workerError) showWorkerError(`Could not start chat worker: ${err.message}`);
  });
