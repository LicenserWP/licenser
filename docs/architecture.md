# Licenser Architecture

> **Source baseline:** 2026-11-26, branch `main` (uncommitted Phase 1–2 stabilization & WP.org prep), plugin version `1.0.8` (`Licenser::VERSION = '1.0.8'`, `Installer::DB_VERSION = 29`), WPCS clean (`0` errors / `0` warnings).

> **Migration suite update:** 2026-11-28, uncommitted on `main`. CSV import is owned by Free and reuses the existing tables/models without a schema or public client SDK contract change. Verification scope is recorded in [Known Issues & Testing](known-issues-and-testing.md).

## 1. Bootstrap & Initialization

Entrypoint: [`licenser.php`](../licenser.php).

1. Guards `ABSPATH` and loads Composer autoloader (`vendor/autoload.php`), which also auto-requires [`includes/functions.php`](../includes/functions.php).
2. Global helper `licenser()` runs at file load:
   - Attaches six table name properties onto global `$wpdb` (`$wpdb->licenser_products`, `$wpdb->licenser_product_releases`, `$wpdb->licenser_license_packages`, `$wpdb->licenser_licenses`, `$wpdb->licenser_license_meta`, `$wpdb->licenser_license_domains`).
   - Returns singleton `Licenser::init()`.
3. `Licenser::__construct()`:
   - Defines constants: `LICENSER_VERSION` (`1.0.8`), `LICENSER_FILE`, `LICENSER_PATH`, `LICENSER_URL`, `LICENSER_ASSETS`.
   - Registers activation hook `Licenser::activate()` -> `Licenser\Installer::run()`.
   - Hooks `plugins_loaded` -> `Licenser::init_plugin()`.
   - Hooks `before_woocommerce_init` -> `Licenser::declare_woocommerce_compatibility()` (declares HPOS `custom_order_tables` compatibility).
4. `Licenser::init_plugin()`:
   - Runs `maybe_upgrade()` to execute `Installer::run()` automatically whenever stored `licenser_db_version < Installer::DB_VERSION`.
   - If `is_admin()`: instantiates `new Licenser\Admin()`.
   - Always: instantiates `new Licenser\Api()` (hooks `rest_api_init`).
   - Always: initializes `Licenser\Controllers\Addons::instance()` (evaluates registered integrations such as `woocommerce` and conditionally instantiates only enabled integrations whose host plugin is active — disabled integrations never load their PHP files — then fires `licenser_addons_register`).
   - Fires `do_action( 'licenser_loaded' )`.

## 2. PSR-4 Autoloading & Directory Layout

