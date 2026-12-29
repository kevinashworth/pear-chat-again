const FramedStream = require("framed-stream");
const fs = require("bare-fs");
const goodbye = require("graceful-goodbye");
const { command, flag } = require("paparam");
const path = require("bare-path");

const RoomManager = require("./room-manager.js");

const cmd = command(
  "pear-chat",
  flag("--invite|-i <invite>", "Room invite"),
  flag("--name|-n <name>", "Your name"),
  flag("--reset", "Reset"),
);

const storage = path.join(Bare.argv[2], "corestore");
// Kept outside the corestore so --reset doesn't forget who you are.
const nameFile = path.join(Bare.argv[2], "name");
const selectionFile = path.join(Bare.argv[2], "active-room");
const pipe = new FramedStream(Bare.IPC);
pipe.on("error", (err) => console.error(err));

async function writeProfileFile(file, value) {
  const temporaryFile = `${file}.${Bare.pid}.tmp`;
  await fs.promises.mkdir(Bare.argv[2], { recursive: true });
  try {
    await fs.promises.writeFile(temporaryFile, value);
    await fs.promises.rename(temporaryFile, file);
  } catch (err) {
    await fs.promises.unlink(temporaryFile).catch(() => {});
    throw err;
  }
}

function saveName(name) {
  return writeProfileFile(nameFile, name);
}

function saveSelection(key) {
  return writeProfileFile(selectionFile, key ?? "");
}

async function readSelection() {
  let key;
  try {
    key = (await fs.promises.readFile(selectionFile)).toString().trim();
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw err;
  }
  if (key && !/^[a-f0-9]{64}$/.test(key)) throw new Error("Invalid saved room selection.");
  return key || null;
}

// --name wins and is remembered; otherwise reuse the saved name, so a plain
// launch (e.g. from Finder) keeps the same name instead of a new "User <ts>".
async function resolveName(flagName) {
  let saved = null;
  try {
    saved = (await fs.promises.readFile(nameFile)).toString().trim() || null;
  } catch {}
  const name = flagName || saved || `User ${Date.now()}`;
  if (name !== saved) await saveName(name);
  return name;
}

async function main() {
  cmd.parse(Bare.argv.slice(3));
  if (cmd.flags.reset) {
    await fs.promises.rm(storage, { recursive: true, force: true });
    await saveSelection(null);
  }

  const name = await resolveName(cmd.flags.name);
  // Explicit CLI invites keep their original meaning: use the CLI's local room store.
  const key = cmd.flags.invite ? null : await readSelection();

  const rooms = new RoomManager(pipe, Bare.argv[2], { name, saveName, saveSelection });
  goodbye(() => rooms.close());
  // Electron closes the IPC pipe on quit. Exit then, or the open swarm and
  // corestore keep this worker alive holding the storage lock, and the next
  // launch fails with "File descriptor could not be locked".
  pipe.once("end", goodbye.exit);
  pipe.once("close", goodbye.exit);

  await rooms.open(key, cmd.flags.invite);

  console.log(`Storage: ${rooms.active.storage}`);
  console.log(`Name: ${rooms.profile.name}`);
  console.log(`Room ID: ${rooms.active.roomId}`);
  console.log(`Invite: ${rooms.active.roomInvite}`);
}

main().catch((err) => {
  if (goodbye.exiting) return;
  console.error(err);
  // Let the raw IPC stream flush the error frame before terminating the worker.
  Bare.IPC.once("finish", () => Bare.exit(1));
  pipe.end(JSON.stringify({ type: "worker-error", text: err.message }));
});
