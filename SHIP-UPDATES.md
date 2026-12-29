# Ship a PearChat update

Use this checklist after the first release. Build on both Macs, then publish once from the **Apple Silicon Mac**. Start in `pear-chat-again/` and keep the same zsh terminal for steps 1 and 3–7 so the shell variables stay set.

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

Keep the previous version installed in `/Applications` on both Macs for the update test in step 8.

## 3. Bump the version

On the **Apple Silicon Mac only**, run `git status` and commit your changes first.

By default, `npm version` requires a clean working tree and creates a commit and Git tag. Push the tag so the Intel Mac can build the exact same release.

```zsh
npm version patch
TAG="v$(node -p 'require("./package.json").version')"
git push origin "$TAG"
```

## 4. Build and package the app on both Macs

### Apple Silicon Mac (`arm64`)

```zsh
npm run build
npm run make
```

### Older Intel Mac (`x64`)

In the repo on the Intel Mac, run `git status` before switching tags. Commit or stash any local changes first.

Enter the tag from step 3 when prompted (including the `v`). Don't run `npm version` again.

```zsh
read -r 'TAG?Release tag: '
git fetch origin tag "$TAG"
git switch --detach "$TAG"
```

Once Git confirms the checkout succeeded, build the Intel app:

```zsh
npm ci
npm run build
npm run make
```

### Copy the Intel build to the Apple Silicon Mac

In Finder, transfer the entire `out/PearChat-darwin-x64/` folder to `pear-chat-again/out/` on the Apple Silicon Mac. Replace the previous Intel build if present. Don't overwrite the installed app in `/Applications`.

On the Apple Silicon Mac, check that **both** bundles show the version from step 3 and the provision link from step 1:

```zsh
grep -E '"(version|upgrade)"' out/PearChat-darwin-{arm64,x64}/PearChat.app/Contents/Resources/app/package.json
```

## 5. Build the deployment directory

Back in the original terminal on the **Apple Silicon Mac**, combine both builds into one deployment directory. Stay in the parent directory through provisioning.

```zsh
TARGET="pear-chat-$(node -p 'require("./package.json").version')"
cd ..
pear build \
  --package=./pear-chat-again/package.json \
  --darwin-arm64-app ./pear-chat-again/out/PearChat-darwin-arm64/PearChat.app \
  --darwin-x64-app ./pear-chat-again/out/PearChat-darwin-x64/PearChat.app \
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

Of the three arguments to `pear provision`, only `SOURCE` changes with each release. The third argument uses `0.0` and the provision key. Run the dry run first (see the example below).

```zsh
pear provision --dry-run "$SOURCE" "$PROVISION" "pear://0.0.${PROVISION#pear://}"
```

Check the package version and diff. If both look right, publish:

```zsh
pear provision "$SOURCE" "$PROVISION" "pear://0.0.${PROVISION#pear://}"
```

Wait for `Provisioned:` before continuing.

## 8. Restart the seeder and verify the update on both Macs

1. Quit PearChat completely on **both Macs** with **⌘Q**.
2. In the seeder terminal from step 2, press **Ctrl+C**, then restart the seeder:

   ```zsh
   pear seed pear://fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko
   ```

3. Check that `App:` shows the **new version** and wait for `announced`. If it still shows the old version, check the target link and the real provision output in step 7.
4. Open `/Applications/PearChat.app` on the **Intel Mac first**. Watch the seeder for peer activity, then open the installed app on the Apple Silicon Mac. `npm start` disables updates.
5. On each Mac, click **Update ready — restart**. Verify the new version, your changes, and that your chat history and identity are intact.

If the button doesn't appear, check the installed app on the affected Mac. Its `upgrade` value should match `PROVISION` from step 1. **Get Info** shows the version but not the link.

```zsh
grep -E '"(version|upgrade)"' /Applications/PearChat.app/Contents/Resources/app/package.json
```

## Example: provision dry run (step 7)

For the original 1.0.4 release, the command expanded to `pear provision --dry-run pear://0.3328.y55qf5xo818ygibi787mif35phg1ofn9rxexca1gnjnwjxc335zy pear://fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko pear://0.0.fppye7g1yhp7o1uw8wizh633d6syxoizs4g68odtiyehbtbzpeko`. Always use the fresh `SOURCE` from step 6.
