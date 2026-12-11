#!/usr/bin/env python3
"""Isolated PHP unit tests for public API rate limiting & brute-force lockout."""
import json
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]


def run_php(body):
    harness = r'''<?php
define('ABSPATH', getcwd() . '/');
define('LICENSER_VERSION', '1.0.9');

$transients = [];
$options = [
    'licenser_settings' => [
        'rate_limit_enabled' => 'on',
        'rate_limit_license_per_minute' => 6,
        'rate_limit_download_per_minute' => 4,
        'rate_limit_brute_force_max' => 3,
        'rate_limit_lockout_minutes' => 5,
    ],
];
$actions = [];
$filters = [];

function get_option($k, $d = false) { global $options; return array_key_exists($k, $options) ? $options[$k] : $d; }
function update_option($k, $v) { global $options; $options[$k] = $v; return true; }
function get_transient($k) { global $transients; return array_key_exists($k, $transients) ? $transients[$k] : false; }
function set_transient($k, $v, $t = 0) { global $transients; $transients[$k] = $v; return true; }
function delete_transient($k) { global $transients; unset($transients[$k]); return true; }
function wp_parse_args($args, $defaults = []) { return array_merge($defaults, is_array($args) ? $args : []); }
function sanitize_text_field($s) { return trim(strip_tags((string) $s)); }
function sanitize_key($k) { return preg_replace('/[^a-z0-9_\-]/', '', strtolower((string) $k)); }
function esc_url_raw($u) { return (string) $u; }
function wp_unslash($v) { return $v; }
function absint($v) { return abs((int) $v); }
function __($t, $d = '') { return $t; }
function add_action($hook, $cb) { global $actions; $actions[$hook][] = $cb; }
function do_action($hook, ...$args) { global $actions; foreach ($actions[$hook] ?? [] as $cb) { $cb(...$args); } }
function add_filter($hook, $cb) { global $filters; $filters[$hook][] = $cb; }
function apply_filters($hook, $val, ...$args) { global $filters; foreach ($filters[$hook] ?? [] as $cb) { $val = $cb($val, ...$args); } return $val; }

class WP_REST_Response {
    public $data;
    public $status;
    public $headers = [];
    public function __construct($data = null, $status = 200) { $this->data = $data; $this->status = $status; }
    public function header($k, $v) { $this->headers[$k] = $v; }
}

require_once 'includes/traits/SingletonTraitSelf.php';
require_once 'includes/models/Settings.php';
require_once 'includes/controllers/RateLimiter.php';
''' + body
    result = subprocess.run(['php'], input=harness, cwd=ROOT, text=True, capture_output=True)
    if result.returncode != 0:
        raise AssertionError(result.stdout + '\n' + result.stderr)
    return json.loads(result.stdout)


