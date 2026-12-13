# Known Issues, Backlog & Testing Guide

> **Last updated:** 2026-12-14 — backlog refreshed (staging/local domain exemption UI is shipped in Licenser Pro) and [section 12](#12-release-channels-public-api-rate-limiting--wp-cli-2026-12) added for the post-`v1.0.9` Free work: release channels, public API rate limiting, WP-CLI commands, and the split validate/deploy CI. Sections 1–11 are historical records for their dates and do not establish live verification of later features.

---

## 1. Resolved in Phase 1–2 Stabilization & WP.org Prep (2026-11-26)

- **Tooling & Coding Standards:** Installed PHPCS `3.13.6` + WPCS `3.4.1` globally in `$HOME/.config/composer`, added [`phpcs.xml`](../phpcs.xml) (renamed from `.phpcs.xml.dist` so WordPress Plugin Check reports 0 hidden/application errors on local checkouts), and brought `licenser/` from **6,716 errors / 853 warnings** down to **0 errors / 0 warnings** across all 36 first-party PHP files.
- **WordPress.org Plugin Check (PCP) & Auto-Deploy Readiness:**
  - Resolved all Plugin Check warnings across templates (prefixed all template variables with `$licenser_` for `PrefixAllGlobals`) and DB models/list tables (`$wpdb->licenser_*`, `sanitize_sql_orderby()`, pure prepared `FIND_IN_SET` / static `WHERE` clauses with MySQL 8 strict-mode `DATETIME` defaults).
  - Kept `composer.json` included in release packages alongside `vendor/autoload.php` per `File_Type_Check::look_for_composer_files`.
  - Added WordPress.org branding & listing assets under `.wordpress/` (`icon.svg`, `icon-256x256.png`, `icon-128x128.png`, `banner-1544x500.png`, `banner-772x250.png`, and 6 PII-free `screenshot-1.png`–`screenshot-6.png`) and synced `== Screenshots ==` in [`readme.txt`](../readme.txt).
  - Added GridMaster-style deterministic WP.org GitHub Actions auto-deploy workflow ([`.github/workflows/wporg.yml`](../.github/workflows/wporg.yml), [`scripts/release.py`](../scripts/release.py), [`scripts/lint_package.py`](../scripts/lint_package.py), [`scripts/smoke_test.py`](../scripts/smoke_test.py), [`tests/smoke.php`](../tests/smoke.php), [`tests/test_release.py`](../tests/test_release.py)).
- **WordPress.org Plugin Repository Readiness:**
  - Added `if ( ! defined( 'ABSPATH' ) ) { exit; }` direct-access guards to every first-party PHP file.
  - Eliminated all inline `<script>` and `<style>` tags across PHP templates by consolidating admin JS into [`assets/js/admin.js`](../assets/js/admin.js), moving SDK Generator CSS into [`assets/css/admin.css`](../assets/css/admin.css), and replacing `<script type="text/html">` with HTML5 `<template>` tags.
  - Migrated settings option `lmfwppt_settings` -> `licenser_settings` and transient cache prefix `lwp_cache_` -> `licenser_cache_` with automatic upgrade migration in [`Installer.php`](../includes/Installer.php) (`DB_VERSION = 29`).
  - Cleaned [`readme.txt`](../readme.txt) (contributors `mdshuvo, addonmaster`, 5 tags, `Stable tag: 1.0.8`, `Tested up to: 7.1`, `Requires PHP: 7.4`, short description <= 150 chars, removed duplicate sections), added [`.distignore`](../.distignore), removed `.DS_Store`, and removed `console.log()` from JS.
- **Structure, Naming & DB Upgrades:**
  - Normalized REST namespaces in `includes/Api/*.php` to `namespace Licenser\Api;` (case-safe on Linux).
  - Replaced legacy `lmfwppt` text domains with `licenser`; aligned `Licenser::VERSION` / `LICENSER_VERSION` to `1.0.8`.
  - Upgraded `Installer::DB_VERSION` to `29` (`banners` -> `text`, indexed `varchar(191)` for `utf8mb4` safety, `Licenser::maybe_upgrade()` on `plugins_loaded`).
  - Declared WooCommerce HPOS (`custom_order_tables`) compatibility in [`licenser.php`](../licenser.php).
  - Scoped admin assets strictly to Licenser screens (CodeMirror only on SDK Generator) and WooCommerce `product` edit screens.
- **Core Licensing, Security, WooCommerce & Admin UI:**
  - Implemented `License::deactivate()` to release domain slots; enabled `domain_limit` enforcement with `www.`/trailing-slash idempotency; hardened public `action=check` and `Product::download()` (product ownership, expiry, status, remote URL validation, `ABSPATH` local file readability checks).
  - Secured `wp_ajax_licenser_media_frame_state` (`manage_options` + nonce), allowlisted SQL identifiers, prepared `IN (...)` and `licenser_delete_cache()` `LIKE` queries, sanitized settings, and escaped list-table/template outputs.
  - Migrated `WooLite` order metadata to HPOS-safe CRUD (`$order->get_meta()`, `$order->update_meta_data()`, `$order->save()`), fixed blank license keys in order emails (+ DB fallback & plain-text support), fixed multi-item `generate_license()` loop (`continue`), fixed `display_item_data_cart()` return value, and buffered `Shortcode::output()`.
  - Wired live counts on Dashboard, real pagination & `column_end_date`/`column_domain_limit` on list tables, fixed `licenses/new.php` edit/status/meta-delete controls, fixed SDK Generator (`submenu` + single-slash API URL), fixed `GET /products`, `GET /licenses`, `GET /settings`, and cleaned Addons page.
- **Local Portal DB Migration (`http://portal-addonmaster.local`):**
  - Migrated all 4 products (IDs `1`–`4`, exact production UUIDs recovered from release ZIPs and cached transients) and all 15 license packages (IDs `1`–`15`, matching WooCommerce variations and existing 87 licenses) into `wp_licenser_products` and `wp_licenser_license_packages`.
  - Migrated `lmfwppt_settings` -> `licenser_settings`, cleared legacy `lwp_cache_*` transients, dropped legacy `wp_lmfwppt_*` tables, and deleted legacy `lmfwppt*` options.

---

## 2. Remaining Backlog

1. **Client SDK Insights:** The optional Pro Insights module implements SDK receiver routes. Pro's own SDK client leaves collection disabled. The hardened SDK requires explicit consent, removes identity/IP/plugin-name collection and external IP lookup, and sends no opt-out telemetry. Older distributed SDK copies remain unchanged.
2. **Automated PHPUnit / WordPress integration suite:** No PHPUnit suite is checked in yet. Coverage today is isolated Python-driven PHP harnesses (`tests/test_import.py`, `test_patterns.py`, `test_release.py`, `test_release_channels.py`, `test_rate_limiter.py`, `test_cli.py`, `test_sdk_generator.py`) plus the WordPress activation smoke test (`tests/smoke.php`, run against a real WordPress install by `scripts/smoke_test.py` in CI). Add PHPUnit WP integration tests against a real MySQL service and a PHP 7.4–8.4 matrix before major v2 expansion; version-specific runtime bugs (such as the PHP ≤ 8.2 stat-cache issue later fixed in Pro) are only caught by the PHP version CI happens to run.
3. **Live WordPress & visual QA (outstanding):** The 2026-11-28 session could not access the LocalWP MySQL socket (`Operation not permitted`) or connect to the browser automation host. The Migration screen and importer still need the local-only manual scenarios in section 4. Release channels, rate-limit lockouts, and WP-CLI commands (section 12) are likewise verified by isolated harnesses only and still need a pass on `http://portal-addonmaster.local/`. These environmental limits do not constitute a completed WordPress, Plugin Check, or visual verification.
4. **Unreleased Free changes:** Everything in section 12 is on `main` after the `v1.0.9` tag but not yet released to WordPress.org. Bump the version (`licenser.php`, `Licenser::VERSION`, `readme.txt` `Stable tag` + changelog) and push a new `v*` tag to trigger the deploy job.

*(Resolved since 2026-11-28: **Local/Staging Domain Exemption UI** now ships in Licenser Pro's **Staging & Local Domain Exemptions** module (`licenser-pro/includes/Modules/StagingDomains.php`), which hooks Free's `licenser_should_enforce_domain_limit` filter and provides built-in local/staging patterns, custom wildcard rules, and a live pattern tester. Free intentionally keeps only the filter.)*

*(Resolved in the Cupertino × WP-Native UI/UX & Feature Completion pass: WooCommerce `quantity > 1` configurable policy, customer self-service domain deactivation with order-ownership verification, safe product archive/cascade delete modal, full release history CRUD, bulk license generation + CSV export, API Diagnostics Tester, WooCommerce Order Admin Meta Box, and refund auto-suspend/restore.)*

---

## 3. Automated Checks

Run from `/Users/akshuvo/Local Sites/addonmaster-portal/app/public/wp-content/plugins/licenser`:

```sh
# 1. PHP syntax lint (all first-party files)
find . -maxdepth 4 -name '*.php' -not -path './vendor/*' -print0 | xargs -0 -n1 php -l

# 2. Admin JS syntax check
node --check assets/js/admin.js

# 3. WordPress Coding Standards (WPCS 3.4.1 / PHPCS 3.13.6)
"$HOME/.config/composer/vendor/bin/phpcs" --parallel=1 --report=summary

# 4. All unit tests (release boundary tests and isolated PHP import harness)
python3 -B -m unittest discover -s tests -p 'test_*.py' -v

# 5. WordPress Plugin Check (PCP) via LocalWP MySQL socket
php -d mysqli.default_socket="/Users/akshuvo/Library/Application Support/Local/run/vq5NUpMTM/mysql/mysqld.sock" \
  "$(which wp)" --path="/Users/akshuvo/Local Sites/addonmaster-portal/app/public" \
  --url="http://portal-addonmaster.local" plugin check licenser --include-experimental
```

---

## 4. CSV Migration Verification Scope (2026-11-28)

Implemented in Free: [`Api/Import.php`](../includes/Api/Import.php), the `licenser-migration` admin screen, [`Admin/MigrationData.php`](../includes/Admin/MigrationData.php), shared admin JS/CSS, and [migration samples and conversion instructions](migrations/README.md). No database schema or public SDK wire contract change is required. Screen capability context is `migration`; REST base/action are `import` / `create`. Both default to `manage_options`.

`python3 -B -m unittest discover -s tests -p 'test_import.py' -v` passed **31 tests** in the isolated PHP harness during this session. These run the actual `Licenser\Api\Import` class with WordPress/model doubles, track mutation calls, and cover:

- Plugin/theme metadata, optional initial release creation/update, derived slugs, defaults, aliases, duplicate skip/update, URL/type/status validation, and zero-write dry runs.
- Product ID/slug/default resolution; package identifier/label duplicates; lifetime/unlimited parsing; preservation of package identifiers through label updates; rejected invalid supplied relationships.
- Generic, EDD SL, Appsero, Freemius, and automatic license mappings; explicit column-map overrides/Ignore; package-label lookup; customer metadata; `source_id`; expiry; domains; report-only formula neutralization; cross-product duplicate guards; intra-CSV simulation.
- 2 MB / 1,000-row bounds, BOM/quoted/multiline CSV, normalized duplicate or blank headers, row-width errors, invalid request/mapping values, only-explicit-false writes, denied non-admin permissions, and simulated persistence/partial-write failures.

The final mandatory checks passed: PHP syntax (including direct lint of the three changed templates), `node --check assets/js/admin.js`, PHPCS **0 errors / 0 warnings** across 40 PHP files, and full Python discovery **46/46 tests** (31 importer + 15 release tests). Release tests verified a reproducible 60-file runtime package; docs remain excluded.

CSV examples were separately parsed with Python's `csv` module: Products **2 rows / 19 columns**, Packages **5 rows / 5 columns**, Licenses **5 rows / 12 columns**, with unique headers and consistent row widths. The suite also verifies the complete Products → Packages → Licenses sample migration, repeat-skip behavior, full explicit UI mappings with blank optional cells, and exact runtime sample/prompt synchronization with the GitHub documentation.

The requested `-maxdepth 4` PHP command does not reach every nested admin template. Also lint the Migration template directly after editing it:

```sh
php -l includes/Admin/templates/migration/migration.php
```

The following scenarios remain **unverified in live WordPress/browser** in this session. Run them only against `http://portal-addonmaster.local/` with disposable demonstration records, then clean up those records:

| Scenario | Required observation |
|---|---|
| Three-step migration | Load and dry-run each sample; confirm no database/transient changes. Actually import Products, then Packages, then Licenses; confirm release/package/customer/domain relationships and deduplicated sites. Repeat in Skip and Update modes. |
| Mapping and errors | Upload/paste CSV, switch entities/presets, change/ignore mappings, inspect first-row samples, and submit malformed rows. Confirm counts/errors and copied report text without formula execution. |
| Navigation and visual behavior | Open product/license Import CSV links, direct `entity`/`tab` links, keyboard tab navigation, mobile layout, empty/error states, confirmation modal, and screen-reader labels. Confirm no browser alerts, console errors, or PHP warnings; check templates for inline script/style. |
| Samples and clipboard | Download all CSVs, load them into the editor, copy the AI prompt, and open GitHub links. Confirm downloads work when documentation is absent from the built ZIP. |
| Access and REST authentication | Verify administrator access with REST nonce; unauthenticated, missing/invalid nonce, and Pro Support Agent requests must be denied. Confirm both menu capability and direct REST boundary. |

Whole-file imports are not transactional. If a release, customer metadata, or domain write fails after the parent record saved, the row report instructs retry with Update. Counts/preview describe completed rows, so review row errors even after an HTTP success. A dry-run of dependencies does not make those products/packages available to a later request.

---

## 5. Server Health & Security Diagnostics (2026-11-28)

Implemented in Free: public `GET /licenser/v1/public/ping`, `Admin\Diagnostics`, three native Site Health tests, and **SDK Studio → System Health** with fresh re-check by page reload. The release manifest includes the new diagnostics class. Existing SDK routes and the database schema remain unchanged. See [architecture](architecture.md#6-uploads-options--caching) for the actual six-table inventory and the limits of the read-only archive probe.

Verification commands and results in this session:

- `php -l includes/Api/Public_Apis.php`, `php -l includes/Admin.php`, `php -l includes/Admin/Diagnostics.php`, `php -l includes/Admin/templates/tools/tools.php`, and `php -l tests/smoke.php`: passed.
- `node --check assets/js/admin.js`: passed.
- `"$HOME/.config/composer/vendor/bin/phpcs" --parallel=1 --report=summary`: passed, **0 errors / 0 warnings**, all 41 PHP files.
- `python3 -B tests/test_import.py`: **31 tests passed**.
- `python3 -B tests/test_release.py`: **15 tests passed**, reproducible **61-file** runtime ZIP. The duplicate-ZIP fixture emits its expected Python `UserWarning`.
- `php /private/tmp/licenser-health-check.php`: **145 assertions passed** using temporary WordPress/HTTP/database doubles and disposable filesystem fixtures. Exercised public ping registration/payload; REST success, invalid JSON/status, auth/firewall failures, redirects and transport errors; archive 200/206, 403/404, redirects, missing files and empty storage; exact prepared table lookups and a missing table; native Site Health status mapping/escaping; report shape; Nginx configuration; template rendering for all tabs; and denial of diagnostic details/probes to users without `manage_options`. The harness is a session-only artifact, outside the release/repository, and is not live WordPress verification.
- `php tests/smoke.php`: exits successfully at its `ABSPATH` guard outside WordPress; this alone does **not** execute smoke assertions. The smoke test now additionally dispatches the ping route and verifies its response contract.
- The real smoke command (`php -d mysqli.default_socket="/Users/akshuvo/Library/Application Support/Local/run/vq5NUpMTM/mysql/mysqld.sock" /opt/homebrew/bin/wp --path="/Users/akshuvo/Local Sites/addonmaster-portal/app/public" --url="http://portal-addonmaster.local" eval-file tests/smoke.php`) failed with **Error establishing a database connection**. `curl -I --max-time 10 http://portal-addonmaster.local/` could not connect. Live smoke, loopback/DB behavior, WordPress Plugin Check, and browser/visual verification remain **unverified**.

When the local portal is available, verify the anonymous ping, all three Licenser Site Health results, the System Health tab on desktop/mobile, keyboard tabs and re-run navigation, and authenticated/unauthorized screen access. Confirm real server denial of an existing ZIP before trusting storage protection; do not test against production.

## 6. Custom License Key Patterns & Masks (2026-11-28)

Implemented in Free with no schema change: sanitized global mask settings, all six token forms, prefix support, product post-meta override precedence, product-aware manual/bulk/model/WooLite issuance, and the conditional Settings → General field with live preview. The four generation cards use a two-column grid that collapses on mobile. Existing generation methods and public SDK contracts remain unchanged. See [the mask contract](integrations.md#custom-license-key-patterns-free) for tokens and the post-meta lookup's ID semantics.

Verification commands and results:

```sh
php -l includes/models/Settings.php
php -l includes/models/License.php
php -l includes/Api/Licenses.php
php -l includes/Admin/templates/settings/settings.php
php -l addons/WooLite/Order_Handler.php
node --check assets/js/admin.js
"$HOME/.config/composer/vendor/bin/phpcs" --parallel=1 --report=summary
python3 tests/test_import.py
python3 tests/test_release.py
python3 -B tests/test_patterns.py
git diff --check
```

All syntax checks passed; strict PHPCS passed across **41 PHP files, 0 errors / 0 warnings**. Import tests passed **31/31**, release tests **15/15** (reproducible **61-file** package; the duplicate-ZIP fixture emits its expected `UserWarning`), and the new pattern suite **10/10**. The pattern suite runs the actual PHP settings/model/admin API classes with isolated WordPress/database doubles, covering token alphabet bounds, separators including UTF-8, fresh random keys, sanitization/defaults, override precedence, existing method compatibility, prefix handling, product-ID forwarding, automatic/bulk creation, and admin permissions. Its Node harness exercises the actual preview function's tokens, empty fallback, method switching, field visibility, and character-limit state. These are isolated checks, not live WordPress/browser verification.

The local-only integration commands below were attempted and both failed with **Error establishing a database connection**:

```sh
php -d mysqli.default_socket="/Users/akshuvo/Library/Application Support/Local/run/vq5NUpMTM/mysql/mysqld.sock" /opt/homebrew/bin/wp --path="/Users/akshuvo/Local Sites/addonmaster-portal/app/public" --url="http://portal-addonmaster.local" eval-file tests/smoke.php
php -d mysqli.default_socket="/Users/akshuvo/Library/Application Support/Local/run/vq5NUpMTM/mysql/mysqld.sock" /opt/homebrew/bin/wp --path="/Users/akshuvo/Local Sites/addonmaster-portal/app/public" --url="http://portal-addonmaster.local" plugin check licenser --include-experimental
```

`curl -I --max-time 10 http://portal-addonmaster.local/` also could not connect. Live smoke, Plugin Check, real REST/database behavior, and visual verification remain **unverified**. When LocalWP is available, verify Settings mask show/hide, save/reload, prefix + preview, all four methods, desktop/mobile layout, keyboard controls, manual/bulk generation with product overrides, and store issuance using disposable records. No production requests were made.

## 7. Historical Verification Record (2026-11-26)

### Static, Plugin Check & WP.org Release Packaging Checks (Post UI/UX Redesign & Feature Pass)
- `php -l` across all first-party PHP files (including `tests/smoke.php`): **PASS** (0 errors).
- `node --check` across all first-party JS files (`assets/js/admin.js`, `addons/WooLite/assets/js/admin.js`, `addons/WooLite/assets/js/scripts.js`): **PASS** (0 errors).
- `phpcs` with [`phpcs.xml`](../phpcs.xml): **PASS** (`0` errors, `0` warnings).
- **WordPress Plugin Check (`--include-experimental` on exact `.github/release-files.txt` 58-file production package):** **PASS** (`0` errors, `0` warnings — `Success: Checks complete. No errors found.`).
- `tests/test_release.py` (15 disposable Git/SVN boundary tests including `.wordpress/` listing asset staging, MIME types, initial launch null-baseline support, immutable tags, and reproducible 58-file ZIP hashes): **15/15 PASS**.
- WP.org & UX static checks: **0** PHP files missing `ABSPATH` guard, **0** inline `<script>`/`<style>` tags in PHP templates, **0** browser `alert()`/`confirm()`/`console.log()` calls in first-party JS, **0** `.DS_Store` files, **0** diffs in `vendor/`.

### Browser QA on `http://portal-addonmaster.local/` (Cupertino × WP-Native Redesign)
Verified across desktop (`1440x900`), tablet (`1024x900` / `1024x768`), and narrow (`768x900`) viewports (**0 PHP notices/warnings/fatals**, **0 Licenser JS console errors**):
- **Dashboard (`page=licenser`):** 5 KPI cards in a balanced single row (Plugins: `4`, Themes: `0`, Active Licenses: `2`, Expired & Inactive: `85`, Active Domains: `86`), 2-column Bento grid (Recent Licenses with single-line key pills + Copy, Recent Domain Activations, Quick Actions, Setup & Server Status with Public REST API Copy & Clear Cache).
- **Plugins & Themes (`page=licenser-plugins`, `page=licenser-themes`):** Enriched catalog with 40×40 icon thumbnails/monograms, latest release version badges, package/license counts, UUID Copy + toast feedback, status filter pills, search, bulk actions, and centered Cupertino empty state on Themes (`Add Your First Theme`). Proportional column widths verified at `1440px` and `1024px`.
- **Product Editor (`page=licenser-plugins&action=edit&id=4`):** Frosted sticky topbar, scroll-spy sidebar + Product Snapshot card (collapses to horizontal pill tabs at `1024px`), UUID Copy, full Release History (`v1.2.2 Stable`, `v1.2.0 Previous` with Edit/Delete icons), all 3 License Packages with live `365 Days • X Sites` summary pills and confirmation-guarded deletion, live Icon/Banner previews, and Public API endpoints.
- **Licenses List & Editor (`page=licenser-licenses`):** Status filter pills (`All 87`, `Active 2`, `Expiring Soon 0`, `Expired 85`, `Inactive 0`), Product filter, Search, `Export CSV`, `Bulk Generate` modal (solid elevated card, Lifetime switch disabling Expiry Override), single-line ellipsis key pills + Copy, human-readable Product & Package names, domain usage meters, clickable `WC #...` order links. License Editor 2-column layout with License Snapshot panel, inline Add Domain, confirmation-guarded Activate/Deactivate domain modal, installed version badges, and inline Add Meta.
- **SDK Studio & API Diagnostics (`page=licenser-sdk-generator`):** Side-by-side 2-column studio with dark-chrome CodeMirror PHP output, Copy PHP Code button, contextual mode help, and Step 1 setup guide (`<code>licenser</code>`). API Diagnostics tab tested live against `GridMaster Pro` Product Update Info returning `HTTP 200` + formatted JSON.
- **Settings & Addons (`page=licenser-settings`, `page=licenser-addons`):** 3 structured Cupertino cards with 24px gaps, Key Generation radio cards + live Sample Key Preview, WooCommerce Multi-Quantity radio cards + tactile iOS switches, clean single-line Public Routes, and Clear Product Cache; modular 2-section Addons & Integrations screen (**Store Integrations** with live confirmation-guarded enable/disable toggle for WooCommerce Lite + Easy Digital Downloads Coming Soon slot, and **SDK & Extensions**).
- **Modular Store Integrations Toggle (`POST /settings/integrations`):** Verified live in a fresh PHP/WordPress bootstrap that disabling `woocommerce` (while WooCommerce plugin remains installed & active) results in **0** `addons/WooLite*` files in `get_included_files()`, `LICENSER_WCLITE_PLUGIN_URL` undefined, `[licenser_wc_manager]` unregistered, and `0` `WooLite` hooks attached — while saving general settings preserves the disabled state and Dashboard/Settings display accurate `Disabled` / `Disabled in Addons` states. Unauthenticated calls return HTTP `401` and unavailable integrations (`edd`) return HTTP `400`.
- **WooCommerce Admin & Customer Portal:** Variation `#189` on Product `#188` renders clean `Licenser Settings` card with `1 Year, 1 Site` pre-selected and zero CSS bleed; Order `#388` displays the **Licenser Licenses** side meta box with status badge, Copy Key, sites counter, and `Manage →` link; Customer My Account (`/?wc_tab=license_manager`) highlights `License Manager`, hides the redundant dashboard greeting, and renders License `#74` (`Load More Anything Pro`, `v1.2.4`, `Lifetime`, `Download v1.2.4`, expandable `Manage Sites`) cleanly even with `package_id = 0`.
- **Fresh PII-Free WP.org Screenshots:** Re-captured `.wordpress/screenshot-1.png`–`screenshot-6.png` matching the redesigned high-contrast WCAG 2.1 AA UI (with Dashboard sample key pills masked to demo tokens) and updated `readme.txt`.
- **Accessibility & Contrast Audit (WCAG 2.1 AA):** Upgraded canvas/card hierarchy (`#eceef2` vs `#ffffff` + `#cfd5df` border), muted text (`#4b5563`, `7.56:1` on white), placeholders (`#59616e`, `6.25:1`), interactive input/button borders (`#858b94`, `3.43:1`), iOS switch tracks (`#787e88` OFF `4.09:1` / `#19873d` ON `4.59:1`), readable `12.5px`–`14px` typography (`0` rules `< 12px`, `0` `outline: none` traps), `:focus-visible` outlines, `prefers-reduced-motion` + `forced-colors` support, modal `Tab`/`Shift+Tab` focus trapping + focus restoration, WAI-ARIA `ArrowLeft`/`ArrowRight` tablist navigation, proper `<nav aria-label>` filter landmarks, accessible checkbox labels, and desktop/mobile `.check-column` alignment (`480px` & `1440px`).

### WordPress Integration & Security Suite (LocalWP PHP + MySQL Socket)
Verified live against `wp_licenser_*` tables (`DB_VERSION = 29`, `licenser_settings`, 4 plugins, 15 packages, 87 licenses, 86 domains) using disposable test records (cleaned up with exact live row counts preserved):
- Public updater `POST /public/products/da399f0f-c005-4b5f-80b8-df3222e79169` returns live GridMaster Pro `1.2.2` metadata (100% `LicenserWP/client` v2.0.1 wire-compatible).
- Unauthenticated requests to all new admin endpoints (`POST /products/releases`, `POST /licenses/bulk`, `POST /settings/clear-cache`, `POST /licenses/{id}/domains`, `POST /licenses/{id}/meta`) blocked with HTTP `401`.
- Full authenticated CRUD verified for independent release create/delete, bulk license creation, manual domain add & status toggle, custom meta creation, cache clear, dashboard stats aggregation, and `WooLite\Shortcode::output()` hydration.
- Final live DB counts verified intact: **4 products, 15 packages, 87 licenses, 86 domains**.

## 8. SDK Client Hardening (2026-11-30)

Implemented against the local source in Free, Pro and Pro's nested SDK repository.
The existing Pro testing UUID is intentionally unchanged. This work addresses the
SDK review findings other than replacing that UUID: authorization/key disclosure,
complete release packaging and nested-repository checkout, early lifecycle hooks,
idempotent product-local updaters, retry-safe state transitions, credential-cache
invalidation, external accessible UI assets, translation extraction, isolated
version namespaces, and optional Insights privacy. Free's schema, public licensing
routes and SDK wire version are unchanged. See [the contract](integrations.md#hardened-bundled-client-2026-11-30)
and Pro's README for behavior and configuration.

Verified commands/results in this task:

- `python3 -B -m unittest discover -s tests -p 'test_*.py' -v`: **57 tests passed in Free**, **38 tests passed in Pro**. Free's expected duplicate-ZIP fixture warning remains harmless. Pro's suites include HTTP/schema failures, lifetime/unlimited values, failed writes/deactivation, current-state validity, per-product cache cleanup (database and object-cache paths), updater deduplication, UUID binding, lazy legacy aliases, old-class isolation, consent/feedback boundaries, preserved hook arguments, minimized filter payloads, SDK translation extraction, missing-SDK build rejection, and extracted-ZIP bootstrap without Free.
- `python3 -B tests/phase-2a.py`, `python3 -B tests/phase-2b.py`, `python3 -B tests/phase-3.py` in Pro: **all modes passed**. The earlier Phase 3 `WP_CONTENT_DIR` harness failure is resolved by the new integration; the suite no longer accidentally initializes an unrelated SDK from `init`.
- `"$HOME/.config/composer/vendor/bin/phpcs" --parallel=1 --report=summary`: **0 errors / 0 warnings**, **41 PHP files in Free**, **43 in Pro**, including every SDK runtime PHP file. A generated plugin snippet also passed the same rules with only the embedding-product global-prefix rule excluded.
- `php -l` on all **13 created/modified Pro/SDK PHP files** and Free's `includes/Admin/templates/tools/tools.php`: passed. `node --check` on Free's admin JS, Pro's admin/portal JS and the SDK's external admin JS: passed. SDK Studio additionally generated and PHP-linted **12 plugin/theme/menu/Insights combinations**, including quoted/backslash-containing names and a numeric-leading function prefix.
- `python3 -B scripts/make_pot.py --check` is exercised by packaging tests: **663 entries**, including SDK wrapper strings. The reproducibility suite verified matching ZIP bytes/manifests, the complete **52-file** runtime package, source metadata exclusions, and a clean extracted archive's licensing/updater bootstrap with Free absent and Insights unloaded.
- Local Plugin Check through WP-CLI: `plugin check licenser` and `plugin check licenser-pro`, each with `--checks=plugin_review_phpcs,late_escaping --include-experimental --format=json`: **0 PHP/security errors or warnings**. The command was registered after WordPress loaded with other plugins/themes skipped, so these were static checks and did not install a runtime drop-in. HTTP was explicitly disabled during checking. This is not a claim that every Plugin Check runtime or WordPress.org listing check ran.
- Local WP-CLI with `--skip-plugins --skip-themes`: **34 real WordPress capability/nonce/JSON scenarios passed**, using synthetic in-memory identities and stubbed license operations. Both SDK AJAX entry points reject restricted users and malformed/missing/invalid nonces before saved-license reads; GET mutations return 405. A separate real-WordPress Pro bootstrap with Free skipped registered license UI/update hooks, left Insights unloaded, and performed **0 option writes / 0 HTTP calls**.
- `LICENSER_SDK_QA_KEEP=1 python3 -B tests/browser_sdk.py`: **passed** with real local WordPress rendering and a disposable loopback HTTP fixture. Headless Chrome verified desktop **1440 × 900**, mobile **390 × 844**, no horizontal overflow, no saved key in HTML, activation/deactivation state updates, native dialog focus/Tab/Escape/restoration, safe 403 text, retry/loading cleanup and **0 runtime exceptions**. License HTTP responses were simulated. Synthetic previews and temporary Chrome profiles were removed after visual inspection.
- `git diff --check` passed independently in Free, Pro and the nested SDK repository. No commits, pushes, tags, releases or deployments were performed.

Changed file inventory (paths are relative to the named repository):

- **Free:** `assets/js/admin.js`; `includes/Admin/templates/tools/tools.php`; `tests/test_sdk_generator.py`; `docs/architecture.md`; `docs/development.md`; `docs/integrations.md`; `docs/known-issues-and-testing.md`.
- **Pro:** `.distignore`; `.gitmodules`; `.github/workflows/ci.yml`; `README.md`; `licenser-pro.php`; `includes/Sdk.php`; `uninstall.php`; `phpcs.xml`; `scripts/build.py`; `scripts/make_pot.py`; `languages/licenser-pro.pot`; `tests/test_packaging.py`; `tests/test_sdk_ajax.py`; `tests/test_sdk.py`; `tests/browser_sdk.py`.
- **Nested SDK (`licenser-pro/licenser`):** `README.md`; compatibility entry points `src/Client.php`, `src/License.php`, `src/Updater.php`, `src/Insights.php`; versioned implementations `src/Sdk/V2_0_1/Client.php`, `src/Sdk/V2_0_1/License.php`, `src/Sdk/V2_0_1/Updater.php`, `src/Sdk/V2_0_1/Insights.php`; templates `src/Sdk/V2_0_1/views/license.php`, `src/Sdk/V2_0_1/views/feedback.php`; assets `assets/js/admin.js`, `assets/css/admin.css`.

Unverified: real license activation/deactivation or ZIP installation, live cron
execution, real multisite WordPress, Safari/Firefox, and full Plugin Check runtime
checks. Unit doubles cover theme, multisite uninstall and error contracts; they do
not replace those environments. No production requests, payments, webhooks,
customer emails or customer-license mutations were performed. SDK and parent
Git-link changes must be reviewed together before a future release; this task
leaves all repositories uncommitted and does not run remote GitHub CI.


## 9. SDK Form Design & One-Function Setup (2026-11-30)

Follow-up to section 8: the SDK standalone license page now follows Licenser's
sticky topbar, centered content, divided cards, typography, status badges and
controls. Embedded cards inherit the host design tokens without changing its
canvas. Removed verbose transport implementation copy from the user form. All
assets remain scoped and external; asset URLs include file modification versions.
Free also styles the SDK code textarea if WordPress's code editor is unavailable.

SDK Studio now generates one cached function calling `Client::init()`, invoked
during main-file loading. The SDK registers lifecycle callbacks itself and defers
menu configuration until `init`. It supports plugin and theme lifecycles and
idempotent initialization; old service APIs remain valid. Inline Section adds an
exact Host Screen ID asset allowlist plus copyable direct-method and existing
UUID-action examples. Both enforce administrator access. Render outside another
HTML form. The updated SDK README contains complete setup/placement examples.

Verification for this follow-up (executed successfully):

- Free: `python3 -B -m unittest discover -s tests -p 'test_*.py' -v`: **57 tests passed**; the expected duplicate-ZIP fixture warning remains. `python3 -B tests/test_sdk_generator.py` additionally rerun after the visibility assertions: **64 generated plugin/theme/placement/module combinations** PHP-linted, with one function each and correct inline examples/visibility. All 64 snippets passed WPCS with only the embedding-product global-prefix rule excluded.
- Pro: `python3 -B -m unittest discover -s tests -p 'test_*.py' -v`: **41 tests passed**, including new early/late plugin/theme initialization, service opt-outs, duplicate-hook prevention, inline screen assets, restricted rendering and unique form IDs. `python3 -B tests/phase-2a.py`, `python3 -B tests/phase-2b.py`, and `python3 -B tests/phase-3.py`: all modes passed.
- `"$HOME/.config/composer/vendor/bin/phpcs" --parallel=1 --report=summary` in Free and Pro: **0 errors / 0 warnings**, 41 and 43 PHP files respectively. `php -l` passed for the modified Free tools template and SDK Client, License and license view. `node --check` passed for Free's and the SDK's admin scripts.
- Pro: `python3 -B scripts/make_pot.py`: **663 entries**, freshness and reproducible 52-file runtime packaging verified by the full suite.
- Local WP-CLI: `plugin check licenser` and `plugin check licenser-pro`, each with `--checks=plugin_review_phpcs,late_escaping --include-experimental --format=json`: both **Success: Checks complete. No errors found.** Registered the command after WordPress loaded with plugins/themes skipped and blocked HTTP, avoiding runtime/drop-in installation.
- Pro: `LICENSER_SDK_QA_KEEP=1 python3 -B tests/browser_sdk.py`: **passed** against local WordPress rendering and synthetic loopback fixtures. Chrome checked standalone and inline cards, desktop/mobile overflow, simulated activation/deactivation/error recovery, dialog focus/Escape/restoration, and actual Free SDK Studio template/scripts with an in-memory product catalog. Studio checks covered one-function output, Host Screen ID updates, inline helper visibility and placement outside the code window. No customer records were read for the catalog or license fixture. Temporary preview screenshots were inspected and removed.
- `git diff --check`: passed independently in Free, Pro and nested SDK. Changes remain uncommitted. No production requests or customer-license mutations.

Files updated by this follow-up (existing earlier task changes are preserved):

- **Free:** `assets/css/admin.css`, `assets/js/admin.js`, `includes/Admin/templates/tools/tools.php`, `tests/test_sdk_generator.py`, and `docs/architecture.md`, `docs/development.md`, `docs/integrations.md`, `docs/known-issues-and-testing.md`.
- **Pro:** `README.md`, `languages/licenser-pro.pot`, `tests/test_sdk.py`, `tests/test_sdk_ajax.py`, `tests/browser_sdk.py`.
- **Nested SDK:** `README.md`, `src/Sdk/V2_0_1/Client.php`, `src/Sdk/V2_0_1/License.php`, `src/Sdk/V2_0_1/views/license.php`, `assets/css/admin.css`.

No database schema, public REST wire contract, existing hook signature or product
UUID changed. Free owns the generator; the reusable SDK owns setup/rendering and
Pro retains its standalone license integration. Remaining limits from section 8
still apply: simulated license HTTP, no actual ZIP install or real cron execution,
no real multisite UI, no Safari/Firefox and no full runtime Plugin Check. Use the
complete matching locally updated SDK when trying the new generated setup; no
SDK revision or release has been published. Future adoption should replace the
old setup block rather than run both, and retain the existing product identity
and main-file location.


## 10. Simplified SDK File Layout (2026-11-30)

Supersedes the intermediate file paths recorded in sections 8–9. The SDK now has
four implementation files directly under `src/`: `Client.php`, `License.php`,
`Updater.php`, and `Insights.php`. Each also contains its own small, guarded legacy
class alias. Removed the four separate compatibility wrappers and moved views to
`src/views/`. There is one implementation per class, retaining namespace
`Licenser\Sdk\V2_0_1` for cross-plugin isolation. The SDK's source-only
`composer.json` maps that namespace prefix to `src/`; Composer installation and
production vendor changes are unnecessary. The runtime package excludes Composer
metadata under the existing rules.

SDK Studio and Pro's loader now require `licenser/src/Client.php`. Regenerate any
snippet copied from the unpublished `src/Sdk/V2_0_1/` intermediate layout. The
original SDK `src/*.php` entry paths and legacy class aliases remain available.
Licensing, updates, consent, UI, cron, option names, hooks, UUID, database schema,
public REST responses and wire version remain unchanged. Free owns generated
integration code; the nested SDK owns class/asset/view loading; Pro owns its
bootstrap and package validation.

Verification executed for this follow-up:

- Free: `python3 -B -m unittest discover -s tests -p 'test_*.py' -v`: **57 passed**, including 64 generated PHP combinations with the shorter path. Expected duplicate-ZIP fixture warning only.
- Pro: the same command: **43 passed**, including flat PSR-4 mapping, original legacy aliases, coexistence with four preloaded older classes, and exact six-file runtime PHP inventory (four classes/two views). Reproducible packaging and extracted-ZIP bootstrap without Free pass with **48 runtime files**, four fewer than the intermediate package.
- Pro: `python3 -B tests/phase-2a.py`, `python3 -B tests/phase-2b.py`, `python3 -B tests/phase-3.py`: all modes passed.
- `"$HOME/.config/composer/vendor/bin/phpcs" --parallel=1 --report=summary` in Free and Pro: **0 errors / 0 warnings**, 41 and 39 PHP files respectively. `php -l`: all eight affected PHP files passed. `node --check`: Free and SDK admin scripts passed.
- Pro: `python3 -B scripts/make_pot.py`: regenerated **663 entries** with new source references; freshness passes through the full packaging suite.
- Pro: `python3 -B tests/browser_sdk.py`: passed local WordPress rendering with synthetic license/catalog fixtures, shorter class/view/asset loading, standalone/embedded desktop/mobile UI, simulated license actions, keyboard dialogs, and real SDK Studio output. No customer records or remote licensing operations used; temporary profiles/screenshots removed automatically.
- Local Plugin Check: `plugin check licenser` and `plugin check licenser-pro` with `--checks=plugin_review_phpcs,late_escaping --include-experimental --format=json`, command registered after WordPress loaded with plugins/themes skipped and HTTP blocked. Both returned **Success: Checks complete. No errors found.** These are static checks, not full runtime checks.
- `git diff --check` passed in all three Git roots. All work remains uncommitted; no publication or deployment.

Exact files updated in this follow-up:

- **Free:** `assets/js/admin.js`, `includes/Admin/templates/tools/tools.php`, `tests/test_sdk_generator.py`, `docs/architecture.md`, `docs/development.md`, `docs/integrations.md`, `docs/known-issues-and-testing.md`.
- **Pro:** `includes/Sdk.php`, `scripts/build.py`, `tests/test_packaging.py`, `tests/test_sdk.py`, `tests/browser_sdk.py`, `README.md`, `languages/licenser-pro.pot`.
- **Nested SDK:** replaced the wrappers in `src/Client.php`, `src/License.php`, `src/Updater.php`, `src/Insights.php` with their implementations; moved `src/Sdk/V2_0_1/views/license.php` and `feedback.php` to `src/views/`; removed the four implementations from `src/Sdk/V2_0_1/` after consolidation; added `composer.json`; updated `README.md`.

Remaining environment limitations from sections 8–9 still apply: license HTTP is
simulated, actual ZIP installation/live cron/multisite UI and Safari/Firefox are
unverified, and no SDK revision has been published. Existing legacy entry points
are preserved; only snippets using the unpublished intermediate directory must be
regenerated before using this simplified copy.


## 11. SDK Studio Screen Suggestions & Placement UX (2026-11-30)

Replaced the literal `settings_page_your-plugin` field with a product-based
suggestion. The catalog query includes `slug`, escaped onto each product option.
Plugin suggestions use `settings_page_{slug}`; theme suggestions use
`appearance_page_{slug}`. A normalized name is the fallback when the slug is
empty. The field updates on product/type changes, preserves manual edits while
changing other settings for that product, and is disabled without a product.
Clearing a custom value shows/uses the current suggestion. This convention cannot
detect an arbitrary consumer plugin's registered admin menu; the field remains
editable and an accessible disclosure explains how to confirm the actual screen.

The placement card now has Step 3, a labeled recommended template-function block,
and a native disclosure for the action-hook alternative. Each block has its own
copy button, accessible name and copied-state feedback. Code scrolls within a
keyboard-focusable region on narrow screens. Studio's narrow topbar/code-window
header stack to avoid control overlap. The single-function PHP setup, runtime
SDK, Pro's implementation, public API, database schema and hook signatures are
unchanged. Free owns this generator/UI improvement; Pro's optional browser QA is
the only Pro file changed in this follow-up.

Verification executed successfully:

- Free: `python3 -B -m unittest discover -s tests -p 'test_*.py' -v`: **58 passed**. Generator tests cover 64 PHP-linted combinations, separate copy payloads, and catalog-slug plugin/theme suggestions. The expected duplicate-ZIP fixture warning remains.
- Pro: the same unittest command: **43 passed**, including unchanged SDK/security/packaging regression coverage.
- Free and Pro: `"$HOME/.config/composer/vendor/bin/phpcs" --parallel=1 --report=summary`: **0 errors / 0 warnings**, 41 and 39 PHP files respectively. `php -l includes/Admin/templates/tools/tools.php` and `node --check assets/js/admin.js` in Free: passed.
- Pro: `python3 -B tests/browser_sdk.py`: passed using real local WordPress helpers, the actual Free template/scripts/styles, an in-memory product catalog and simulated license HTTP. Verified selected-slug auto-fill, product switching, manual override preservation, per-snippet copied text and success feedback with a stubbed clipboard, keyboard disclosure, mobile overflow and existing license/dialog flows. Browser cleanup now closes Chrome gracefully and retries removal of its own profile if a helper is still exiting. Desktop/mobile previews were inspected; temporary fixtures removed.
- Local Free Plugin Check: `plugin check licenser --checks=plugin_review_phpcs,late_escaping --include-experimental --format=json`: **Success: Checks complete. No errors found.** Registered after WordPress bootstrap with plugins/themes skipped and HTTP blocked; static checks only.
- `git diff --check` passed independently in Free, Pro and the nested SDK. Existing changes preserved, all changes uncommitted, no production or customer-license operations.

Exact files updated in this follow-up:

- **Free:** `assets/css/admin.css`, `assets/js/admin.js`, `includes/Admin/templates/tools/tools.php`, `tests/test_sdk_generator.py`, `docs/development.md`, `docs/integrations.md`, `docs/known-issues-and-testing.md`.
- **Pro:** `tests/browser_sdk.py`.
- **Nested SDK:** no changes in this follow-up.

Remaining limitation: suggested screen IDs must match the real consumer's custom
menu registration for early asset enqueueing. Safari/Firefox, real external
consumer menus and full Plugin Check runtime checks were not exercised. Browser
license responses and clipboard writes are fixtures, not real activation or
system-clipboard operations. Hard-refresh SDK Studio to see changed local assets.


## 12. Release Channels, Public API Rate Limiting & WP-CLI (2026-12)

Free work merged to `main` after the `v1.0.9` tag (not yet released to WordPress.org):

- **Release channels** (`DB_VERSION = 30`): releases carry a `stable`, `beta`, or `rc` channel (`ProductRelease::CHANNELS`; empty legacy values are treated as `stable`). Updater requests opt in with `channel=beta|rc` (`prerelease` is an alias for `beta`) or `beta=1`. `ProductRelease::get_latest_for_channel()` returns the newest matching pre-release and falls back to the stable release when none exists; non-stable download URLs pin `version` and `channel`. Covered by `tests/test_release_channels.py`.
- **Public API rate limiting & brute-force protection** ([`RateLimiter.php`](../includes/controllers/RateLimiter.php)): per-IP and per-key sliding-window budgets on `/public/license/{uuid}/{action}` and `/public/products/download/{uuid}`, plus per-IP lockouts after repeated invalid-key / unknown-product probes. Throttled requests return HTTP `429` with `Retry-After` and `X-RateLimit-*` headers and fire `licenser_public_rate_limited` (license keys masked to a 4-character prefix). Defaults in `licenser_settings`: enabled, 60 license requests/min, 30 downloads/min, 15 failed probes, 15-minute lockout. Extension points: `licenser_rate_limit_config`, `licenser_rate_limit_bypass`, and `licenser_rate_limit_client_ip` (only trust proxy headers you control). Covered by `tests/test_rate_limiter.py`.
- **WP-CLI** ([`Cli/Command.php`](../includes/Cli/Command.php)): `wp licenser license list|get|create|extend|revoke|export`, `wp licenser product list|release`, `wp licenser cache clear`, and `wp licenser health [--format=table|json] [--no-fail]` (read-only diagnostics, non-zero exit on critical status unless `--no-fail`). Covered by `tests/test_cli.py`, including a guard against duplicate/colliding command registration.
- **CI** ([`.github/workflows/wporg.yml`](../.github/workflows/wporg.yml)): a `validate` job (PHPCS, PHP lint, unit tests, package build/lint, WordPress smoke test) runs on pushes to `main`/`dev`, `v*` tags, and every pull request; the `deploy` job runs only for a pushed `v*` tag or a manual `assets_only` dispatch, so merging to `main` without a version bump no longer fails against existing SVN tags.

Verification re-run for this documentation refresh (2026-12-14, PHP 8.4.11, local working tree):

- `python3 -B -m unittest discover -s tests -p 'test_*.py'`: **67 tests passed**.
- `"$HOME/.config/composer/vendor/bin/phpcs" --parallel=1 --report=summary`: **0 errors / 0 warnings** across 43 PHP files.

Not verified: live WordPress behavior on `http://portal-addonmaster.local/` (rate-limit headers/lockouts through a real proxy, channel opt-in from a real SDK client, WP-CLI against the LocalWP database), and PHP versions other than 8.4 locally (CI runs its own configured PHP version).
