# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

### Added
- **Current-year cards**: Yearly cards can now be made for the current year, so you can share one in December instead of waiting for January.

### Changed
- **Activity grid**: Shades now scale to your own activity, so busy months and years show a pattern instead of one solid colour. In the dark themes, busier days are now brighter instead of dimmer.
- **Yearly cards for busy people**: Need about 3 GitHub searches instead of 14, so they load faster and more people can make one at once. Best month is now picked by all activity, not just commits.
- **Headline**: Says "Your year in code" when you're making a yearly card.

### Fixed
- **GitHub token box**: A token entered on the page was ignored; it's now used for your card and not kept. Private repos are never named on a card.
- **Wrong totals**: Cards could show far too few commits or pull requests when GitHub refused some of the requests behind them. They now show the full count, or a clear message to try again.
- **Busy months and years**: The heatmap, repo count and top repo now cover the whole period instead of only the latest 500 commits a month. Periods with more than 1,000 commits need a GitHub token.
- **Yearly repo count**: A repo you worked on in several months is now counted once.

### Security
- **Dependencies**: Updated Next.js, the card renderer and other flagged packages, closing two critical remote-code-execution flaws in Next.js.
- **Dependencies**: Updated Next.js and image/compression libraries to patched versions, closing a critical remote-code-execution flaw in card image generation.
- **Dependencies**: Fixed 3 Dependabot alerts (1 high, 2 moderate) in transitive deps (`nanoid`, `fflate`, `@humanfs/node`) via `npm audit fix`.

## [1.5.1] - 2026-08-09

### Changed
- **Refactor**: Moved `LANGUAGE_COLORS` out of `github.ts` into `src/lib/language-colors.json` and import it, eliminating the hardcoded inline object.
- **Refactor**: Separated Satori card rendering into a standalone `renderCard` function in `src/lib/card-renderer.tsx`. The route handler now calls `fetchMonthlyStats` / `fetchYearlyStats` then delegates all template JSX and PNG rendering to `renderCard`, making the card design independently testable.

### Performance
- **Perf**: Added a 1-hour in-memory cache for `fetchMonthlyStats` results. A module-level `Map` keyed by `${username}-${year}-${month}` stores responses; repeated requests within the TTL window skip all GitHub API calls and return the cached `MonthlyStats` immediately.
- **Perf**: Added a 1-hour in-memory cache for `fetchYearlyStats` results (`yearlyStatsCache`, keyed by `${username}-${year}`). Previously, a second yearly card request would re-aggregate all 12 months from scratch even though each monthly fetch was individually cached.

### Fixed
- **Security**: Validate GitHub usernames and construct API URLs from the fixed GitHub origin, preventing user input from reaching arbitrary request targets.
- **GitHub API Rate Limits**: Added an exponential backoff retry wrapper (`ghFetchWithBackoff`) that retries up to 3 times on 429/403 responses, honouring the `retry-after` header when present and doubling the delay (starting at 1 s) otherwise.
- **Timezone-aware Commit Bucketing**: `fetchMonthlyStats` now accepts an optional `timezone` parameter (IANA string, defaults to `'UTC'`). Daily commit bucketing uses `Intl.DateTimeFormat` to resolve each UTC timestamp to the correct local date before incrementing the heatmap bucket.

## [1.5.0] - 2026-03-09

### Added
- **Hover Tooltips**: Added titles to the new circular theme swatches for screen readers and desktop hover states.

### Changed
- **Circular Theme Selector**: Redesigned the theme picker to use a compact, flexible row of circular color swatches (with active ring states) instead of a 2x2 grid of wide rectangular cards.
- **Zero-Scroll Form Optimization**: Further reduced vertical margins and padding across the configuration form to ensure the entire UI fits within a single viewport without scrolling on standard displays.
- **Preview Alignment**: Vertically aligned the generated card preview to perfectly match the top edge of the configuration form panel for a balanced layout.
- **Profile Pre-loading**: Removed the automatic demonstration load of `ryanphanna`. The application now starts with a clean empty state.

### Removed
- **"Checked" Badge**: Removed the unnecessary visual "Checked" badge from the username label once a profile is found.

## [1.4.1] - 2026-03-09

### Added
- **Typed Error Messages**: API now returns distinct, human-readable errors for three failure cases — user not found (404), rate limited (403), and no activity found for the requested period.

### Changed
- **Shared Types**: Extracted `MonthlyStats` and `YearlyStats` interfaces into `src/lib/types.ts`. `github.ts` re-exports them for backwards compatibility.
- **Language Sort Type Safety**: Replaced unsafe `(b as number)` cast in language sort with a proper `[string, number][]` type assertion.

## [1.4.0] - 2026-03-09

### Added
- **Yearly Recap**: New yearly card mode showing total annual commits, a full 52×7 contribution heatmap, best month highlight, and the standard secondary stats grid (PRs, repos, stars, followers). Only available for completed past years.
- **Mode Toggle**: Monthly/Yearly toggle in the customization panel. Yearly mode hides the month picker and restricts the year selector to completed years only.
- `fetchYearlyStats()` in `github.ts` — fetches all 12 months in parallel, aggregates totals, and builds a 365-element daily commits array for the full-year heatmap.
- `YearlyStats` interface in `github.ts`.

### Changed
- Generate button label updates to "Update My Year" in yearly mode.
- Download filename omits the month when in yearly mode.
- Share text reflects the year rather than month+year when in yearly mode.

## [1.3.1] - 2026-03-09