SDK Studio's generated client code is separate from Free's server autoloader.
The hardened SDK bundled in Pro uses `Licenser\Sdk\V2_0_1` under its own
`licenser/src/` directory. The SDK’s own source-only Composer metadata maps that
PSR-4 prefix to `src/`; each of its four class files contains its implementation
and guarded legacy aliases, with no separate compatibility wrappers.
Pro's `includes/Sdk.php` owns its cached client, early lifecycle callbacks and
Free-independent license/update UI. This introduces no Free table, schema,
public endpoint, or wire-version change. See the [SDK contract](integrations.md#hardened-bundled-client-2026-11-30).

Defined in [`composer.json`](../composer.json):

| Namespace Prefix | Directory | Notes |
|---|---|---|
| `Licenser\` | `includes/` | Core (`Admin`, `Api`, `Installer`), `Admin\*`, `Api\*` (all REST controllers use `namespace Licenser\Api;`) |
| `Licenser\Controllers\` | `includes/controllers/` | Business logic & abstract `RestController` |
| `Licenser\Models\` | `includes/models/` | Direct `$wpdb` persistence classes with strict SQL column/order allowlists |
| `Licenser\Traits\` | `includes/traits/` | `SingletonTrait` (`new static()`), `SingletonTraitSelf` (`new self()`) |
| `Licenser\Addons\` | `addons/` | Built-in `WooLite` WooCommerce integration |

## 3. Database Schema

Managed by [`includes/Installer.php`](../includes/Installer.php) via `dbDelta()` whenever option `licenser_db_version` is `< 29` (auto-runs on activation and on plugin upgrade via `Licenser::maybe_upgrade()`). DB v29 also automatically migrates legacy `lmfwppt_settings` -> `licenser_settings` and clears legacy `lwp_cache_*` transients, and narrows indexed string columns (`uuid`, `package_id`, `license_key`, `meta_key`) to `varchar(191)` for cross-MySQL `utf8mb4` index safety.

### `{$prefix}licenser_products`
Stores managed plugins/themes.
- Key columns: `id` (PK), `name`, `slug`, `uuid` (`UNIQUE KEY`, indexed — public API identifier), `product_type` (`plugin` | `theme`), `tested`, `requires`, `requires_php`, `banners` (`text` JSON `{"low":"...","high":"..."}` — upgraded from `varchar(250)` in DB v28), `description`, `author_name`, `homepage_url`, `demo_url`, `icon_url`, `created_by`, `status` (`active` | `trash` | `draft`), `dated`.

### `{$prefix}licenser_product_releases`
Versioned release records for each product.
- Key columns: `id` (PK), `product_id` (indexed), `version`, `changelog`, `file_name`, `download_link`, `release_date`.
- Latest "stable" release is selected via `ORDER BY id DESC, release_date DESC LIMIT 1`.

### `{$prefix}licenser_license_packages`
Pricing/tier templates attached to a product (e.g., 1-site 1-year, unlimited lifetime).
- Key columns: `id` (PK), `product_id` (indexed), `label`, `package_id` (`UNIQUE KEY` UUID string), `update_period` (days; `0` = lifetime), `domain_limit` (`0` = unlimited).

### `{$prefix}licenser_licenses`
Issued license keys.
- Key columns: `id` (PK), `status` (`tinyint(1)`, `1` = active), `license_key` (indexed), `product_id` (indexed), `package_id` (indexed — stores integer `licenser_license_packages.id`, **not** the string UUID), `source` (e.g., `'wc'`), `source_id` (indexed — e.g., WooCommerce order ID), `end_date` (`datetime`, `NULL` for lifetime), `is_lifetime` (`tinyint(1)`), `domain_limit` (`int`, `0` = unlimited), `dated`.

### `{$prefix}licenser_license_meta`
Arbitrary key/value metadata per license.
- Key columns: `id` (PK), `license_id` (indexed), `meta_key` (indexed), `meta_value` (`longtext`).
- Written during downloads as `installed_version_{domain_id}` -> `$release->version`.

### `{$prefix}licenser_license_domains`
Domains activated against a license.
- Key columns: `id` (PK), `license_id` (indexed), `domain` (normalized via `licenser_get_clean_url()`: lowercases host, strips scheme, `www.`, trailing slash; keeps `host` + `path`), `status` (`tinyint(1)`, default `1`), `dated`.

## 4. Models & Controllers

### Models (`includes/models/`)
All models use `Licenser\Traits\SingletonTraitSelf` (`::instance()`) and allowlist SQL columns / `ORDER BY` identifiers:
- [`Product.php`](../includes/models/Product.php) — `get_types()`, `get()`, `get_all()` (supports `search` and `status = 'all'`), `count()`, `get_dependency_counts()` (batch release/package/license counts), `create()` (upsert product + optional new release + upsert packages; sanitizes description with `wp_kses_post()` and banners URLs with `esc_url_raw()`), `clear_cache()`, `delete( $id, $cascade )`, `update_status()`. Uses 1-hour transient caching (`licenser_cache_product_*`), invalidated on product, release, and package mutations.
- [`ProductRelease.php`](../includes/models/ProductRelease.php) — `get()`, `get_stable()`, `get_all()`, `create()`, `delete()` (clears parent product cache).
- [`LicensePackage.php`](../includes/models/LicensePackage.php) — `get()`, `get_all()`, `create()`, `delete()` (clears parent product cache).
- [`License.php`](../includes/models/License.php) — `get()`, `get_all()` (supports `search`, `license_status`, array `source` & `source_id`), `count()`, `get_computed_status()`, `get_dashboard_stats()`, `get_active_domain_counts()`, `get_recent_domains()`, `create()`, `generate_key()`, `delete()` (cascades domains & meta), `bulk_update_status()`, `bulk_delete()`, `get_domains()`, `get_domain_by_id()`, `update_domain_status()`, `delete_domains()`, `delete_domain()`, `domain_exists()`, `get_domain()`, `add_domain()`.
- [`License_Meta.php`](../includes/models/License_Meta.php) — `get_value()`, `get_row()`, `get_installed_versions_for_license()`, `get_all()`, `update()`, `delete()`, `delete_by_id()`, `delete_all()`.
- [`Settings.php`](../includes/models/Settings.php) — `get_defaults()`, `get_all()`, `get()`, `update()` (preserving/sanitizing `integrations`), and `set_integration_enabled()` storing settings in `wp_options` under `licenser_settings` (`licenser_sanitize_settings` filter).

### Controllers (`includes/controllers/`)
- [`RestController.php`](../includes/controllers/RestController.php) — extends `WP_REST_Controller`, sets `$namespace = 'licenser/v1'`, defaults all permission callbacks to `current_user_can( 'manage_options' )`.
- [`License.php`](../includes/controllers/License.php) — `check()` (validates key, status, product match, expiry, inactive domain, and optional domain limit), `check_public()`, `activate()` (enforces `domain_limit`, idempotent on active domain), `refresh()` (builds public status payload with integer `expiry_days` and non-negative `remaining`), `deactivate()` (validates ownership and deletes the domain row to free the slot).
- [`Product.php`](../includes/controllers/Product.php) — `download()` (validates license + product ownership, records `installed_version_{domain_id}`, validates remote URL or local path within `ABSPATH`, streams local ZIP or redirects remote URL; returns `WP_Error` with proper HTTP 4xx status on failures).
- [`Addons.php`](../includes/controllers/Addons.php) — singleton integrations registry and conditional loader (`get_integrations()`, `is_enabled()`, `is_dependency_active()`, `is_active()`, `is_loaded()`). Filterable via `licenser_integrations` so future integrations (e.g., Easy Digital Downloads) share the same toggle & lazy PSR-4 loading mechanism. Disabled integrations are never instantiated and zero files under `addons/` are included. Fires `licenser_addons_register`.

### Core CSV Import API (`includes/Api/Import.php`)

[`Api/Import.php`](../includes/Api/Import.php) extends `Controllers\RestController` and is registered by [`Api.php`](../includes/Api.php). `POST /wp-json/licenser/v1/import` accepts `products`, `packages`, and `licenses`; the default entity is `licenses`. Its inherited create permission check applies `licenser_rest_capability` with base `import`, action `create`, and default `manage_options`, keeping Pro's Support Agent role denied by default.

The controller parses UTF-8 CSV in memory (2 MB / 1,000 data rows, BOM removal, unique nonblank normalized headers), then applies canonical fields, entity-specific preset aliases, and explicit `column_map` overrides. An empty map value explicitly ignores the target. It validates an entire row before that row's mutations. Product references resolve against existing Licenser IDs/slugs, package labels resolve on the selected product, and licenses preserve customer metadata and normalized/deduplicated active domains. External platform IDs require a destination crosswalk.

Dry run is the default; only the explicit JSON boolean `false` authorizes writes. Virtual records simulate intra-CSV duplicate creation/update/skip without mutation methods or product transient writes. Real imports use `Product`, `ProductRelease`, `LicensePackage`, `License`, and `License_Meta`, verify saved records by readback, and return row errors plus preview/counts. Importing a product release again reuses its existing version row. Reports neutralize spreadsheet formula prefixes without changing stored values. Multi-record writes are not transactional; a product/license can be saved before a later release/metadata/domain write fails, so retry corrected rows with Update. See the [full request/response contract](integrations.md#csv-migration-free) and [column reference](migrations/README.md).

## 5. Admin UI & Assets

- **Unified Design System (`assets/css/admin.css` & `assets/js/admin.js`):** Strictly scoped under `.licenser-app` / `body[class*="licenser"]` (Cupertino × WordPress-Native Hybrid respecting `--wp-admin-theme-color`). Zero legacy `lmfwppt-*`/`lmwppt-*`/`lwp-*`/`twp-*` template classes, zero inline `<script>`/`<style>` tags in PHP templates, zero browser `alert()`/`confirm()` popups (replaced by accessible confirmation modals, bottom-right frosted toasts, and universal clipboard copy buttons).
- [`includes/Admin.php`](../includes/Admin.php) — instantiates `Admin\Menu`, adds plugin action links, registers `admin_post_licenser_export_licenses` (nonce- & capability-verified, formula-safe CSV export), enqueues `wp_enqueue_media()`, `jquery-ui-datepicker`, `assets/css/admin.css`, and `assets/js/admin.js` **strictly on Licenser admin screens** (`strpos( $screen->id, 'licenser' ) !== false`), and CodeMirror strictly on `licenser-sdk-generator`.
- [`includes/Admin/Menu.php`](../includes/Admin/Menu.php) — registers top-level menu `licenser`, nonce-verified `load-*` bulk action redirect handlers for Products and Licenses, and submenus:
  - `licenser` -> `templates/dashboard/dashboard.php` (5 KPI cards, Recent Licenses, Recent Domain Activations, Quick Actions, Setup & Server Status with Public API Copy & Clear Cache)
  - `licenser-plugins` / `licenser-themes` -> `templates/products/{list,new}.php` (enriched list table with icon thumbnails, release versions, package/license counts, UUID copy, search, status filters, safe-delete/archive modal, empty state; editor with scroll-spy nav, full release history CRUD, package cards with live summaries, icon/banner live previews, and public API URLs)
  - `licenser-licenses` -> `templates/licenses/{list,new}.php` (status filter pills including `Expiring Soon`, product filter, search, Bulk Generate modal, CSV export, human-readable product/package names, domain usage meters, clickable WC order links; 2-column editor with License Snapshot panel, manual domain add/toggle + installed version badges, and custom meta creation)
  - `licenser-settings` -> `templates/settings/settings.php` (tabbed Cupertino settings: `General` with live sample key preview, dedicated `WooCommerce` tab with status indicator and quick-enable callout when disabled in Addons, and `API & Maintenance` tab with Public Routes & Clear Product Cache)
  - `licenser-sdk-generator` -> `templates/tools/tools.php` (2-column SDK Studio with live CodeMirror + Copy + contextual mode help, plus built-in API & License Diagnostics Tester)
  - `licenser-addons` -> `templates/addons/addons.php` (Store Integrations with a live WooCommerce Lite toggle and an EDD Pro preview that becomes toggleable through Pro's registry filter; without Pro, nine other modules appear in a separate showcase, followed by SDK & Extensions cards. A single addon card spans its grid's full row.)
- List tables: [`ProductsListTable.php`](../includes/Admin/ProductsListTable.php) and [`LicensesListTable.php`](../includes/Admin/LicensesListTable.php) extend `WP_List_Table` with batch-hydrated lookups, allowlisted SQL sorting, search/status/product filtering, and bulk actions.

- **Migration workspace:** `licenser-migration` renders [`templates/migration/migration.php`](../includes/Admin/templates/migration/migration.php), registered after Licenses and before Settings with capability context `migration` (default `manage_options`). Four deep-linkable Cupertino tabs cover Products, License Packages, Licenses, and AI Prompt & Samples. Upload/paste, preset/default product/duplicate controls, mapping review with first-row values, dry-run/import, and preview/error cards use the shared admin assets. Product and license list topbars link directly to the relevant import tab.
- [`Admin/MigrationData.php`](../includes/Admin/MigrationData.php) embeds the sample CSVs and AI conversion prompt mirrored from [`docs/migrations/`](migrations/README.md). The admin screen can download/load samples and copy the prompt without a GitHub request. Documentation stays on GitHub and is excluded from WordPress.org ZIPs; the runtime helper and migration template are included in [the release inventory](../.github/release-files.txt). `licenser_migration_docs_url` filters the topbar guide URL.
- [`tests/test_import.py`](../tests/test_import.py) exercises the actual import controller in an isolated PHP harness with WordPress/model doubles and mutation tracking. It complements release boundary tests; it does not replace live WordPress/MySQL or browser verification.

## 6. Uploads, Options & Caching

`Admin\Diagnostics` registers the native `site_status_tests` checks `licenser_rest_api`, `licenser_storage_security`, and `licenser_tables`, with a **Licenser** badge. **SDK Studio → System Health** (`page=licenser-sdk-generator&tab=health`) shows the same fresh results plus PHP, MySQL/MariaDB, memory, and server information. Detailed reports require `manage_options`, independently of the filterable SDK screen capability. Re-run reloads this read-only tab; no new privileged REST or AJAX endpoint is exposed.

REST checks call `rest_url('licenser/v1/public/ping')` without credentials. Storage checks require `.htaccess` and `index.php` and issue a credential-free HEAD request against one existing top-level ZIP (5-second timeout, no redirects). HTTP 403/404 confirms denial for that sample; HTTP 200/206 is critical. Empty/unreadable storage, missing protection files, transport errors, and unexpected statuses remain warnings. Checks never download ZIP bodies, write probes, or repair files/schema. Administrators must confirm rules cover the entire directory; a proxy/firewall denial alone cannot prove origin protection. Nginx hosts get a deny-rule example for the configured uploads URL path.

Database diagnostics check Installer's actual six tables: products, product_releases, license_packages, licenses, license_meta, and license_domains. There is no `licenser_activations` or `licenser_settings` table: domains hold activations and `licenser_settings` is a WordPress option. This feature does not change the schema or DB version.

- **Settings (`licenser_settings`):** `license_code_prefix`, `license_generate_method` (`microtime` | `wp_generate` | `uuid` | `pattern`), `license_code_pattern` (default `XXXX-XXXX-XXXX-XXXX`), `license_code_character_limit` (`8`–`64`, WP Password only), `hide_wclm_info_from_cart` (`"on"` | `""`), `hide_wclm_info_from_ordermeta` (`"on"` | `""`), `wc_quantity_mode` (`separate_keys` | `multiply_domains` | `single_legacy`), `allow_customer_domain_deactivation` (`"on"` | `""`), `auto_suspend_on_refund` (`"on"` | `""`), and `integrations` (`['woocommerce' => 'on'|'off', ...]`). Legacy `lmfwppt_settings` is automatically migrated by `Installer` v29.
- **Custom key masks (Free):** `Models\License::generate_key( $product_id = 0 )` uses `wp_rand()` per token: `X`/`*` uppercase alphanumeric, `x` lowercase alphanumeric, `#` digit, `A` uppercase letter, and `a` lowercase letter. Other characters remain literal; `license_code_prefix` is prepended unchanged. A nonempty WordPress post-meta value at the supplied product ID overrides the global mask, first `_licenser_key_pattern`, then `license_code_pattern`. These IDs are the supplied Licenser product IDs, not automatically mapped WooCommerce catalog IDs; there is no dedicated Licenser product-meta table or per-product mask editor. Empty/invalid overrides fall back to the global mask. Manual generation, bulk issuance, automatic model creation, and WooLite pass the product ID. Settings → General shows the mask only for Pattern and updates the sample preview on edits. No schema or public SDK contract change is required.
- **Release ZIP Upload Redirect:** Clicking `.trigger_media_frame[data-media-scope="release"]` sends nonce-protected AJAX `licenser_media_frame_state` (`open`/`close`, requires `manage_options` + `licenser_media_frame_state` nonce). When `'open'` and user has `manage_options`, uploads route to `wp-content/uploads/license-manager`.
- **Transient Cache (`includes/functions.php`):** Prefix `licenser_cache_`. `Models\Product::get()` caches rows for 1 hour (`HOUR_IN_SECONDS`) keyed with `md5(wp_json_encode($args))` and invalidates via prepared `LIKE` queries in `licenser_delete_cache()` (also manually clearable via `POST /licenser/v1/settings/clear-cache`).

## 7. Built-in WooCommerce Addon (`addons/WooLite`)

- [`addons/WooLite.php`](../addons/WooLite.php) — defines `LICENSER_WCLITE_PLUGIN_URL` and `LICENSER_WCLITE_PLUGIN_PATH`. Loads `Admin_Handler` in admin, `Order_Handler` on frontend, hooks `woocommerce_order_status_changed` (priority `150`, 3 args for issuance, refund/cancel auto-suspend, and reactivation), `woocommerce_order_item_meta_end` (priority `20`, 4 args), and `wp_ajax_licenser_customer_deactivate_domain` for logged-in customer self-service domain deactivation.
- [`Admin_Handler.php`](../addons/WooLite/Admin_Handler.php) — adds "Licenser" product data tab (simple products), polished variation settings cards (`addons/WooLite/assets/css/admin.css` + `admin.js` scoped strictly to WC product & order screens), and an HPOS + legacy CPT compatible **Licenser Licenses** side meta box on WooCommerce Edit Order screens.
- [`Order_Handler.php`](../addons/WooLite/Order_Handler.php) — HPOS-compatible order metadata (`$order->get_meta()`, `$order->update_meta_data()`, `$order->save()`), configurable multi-quantity licensing (`separate_keys`, `multiply_domains`, `single_legacy`), auto-suspend/restore on refund/cancel, multi-key order email rendering (HTML + plain text), My Account active tab routing (`?wc_tab=license_manager`), and nonce + customer-order-ownership-verified self-service domain deactivation AJAX.
- [`Shortcode.php`](../addons/WooLite/Shortcode.php) — enqueues `addons/WooLite/assets/css/styles.css` & `assets/js/scripts.js` and renders responsive Cupertino license cards with one-click key copy, release downloads, installed versions, and collapsible self-service Activated Sites management (resolving products directly by `product_id` so licenses without a `package_id` still display properly).

### SDK license UI and generated setup

The reusable SDK owns its own external CSS/JS and standalone topbar/card layout,
matching the Free admin design tokens without depending on Free being active.
Embedded cards inherit `--lic-*` tokens and leave the host canvas alone. SDK
Studio generates one cached factory using `Client::init()`; the SDK registers
lifecycle hooks early and defers menu setup to `init`. Inline forms retain the
existing UUID render action and direct `license_fields()` method. The new
`screens` page setting scopes pre-head asset enqueueing to exact admin screen IDs.
