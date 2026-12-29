# Pear Chat demo: known issues

These edge cases came up during code review and haven't been verified in a live session. Fixes are optional for the demo.

## An invalid invite can stop the chat worker

An invite can decode successfully without a discovery key. `RoomManager._join()` then tries to convert the missing key to hex outside its error handler, which can stop the worker.

**Possible improvement:** In `src/workers/chat-room.js`, have `ChatRoom.decodeInvite()` require a 32-byte discovery key so the join dialog can report an invalid invite.

## Sending after a worker failure can lose a draft

The composer stays enabled after the worker stops. Submitting clears the draft immediately, even if the app can't pass the message to the worker.

**Possible improvement:** In `src/renderer/app.js`, disable the composer when the worker stops and preserve the draft if the IPC write fails.

## Pasting the original room's invite can create a second writer ID

After joining another room, pasting the original room's invite can open a separate store under `joined-rooms/`. The app may pair again and create a different writer ID for the same room.

**Demo tip:** Use **Return to original room** to reuse the original store and writer ID.

**Possible improvement:** In `src/workers/room-manager.js`, remember the original room's discovery key across restarts and route matching invites through the existing return action.

## Checks for a future test suite

- Try invites with a missing discovery key, an expired invite, and an invite for the active room.
- Cancel a join or let it time out, then confirm the current room still works.
- Restart after switching rooms and confirm the selected room reopens.
- Return to the original room by invite and compare writer IDs.
- Send during a room switch or after worker failure. Check which room receives the message and whether an unsent draft is recoverable.
