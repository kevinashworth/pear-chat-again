# Pear Chat - Notes to self - pear-chat-again

## Getting Started

2026-11-06

Coming back to this `pear` folder after a few months, going to start with part 1 of 4 in the getting started path.

Getting started: https://docs.pears.com/p2p/getting-started/
Build a peer-to-peer chat Part 1: https://docs.pears.com/p2p/getting-started/build-a-peer-to-peer-chat/build-a-peer-to-peer-chat/

When I decided to add a `src` folder, the 2 side-by-side instances of the Pear Chat did not connect. I wondered what I had done wrong, but the LLM told me it was a rate-limiting thing:

> Your peers counter only moves once one worker actually finds and connects to the other, which depends on the public DHT, not on either window doing anything. Each worker must announce itself to the DHT's bootstrap servers and then keep querying for other peers on the same topic, but the bootstrap servers deliberately throttle clients that announce and look up too often from one address — every restart of both of your instances re-announcing, plus my repeated diagnostic joins earlier, all counted against the same quota, which throttles their ability to respond. On top of that, once announced, a fresh peer lookup has to find your peer before anyone can query you, and the protocol retries lookups only every few minutes. So even with everything configured right, the announce-lookup-connect chain can take minutes under load, and the "connected to swarm" line only confirms the _announce_ step — it says nothing about whether any _lookup_ will return a peer yet. That's why the swarm joined quickly while the peers counter stayed at zero until the throttle cooled down.

2026-11-07

I see that there are 3 bootstrap IP addresses that the Hyperswarm might ping. https://github.com/holepunchto/hyperdht/blob/fe0c9707f1b9fa5def9b4a7308f559aa0bbab84b/lib/constants.js#L17-L21

I'm continuing to use my `src` directory, so making several changes as I begin part 2. It should work, but it means I'm doing more work than blindly following along. Should help me learn more, no?

The alias I have been using in `~/.zshrc` (npm = npq-hero) led to some weird bugs. I changed that alias. (Hmm ... a bigger concern than this project, but that gets part 2 of Getting Started working again.)

I made small changes, such as adding username to the header.

2026-11-08

LLM: "The only real cost of the current layout is that src/workers/chat-room.js depends on something outside src. That works today because Forge packages the whole project, but it would break if you ever added a bundler or packaging filter scoped to src/. Worth a comment or a note in the README."

Commands I am using in this dir:
eza --long --header --icons --git --all
eza --long --header --icons --git --all --git-ignore
npm start -- --storage /tmp/pear-chat-user1 --name user1
npm start -- --storage /tmp/pear-chat-user2 --name user2 --invite CODEGOESHERE

## Step 3

