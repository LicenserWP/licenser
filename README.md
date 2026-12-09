# Licenser – Self-Hosted License & Update Server

[![WordPress Plugin](https://img.shields.io/badge/WordPress.org-Live%20Now-21759b?logo=wordpress&logoColor=white)](https://wordpress.org/plugins/licenser/)
[![Version](https://img.shields.io/badge/version-1.0.9-0066cc)](https://wordpress.org/plugins/licenser/)
[![PHP](https://img.shields.io/badge/PHP-7.4%2B-777bb4)](https://www.php.net/)
[![WordPress](https://img.shields.io/badge/WordPress-5.8%2B-21759b)](https://wordpress.org/)
[![License](https://img.shields.io/badge/license-GPLv2%20or%20later-16a34a)](https://www.gnu.org/licenses/gpl-2.0.html)

**100% self-hosted WordPress license key manager and automatic update server** for commercial WordPress plugins, themes, SaaS apps, desktop tools, and digital products — with **zero SaaS fees, 0% revenue share, and zero external tracking**.

[**Install from WordPress.org**](https://wordpress.org/plugins/licenser/) · [**Product Page & Licenser Pro**](https://addonmaster.com/licenser/) · [**Documentation**](https://addonmaster.com/docs-category/licenser/) · [**Open-Source Client SDK**](https://github.com/LicenserWP/client)

---

## Why Licenser?

- **0% Revenue Share & No Artificial Caps:** Unlimited products, releases, packages, license keys, and activations — free forever under GPLv2+.
- **100% Self-Hosted & Private:** All keys, activations, customer records, and release ZIPs stay strictly on your own WordPress server. Zero phoning home or third-party tracking.
- **Language-Agnostic JSON REST API + Open PHP SDK:** License any software (Node, Python, Go, Electron, CLI, mobile) via clean JSON HTTP endpoints, or drop in `LicenserWP/client` for native one-click WordPress updates.
- **Zero-Bloat Modular Design:** Toggle integrations under **Licenser → Addons**. Disabled integrations never load their PHP files, hooks, or assets.
- **Standards-Compliant:** WCAG 2.1 AA admin & portal UI, zero inline `<script>`/`<style>` tags in PHP templates, 0 WPCS errors/warnings, and 0 WordPress Plugin Check errors/warnings.

---

## Key Features (Licenser Free)

- **Overview Dashboard & Live KPIs:** Track plugins, themes, active/expiring-soon/expired licenses, active domains, recent activations, and live public REST API status.
- **Product & Full Release History Management:** Register WordPress plugins and themes with live icon/banner previews, full release history CRUD (changelogs + protected ZIP archives), compatibility metadata, and safe archive/draft protection.
- **Flexible License Packages, Custom Key Patterns & Bulk Tools:** Define expiring or lifetime tiers with custom domain limits (or unlimited sites), build custom license key patterns (`X`, `x`, `#`, `A`, `a` tokens + prefix with live preview), bulk-generate 1–100 keys, manage activated domains, add custom metadata, and export formula-safe CSVs.
- **3-Step CSV Migration & Import (`Licenser → Migration`):** Migrate Products, Packages, and Licenses from **EDD Software Licensing**, **Appsero**, **Freemius**, or generic spreadsheets with interactive column mapping, write-free Dry-Run simulation preview, downloadable CSV templates, and an AI conversion prompt.
- **Modular WooCommerce Lite (`addons/WooLite`):** Full HPOS (`custom_order_tables`) compatibility, Simple & Variable product mapping, multi-quantity modes (`separate_keys`, `multiply_domains`, `single_legacy`), auto-suspend/restore on refund or cancel, Order Admin Meta Box, order email delivery, and a responsive My Account License Manager (`[licenser_wc_manager]`) with optional self-service domain deactivation.
- **Dark SDK Studio, API Diagnostics & Site Health:** Copy the Client SDK install command, generate ready-to-paste PHP bootstrap snippets in dark CodeMirror, test live public REST endpoints from wp-admin, and verify release ZIP storage protection (including an Nginx deny rule generator) in WordPress **Site Health**.

---

## Licenser Pro (Optional Companion Extension)

Need automated renewals, multiple storefronts, bundles, webhooks, or CI/CD release publishing? **[Licenser Pro](https://addonmaster.com/licenser/)** adds 10 modular extensions plus native EDD & SureCart store integrations cleanly on top of Licenser Free:

| Feature / Module | Licenser Free | Licenser Pro |
| --- | :---: | :---: |
| Unlimited Products, Releases, Packages & Keys | ✅ | ✅ |
| Public JSON REST API & Open-Source Client SDK | ✅ | ✅ |
| Custom Key Patterns, Bulk Generator & CSV Export | ✅ | ✅ |
| 3-Step CSV Migration (EDD, Appsero, Freemius, Generic) | ✅ | ✅ |
| WooCommerce Lite (HPOS, Multi-Qty, Auto-Suspend, My Account) | ✅ | ✅ |
| Dark SDK Studio, API Diagnostics & Site Health Checks | ✅ | ✅ |
| **Staging & Local Domain Exemptions** (wildcards + live tester) | — | ✅ |
| **Activity, Audit & Download Logs** (timelines, filters, CSV, retention) | — | ✅ |
| **Automated Expiry & Renewal Email Reminders** (templates + merge tags) | — | ✅ |
| **WooCommerce Renewals & Prorated Plan Upgrades** | — | ✅ |
| **Easy Digital Downloads** (`[licenser_edd_manager]`) & **SureCart** Integrations | — | ✅ |
| **Bundles & All-Access Passes** (multi-product & future-product unlocks) | — | ✅ |
| **Standalone Passwordless Customer Portal** (`[licenser_pro_portal]`) | — | ✅ |
| **Signed Outbound Webhooks** (HMAC-SHA256, 10 events, delivery logs) | — | ✅ |
| **Scoped External API Keys & GitHub Actions CI/CD Publishing** | — | ✅ |
| **Client SDK Insights & Uninstall Feedback** (privacy-first, no PII/IP) | — | ✅ |
| **Roles & Permissions** (`Licenser Support Agent` role) | — | ✅ |

👉 [**Explore Licenser Pro at addonmaster.com/licenser**](https://addonmaster.com/licenser/)

---

## Quick Start (WordPress Client SDK)

1. Install **Licenser** on your licensing site directly from [WordPress.org](https://wordpress.org/plugins/licenser/).
2. Bundle the open-source client library inside your commercial plugin or theme folder:
   ```sh
   git clone https://github.com/LicenserWP/client.git licenser
   ```
3. Paste the pre-filled bootstrap snippet from **Licenser → SDK Studio**:
   ```php
   <?php
   function my_plugin_licenser_client_init() {
   	if ( ! class_exists( 'Licenser\\Client' ) ) {
   		require_once __DIR__ . '/licenser/src/Client.php';
   	}

   	$client = new Licenser\Client(
   		'YOUR-PRODUCT-UUID',
   		'My Plugin',
   		__FILE__,
   		'https://your-license-server.com'
   	);

   	$license = $client->license();
   	$license->add_settings_page( [
   		'type'        => 'submenu',
   		'menu_title'  => 'License',
   		'page_title'  => 'My Plugin License',
   		'menu_slug'   => 'my_plugin_settings',
   		'parent_slug' => 'options-general.php',
   	] );

   	$client->updater()->init( $client );
   }
   add_action( 'init', 'my_plugin_licenser_client_init' );
   ```

---

## Public REST API (`licenser/v1`)

Compatible with `LicenserWP/client` v2.0.1 and any HTTP client (Node.js, Python, Go, Electron, CLI, mobile):

| Method & Route | Purpose |
| --- | --- |
| `GET /wp-json/licenser/v1/public/ping` | Server heartbeat & Site Health reachability check |
| `POST /wp-json/licenser/v1/public/products/{uuid}` | WordPress plugin/theme update & info check |
| `POST /wp-json/licenser/v1/public/license/{uuid}/{check\|activate\|deactivate}` | License validation, activation, and slot release |
| `GET /wp-json/licenser/v1/public/products/download/{uuid}?license_key=...` | License-authenticated release ZIP download |

---

## Documentation & Developer Resources

- **Official User & Developer Docs:** [addonmaster.com/docs/](https://addonmaster.com/docs-category/licenser/)
- **Architecture & Internals:** [`docs/architecture.md`](docs/architecture.md)
- **REST API, Hooks & SDK Contract:** [`docs/integrations.md`](docs/integrations.md)
- **CSV Migration Guide & Templates:** [`docs/migrations/README.md`](docs/migrations/README.md)
- **WordPress.org Review Standards:** [`docs/wporg-review-standards.md`](docs/wporg-review-standards.md)

---

## Development & Verification

```sh
# 1. PHP & JS syntax lint
find . -type f -name '*.php' -not -path './.git/*' -not -path './vendor/*' -exec php -l {} \;
find . -type f -name '*.js' -not -path './.git/*' -not -path './vendor/*' -exec node --check {} \;

# 2. WordPress Coding Standards (WPCS)
"$HOME/.config/composer/vendor/bin/phpcs" --standard=phpcs.xml

# 3. Unit tests (migration, key patterns, SDK studio, release packaging)
python3 -B -m unittest discover -s tests -p 'test_*.py' -v

# 4. WordPress Plugin Check (from your WP install)
wp plugin check licenser --include-experimental
```

## License

GPLv2 or later — see [https://www.gnu.org/licenses/gpl-2.0.html](https://www.gnu.org/licenses/gpl-2.0.html).
