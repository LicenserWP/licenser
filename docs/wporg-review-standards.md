# WordPress.org Plugin Review Standards & AI Audit Checklist

Every AI agent reviewing, modifying, or packaging **Licenser** for WordPress.org MUST run through this checklist in addition to WPCS and WordPress Plugin Check (PCP). It consolidates the official WordPress.org Plugin Directory guidelines with concrete issues caught during Licenser's WordPress.org review cycles so regressions are never reintroduced.

---

## 1. Official WordPress.org References

- **Detailed Plugin Guidelines (Rules 1–18):** https://developer.wordpress.org/plugins/wordpress-org/detailed-plugin-guidelines/
- **Plugin Security Handbook:** https://developer.wordpress.org/plugins/security/
- **Nonces:** https://developer.wordpress.org/apis/security/nonces/
- **When to Use Nonces:** https://developer.wordpress.org/news/2023/08/understand-and-use-wordpress-nonces-properly/#when-to-use-nonces
- **Escaping Data:** https://developer.wordpress.org/apis/security/escaping/
- **Sanitizing Data:** https://developer.wordpress.org/apis/security/sanitizing/
- **Determining Plugin & Content Directories:** https://developer.wordpress.org/plugins/plugin-basics/determining-plugin-and-content-directories/
- **Plugin Check (PCP):** https://wordpress.org/plugins/plugin-check/
- **Readme Validator:** https://wordpress.org/plugins/developers/readme-validator/

---

## 2. Code Security Baseline (Zero Tolerance)

These are the #1 causes of WordPress.org review rejections and delays:

