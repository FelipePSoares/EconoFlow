# Changelog

All notable changes to EconoFlow are documented here. The platform line is the
ASP.NET Core API and Angular web app shipped as one container image. The Android
app has its own version and changelog in
[`econoflow-mobile/CHANGELOG.md`](./econoflow-mobile/CHANGELOG.md).

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Web:** Settings → Account now shows the running platform version, read from the
  same generated version file that the update check uses.
- **Platform:** releases now follow an explicit platform version, with a GitHub tag
  and release created when `VERSION` changes.

### Changed

- **Platform:** an ordinary merge to `master` still builds a test image (`:master`
  and the commit-SHA tag) but no longer moves production `:latest`; only a platform
  version release does that.
- **Android:** the release APK is built only when the app version changes.

## [1.1.72] - 2026-12-19

### Changed

- Baseline for versioned platform releases. Earlier history is not reconstructed.
