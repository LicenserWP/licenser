=== Licenser – Self-Hosted License & Update Server ===
Contributors: mdshuvo, addonmaster
Tags: license manager, software licensing, woocommerce, plugin updates, license key
Requires at least: 5.8
Tested up to: 7.1
Requires PHP: 7.4
Stable tag: 1.1.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Self-hosted license manager & automatic update server for WordPress plugins and themes — with domain limits, client SDK & WooCommerce delivery.

== Description ==

**Keep 100% of your revenue. Own your customer & license database. Ship one-click WordPress updates.**

**Licenser** turns your WordPress site into a fast, 100% self-hosted **license key manager and automatic update server** for commercial WordPress plugins, themes, SaaS tools, desktop apps, and digital products — with **zero SaaS subscriptions, zero revenue share, and zero external tracking**.

Issue unlimited license keys, enforce site/domain activation limits, host versioned release ZIP archives, sell automatically with WooCommerce, migrate existing customers from EDD Software Licensing / Appsero / Freemius via CSV, and deliver native one-click WordPress updates using our open-source Client SDK.

[Product Overview & Licenser Pro](https://addonmaster.com/licenser/) | [Documentation](https://addonmaster.com/docs-category/licenser/) | [Open-Source Client SDK](https://github.com/LicenserWP/client) | [GitHub](https://github.com/LicenserWP/licenser)

= Built For =

* **WordPress Plugin & Theme Authors** shipping commercial or freemium products who want native one-click dashboard updates without giving away 7%–10% revenue share.
* **Agencies & Product Studios** managing multiple products, client site activations, and protected release builds from one clean WordPress dashboard.
* **Indie Developers & SaaS / Desktop Makers** calling a clean, language-agnostic JSON REST API (`/licenser/v1/public/*`) from PHP, Node.js, Python, Go, Electron, CLI, or mobile apps.

= Why Self-Host with Licenser? =

* **0% Revenue Share & Zero Monthly Fees:** Keep every dollar of every sale and renewal.
* **100% Data Ownership & Privacy:** Products, license keys, activations, and release ZIPs stay strictly in your own WordPress database and server. Zero phoning home or third-party telemetry.
* **No Artificial Limits in Free:** Manage unlimited products, unlimited release versions, unlimited license packages, and unlimited license keys out of the box.
* **Zero-Bloat Modular Architecture:** Disable store integrations you do not use under **Licenser > Addons** — disabled modules never load their PHP files, hooks, or assets.

= Everything Included in Licenser (Free — Forever) =

* **Overview Dashboard & Live KPIs:** Monitor plugins, themes, active, expiring-soon, and expired licenses, active customer domains, recent activations, and live REST API health from an accessible, WordPress-native UI (WCAG 2.1 AA).
* **Product & Multi-Channel Release Management:** Register WordPress plugins and themes with live icon and banner previews, full versioned release history across `stable`, `beta`, and `rc` channels (add, edit, and delete releases with HTML changelogs), WordPress/PHP compatibility metadata, safe archive/draft protection, and protected release ZIP archives.
* **Flexible License Packages, Custom Key Patterns & Bulk Generation:** Create expiring or lifetime license packages with per-license domain limits (or unlimited sites). Design custom license key formats with prefix + mask tokens (`X`, `x`, `#`, `A`, `a`) and live preview, bulk-generate 1–100 keys at once, filter and search fast, add custom metadata, and export formula-safe CSVs.
* **Domain Activation & Seat Enforcement:** Public JSON REST API endpoints to activate, validate, and deactivate licenses with URL/domain normalization, idempotent re-activation, installed version tracking, and instant slot release.
* **Automatic WordPress Updates, Beta Channels & Protected Downloads:** Serve native one-click WordPress plugin and theme updates (with opt-in **Beta / RC pre-release** channels, **WordPress Multisite** network-wide activation, manual **Check for Updates**, and optional in-dashboard **Renew License** CTAs) via the open-source [LicenserWP Client SDK](https://github.com/LicenserWP/client) with license-authenticated release ZIP streaming.
* **Built-In WooCommerce Lite (Optional & HPOS-Compatible):** Map simple and variable WooCommerce products to Licenser packages, configure multi-quantity policies (**Separate Keys**, **Multiply Domain Limits**, or **Single Key**), automatically suspend keys on refund/cancellation (and restore if reactivated), manage keys via the HPOS-compatible Order & Subscription Admin Meta Box, deliver keys in WooCommerce order emails, and give buyers a responsive **My Account > License Manager** portal (`[licenser_wc_manager]`) with stable/pre-release downloads and optional self-service domain deactivation.
* **3-Step CSV Migration & Import (`Licenser > Migration`):** Switch from **EDD Software Licensing**, **Appsero**, **Freemius**, or spreadsheets in minutes. Import Products, License Packages, and Licenses with interactive column mapping, platform presets, write-free **Dry-Run Simulation Preview**, downloadable sample CSVs, and a built-in AI conversion prompt.
* **Public API Rate Limiting & Brute-Force Protection:** Protect public license check/activation and download endpoints with configurable per-IP and per-key sliding-window budgets, automatic brute-force lockouts (`HTTP 429` with `Retry-After` and `X-RateLimit-*` headers), and developer hooks (`licenser_rate_limit_*`, `licenser_public_rate_limited`).
* **Dark Multi-Language SDK Studio, WP-CLI, API Diagnostics & Site Health:** Copy the Client SDK install command, generate ready-to-paste snippets for **WordPress PHP (including Multisite)**, **Node.js/TS**, **Python**, **Go**, and **cURL**, manage licenses/releases/cache/health via **WP-CLI** (`wp licenser ...`), test live public REST endpoints directly inside wp-admin, and verify release ZIP storage protection (including an auto-generated Nginx deny rule) in WordPress **Site Health**.

= Supercharge Your Business with Licenser Pro =

Ready to automate recurring subscriptions, sell directly via Stripe or Paddle without a store plugin, sync releases from GitHub, or track renewal analytics? **[Licenser Pro](https://addonmaster.com/licenser/)** is an optional modular companion extension built cleanly on top of Licenser Free — toggle every module and store integration independently with zero bloat:

* **Staging & Local Domain Exemptions:** Automatically exempt local development (`localhost`, `.test`, `.local`) and managed hosting staging domains (WP Engine, Kinsta, Cloudways, Pantheon, SiteGround, Flywheel, and more) from consuming live activation slots, plus custom wildcard rules and a live pattern tester.
* **Activity, Audit & Download Logs:** Full audit trail of activations, deactivations, failed checks, public API rate-limit warnings, ZIP downloads, renewals, plan upgrades, and admin edits — complete with filters, per-license timelines, CSV export, IP anonymization, and automatic retention cleanup.
* **License & Renewal Analytics Dashboard:** Visualize active vs. churned license trends, 30/60/90-day upcoming renewal pipelines, renewal conversion rates, release download volume, and top product performance across 30–365 day windows.
* **Automated Expiry & Renewal Email Reminders:** Daily WP-Cron email sequences before and after license expiration with customizable HTML templates, dynamic merge tags (including direct renewal and portal links), deduplication, and one-click test sends.
* **Automatic Recurring Subscriptions, Renewals & Prorated Upgrades (WooCommerce, EDD & SureCart):** Automatically extend license expiry on recurring payments, suspend on cancellations/failures, and reinstate on recovery across **WooCommerce Subscriptions**, **EDD Recurring**, and **SureCart Subscriptions** — plus self-service renewals with optional discounts and **prorated in-place plan upgrades** for WooCommerce and EDD.
* **Easy Digital Downloads & SureCart Store Integrations:** Native opt-in licensing for **EDD** (variable pricing, purchase receipts, refund revocation, EDD Recurring, prorated upgrades, and `[licenser_edd_manager]` portal) and **SureCart** (1-click catalog sync, product & price ID mapping, subscription & purchase lifecycle sync, plan upgrades, reinstatement, billing portal renewal links, and `[licenser_surecart_manager]` portal).
* **Direct Stripe & Paddle Storeless Selling:** Sell one-time products and recurring subscriptions without WooCommerce, EDD, or SureCart. Includes isolated **Live & Test/Sandbox** modes, 1-click catalog sync & webhook registration, **Stripe Checkout** (`[licenser_stripe_checkout]`) + **Stripe Billing Portal**, **Paddle Classic (1-click Connect)** & **Paddle Billing (v2)** (`[licenser_paddle_checkout]`), provider-native HMAC signature verification, and automatic license email delivery.
* **Bundles & All-Access Passes:** Unlock multiple products with a single license key, or create All-Access passes that automatically include every active and future product in your catalog.
* **Standalone Passwordless Customer Portal (`[licenser_pro_portal]`):** Give customers magic-link or WordPress-account access to all their manual, migrated, WooCommerce, EDD, SureCart, Stripe, and Paddle licenses in one unified portal with key copy, stable & pre-release (`beta`/`rc`) downloads, bundled downloads, renewal links, and self-service domain deactivation.
* **Signed Outbound Webhooks (JSON, Slack & Discord + Retries):** Send real-time HMAC-SHA256 signed webhooks in Standard JSON, Slack Block Kit, or Discord embed formats for 10 lifecycle events (`license.created`, `license.activated`, `license.deactivated`, `license.renewed`, `license.upgraded`, `release.published`, and more) with automatic background retries (up to 3 attempts), manual retry, test pings, and 30-day delivery logs.
* **Scoped External API Keys, Direct ZIP Uploads & GitHub Releases Auto-Sync:** Generate hash-only `lpk_` API credentials with granular scopes (`read`, `licenses:write`, `releases:write`) to publish releases via JSON URL or **direct multipart `.zip` upload** straight into Licenser's protected storage from CI/CD — or connect public/private GitHub repositories for **GitHub Releases Auto-Sync** (`X-Hub-Signature-256` webhooks, 1-click webhook setup, and 1-click manual sync).
* **Client SDK Insights & Uninstall Feedback:** Privacy-first opt-in installation metrics, WordPress/PHP/version distribution charts, and uninstall feedback — never stores personal names, email addresses, or IP addresses.
* **Roles & Permissions (`Licenser Support Agent`):** Delegate license lookups, edits, and domain resets to your support team safely without exposing product settings, migration tools, webhooks, API keys, or deletions.

[Explore Licenser Pro & Documentation →](https://addonmaster.com/licenser/)

= Privacy & Self-Hosted Guarantee =

Licenser runs entirely on your own WordPress server. It does not phone home, collect telemetry, or transmit license, product, or customer data to external third-party servers.

== Installation ==

1. In your WordPress dashboard, go to **Plugins > Add New**, search for **Licenser**, and click **Install Now** (or upload the `licenser` folder to `/wp-content/plugins/`).
2. Activate the plugin through the **Plugins** screen in WordPress.
3. Open **Licenser > Plugins** (or **Themes**) to register your first product, upload a release ZIP, and create license packages.
4. *(Optional)* Enable **WooCommerce Lite** under **Licenser > Addons** and link your WooCommerce products to your Licenser packages.
5. Open **Licenser > SDK Studio** to bundle the open-source Client SDK into your plugin or theme and copy your ready-to-paste PHP integration snippet.

Need a walkthrough? Read our full [Licenser Documentation](https://addonmaster.com/docs-category/licenser/).

== Frequently Asked Questions ==

= How do I connect my plugin or theme to Licenser? =

Clone or download the open-source client library from [github.com/LicenserWP/client](https://github.com/LicenserWP/client), place it inside your plugin or theme folder as `licenser`, and paste the ready-to-use PHP snippet generated under **Licenser > SDK Studio**.

= Can I use Licenser for non-WordPress apps, desktop software, or SaaS? =

Yes. Any application capable of making HTTP requests (Node.js, Python, Go, Electron, desktop, CLI, or mobile apps) can call Licenser's public JSON REST API (`/wp-json/licenser/v1/public/license/{uuid}/activate`, `check`, `deactivate`, and product update/download routes) directly. **Licenser > SDK Studio** includes copy-ready code tabs for **WordPress PHP (with Multisite)**, **Node.js / TS**, **Python**, **Go**, and **cURL**.

= Can I use Licenser without WooCommerce (or disable WooCommerce integration)? =

Yes. WooCommerce is completely optional. You can issue individual or bulk keys directly inside **Licenser > Licenses** or via **WP-CLI** (`wp licenser license create`), or disable the built-in WooCommerce Lite integration at any time under **Licenser > Addons** — when disabled, none of Licenser's WooCommerce PHP files or hooks are loaded, even if WooCommerce itself is active. If you want storeless checkout without WooCommerce or EDD, **Licenser Pro** also supports direct **Stripe** and **Paddle** selling.

= Can I migrate my existing products and license keys from EDD, Appsero, or Freemius? =

Yes! Licenser Free includes a built-in 3-step **Migration & Import** workspace under **Licenser > Migration**. Import Products, Packages, and Licenses via CSV using built-in presets (`Generic`, `EDD Software Licensing`, `Appsero`, `Freemius`), map columns visually, preview every row with a write-free **Dry-Run**, and import safely.

= How does WooCommerce handle multi-quantity orders and refunds? =

Under **Licenser > Settings > WooCommerce**, you can choose whether purchasing `quantity > 1` generates separate individual license keys (default), multiplies the domain limit on a single key, or issues a single key. You can also enable automatic license suspension when an order is refunded or cancelled (with automatic reactivation if the order is restored).

= Can customers deactivate their own site activations? =

Yes. When enabled under **Licenser > Settings > WooCommerce**, logged-in customers can view their licenses, download the latest stable or pre-release ZIP, and deactivate activated domains directly inside **My Account > License Manager** (also embeddable via `[licenser_wc_manager]`). For customers without a WooCommerce account (manual, migrated, EDD, SureCart, Stripe, or Paddle buyers), Licenser Pro adds a standalone passwordless portal (`[licenser_pro_portal]`).

= Is Licenser compatible with WooCommerce HPOS? =

Yes. Licenser declares full compatibility with WooCommerce High-Performance Order Storage (`custom_order_tables`) and uses WooCommerce CRUD order APIs across order processing, emails, the Order Admin Meta Box, and the customer portal.

= Where are uploaded release archives stored? =

When uploading release ZIP files through the Licenser product editor media frame, files are stored inside `wp-content/uploads/license-manager/` (protected with `.htaccess` and `index.php`, with an Nginx deny rule and live protection check under **Site Health**) and delivered through license-authenticated download endpoints.

= Does Licenser Free have any limits on products, keys, or domains? =

No. Licenser Free supports unlimited products, unlimited releases, unlimited packages, unlimited license keys, and unlimited activations. **Licenser Pro** is a separate, optional companion plugin for advanced automation (staging exemptions, audit logs, renewal analytics, expiry emails, subscriptions/renewals/upgrades across WooCommerce/EDD/SureCart, direct Stripe & Paddle selling, bundles, standalone customer portal, signed webhooks with Slack/Discord & retries, direct ZIP uploads & GitHub Releases auto-sync, SDK insights, and support agent roles).

= Does Licenser send any data to external servers? =

No. Licenser is 100% self-hosted. All products, license keys, activations, and release ZIPs stay inside your own WordPress database and uploads directory.

== Screenshots ==

1. Overview dashboard with 5 live KPI cards, recent licenses, recent domain activations, quick actions, and REST API server status.
2. Plugins and themes catalog featuring icon thumbnails, latest release versions, package and license counts, one-click UUID copy, search, status filters, and bulk actions.
3. Product editor with sticky navigation, product snapshot, full release history management, license package cards, live icon/banner previews, and public REST endpoints.
4. Built-in dark SDK Studio with a 2-step Client SDK install bar, multi-language snippet generator (WordPress PHP/Multisite, Node.js, Python, Go, cURL), one-click copy, and an integrated API Diagnostics Tester.
5. Tabbed Settings (`General`, dedicated `WooCommerce` tab, and `API & Maintenance` with public rate limiting) with live sample key preview, multi-quantity & refund policies, and transient cache controls.
6. Addons & Integrations screen featuring modular enable/disable toggles for WooCommerce Lite and optional Pro store & payment integrations (Easy Digital Downloads, SureCart, Stripe & Paddle), plus the open-source Licenser Client SDK.

== Changelog ==

= 1.1.0 =
* Added **Release Channels (`stable`, `beta`, `rc`)** for product releases (schema `DB_VERSION = 30`), channel selectors and badges in the Product Editor and catalog, opt-in `channel` / `beta` resolution on public update and download endpoints, and pre-release downloads in the WooCommerce customer portal.
* Added optional `renewal_url` metadata in public license check and expired-license error responses so the Client SDK can display a direct **Renew License** CTA.
* Added **Public API Rate Limiting & Brute-Force Protection** (`RateLimiter`) with per-IP and per-key sliding-window budgets on `/public/license/{uuid}/{action}` and `/public/products/download/{uuid}`, per-IP invalid-key/unknown-product lockouts returning HTTP `429` with `Retry-After` and `X-RateLimit-*` headers, settings controls under **Settings > API & Maintenance**, and `licenser_rate_limit_*` filters / `licenser_public_rate_limited` action hook.
* Added **Multi-Language SDK Studio Snippets** (**WordPress PHP**, **Node.js / TS**, **Python**, **Go**, and **cURL**) plus **WordPress Multisite** network-activation configuration options in SDK Studio.
* Added **WP-CLI Commands** (`wp licenser license list|get|create|extend|revoke|export`, `wp licenser product list|release`, `wp licenser cache clear`, and `wp licenser health`).
* Enhanced **WooCommerce Lite** Order Admin Meta Box and screens to support **WooCommerce Subscriptions** (`shop_subscription` / HPOS subscription screens) and display linked subscription licenses.
* Added integration documentation links on the Addons screen and refreshed plugin documentation.

= 1.0.9 =
* Added a 3-step **Migration & Import** workspace (`Licenser > Migration`) supporting Products, License Packages, and Licenses CSV imports with presets (Generic, EDD Software Licensing, Appsero, Freemius), interactive column mapping, dry-run simulation preview, sample CSV templates, and an AI conversion prompt.
* Added **Server Health & Storage Diagnostics** integrated with both **SDK Studio** and WordPress **Site Health** (public REST ping reachability, release ZIP storage protection check, Nginx deny rule generator, database table verification, and runtime environment summary).
* Added customizable license key generation patterns and upgraded SDK Studio client integration snippets.
* Replaced the release media-upload state transient with per-request nonce-verified Plupload parameters and automatic `upload_dir` filter removal immediately after upload completion.
* Updated public REST endpoint builders and local release path resolution to use `rest_url()` and `content_url()` dynamically instead of hardcoded `/wp-json/` or `/wp-content/` paths.
* Added explicit nonce and `edit_post` capability checks to WooCommerce product/variation licensing metadata saves and tightened bulk action nonce verification order.

= 1.0.8 =
* Redesigned the complete Admin UI and WooCommerce Customer My Account portal with a unified, WCAG 2.1 AA–accessible WordPress-native `licenser-*` design system (zero inline scripts/styles, accessible confirmation modals with focus traps, toast feedback, and one-click copy controls).
* Upgraded the Dashboard Overview with 5 KPI cards (including active domains and expiring-soon count), Recent Licenses, Recent Domain Activations, Quick Actions, and Setup/API status.
* Enhanced Products & Themes catalogs and editor with icon/banner live previews, full release history CRUD, package summaries, safe-delete archive guard, search, status filters, and bulk actions.
* Enhanced Licenses management with human-readable product/package columns, status badges (`Active`, `Expiring Soon`, `Expired`, `Inactive`), domain usage meters, clickable WooCommerce order links, search/product/status filters, bulk actions, Bulk Key Generator modal, formula-safe CSV export, manual domain add/toggle, installed version display, and custom metadata creation.
* Upgraded SDK Generator into **SDK Studio** with a unified dark 2-step Code Studio (`Bundle the Client SDK` + live dark CodeMirror PHP output) and an integrated dark **API Diagnostics** tester.
* Organized Settings into 3 clean tabs (`General`, `WooCommerce`, and `API & Maintenance`) with live sample key preview and cache controls.
* Added modular Store Integrations toggle support in **Addons & Integrations** (enable or disable WooCommerce Lite without loading any WooCommerce files even when WooCommerce is active, extensible via `licenser_integrations` for future integrations like Easy Digital Downloads).
* Added WooCommerce multi-quantity licensing modes (`separate_keys`, `multiply_domains`, `single_legacy`), auto-suspend/restore on refund/cancellation, HPOS-compatible Order Admin Meta Box, and customer self-service domain deactivation in My Account.
* Added full WordPress Coding Standards (WPCS) compliance and WooCommerce HPOS compatibility declaration.
* Implemented license deactivation endpoint to release domain activation slots and enforced domain limits, expiry, status, and product ownership checks.
* Migrated settings storage to `licenser_settings` and transient caches to `licenser_cache_` with automatic upgrade migration.

= 1.0.0 =
* Initial release.

== Upgrade Notice ==

= 1.1.0 =
Adds Beta/RC release channels, built-in public API rate limiting and brute-force protection, multi-language SDK Studio snippets (PHP/Multisite, Node.js, Python, Go, cURL), full WP-CLI commands, and WooCommerce Subscriptions meta-box support. Automatically upgrades the releases table schema (`DB_VERSION = 30`).

= 1.0.9 =
Adds 3-step CSV Migration & Import (with dry-run preview and EDD/Appsero/Freemius presets), Site Health & Server Diagnostics, customizable license key patterns, and security/compatibility hardening for custom REST and content URLs.

= 1.0.8 =
Major release: redesigned accessible Admin UI & dark SDK Studio, modular toggleable WooCommerce integration (HPOS-compatible, multi-quantity, refund auto-suspend, self-service portal), bulk key generator, CSV export, security hardening, and automatic settings/schema migration.