### Changed
- **Shared Theme Definitions**: Extracted all theme configuration (colours, gradients, heatmap palettes) into a single `src/lib/themes.ts` module. `page.tsx` and `route.tsx` now both import from this source of truth, eliminating the previously duplicated definitions.
- **Shared Month Names**: Moved the `MONTHS` constant into `src/lib/themes.ts` alongside the theme data, removing the second copy in `route.tsx`.

## [1.3.0] - 2026-03-09

### Added
- **Heat Map**: Added "Contribution Intensity" grid to the card, visualizing daily commit activity for the month.
- **Daily Commits Data**: Updated stats fetching to include buckets for daily commit counts.
- **Story Sharing**: "Post to Stories" button using the Web Share API for direct sharing to Instagram/Facebook Stories on mobile. Falls back to download on desktop.
- **Threads Sharing**: Dedicated share button with intent URL for Threads.
- **WhatsApp Sharing**: Dedicated share button with intent URL for WhatsApp Status.
- **Copy Link**: One-click "Copy Link" button with visual "Copied!" feedback for easy link-sticker usage.
- **Two-Stage UI**: Form interactions are now divided into two distinct steps for progressive disclosure: first finding the profile, then revealing customization options.
- **Demo Mode**: The application now instantly loads with a pre-generated demo card (using the developer's profile) to showcase functionality on initial mount without empty placeholders.

### Changed
- **Theme Picker Redesign**: Replaced the standard dropdown with a premium 2x2 grid of visual "template cards" showing theme gradients and colors.
- **Compact Layout**: Significantly reduced vertical spacing ("zero-scroll" design) across headers, forms, and the action grid for a more premium, dashboard-like feel.
- **Card Preview Sizing**: Aggressively scaled the card preview to `72vh` to ensure it fits perfectly within standard viewports without bottom cutoffs.
- **Card Typography Scaling**: Re-balanced the internal card typography (larger avatar, larger names, re-proportioned primary stats, smaller heatmap) to eliminate excess white space.
- **Action Grid Positioning**: Moved the Share/Download action grid from the right column to below the form in the left column for better workflow.
- **Page Layout**: Migrated from a narrow single-column centered layout to a responsive 12-column CSS grid.
- **Control Sizing**: Tuned buttons, gradients, and font sizing to a sleeker, minimalistic standard across the page.
- **Card Layout**: Completely refactored the image layout, squeezing bottom statistics tightly to fit the new calendar-scale heatmap at full width.
- **Heatmap Layout**: Updated the calendar-scale heatmap to an exact 7x5 week/day matrix layout to match the GitHub contributions graph perfectly.
- **Animation**: Removed the slide-up component animation from the card preview for a snappier feel.
- **Action Visibility**: Share/Download action buttons are now strictly hidden until a user successfully generates their own customized card.

### Fixed
- **API Cache Invalidated**: Solved an image caching ghost bug where Next.js aggressive Server Components optimization was locking old API generation renders.
- **API Pagination Limits**: Fix limit missing heatmap data by aggressively paginating to fetch up to 500 github commits (5 API requests/pages deep max).
- **SSR Error**: Added `typeof window !== 'undefined'` guard around `window.location.href` to prevent server-side rendering crashes.
- **Heatmap Empty Colors**: Fixed empty heatmap squares blending into the card background by giving them the correct #2d333b gray base, making the grid shape properly distinct.

## [1.2.0] - 2026-03-03

### Added
- **User Profile**: Card now displays the user's avatar and full name for a personal touch.
- **Rich Stats**: Added total star count (across top 100 repos) and follower count to the card.
- **Theming**: Integrated theme support with three selectable styles: Midnight, Gold, and Cyberpunk.
- **Social Sharing**: One-click sharing buttons for X (Twitter) and LinkedIn.

### Changed
- **Card Layout**: Reorganized stat cards to accommodate new data points gracefully.
- **Download Filename**: Filenames for downloaded cards are now theme-aware.

## [1.1.0] - 2026-03-02

### Changed
- **Card background**: Replaced flat `#0d1117` with a subtle dark-to-green-tinted gradient.
- **Card accent bar**: Added a 6px green stripe pinned to the top edge of the card.
- **Commits section**: Added a left green border accent; "commits this month" label now renders in soft green instead of gray.
- **Secondary stats**: PR and repos stats are now displayed in rounded bordered cards instead of a bare divider layout.
- **Top Language**: Language name now renders in its own language colour; section styled as a bordered card.
- **Top Repo**: Section styled as a bordered card to match the language section.
- **Web UI background**: Added a radial green glow gradient at the top of the page.
- **Form card**: Added depth shadow for better visual hierarchy.
- **Generate button**: Replaced flat colour with a diagonal green gradient.
- **Card preview**: Added a green ambient glow shadow around the generated card preview.

## [1.0.0] - 2026-03-01

### Added
- **Card Generation**: Initial release with a 1080×1920 PNG card rendered via Satori and Resvg.
- **Monthly Stats**: Commits, pull requests, and repos contributed fetched live from the GitHub REST API.
- **Top Language**: Automatically detected from the most-active repository for the selected month.
- **Top Repo**: Surfaced based on commit frequency across the month.
- **Month & Year Picker**: Support for any month across the current and previous two years.
- **Instant Download**: One-click PNG export with a filename scoped to the username, month, and year.
- **GitHub Token Support**: Optional `GITHUB_TOKEN` env variable to raise API rate limits from 60 to 5,000 requests/hour.
