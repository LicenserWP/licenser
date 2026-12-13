#!/usr/bin/env python3
"""Isolated PHP unit tests for WP-CLI commands (`wp licenser ...`)."""
import json
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]


def run_cli_php(body):
    harness = r'''<?php
namespace WP_CLI {
    class Dummy {}
}
namespace {
    define('ABSPATH', getcwd() . '/');
    define('WP_CLI', true);
    define('DAY_IN_SECONDS', 86400);
    define('FS_CHMOD_FILE', 0644);

    class WP_CLI {
        public static $commands = [];
        public static $lines = [];
        public static $successes = [];
        public static $errors = [];
        public static function add_command($name, $cb) { self::$commands[$name] = $cb; }
        public static function line($msg) { self::$lines[] = (string) $msg; }
        public static function success($msg) { self::$successes[] = (string) $msg; }
        public static function error($msg) { self::$errors[] = (string) $msg; }
    }

    function __($t, $d = '') { return $t; }
    function absint($v) { return abs((int) $v); }
    function sanitize_key($k) { return preg_replace('/[^a-z0-9_\-]/', '', strtolower((string) $k)); }
    function sanitize_text_field($s) { return trim(strip_tags((string) $s)); }
    function sanitize_email($s) { return filter_var(trim((string) $s), FILTER_VALIDATE_EMAIL) ? trim((string) $s) : ''; }
    function esc_url_raw($u) { return trim((string) $u); }
    function wp_json_encode($v, $flags = 0) { return json_encode($v, $flags); }
    function licenser_date($fmt, $ts = null) { return gmdate($fmt, null === $ts ? time() : $ts); }
    $cache_cleared = 0;
    function licenser_delete_cache() { global $cache_cleared; $cache_cleared++; }
    function do_action($hook, ...$args) { global $fired_actions; $fired_actions[] = [$hook, $args]; }
    $fired_actions = [];

    $written_files = [];
    class FakeFilesystem {
        public function put_contents($path, $contents) { global $written_files; $written_files[$path] = $contents; return true; }
    }
    $wp_filesystem = new FakeFilesystem();
    function WP_Filesystem() { return true; }
}

namespace Licenser\Models {
    class Product {
        public static $rows = [];
        public static function instance() { return new self(); }
        public function get($id, $args = []) {
            $by = $args['get_by'] ?? 'id';
            foreach (self::$rows as $r) {
                if (($by === 'uuid' && $r->uuid === (string) $id) || ($by === 'id' && (int) $r->id === (int) $id)) {
                    return $r;
                }
            }
            return null;
        }
        public function get_all($args = []) { return array_values(self::$rows); }
    }
    class LicensePackage {
        public static $rows = [];
        public static function instance() { return new self(); }
        public function get($id) { return self::$rows[(int) $id] ?? null; }
    }
    class License {
        public static $rows = [];
        public static $next_id = 100;
        public static function instance() { return new self(); }
        public function get($id, $args = []) {
            $by = $args['get_by'] ?? 'id';
            foreach (self::$rows as $r) {
                if (($by === 'key' && $r->license_key === (string) $id) || ($by === 'id' && (int) $r->id === (int) $id)) {
                    return $r;
                }
            }
            return null;
        }
        public function get_all($args = []) { return array_values(self::$rows); }
        public function get_domains($args = []) { return []; }
        public function get_computed_status($row) {
            if ((int) $row->status !== 1) return 'inactive';
            if ((int) $row->is_lifetime !== 1 && !empty($row->end_date) && strtotime($row->end_date) < time()) return 'expired';
            return 'active';
        }
        public function create($data) {
            if (!empty($data['id'])) {
                $id = (int) $data['id'];
                self::$rows[$id] = (object) array_merge((array) (self::$rows[$id] ?? []), $data, ['id' => $id]);
                return $id;
            }
            $id = ++self::$next_id;
            $key = !empty($data['license_key']) ? $data['license_key'] : 'CLI-KEY-' . $id;
            self::$rows[$id] = (object) array_merge($data, ['id' => $id, 'license_key' => $key, 'dated' => '2026-12-12 00:00:00']);
            return $id;
        }
    }
    class License_Meta {
        public static $meta = [];
        public static function instance() { return new self(); }
        public function update($license_id, $k, $v) { self::$meta[$license_id][$k] = $v; return true; }
    }
    class ProductRelease {
        public static $rows = [];
        public static $next_id = 50;
        public static function instance() { return new self(); }
        public static function normalize_channel($ch) {
            $ch = strtolower(trim((string) $ch));
            return in_array($ch, ['stable', 'beta', 'rc'], true) ? $ch : 'stable';
        }
        public function create($data) {
            $id = ++self::$next_id;
            self::$rows[$id] = (object) array_merge($data, ['id' => $id]);
            return $id;
        }
        public function get($id) { return self::$rows[(int) $id] ?? null; }
    }
}

namespace Licenser\Admin {
    class Diagnostics {
        public static $report = [];
        public function __construct($hooks = true) {}
        public function get_diagnostics_report() { return self::$report; }
    }
}

namespace {
    require_once 'includes/Cli/Command.php';
''' + body + "\n}\n"
    result = subprocess.run(['php'], input=harness, cwd=ROOT, text=True, capture_output=True)
    if result.returncode != 0:
        raise AssertionError(result.stdout + '\n' + result.stderr)
    return json.loads(result.stdout)