Follow along with [Touch, set the upgrade link, and seed](https://docs.pears.com/p2p/getting-started/build-a-peer-to-peer-chat/ship/#touch-set-the-upgrade-link-and-seed):

I have a version of Pear Chat running on Mascot and another one running on kMBA. I suppose that is what to do first?

1. I ran:

```zsh
pear touch
```

Result:

```text
pear://y55qf5xo818ygibi787mif35phg1ofn9rxexca1gnjnwjxc335zy

Deployment operations
  stage      Local/dev checks, unsigned builds, branches, throwaways
  provision  Prerelease, stakeholder preview, QA, or dogfooding
  multisig   Production, stakeholder multisig, machine-independent


Use the link above
  $ pear stage --dry-run pear://y55qf5xo818ygibi787mif35phg1ofn9rxexca1gnjnwjxc335zy <dir>
```

2. Then I ran:

```zsh
npm pkg set upgrade=pear://y55qf5xo818ygibi787mif35phg1ofn9rxexca1gnjnwjxc335zy
```

There was on command-line output but `package.json`'s `upgrade` was changed to the above.

3. Then I ran:

```zsh
pear seed pear://y55qf5xo818ygibi787mif35phg1ofn9rxexca1gnjnwjxc335zy
```

I left it running. Its output was approximately:

```text
Seeding:         pear://y55qf5xo818ygibi787mif35phg1ofn9rxexca1gnjnwjxc335zy
Verlink:         pear://0.0.y55qf5xo818ygibi787mif35phg1ofn9rxexca1gnjnwjxc335zy
App:             -
Drive Length:    0   [100%]
Blobs Length:    0/0 [  0%]
Blobs Size:      0B
Discovery Key:   9jwmmwgw9qwje4me6tteak6uj5rnr8tjqp4tz6ubbcn7mxa7wawo
Content Key:     pending
Firewalled:      true
NAT Type:        consistent
Whoami:          zibjoe1hip3zdh7kj8yahzkdixyrs965sbwjadsfgm6u5ckjajhy
Uptime:          30s
Network:         [ Peers 0 ]  [ ⬆ 0B - 0B/s ]  [ ⬇ 0B - 0B/s ]
────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
^_^ announced
```

What do I do now? I guess I run `npm version patch`. I have to commit changes above plus to package.json first.

And then, since I seem to have all the other files listed on this page, I ran

```zsh
npm run make
```

The output didn't change for 30 minutes or so, and I typed ctrl-C, and tried again.

After some chat with LLM, determined it was an `npm install` issue due to using `npq` and install scripts not running. Reinstalled and the `make` command completed. Adding an `.npmrc` file to this repo with ignore-scripts=false`. I am not liking having to undo these security steps, but for now it seems the way to go.

2026-11-12

Coming back after a few days.

1. Committed changes to kevin/part-3 ... might push soon
2. Ran `pear seed [...]` as above
3. Opened `PearChat.app` in Mascot's `Applications` folder, and saw a `peer join` event on the still-running `pear seed`
4. Went to kMBA ... oh yeah, I did a bunch here due to install scripts blocked messages from npm ... will push & merge & pull to deal with this
5. After pulling the merged code, on kMBA I ran build and make and dragged the new `PearChat` app into `Applications` ... when I opened it, the `peer join` message appeared in the still-running `pear seed` but the two chats do not seem to overlap or talk to each other. What is this weirdness? (After a while, laptop slept and I saw a ccorresponding `peer drop`.)
6. I will now do the same process on R5K. Oh yeah ... need to be on node 22 and on npm 10 (don't know exact version requirements actually, but those seem to work) ... cloned the repo, ran install then build then make ... make is quite slow ... moved app to `Applications` and started it ...

2026-12-05

Coming back to the same list ...

7. Make node / npm part of the files:
- `.node-version` says `22.23.4`, so `n auto` in this directory picks the right one instead of me guessing
- `package.json` `engines` is `">=22.12.0 <25"` ... the floor is what `electron@42`'s own install script asks for, the ceiling keeps me off the release lines that break packaging.

8. Next ... `n auto`, `npm rebuild macos-alias fs-xattr --foreground-scripts`, then `npm run make`. `out/PearChat-darwin-arm64/PearChat.app` exists from the last good build but `out/make/` has never held a `.dmg`, and the tutorial only needs the `.app` for `pear build` anyway.

9. Used Claude to fix a few things. See PR 4 and PR 5 on GitHub. Now I am trying to finish up Part 3 of the tutorial.

10. Staging shows me unexpectedly long output. (Almost) everything including NOTES-TO-SELF.md, oxc config files, etc. Claude says I could `ignore` them in `forge.config.js` but we are leaving that for a future project. From `--dry-run` to realsies, here we go with `pear stage pear://y55qf5xo818ygibi787mif35phg1ofn9rxexca1gnjnwjxc335zy ./pear-chat-1.0.4`. It yields a loooooong list of files again, and this at the end:

```text
+ [looooong list]
+ /by-arch/darwin-arm64/app/PearChat.app/Contents/Info.plist (+2.7kB)
+ /by-arch/darwin-arm64/app/PearChat.app/Contents/PkgInfo (+8B)

Staging complete!

^Latest: 3328

pear://0.3328.y55qf5xo818ygibi787mif35phg1ofn9rxexca1gnjnwjxc335zy
[  pear://y55qf5xo818ygibi787mif35phg1ofn9rxexca1gnjnwjxc335zy  ]


Keep the staged version available
  $ pear seed pear://y55qf5xo818ygibi787mif35phg1ofn9rxexca1gnjnwjxc335zy


Provision for prerelease, stakeholder preview, QA, or dogfooding
  $ pear touch
  $ pear provision --dry-run <source-verlink> <target-link> <production-verlink>
```

So will use <pear://0.3328.y55qf5xo818ygibi787mif35phg1ofn9rxexca1gnjnwjxc335zy> as the versioned link for `pear provision`.

11. Provisioning. Run `pear touch` again. Result: `pear://fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko` / provision-link: `fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko`

**source-verlink** is the versioned link from pear stage with length and stage-key: `pear://0.3328.y55qf5xo818ygibi787mif35phg1ofn9rxexca1gnjnwjxc335zy`
**target-link** is unversioned provision link: `pear://fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko`
**production-verlink** is `pear://0.0.fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko`

Changing the three links on one line from the tutorial to mine:

```zsh
pear provision --dry-run pear://0.3328.y55qf5xo818ygibi787mif35phg1ofn9rxexca1gnjnwjxc335zy pear://fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko pear://0.0.fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko
```

That printed out the same massive list of files. Here is output:

```text
Syncing existing metadata, please wait...

Completed metadata sync
Checking diff

+ /by-arch/darwin-arm64/app/PearChat.app/Contents/Frameworks/Electron Framework.framework/Electron Framework (0B)
+ /by-arch/darwin-arm64/app/PearChat.app/Contents/Frameworks/Electron Framework.framework/Helpers (0B)

[loooooong list of files, then]

+ /by-arch/darwin-x64/app/PearChat.app/Contents/Resources/electron.icns (+13.7kB)
+ /package.json (+2.2kB)
Diffing complete
Total changes: 3327
Package version: 1.0.4

Core:
  Key: iuncrsgjafy7c6ujtdorwthd9p1xumzg1eeyx1jqtwhzyxma48uo
  Length: 0
  Hash: zcakemy6cmak9s19bj8ewitxxej4ru8kydzedrm5o4hj7yyun1iy

Blobs:
  Key: hpp8ycq75e5oiefuocu8ha8qu8hrjwerykkboni3wzmf75mqikbo
  Length: 0
  Hash: zcakemy6cmak9s19bj8ewitxxej4ru8kydzedrm5o4hj7yyun1iy

Dry Run Complete


Dry run only — nothing was persisted. Once the diff looks right, properly provision with:
  $ pear provision pear://0.3328.y55qf5xo818ygibi787mif35phg1ofn9rxexca1gnjnwjxc335zy pear://fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko pear://0.0.fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko
```

Okay, now setting `package.json#upgrade`:

```zsh
npm pkg set upgrade=pear://fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko
pear seed pear://fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko
```

Now I have 2 `pear seed` commands left running. (No activity on either of them yet.)

Oops, gotta go back and run the `provision` not as a dry-run. Wow, once again the massively long list of output files, and:

```text
Provisioned:
  Verlink: pear://0.3328.fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko

  Hashlink: pear://0.3328.fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko.preuapch4iiddkse88h39qmfmrptmd85xo9yf6o7oqqdmfq64hoy



Keep the provisioned release available
  $ pear seed pear://fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko


Multisig for stakeholder-approved production
  $ pear multisig keys get
```

It didn't work. But then I did `ctrl-c` in the console running `pear seed` and ran that command again. That did the trick. Claude reminds me to start `pear seed` after `pear provision`, or restart it afterwards.

So it works! I am messaging between my two Macs.
