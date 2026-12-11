#!/usr/bin/env python3
"""Isolated PHP unit tests for Beta/RC release channels and public renewal URL hooks in Licenser Free."""
import json
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]


def run_php(snippet):
    harness = r'''<?php
define('ABSPATH', __DIR__ . '/');
define('DAY_IN_SECONDS', 86400);
define('HOUR_IN_SECONDS', 3600);
define('LICENSER_VERSION', '1.0.9');

$GLOBALS['licenser_test_filters'] = [];
$GLOBALS['licenser_test_actions'] = [];
$GLOBALS['licenser_test_transients'] = [];

function add_filter($tag, $cb, $prio = 10, $args = 1) {
    $GLOBALS['licenser_test_filters'][$tag][$prio][] = $cb;
}
function apply_filters($tag, $value, ...$args) {
    if (!empty($GLOBALS['licenser_test_filters'][$tag])) {
        ksort($GLOBALS['licenser_test_filters'][$tag]);
        foreach ($GLOBALS['licenser_test_filters'][$tag] as $cbs) {
            foreach ($cbs as $cb) {
                $value = $cb($value, ...$args);
            }
        }
    }
    return $value;
}
function add_action($tag, $cb, $prio = 10, $args = 1) {
    add_filter($tag, $cb, $prio, $args);
}
function do_action($tag, ...$args) {
    $GLOBALS['licenser_test_actions'][] = [$tag, $args];
    if (!empty($GLOBALS['licenser_test_filters'][$tag])) {
        ksort($GLOBALS['licenser_test_filters'][$tag]);
        foreach ($GLOBALS['licenser_test_filters'][$tag] as $cbs) {
            foreach ($cbs as $cb) {
                $cb(...$args);
            }
        }
    }
}
function __($text, $domain = '') { return (string) $text; }
function esc_html($text) { return htmlspecialchars((string) $text, ENT_QUOTES, 'UTF-8'); }
function esc_sql($s) { return (string) $s; }
function sanitize_key($key) { return preg_replace('/[^a-z0-9_\-]/', '', strtolower((string) $key)); }
function sanitize_text_field($str) { return trim(strip_tags((string) $str)); }
function sanitize_title($str) { return trim(preg_replace('/[^a-z0-9-]+/', '-', strtolower((string) $str)), '-'); }
function sanitize_file_name($name) { return preg_replace('/[^A-Za-z0-9._-]/', '-', basename((string) $name)); }
function sanitize_sql_orderby($sql) { return (string) $sql; }
function absint($val) { return abs((int) $val); }
function wp_kses_post($html) { return (string) $html; }
function wp_json_encode($v) { return json_encode($v); }
function wp_parse_url($url, $component = -1) { return parse_url($url, $component); }
function wp_parse_args($args, $defaults = []) {
    return array_merge($defaults, is_array($args) ? $args : []);
}
function trailingslashit($s) { return rtrim((string) $s, '/\\') . '/'; }
function untrailingslashit($s) { return rtrim((string) $s, '/\\'); }
function home_url($path = '/') { return 'https://portal.example.test/' . ltrim((string) $path, '/'); }
function rest_url($path = '') { return 'https://portal.example.test/wp-json/' . ltrim((string) $path, '/'); }
function is_ssl() { return true; }
function wp_date($fmt, $ts = null) { return gmdate($fmt, $ts ?? time()); }
function set_url_scheme($url, $scheme = null) { return preg_replace('#^https?://#i', $scheme . '://', (string) $url); }
function wp_upload_dir() { return ['basedir' => sys_get_temp_dir(), 'baseurl' => 'https://portal.example.test/wp-content/uploads']; }
function esc_url_raw($url, $protocols = null) {
    $url = trim((string) $url);
    if (is_array($protocols)) {
        $scheme = strtolower((string) parse_url($url, PHP_URL_SCHEME));
        if (!in_array($scheme, $protocols, true)) {
            return '';
        }
    }
    return filter_var($url, FILTER_SANITIZE_URL) ?: '';
}
function wp_http_validate_url($url) { return (bool) preg_match('#^https?://#i', (string) $url); }
function add_query_arg($args, $url = '') {
    if (!is_array($args)) {
        $args = [$args => $url];
        $url = func_get_arg(2);
    }
    $sep = strpos($url, '?') === false ? '?' : '&';
    return $url . $sep . http_build_query($args);
}
function get_transient($key) { return $GLOBALS['licenser_test_transients'][$key] ?? false; }
function set_transient($key, $val, $ttl = 0) { $GLOBALS['licenser_test_transients'][$key] = $val; return true; }
function delete_transient($key) { unset($GLOBALS['licenser_test_transients'][$key]); return true; }
function rest_ensure_response($data) { return $data; }
function is_wp_error($thing) { return $thing instanceof WP_Error; }

class WP_Error {
    public $code;
    public $message;
    public $data;
    public function __construct($code = '', $message = '', $data = '') {
        $this->code = $code;
        $this->message = $message;
        $this->data = $data;
    }
    public function get_error_code() { return $this->code; }
    public function get_error_message() { return $this->message; }
    public function get_error_data() { return $this->data; }
}
class WP_REST_Controller {
    protected $namespace;
    protected $rest_base;
}
class WP_REST_Server {
    const READABLE = 'GET';
    const CREATABLE = 'POST';
    const DELETABLE = 'DELETE';
}
class WP_REST_Request {
    private $params;
    public function __construct($params = []) { $this->params = $params; }
    public function get_param($key) { return $this->params[$key] ?? null; }
    public function get_params() { return $this->params; }
}
class WP_REST_Response {
    public $data;
    public $status;
    public function __construct($data = null, $status = 200) { $this->data = $data; $this->status = $status; }
}

class InMemoryWpdb {
    public $prefix = 'wp_';
    public $options = 'wp_options';
    public $licenser_products = 'wp_licenser_products';
    public $licenser_product_releases = 'wp_licenser_product_releases';
    public $licenser_license_packages = 'wp_licenser_license_packages';
    public $licenser_licenses = 'wp_licenser_licenses';
    public $licenser_license_domains = 'wp_licenser_license_domains';
    public $licenser_license_meta = 'wp_licenser_license_meta';
    public $insert_id = 0;
    public $releases = [];
    public $licenses = [];
    public $domains = [];
    public $products = [];

    public function esc_like($s) { return $s; }
    public function prepare($query, ...$args) {
        return ['sql' => $query, 'args' => $args];
    }
    public function insert($table, $data) {
        if ($table === $this->licenser_product_releases) {
            $id = count($this->releases) + 1;
            $row = (object) array_merge(['id' => $id], $data);
            $this->releases[$id] = $row;
            $this->insert_id = $id;
            return 1;
        }
        if ($table === $this->licenser_license_domains) {
            $id = count($this->domains) + 1;
            $row = (object) array_merge(['id' => $id], $data);
            $this->domains[$id] = $row;
            $this->insert_id = $id;
            return 1;
        }
        return 1;
    }
    public function update($table, $data, $where) {
        if ($table === $this->licenser_product_releases && isset($where['id'], $this->releases[$where['id']])) {
            foreach ($data as $k => $v) { $this->releases[$where['id']]->$k = $v; }
            return 1;
        }
        return 1;
    }
    public function get_col($q) { return []; }
    public function get_var($q) {
        $sql = is_array($q) ? $q['sql'] : $q;
        $args = is_array($q) ? $q['args'] : [];
        if (strpos($sql, $this->licenser_products) !== false && strpos($sql, 'SELECT uuid') !== false) {
            $pid = (int) ($args[0] ?? 0);
            return $this->products[$pid]->uuid ?? '';
        }
        if (strpos($sql, 'COUNT(*)') !== false && strpos($sql, $this->licenser_license_domains) !== false) {
            return count($this->domains);
        }
        return 0;
    }
    public function get_results($q) {
        $sql = is_array($q) ? $q['sql'] : $q;
        $args = is_array($q) ? $q['args'] : [];
        if (strpos($sql, $this->licenser_product_releases) !== false) {
            $pid = (int) ($args[0] ?? 0);
            $rows = array_values(array_filter($this->releases, static function ($r) use ($pid, $sql) {
                if ((int) $r->product_id !== $pid) {
                    return false;
                }
                $ch = (string) ($r->channel ?? 'stable');
                if (strpos($sql, "channel = 'rc'") !== false) {
                    return $ch === 'rc';
                }
                if (strpos($sql, "channel IN ( 'beta', 'rc' )") !== false) {
                    return in_array($ch, ['beta', 'rc'], true);
                }
                return true;
            }));
            usort($rows, static function ($a, $b) { return $b->id <=> $a->id; });
            return $rows;
        }
        return [];
    }
    public function get_row($q) {
        $sql = is_array($q) ? $q['sql'] : $q;
        $args = is_array($q) ? $q['args'] : [];
        if (strpos($sql, $this->licenser_product_releases) !== false) {
            $rows = $this->releases;
            if (strpos($sql, "channel = 'stable'") !== false && strpos($sql, 'WHERE product_id = %d AND') !== false) {
                $pid = (int) $args[0];
                $rows = array_filter($rows, static function ($r) use ($pid) {
                    $ch = (string) ($r->channel ?? 'stable');
                    return (int) $r->product_id === $pid && ($ch === 'stable' || $ch === '');
                });
            } elseif (strpos($sql, 'WHERE product_id = %d') !== false) {
                $pid = (int) $args[0];
                $has_ver = (int) ($args[1] ?? 0);
                $ver = (string) ($args[2] ?? '');
                $has_ch = (int) ($args[3] ?? 0);
                $ch = (string) ($args[4] ?? '');
                $rows = array_filter($rows, static function ($r) use ($pid, $has_ver, $ver, $has_ch, $ch) {
                    if ((int) $r->product_id !== $pid) return false;
                    if ($has_ver && (string) $r->version !== $ver) return false;
                    if ($has_ch && (string) ($r->channel ?? 'stable') !== $ch) return false;
                    return true;
                });
            } else {
                $id = (int) $args[0];
                $rows = isset($rows[$id]) ? [$rows[$id]] : [];
            }
            $rows = array_values($rows);
            usort($rows, static function ($a, $b) { return $b->id <=> $a->id; });
            return $rows[0] ?? null;
        }
        if (strpos($sql, $this->licenser_licenses) !== false) {
            $needle = $args[0] ?? null;
            foreach ($this->licenses as $lic) {
                if (strpos($sql, 'license_key = %s') !== false && $lic->license_key === (string) $needle) {
                    return clone $lic;
                }
                if (strpos($sql, 'WHERE id = %d') !== false && (int) $lic->id === (int) $needle) {
                    return clone $lic;
                }
            }
            return null;
        }
        if (strpos($sql, $this->licenser_license_domains) !== false) {
            return null;
        }
        return null;
    }
}

$wpdb = new InMemoryWpdb();

require_once __DIR__ . '/includes/traits/SingletonTraitSelf.php';
require_once __DIR__ . '/includes/functions.php';
require_once __DIR__ . '/includes/models/Product.php';
require_once __DIR__ . '/includes/models/ProductRelease.php';
require_once __DIR__ . '/includes/models/License.php';
require_once __DIR__ . '/includes/models/License_Meta.php';
require_once __DIR__ . '/includes/controllers/RestController.php';
require_once __DIR__ . '/includes/controllers/License.php';
require_once __DIR__ . '/includes/controllers/Product.php';
require_once __DIR__ . '/includes/Api/Public_Apis.php';
''' + snippet
    res = subprocess.run(['php'], input=harness, cwd=ROOT, text=True, capture_output=True)
    if res.returncode != 0:
        raise AssertionError(f'PHP exited {res.returncode}\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}')
    return json.loads(res.stdout)


