# Releasing EconoFlow

EconoFlow has two independently versioned release lines:

| Line | Version | Changelog | GitHub tag | Artifact |
|---|---|---|---|---|
| Platform (API + Angular image) | root `VERSION` | `CHANGELOG.md` | `platform-vX.Y.Z` | container image |
| Android app | `econoflow-mobile/app.json` → `expo.version` | `econoflow-mobile/CHANGELOG.md` | `app-vX.Y.Z` | APK |

A merge is not a release. A release starts only when one of those versions
increases.

## Normal merges

Every push to `master` builds the platform image and publishes it as:

- the immutable commit-SHA tag, and
- `:master`, the moving test-server pointer, when this is still the current
  `master` tip.

It does **not** publish `:latest` and does not create a GitHub tag or release. On
the app side, a source change without an app version increase builds no APK.

Test deployments should therefore follow `:master`. Production follows `:latest`
(or a pinned version/digest). A manual workflow run is a test build from the
chosen ref; it uses a `branch-*` tag and never moves `:master` or `:latest`.

Because the platform version does not change between releases, a test deployment
may need a hard refresh to pick up cached browser assets after an ordinary merge.
Production changes only in a release, where the version change drives the normal
reload check.

## Releasing the platform

1. Set the new stable `MAJOR.MINOR.PATCH` version in [`VERSION`](../../VERSION). It
   must be higher than the version on `master`.
2. Run:

   ```powershell
   node scripts/version.mjs --sync
   ```

   This regenerates `easyfinance.client/src/assets/version.json`. Do not edit that
   file by hand.
3. Move the relevant notes from `## [Unreleased]` into a new
   `## [X.Y.Z] - YYYY-MM-DD` section in [`CHANGELOG.md`](../../CHANGELOG.md), and
   leave an empty `## [Unreleased]` section above it. The new section needs at
   least one recognised category (`Added`, `Changed`, `Deprecated`, `Removed`,
   `Fixed`, `Security`) and one entry.
4. Open the pull request targeting `master`. The PR checks validate the generated
   version file and the changelog before merge.
5. Merge. The release pipeline publishes the image tags `<version>` and `:latest`,
   and creates or updates the GitHub tag and release `platform-vX.Y.Z` with the
   changelog section and the image digest.

`latest` moves only when the released version is still the platform version on
`master`. A re-run of an older release still repairs its own version tag/release,
but cannot roll production back.

## Releasing the app

1. Increase `expo.version` in
   [`econoflow-mobile/app.json`](../../econoflow-mobile/app.json).
2. Increase `expo.android.versionCode` to a higher positive integer. The checks
   reject a version increase whose `versionCode` does not increase, because an APK
   with the same or lower version code cannot update the previous install. The
   checks also reject lowering a `versionCode` without changing the app version,
   so the sequence cannot be reset by a later bump.
3. Add the matching `## [X.Y.Z] - YYYY-MM-DD` section to
   [`econoflow-mobile/CHANGELOG.md`](../../econoflow-mobile/CHANGELOG.md) and keep an
   `## [Unreleased]` section.
4. Merge. The pipeline builds `econoflow-mobile-X.Y.Z-<versionCode>.apk`, creates
   the GitHub tag/release `app-vX.Y.Z`, and attaches the APK to that release. It
   does not change the platform image's `:latest`.

A manual `workflow_dispatch` still builds a test APK from the chosen ref, but
creates no tag or release.

## Running versions in the UI

- **Website:** Settings → Account → About shows the platform version from the
  generated `version.json`.
- **App:** Profile shows the installed native app version and build number.

These are release versions, not commit SHAs. An unreleased test image carries the
last platform version; use its image tag or commit SHA to identify that build.

## Checks and guards

- A version may not decrease, and an app version change needs a higher Android
  `versionCode`.
- Release tags are never moved. A tag already at another commit fails the run
  before any build; a tag already at the current commit makes a re-run idempotent.
- A missing base commit fails rather than guessing whether the push is a release.
- The platform image is still built on every merge, but only a platform version
  increase can add the version and `latest` tags.
- A manual dispatch is always test-only. Re-run the original master push workflow
  to repair a failed release without changing the version again.

## First versions

Platform `1.1.72` and app `1.0.0` are the baselines recorded in the changelogs.
They are not tagged by this setup. The next deliberate platform increase creates
the first platform tag and moves `latest`; the next app increase creates the first
app tag and APK.
