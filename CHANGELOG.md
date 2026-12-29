# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Fixed

- Two open tabs no longer overwrite each other's changes (#26). A change from another tab is shown at once and clears this tab's undo history. Data this version cannot read is left untouched.