class RateLimiterTests(unittest.TestCase):
    def test_per_key_and_per_ip_limits_and_headers(self):
        data = run_php(r'''
$_SERVER['REMOTE_ADDR'] = '203.0.113.10';
$events = [];
add_action('licenser_public_rate_limited', function ($payload) use (&$events) { $events[] = $payload; });
$rl = \Licenser\Controllers\RateLimiter::instance();

// ip_limit=6 -> key_limit=ceil(6/2)=3.
$key_results = [];
for ($i = 0; $i < 4; $i++) {
    $key_results[] = $rl->check('license', ['action' => 'check', 'product_uuid' => 'u1', 'license_key' => 'SECRET-KEY-9999']);
}
$resp429 = $rl->build_rest_response($key_results[3], 'license');

// Now use distinct keys from same IP until IP limit (6) is exceeded (already at 4 requests).
$ip_results = [];
for ($i = 0; $i < 4; $i++) {
    $ip_results[] = $rl->check('license', ['action' => 'check', 'product_uuid' => 'u1', 'license_key' => 'KEY-OTHER-' . $i]);
}

echo json_encode([
    'key_allowed' => array_column($key_results, 'allowed'),
    'key_block_reason' => $key_results[3]['reason'] ?? null,
    'resp_status' => $resp429->status,
    'resp_body' => $resp429->data,
    'resp_headers' => $resp429->headers,
    'ip_allowed' => array_column($ip_results, 'allowed'),
    'ip_block_reason' => $ip_results[2]['reason'] ?? null,
    'event_count' => count($events),
    'masked_key' => $events[0]['license_key_prefix'] ?? null,
    'leaked_full_key' => strpos(json_encode($events), 'SECRET-KEY-9999') !== false,
]);
''')
        self.assertEqual(data['key_allowed'], [True, True, True, False])
        self.assertEqual(data['key_block_reason'], 'key_rate_limit')
        self.assertEqual(data['resp_status'], 429)
        self.assertFalse(data['resp_body']['success'])
        self.assertEqual(data['resp_body']['error_code'], 'key_rate_limit')
        self.assertIn('Retry-After', data['resp_headers'])
        self.assertIn('X-RateLimit-Limit', data['resp_headers'])
        self.assertEqual(data['ip_allowed'], [True, True, False, False])
        self.assertEqual(data['ip_block_reason'], 'ip_rate_limit')
        self.assertEqual(data['masked_key'], 'SECR…')
        self.assertFalse(data['leaked_full_key'])

    def test_brute_force_lockout_and_download_scope(self):
        data = run_php(r'''
$_SERVER['REMOTE_ADDR'] = '198.51.100.42';
$events = [];
add_action('licenser_public_rate_limited', function ($payload) use (&$events) { $events[] = $payload; });
$rl = \Licenser\Controllers\RateLimiter::instance();

$lock1 = $rl->record_failure('license', ['action' => 'activate', 'product_uuid' => 'u1', 'license_key' => 'GUESS-1']);
$lock2 = $rl->record_failure('license', ['action' => 'activate', 'product_uuid' => 'u1', 'license_key' => 'GUESS-2']);
$lock3 = $rl->record_failure('license', ['action' => 'activate', 'product_uuid' => 'u1', 'license_key' => 'GUESS-3']);

// Subsequent download request from same locked IP is blocked immediately.
$dl_check = $rl->check('download', ['action' => 'download', 'product_uuid' => 'u1', 'license_key' => 'VALID-KEY']);
$dl_resp = $rl->build_rest_response($dl_check, 'download');

echo json_encode([
    'locks' => [$lock1, $lock2, $lock3],
    'dl_allowed' => $dl_check['allowed'],
    'dl_reason' => $dl_check['reason'],
    'dl_status' => $dl_resp->status,
    'dl_code' => $dl_resp->data['code'] ?? null,
    'event_reasons' => array_column($events, 'reason'),
]);
''')
        self.assertEqual(data['locks'], [False, False, True])
        self.assertFalse(data['dl_allowed'])
        self.assertEqual(data['dl_reason'], 'brute_force_lockout')
        self.assertEqual(data['dl_status'], 429)
        self.assertEqual(data['dl_code'], 'brute_force_lockout')
        self.assertEqual(data['event_reasons'], ['brute_force_lockout', 'brute_force_lockout'])

    def test_bypass_and_disabled_setting(self):
        data = run_php(r'''
$_SERVER['REMOTE_ADDR'] = '192.0.2.5';
$options['licenser_settings']['rate_limit_enabled'] = '';
$rl = \Licenser\Controllers\RateLimiter::instance();
$r1 = $rl->check('license', ['license_key' => 'K1']);
$options['licenser_settings']['rate_limit_enabled'] = 'on';
add_filter('licenser_rate_limit_bypass', function () { return true; });
$r2 = $rl->check('download', ['license_key' => 'K1']);
echo json_encode([$r1['allowed'], $r1['bypassed'], $r2['allowed'], $r2['bypassed']]);
''')
        self.assertEqual(data, [True, True, True, True])


if __name__ == '__main__':
    unittest.main(verbosity=2)
