# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Archive a single card or all cards of a column, and search, restore or delete them in the archive (#28). Archived cards are left out of counts and progress and are included in exports.

### Fixed

- Two open tabs no longer overwrite each other's changes (#26). A change from another tab is shown at once and clears this tab's undo history. Data this version cannot read is left untouched.