class ReleaseChannelAndRenewalTests(unittest.TestCase):
    def test_channel_resolution_respects_stable_beta_rc_and_semver_order(self):
        out = run_php(r'''
$rel = \Licenser\Models\ProductRelease::instance();
$rel->create(['product_id' => 10, 'version' => '1.0.0', 'channel' => 'stable', 'download_link' => 'https://cdn.example.test/1.0.0.zip']);
$rel->create(['product_id' => 10, 'version' => '1.1.0-beta.1', 'channel' => 'beta', 'download_link' => 'https://cdn.example.test/1.1.0-beta.1.zip']);
$rel->create(['product_id' => 10, 'version' => '1.1.0-rc.1', 'channel' => 'rc', 'download_link' => 'https://cdn.example.test/1.1.0-rc.1.zip']);
$rel->create(['product_id' => 10, 'version' => '1.2.0-beta.1', 'channel' => 'beta', 'download_link' => 'https://cdn.example.test/1.2.0-beta.1.zip']);

$r1 = [
    'normalize_invalid' => \Licenser\Models\ProductRelease::normalize_channel('nightly'),
    'stable'            => $rel->get_stable(10)->version,
    'latest_stable'     => $rel->get_latest_for_channel(10, 'stable')->version,
    'latest_rc'         => $rel->get_latest_for_channel(10, 'rc')->version,
    'latest_beta'       => $rel->get_latest_for_channel(10, 'beta')->version,
    'prerelease_any'    => $rel->get_latest_prerelease(10)->version,
];

// Now publish Stable 2.0.0: beta/rc users must receive 2.0.0 (no downgrade to older prereleases).
$rel->create(['product_id' => 10, 'version' => '2.0.0', 'channel' => 'stable', 'download_link' => 'https://cdn.example.test/2.0.0.zip']);

$r2 = [
    'stable'         => $rel->get_stable(10)->version,
    'latest_beta'    => $rel->get_latest_for_channel(10, 'beta')->version,
    'latest_rc'      => $rel->get_latest_for_channel(10, 'rc')->version,
    'prerelease_any' => $rel->get_latest_prerelease(10),
];

echo json_encode(['before_2' => $r1, 'after_2' => $r2]);
''')
        self.assertEqual(out['before_2']['normalize_invalid'], 'stable')
        self.assertEqual(out['before_2']['stable'], '1.0.0')
        self.assertEqual(out['before_2']['latest_stable'], '1.0.0')
        self.assertEqual(out['before_2']['latest_rc'], '1.1.0-rc.1')
        self.assertEqual(out['before_2']['latest_beta'], '1.2.0-beta.1')
        self.assertEqual(out['before_2']['prerelease_any'], '1.2.0-beta.1')

        self.assertEqual(out['after_2']['stable'], '2.0.0')
        self.assertEqual(out['after_2']['latest_beta'], '2.0.0')
        self.assertEqual(out['after_2']['latest_rc'], '2.0.0')
        self.assertIsNone(out['after_2']['prerelease_any'])

    def test_public_updater_payload_serves_channel_specific_version_and_download_url(self):
        out = run_php(r'''
$rel = \Licenser\Models\ProductRelease::instance();
$rel->create(['product_id' => 7, 'version' => '1.4.0', 'channel' => 'stable', 'changelog' => '<p>Stable fix</p>', 'download_link' => 'https://cdn.example.test/1.4.0.zip']);
$rel->create(['product_id' => 7, 'version' => '1.5.0-beta.2', 'channel' => 'beta', 'changelog' => '<p>Beta feature</p>', 'download_link' => 'https://cdn.example.test/1.5.0-beta.2.zip']);

$product = (object) [
    'id'             => 7,
    'uuid'           => 'uuid-7',
    'name'           => 'Demo Plugin',
    'slug'           => 'demo-plugin',
    'product_type'   => 'plugin',
    'homepage_url'   => 'https://example.test',
    'icon_url'       => '',
    'banners'        => ['low' => '', 'high' => ''],
    'tested'         => '6.8',
    'requires_php'   => '7.4',
    'requires'       => '5.8',
    'description'    => 'Desc',
    'author_name'    => 'AddonMaster',
    'status'         => 'active',
    'stable_release' => $rel->get_stable(7),
];

$api = new \Licenser\Api\Public_Apis();
$stable_resp = $api->prepare_response_for_plugin($product, new WP_REST_Request(['license_key' => 'KEY-1', 'url' => 'https://site.test']));
$beta_resp   = $api->prepare_response_for_plugin($product, new WP_REST_Request(['license_key' => 'KEY-1', 'url' => 'https://site.test', 'channel' => 'beta']));
$flag_resp   = $api->prepare_response_for_plugin($product, new WP_REST_Request(['license_key' => 'KEY-1', 'url' => 'https://site.test', 'beta' => '1']));

echo json_encode(['stable' => $stable_resp, 'beta' => $beta_resp, 'flag' => $flag_resp]);
''')
        self.assertEqual(out['stable']['new_version'], '1.4.0')
        self.assertEqual(out['stable']['channel'], 'stable')
        self.assertNotIn('channel=beta', out['stable']['download_link'])

        self.assertEqual(out['beta']['new_version'], '1.5.0-beta.2')
        self.assertEqual(out['beta']['channel'], 'beta')
        self.assertIn('(Beta)', out['beta']['sections']['changelog'])
        self.assertIn('version=1.5.0-beta.2', out['beta']['download_link'])
        self.assertIn('channel=beta', out['beta']['download_link'])

        self.assertEqual(out['flag']['new_version'], '1.5.0-beta.2')
        self.assertEqual(out['flag']['channel'], 'beta')

    def test_license_public_responses_expose_validated_renewal_url_for_expiring_and_expired_only(self):
        out = run_php(r'''
global $wpdb;
$wpdb->licenses = [
    (object) [
        'id' => 1, 'status' => 1, 'license_key' => 'EXPIRING-KEY', 'product_id' => 10,
        'is_lifetime' => 0, 'domain_limit' => 3, 'end_date' => gmdate('Y-m-d H:i:s', time() + 5 * DAY_IN_SECONDS),
    ],
    (object) [
        'id' => 2, 'status' => 1, 'license_key' => 'EXPIRED-KEY', 'product_id' => 10,
        'is_lifetime' => 0, 'domain_limit' => 3, 'end_date' => gmdate('Y-m-d H:i:s', time() - 5 * DAY_IN_SECONDS),
    ],
    (object) [
        'id' => 3, 'status' => 1, 'license_key' => 'LIFETIME-KEY', 'product_id' => 10,
        'is_lifetime' => 1, 'domain_limit' => 0, 'end_date' => null,
    ],
    (object) [
        'id' => 4, 'status' => 1, 'license_key' => 'XSS-URL-KEY', 'product_id' => 10,
        'is_lifetime' => 0, 'domain_limit' => 1, 'end_date' => gmdate('Y-m-d H:i:s', time() - 2 * DAY_IN_SECONDS),
    ],
];

add_filter('licenser_license_renewal_url', static function ($url, $license) {
    if ($license->license_key === 'XSS-URL-KEY') {
        return 'javascript:alert(1)';
    }
    return 'https://store.example.test/renew?key=' . rawurlencode($license->license_key);
}, 10, 2);

$ctrl = \Licenser\Controllers\License::instance();
echo json_encode([
    'expiring'       => $ctrl->check_public(['license_key' => 'EXPIRING-KEY', 'product_id' => 10, 'url' => 'https://client.test']),
    'expired'        => $ctrl->check_public(['license_key' => 'EXPIRED-KEY', 'product_id' => 10, 'url' => 'https://client.test']),
    'wrong_product'  => $ctrl->check_public(['license_key' => 'EXPIRED-KEY', 'product_id' => 99, 'url' => 'https://client.test']),
    'lifetime'       => $ctrl->check_public(['license_key' => 'LIFETIME-KEY', 'product_id' => 10, 'url' => 'https://client.test']),
    'xss_rejected'   => $ctrl->check_public(['license_key' => 'XSS-URL-KEY', 'product_id' => 10, 'url' => 'https://client.test']),
]);
''')
        self.assertTrue(out['expiring']['success'])
        self.assertEqual(out['expiring']['renewal_url'], 'https://store.example.test/renew?key=EXPIRING-KEY')

        self.assertFalse(out['expired']['success'])
        self.assertEqual(out['expired']['error_code'], 'expired_license')
        self.assertEqual(out['expired']['renewal_url'], 'https://store.example.test/renew?key=EXPIRED-KEY')

        self.assertFalse(out['wrong_product']['success'])
        self.assertEqual(out['wrong_product']['error_code'], 'invalid_product')
        self.assertNotIn('renewal_url', out['wrong_product'])

        self.assertTrue(out['lifetime']['success'])
        self.assertNotIn('renewal_url', out['lifetime'])

        self.assertFalse(out['xss_rejected']['success'])
        self.assertNotIn('renewal_url', out['xss_rejected'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