class CliCommandTests(unittest.TestCase):
    def test_command_registration_and_license_lifecycle(self):
        data = run_cli_php(r'''
\Licenser\Models\Product::$rows[1] = (object) ['id' => 1, 'name' => 'GridMaster Pro', 'slug' => 'gridmaster-pro', 'product_type' => 'plugin', 'status' => 'active', 'uuid' => 'uuid-grid-1'];
\Licenser\Models\LicensePackage::$rows[10] = (object) ['id' => 10, 'product_id' => 1, 'domain_limit' => 5, 'update_period' => 365];

\Licenser\Cli\Command::register();
$cmd = new \Licenser\Cli\Command();

// Create with package + metadata + porcelain.
$cmd->license_create([], ['product' => 'uuid-grid-1', 'package' => '10', 'email' => 'dev@example.com', 'name' => 'Alice', 'porcelain' => true]);
$created_key = end(\WP_CLI::$lines);

// Extend by 30 days.
$cmd->license_extend([$created_key], ['days' => '30']);
$after_extend = \Licenser\Models\License::instance()->get($created_key, ['get_by' => 'key']);

// Revoke and reactivate.
$cmd->license_revoke([$created_key], []);
$revoked_status = \Licenser\Models\License::instance()->get($created_key, ['get_by' => 'key'])->status;
$cmd->license_revoke([$created_key], ['reactivate' => true]);
$reactivated_status = \Licenser\Models\License::instance()->get($created_key, ['get_by' => 'key'])->status;

// Export CSV with formula neutralization.
\Licenser\Models\License::$rows[101]->source = '=HYPERLINK("bad")';
$cmd->license_export([], ['file' => '/tmp/licenser-export.csv']);

// Publish beta release.
$cmd->product_release(['uuid-grid-1'], ['version' => '2.0.0-beta.1', 'download-link' => 'https://cdn.example.com/gm-2.0.0-beta.1.zip', 'channel' => 'beta']);

// Cache clear & health check.
$cmd->cache_clear([], []);
\Licenser\Admin\Diagnostics::$report = [
    'rest_api' => ['status' => 'good', 'label' => 'REST OK', 'message' => '200 OK'],
    'database' => ['status' => 'good', 'label' => 'Tables OK', 'message' => '6/6'],
];
$cmd->health_check([], ['format' => 'json']);

echo json_encode([
    'registered' => array_keys(\WP_CLI::$commands),
    'created_key' => $created_key,
    'domain_limit' => $after_extend->domain_limit,
    'meta' => \Licenser\Models\License_Meta::$meta[101] ?? [],
    'revoked_status' => $revoked_status,
    'reactivated_status' => $reactivated_status,
    'csv' => $written_files['/tmp/licenser-export.csv'] ?? '',
    'release' => \Licenser\Models\ProductRelease::$rows[51] ?? null,
    'cache_cleared' => $cache_cleared,
    'errors' => \WP_CLI::$errors,
]);
''')
        for expected in (
            'licenser license list', 'licenser license get', 'licenser license create',
            'licenser license extend', 'licenser license revoke', 'licenser license export',
            'licenser product list', 'licenser product release',
            'licenser cache clear', 'licenser health',
        ):
            self.assertIn(expected, data['registered'])
        # Ensure no registered WP-CLI command is a prefix of another (WP-CLI rejects subcommands under leaf commands).
        for cmd_name in data['registered']:
            for other in data['registered']:
                if cmd_name != other:
                    self.assertFalse(other.startswith(cmd_name + ' '), f"'{cmd_name}' cannot have subcommand '{other}'")
        self.assertEqual(data['created_key'], 'CLI-KEY-101')
        self.assertEqual(data['domain_limit'], 5)
        self.assertEqual(data['meta']['customer_email'], 'dev@example.com')
        self.assertEqual(data['revoked_status'], 0)
        self.assertEqual(data['reactivated_status'], 1)
        self.assertIn('"\'=HYPERLINK(""bad"")"', data['csv'])
        self.assertEqual(data['release']['version'], '2.0.0-beta.1')
        self.assertEqual(data['release']['channel'], 'beta')
        self.assertEqual(data['cache_cleared'], 1)
        self.assertEqual(data['errors'], [])

    def test_health_check_fails_on_critical_unless_no_fail(self):
        data = run_cli_php(r'''
\Licenser\Admin\Diagnostics::$report = [
    'storage_security' => ['status' => 'critical', 'label' => 'ZIP Exposed', 'message' => 'HTTP 200'],
];
$cmd = new \Licenser\Cli\Command();
$cmd->health_check([], ['format' => 'table']);
$errors_default = \WP_CLI::$errors;
\WP_CLI::$errors = [];
$cmd->health_check([], ['format' => 'table', 'no-fail' => true]);
$errors_nofail = \WP_CLI::$errors;
echo json_encode([$errors_default, $errors_nofail]);
''')
        self.assertEqual(len(data[0]), 1)
        self.assertEqual(data[1], [])


if __name__ == '__main__':
    unittest.main(verbosity=2)
