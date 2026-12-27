const FramedStream = require("framed-stream");
const fs = require("bare-fs");
const goodbye = require("graceful-goodbye");
const { command, flag } = require("paparam");
const path = require("bare-path");

const WorkerTask = require("./worker-task.js");

const cmd = command(
  "pear-chat",
  flag("--invite|-i <invite>", "Room invite"),
  flag("--name|-n <name>", "Your name"),
  flag("--reset", "Reset"),
);

const storage = path.join(Bare.argv[2], "corestore");
// Kept outside the corestore so --reset doesn't forget who you are.
const nameFile = path.join(Bare.argv[2], "name");
const pipe = new FramedStream(Bare.IPC);
pipe.on("error", (err) => console.error(err));

async function saveName(name) {
  const temporaryNameFile = `${nameFile}.${Bare.pid}.tmp`;
  await fs.promises.mkdir(Bare.argv[2], { recursive: true });
  try {
    await fs.promises.writeFile(temporaryNameFile, name);
    await fs.promises.rename(temporaryNameFile, nameFile);
  } catch (err) {
    await fs.promises.unlink(temporaryNameFile).catch(() => {});
    throw err;
  }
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
  }

  const name = await resolveName(cmd.flags.name);

  const workerTask = new WorkerTask(pipe, storage, { ...cmd.flags, name, saveName });
  goodbye(() => workerTask.close());
  // Electron closes the IPC pipe on quit. Exit then, or the open swarm and
  // corestore keep this worker alive holding the storage lock, and the next
  // launch fails with "File descriptor could not be locked".
  pipe.on("close", () => goodbye.exit());

  await workerTask.ready();

  console.log(`Storage: ${storage}`);
  console.log(`Name: ${workerTask.name}`);
  console.log(`Room ID: ${workerTask.roomId}`);
  console.log(`Invite: ${workerTask.roomInvite}`);
}

main().catch((err) => {
  console.error(err);
  // Let the raw IPC stream flush the error frame before terminating the worker.
  Bare.IPC.once("finish", () => Bare.exit(1));
  pipe.end(JSON.stringify({ type: "worker-error", text: err.message }));
});