### 2.1 Nonces & User Permissions Before Processing Requests
- **Never skip explicit nonce or capability checks** by assuming a host plugin (such as WooCommerce's `woocommerce_process_product_meta` or `woocommerce_save_product_variation`) already verified them. Always emit your own `wp_nonce_field()` and verify both `current_user_can()` and `wp_verify_nonce()` / `check_admin_referer()` / `check_ajax_referer()` directly inside your handler.
- **Verify nonces BEFORE reading state-changing `$_POST` / `$_REQUEST` fields** (e.g., check `if ( ! isset( $_POST['_wpnonce'] ) ) { return; }` and call `check_admin_referer()` before parsing bulk action parameters in `WP_List_Table` handlers).
- **Keep `phpcs:ignore WordPress.Security.NonceVerification.Missing` at `0` occurrences** across the entire plugin. Only read-only view/filter `$_GET` parameters may use `NonceVerification.Recommended` with an inline justification.
- **REST API endpoints:** All admin/write routes must define explicit `permission_callback` checking `current_user_can()`. Public routes (`__return_true`) must never expose non-public records (e.g., `draft` or `trash` products must return `404` on both lookup and download routes) and must validate product ownership, active status, license status, expiry, and domain state before returning data or streaming downloads.
- **Never rely on `is_admin()` alone** as a permission check.

### 2.2 Input Sanitization & Validation
- Always `wp_unslash()` superglobals (`$_GET`, `$_POST`, `$_REQUEST`, `$_SERVER`) before sanitizing.
- Use context-appropriate sanitizers: `sanitize_text_field()`, `sanitize_key()`, `sanitize_title()`, `absint()`, `sanitize_email()`, `esc_url_raw()`, `wp_kses_post()`, `wp_parse_id_list()`.
- Validate types, bounds, enums, and ownership (e.g., verify a license belongs to the requested product or a customer owns the WooCommerce order before modifying activations).

### 2.3 Late Context-Specific Escaping (PHP & JS)
- Escape all PHP output at render time: `esc_html()`, `esc_attr()`, `esc_url()`, `wp_kses_post()`, `esc_html_e()`, `esc_attr_e()`.
- **JavaScript attribute escaping:** Never use `$('<div>').text(str).html()` as an attribute escaper — it does **not** escape `"` or `'`. Always escape `&`, `<`, `>`, `"`, and `'` explicitly in JS `escapeHtml()` helpers before interpolating into HTML attributes or `<template>` strings.
- Zero inline `<script>` or `<style>` tags in PHP templates; enqueue all JS/CSS via `wp_enqueue_script()` / `wp_enqueue_style()`.

### 2.4 Prepared SQL & Safe Local File Access
- Use `$wpdb->prepare()` for all dynamic query values and strict allowlists for SQL identifiers (`ORDER BY`, `ORDER`, column lists).
- For any local file streaming (`readfile()`), resolve with `realpath()`, enforce a trailing `DIRECTORY_SEPARATOR` on the allowed directory boundary (`wp_upload_dir()['basedir']`, filterable via `licenser_allowed_download_dirs`), and reject dotfiles (`.htaccess`, `.env`) and sensitive/executable extensions (`.php*`, `.phtml`, `.phar`, `.ini`, `.sql`, `.log`).
- Include `if ( ! defined( 'ABSPATH' ) ) { exit; }` at the top of every PHP file.

---

## 3. Determining Files, Directories & URLs Correctly

WordPress installs may use plain permalinks, custom REST prefixes (`rest_url_prefix`), or custom `WP_CONTENT_DIR` / `WP_CONTENT_URL` paths.

- **Never hardcode `/wp-json/`** in PHP or JS URL builders. Always use `rest_url()` (e.g., `rest_url( 'licenser/v1/public/...' )`).
- **Never hardcode `/wp-content`** or map uploads URLs under `ABSPATH` / `WP_CONTENT_DIR`. Always match **both `https://` and `http://` schemes** (via `set_url_scheme()`) against `wp_upload_dir()['baseurl']` -> `wp_upload_dir()['basedir']`, and derive relative uploads paths via `wp_parse_url( $wp_uploads_url, PHP_URL_PATH )`.
- **Use WordPress path/URL helpers everywhere:**
  - Plugin files/URLs: `plugin_dir_path()`, `plugin_dir_url()`, `plugins_url()`
  - Uploads & runtime writes: `wp_upload_dir()` (never write runtime files inside the plugin directory; write protective `index.php`/`.htaccess` via `WP_Filesystem` only inside `uploads/license-manager/`).

---

## 4. Hook & Upload Lifecycle Hygiene

- **Never use site-wide options or timed transients to toggle global WordPress filters** such as `upload_dir`. A lingering transient (even per-user) can hijack unrelated uploads in another tab or leave `upload_dir` attached longer than intended.
- **Scope upload directory overrides strictly to the individual HTTP upload request:**
  - Use a dedicated `wp.media` frame (`releaseFileFrame`) for release archives, separate from normal image pickers (`mediaFileFrame`).
  - Pass per-request Plupload `multipart_params` (`licenser_release_upload=1` + `licenser_upload_nonce`).
  - In `wp_handle_upload_prefilter`, verify capability + param + nonce on that exact request, attach `upload_dir`, and **immediately remove** the `upload_dir` filter inside `wp_handle_upload` (`remove_filter`).

---

## 5. Naming, Trademarks, Licensing & Metadata

### 5.1 Plugin Name, Slug & Trademarks (Guideline #17)
- **Distinctive & descriptive:** Avoid generic single-word names/slugs that could be confused with other plugins; pair brand identity with clear functionality.
- **Respect trademarks & project names:**
  - Do not start a plugin name or slug with a third-party trademark you do not own (e.g., never `WooCommerce ...`).
  - Do not use altered trademark blends/portmanteaus (e.g., `*Press`, `WP*` implying affiliation).
  - Reference third-party platforms only at the end after `"for"` or `"with"` (e.g., `... for WooCommerce`) so non-affiliation is explicit.
  - Check usernames, contributor display names, plugin URLs, icons, and banners for trademark issues as well.
- **Slug permanence:** WordPress.org derives the initial permalink/slug from `Plugin Name` on first upload; once approved, slugs **cannot** be changed. Changing the display name alone during review does **not** change the slug — any slug change must be explicitly requested in the review email thread.

### 5.2 License & Header Consistency (Guidelines #1, #15)
- `License:` and `License URI:` in `licenser.php`, `readme.txt`, and `README.md` (`GPLv2 or later` / `https://www.gnu.org/licenses/gpl-2.0.html`) **must exactly match** the bundled `LICENSE` file text (GNU GPL Version 2 — never ship a GPLv3 `LICENSE` file with a GPLv2 header).
- `Plugin Name:` in `licenser.php` and `=== ... ===` in `readme.txt` **must match exactly** (Plugin Check flags `mismatched_plugin_name`).
- Keep `Version:` in `licenser.php`, `Licenser::VERSION`, and `Stable tag:` in `readme.txt` identical, and **always increment** the version for every new release or review re-upload.
- Confirm `Tested up to` matches a real current WordPress major.minor release, short description is `<= 150` characters, and all `Contributors:` exist as valid WordPress.org usernames.

---

## 6. WordPress.org Directory Guidelines (Rules 1–18 Quick Audit)

Check every release against these non-negotiable directory rules:

1. **GPLv2+ compatibility (#1):** All plugin code and bundled libraries must be GPLv2+ compatible with intact license notices.
2. **Human-readable source (#4):** Never ship minified-only JS/CSS without full readable source; no obfuscated code.
3. **No trialware / crippled paywalls (#5):** Free plugin features must work completely without artificial time limits, license gates, or locked-out local code.
4. **No unauthorized tracking / phone-home (#7):** No telemetry, analytics, or external requests without explicit opt-in and clear disclosure in `readme.txt` (including service URL, data sent, Terms, and Privacy Policy). Licenser is 100% self-hosted.
5. **No remote executable code (#8):** Never download/execute remote PHP/JS from third-party servers.
6. **No forced frontend links or spam (#10, #12):** No "Powered by" links on public pages without opt-in; no keyword stuffing in `readme.txt`.
7. **No admin dashboard hijacking (#11):** Keep notices dismissible and admin assets scoped strictly to Licenser (and relevant WooCommerce product/order) screens.
8. **Use WordPress core libraries (#13):** Use bundled `jquery`, `jquery-ui-datepicker`, `wp-codemirror`, `wp-media`, etc. — no external CDNs for plugin scripts/styles.
9. **Clean, complete release ZIP (#3, #16):** Exclude `.git`, `.github`, `.wordpress`, `docs`, `scripts`, `tests`, `.gitignore`, `.distignore`, `.DS_Store`, `AGENTS.md`, `phpcs.xml`, `composer.lock`, and `README.md` (which links to excluded `docs/`). Keep `.github/release-files.txt` and `.distignore` aligned.

---

## 7. Mandatory AI Pre-Submission Verification Commands

Run this full suite from `licenser/` before recommending a WordPress.org submission or release ZIP:

```sh
# 1. Static pattern scan (must return 0 matches)
grep -rnE "wp-json|wp-content|NonceVerification\.Missing|licenser_media_frame_state" \
  --include="*.php" --include="*.js" . --exclude-dir=vendor --exclude-dir=tests --exclude-dir=docs

# 2. Direct-access ABSPATH guard & zero inline <script>/<style> tags
for f in $(find . -name '*.php' -not -path './vendor/*' -not -path './tests/*'); do
  grep -q "ABSPATH" "$f" || echo "MISSING ABSPATH: $f"
done
grep -rnE '<(script|style)\b' --include="*.php" . --exclude-dir=vendor --exclude-dir=tests

# 3. License consistency check (header, readme, and bundled LICENSE must agree)
head -n 3 LICENSE && grep -E "License:" licenser.php readme.txt

# 4. WPCS / PHPCS (0 errors, 0 warnings across all PHP files)
"$HOME/.config/composer/vendor/bin/phpcs" --parallel=1

# 5. JS syntax check
find assets addons -name '*.js' -exec node --check {} \;

# 6. All Python unit tests (import, key patterns, SDK generator, release pipeline)
python3 -B -m unittest discover -s tests -p 'test_*.py' -v

# 7. Deterministic ZIP build & packaged PHP syntax lint
rm -rf /tmp/licenser-build
python3 scripts/release.py build --output /tmp/licenser-build
python3 scripts/lint_package.py /tmp/licenser-build/licenser

# 8. WordPress Plugin Check (PCP) on the exact packaged file set (0 errors, 0 warnings)
PHP_SOCK="/Users/akshuvo/Library/Application Support/Local/run/vq5NUpMTM/mysql/mysqld.sock"
php -d "mysqli.default_socket=$PHP_SOCK" "$(which wp)" \
  --path="/Users/akshuvo/Local Sites/addonmaster-portal/app/public" \
  plugin check licenser --include-experimental \
  --exclude-directories=".git,.github,.wordpress,docs,scripts,tests" \
  --exclude-files=".gitignore,.distignore,AGENTS.md,README.md,phpcs.xml,composer.lock" \
  --format=table

# 9. Live local WordPress smoke test
php -d "mysqli.default_socket=$PHP_SOCK" "$(which wp)" \
  --path="/Users/akshuvo/Local Sites/addonmaster-portal/app/public" \
  eval-file "$PWD/tests/smoke.php"
```

When replying to a WordPress.org Plugins Team review thread after uploading a corrected ZIP: keep the email **short, direct, and clear** — do not list every code change (the team re-reviews the entire plugin from scratch), and only include context or explicit slug requests that help the reviewer.
