"""Exercise real key generation/settings/API code with isolated WP/DB boundaries."""

import json
from pathlib import Path
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MASK = r'(?:[A-Z0-9]{4}-){3}[A-Z0-9]{4}'

PHP_HARNESS = r'''<?php
error_reporting(E_ALL);
ini_set('display_errors', 'stderr');
define('ABSPATH', __DIR__ . '/');
class WP_REST_Controller {}
class WP_REST_Request {
    private $params;
    public function __construct($params) { $this->params = $params; }
    public function get_param($key) { return $this->params[$key] ?? null; }
}
function absint($value) { return abs((int) $value); }
function sanitize_key($value) { return preg_replace('/[^a-z0-9_\-]/', '', strtolower($value)); }
function sanitize_text_field($value) { return is_scalar($value) ? trim(strip_tags((string) $value)) : ''; }
function wp_parse_args($value, $defaults = []) { return array_merge($defaults, $value); }
function get_option($name, $default = []) { return $GLOBALS['options'][$name] ?? $default; }
function update_option($name, $value) { $GLOBALS['options'][$name] = $value; }
function apply_filters($name, $value, ...$args) { return $value; }
function do_action(...$args) {}
function current_user_can($capability) { return $GLOBALS['input']['admin'] ?? false; }
function licenser_get_option($name) { return \Licenser\Models\Settings::instance()->get($name); }
function get_post_meta($id, $name, $single) {
    $GLOBALS['meta_reads'][] = [$id, $name];
    return $GLOBALS['input']['meta'][$id][$name] ?? '';
}
function wp_rand($min = 0, $max = 0) {
    $bound = $GLOBALS['input']['random_bound'] ?? '';
    return $bound === 'min' ? $min : ($bound === 'max' ? $max : random_int($min, $max));
}
function wp_generate_password($length, $special, $extra) {
    $GLOBALS['password_args'] = [$length, $special, $extra]; return str_repeat('w', $length);
}
function wp_generate_uuid4() { return '12345678-1234-4abc-8123-123456789abc'; }
function rest_ensure_response($value) { return $value; }
function licenser_date($format) { return '2026-11-28 00:00:00'; }
function esc_sql($value) { return $value; }
class PatternDatabase {
    public $licenser_licenses = 'test_licenses';
    public $insert_id = 0;
    public $rows = [];
    public function insert($table, $row) { $this->rows[++$this->insert_id] = $row; return 1; }
    public function prepare($query, ...$args) { return $args; }
    public function get_row($args) { return (object) $this->rows[$args[0]]; }
}
$input = json_decode(stream_get_contents(STDIN), true, 512, JSON_THROW_ON_ERROR);
$GLOBALS['input'] = $input;
$GLOBALS['meta_reads'] = [];
$GLOBALS['options']['licenser_settings'] = $input['settings'] ?? [];
$wpdb = new PatternDatabase();
require $input['root'] . '/includes/traits/SingletonTraitSelf.php';
require $input['root'] . '/includes/models/Settings.php';
require $input['root'] . '/includes/models/License.php';
require $input['root'] . '/includes/controllers/RestController.php';
require $input['root'] . '/includes/Api/Licenses.php';
$settings = \Licenser\Models\Settings::instance();
if (isset($input['save'])) { $settings->update($input['save']); }
$model = \Licenser\Models\License::instance();
$api = new \Licenser\Api\Licenses();
$request = new WP_REST_Request($input['request'] ?? []);
switch ($input['action'] ?? 'generate') {
    case 'api': $result = $api->generate_key($request); break;
    case 'bulk': $result = $api->bulk_create($request); break;
    case 'create': $result = $model->create($input['request']); break;
    case 'permission': $result = $api->create_item_permissions_check($request); break;
    default:
        $result = [];
        for ($i = 0; $i < ($input['count'] ?? 1); $i++) {
            $result[] = $model->generate_key($input['product_id'] ?? 0);
        }
}
echo json_encode(['result' => $result, 'settings' => $settings->get_all(), 'rows' => $wpdb->rows,
    'meta_reads' => $GLOBALS['meta_reads'], 'password_args' => $GLOBALS['password_args'] ?? null], JSON_THROW_ON_ERROR);
'''


class PatternTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temporary = tempfile.TemporaryDirectory(prefix='licenser-patterns-')
        cls.harness = Path(cls.temporary.name) / 'patterns.php'
        cls.harness.write_text(PHP_HARNESS)

    @classmethod
    def tearDownClass(cls):
        cls.temporary.cleanup()

    def run_patterns(self, settings=None, **options):
        if settings is None:
            settings = {'license_generate_method': 'pattern'}
        process = subprocess.run(['php', str(self.harness)],
                                 input=json.dumps(dict(root=str(ROOT), settings=settings, **options)),
                                 text=True, capture_output=True, cwd=ROOT, check=False)
        self.assertEqual(process.returncode, 0, process.stderr + process.stdout)
        self.assertEqual(process.stderr, '')
        return json.loads(process.stdout)

    def test_default_mask_and_fresh_random_keys(self):
        report = self.run_patterns(count=100)
        self.assertEqual(len(set(report['result'])), 100)
        for key in report['result']:
            self.assertRegex(key, '^' + DEFAULT_MASK + '$')
        self.assertEqual(report['meta_reads'], [])

    def test_every_token_and_literal_separator(self):
        for bound, expected in [('min', 'P-Aa0AaA-_/é'), ('max', 'P-999Zz9-_/é')]:
            with self.subTest(bound=bound):
                report = self.run_patterns(settings={'license_generate_method': 'pattern',
                                                    'license_code_pattern': 'Xx#Aa*-_/é',
                                                    'license_code_prefix': 'P-'}, random_bound=bound)
                self.assertEqual(report['result'], [expected])

    def test_settings_sanitize_and_default_blank_or_invalid_pattern(self):
        for raw in ['', '   ', [], None]:
            with self.subTest(raw=raw):
                report = self.run_patterns(save={'license_generate_method': 'pattern', 'license_code_pattern': raw})
                self.assertEqual(report['settings']['license_generate_method'], 'pattern')
                self.assertEqual(report['settings']['license_code_pattern'], 'XXXX-XXXX-XXXX-XXXX')
        report = self.run_patterns(save={'license_generate_method': 'pattern', 'license_code_pattern': ' <b>##-XX</b> '})
        self.assertEqual(report['settings']['license_code_pattern'], '##-XX')
        self.assertRegex(report['result'][0], r'^\d{2}-[A-Z0-9]{2}$')

    def test_product_override_precedence_and_fallbacks(self):
        cases = [({'_licenser_key_pattern': '##', 'license_code_pattern': 'AAAA'}, r'\d{2}'),
                 ({'_licenser_key_pattern': ' ', 'license_code_pattern': 'aaaa'}, r'[a-z]{4}'),
                 ({'_licenser_key_pattern': [], 'license_code_pattern': 'xxxx'}, r'[a-z0-9]{4}'),
                 ({'_licenser_key_pattern': '', 'license_code_pattern': ''}, DEFAULT_MASK),
                 ({'_licenser_key_pattern': '0'}, '0')]
        for meta, regex in cases:
            with self.subTest(meta=meta):
                report = self.run_patterns(product_id=7, meta={'7': meta})
                self.assertRegex(report['result'][0], '^' + regex + '$')
                self.assertTrue(all(read[0] == 7 for read in report['meta_reads']))

    def test_missing_product_and_empty_global_pattern_fallback(self):
        for raw in ['', '  ', [], None]:
            with self.subTest(raw=raw):
                report = self.run_patterns(settings={'license_generate_method': 'pattern', 'license_code_pattern': raw}, product_id=999)
                self.assertRegex(report['result'][0], '^' + DEFAULT_MASK + '$')

    def test_existing_methods_keep_prefix_and_ignore_product_override(self):
        for method, regex in [('microtime', r'[0-9a-f]{32}'), ('wp_generate', 'w{12}'),
                              ('uuid', '12345678-1234-4abc-8123-123456789abc'), ('unknown', r'[0-9a-f]{32}')]:
            with self.subTest(method=method):
                report = self.run_patterns(settings={'license_generate_method': method, 'license_code_prefix': 'A-',
                                                    'license_code_character_limit': 12}, product_id=7,
                                           meta={'7': {'_licenser_key_pattern': '##'}})
                self.assertRegex(report['result'][0], '^A-' + regex + '$')
                self.assertEqual(report['meta_reads'], [])
                if method == 'wp_generate':
                    self.assertEqual(report['password_args'], [12, False, False])

    def test_generate_endpoint_forwards_sanitized_product_id(self):
        report = self.run_patterns(action='api', request={'product_id': '-7'}, meta={'7': {'_licenser_key_pattern': '###'}})
        self.assertRegex(report['result'], r'^\d{3}$')
        self.assertEqual(report['meta_reads'], [[7, '_licenser_key_pattern']])
        self.assertRegex(self.run_patterns(action='api')['result'], '^' + DEFAULT_MASK + '$')

    def test_bulk_and_automatic_creation_use_product_override(self):
        for action in ['bulk', 'create']:
            with self.subTest(action=action):
                report = self.run_patterns(action=action, request={'product_id': 7, 'quantity': 3, 'is_lifetime': 1},
                                           meta={'7': {'_licenser_key_pattern': '###-AAA'}})
                rows = list(report['rows'].values())
                self.assertEqual(len(rows), 3 if action == 'bulk' else 1)
                for row in rows:
                    self.assertEqual(row['product_id'], 7)
                    self.assertRegex(row['license_key'], r'^\d{3}-[A-Z]{3}$')
                if action == 'bulk':
                    self.assertEqual(report['result']['count'], 3)

    def test_generation_permissions_still_require_admin(self):
        self.assertFalse(self.run_patterns(action='permission')['result'])
        self.assertTrue(self.run_patterns(action='permission', admin=True)['result'])

    def test_admin_preview_and_pattern_visibility(self):
        script = r'''
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('assets/js/admin.js', 'utf8');
const start = source.indexOf('\tfunction generateSampleKeyPreview()');
const end = source.indexOf("\n\tif ($('#setting-add-form').length)", start);
assert(start >= 0 && end > start);
let method = 'pattern';
const fields = {
    '#license_code_prefix': 'P-', '#license_code_pattern': 'Xx#Aa*-_/é',
    '#license_code_character_limit': '12'
};
const props = {};
let preview;
const context = {
    $: selector => ({
        length: 1,
        val: () => selector.includes(':checked') ? method : fields[selector],
        prop: (key, value) => { props[selector + ':' + key] = value; },
        text: value => { preview = value; }
    }),
    licenserGenerateUniqueId: () => '0123456789abcdef0123456789abcdef'
};
vm.createContext(context);
vm.runInContext(source.slice(start, end), context);
context.generateSampleKeyPreview();
assert.match(preview, /^P-[A-Z0-9][a-z0-9][0-9][A-Z][a-z][A-Z0-9]-_\/é$/);
assert.equal(props['#licenser-key-pattern-row:hidden'], false);
assert.equal(props['#license_code_character_limit:disabled'], true);
fields['#license_code_pattern'] = '   ';
context.generateSampleKeyPreview();
assert.match(preview, /^P-(?:[A-Z0-9]{4}-){3}[A-Z0-9]{4}$/);
for (method of ['microtime', 'wp_generate', 'uuid']) {
    context.generateSampleKeyPreview();
    assert.equal(props['#licenser-key-pattern-row:hidden'], true);
    assert.equal(props['#license_code_character_limit:disabled'], method !== 'wp_generate');
}
'''
        process = subprocess.run(['node', '-e', script], text=True, capture_output=True, cwd=ROOT, check=False)
        self.assertEqual(process.returncode, 0, process.stderr + process.stdout)


if __name__ == '__main__':
    unittest.main()
