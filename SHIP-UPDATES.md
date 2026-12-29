# Ship a PearChat update

Assumes macOS, Apple Silicon. See † at the end of this document for multi-architecture builds.

Use this checklist after the first release. Start in `pear-chat-again` folder and keep the same zsh terminal for steps 1 and 3–8.

## 1. Set the permanent links

**Stage** stores candidate builds. **Provision** distributes the build you select to installed apps. Reuse both links and leave `package.json#upgrade` pointing at the provision link.

Run these lines in your terminal to set the links as shell variables. The values are the same for every release.

```zsh
STAGE=pear://y55qf5xo818ygibi787mif35phg1ofn9rxexca1gnjnwjxc335zy
PROVISION=pear://fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko
```

## 2. Seed the provision link

Check for local seeders:

```zsh
pgrep -fl 'pear.*seed'
```

Look for `pear seed` followed by your provision link. If you don't see it and aren't seeding from another machine, run this in a **separate terminal** and leave it running:

```zsh
pear seed pear://fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko
```

For the update check in step 8, open the **previously installed** PearChat app now and leave it running. (This must be the installed `.app`, not the local dev version via `npm run start`, which forwards the `--no-updates` flag and disables updates.)

## 3. Bump the version

Commit your changes first. By default, `npm version` requires a clean working tree and creates a commit and Git tag.

```zsh
npm version patch
```

## 4. Build and package the app †

```zsh
npm run build
npm run make
```

## 5. Build the deployment directory †

Run this command. It reads the new version before moving to the parent directory. Stay in the parent directory through provisioning.

```zsh
TARGET="pear-chat-$(node -p 'require("./package.json").version')"
cd ..
pear build \
  --package=./pear-chat-again/package.json \
  --darwin-arm64-app ./pear-chat-again/out/PearChat-darwin-arm64/PearChat.app \
  --target "$TARGET"
```

## 6. Stage the build

```zsh
pear stage --dry-run "$STAGE" "./$TARGET"
```

Check that the only root entries are `/package.json` and `/by-arch/`. If the diff looks right, stage for real, without `--dry-run`:

```zsh
pear stage "$STAGE" "./$TARGET"
```

Copy the **full versioned link immediately below `^Latest:`** in the real output. (The link near the top of the output shows the version of the previous stage.)

## 7. Provision the update

Run this line, then paste the link from step 6 at the prompt and press Return:

```zsh
read -r 'SOURCE?Versioned stage link: '
```

Of the three arguments to `pear provision`, only `SOURCE` changes with each release. The third argument uses `0.0` and the provision key. Run this line: ‡

```zsh
pear provision --dry-run "$SOURCE" "$PROVISION" "pear://0.0.${PROVISION#pear://}"
```

Check the package version and diff. If both look right, publish:

```zsh
pear provision "$SOURCE" "$PROVISION" "pear://0.0.${PROVISION#pear://}"
```

Wait for `Provisioned:` before checking the app.

## 8. Verify the update

In the app you opened in step 2, click **Update ready — restart**. Confirm the new version and your changes appear after restart.

If the update doesn't appear, check that `package.json#upgrade` matches the provision link and restart the provision seeder from step 2.

## Footnotes

† For multi-arch builds, see https://docs.pears.com/p2p/getting-started/build-a-peer-to-peer-chat/ship/#run-the-maker-on-your-os and https://docs.pears.com/p2p/getting-started/build-a-peer-to-peer-chat/ship/#build-the-deployment-directory

‡ This command will turn out to be something like `pear provision --dry-run pear://0.3328.y55qf5xo818ygibi787mif35phg1ofn9rxexca1gnjnwjxc335zy pear://fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko pear://0.0.fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko`
