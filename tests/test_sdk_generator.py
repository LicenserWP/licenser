#!/usr/bin/env python3
"""Execute SDK Studio's actual generator and lint the resulting PHP snippets."""
import json
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]
NODE = r'''
const fs = require('node:fs'), vm = require('node:vm');
const source = fs.readFileSync('assets/js/admin.js', 'utf8');
const generator = source.slice(source.indexOf('\tfunction updateSdkModeVisibility()'), source.indexOf("\n\t$(document).on('change', '#sdk-generator-form #product_type'"));
const escape = source.slice(source.indexOf('\tfunction escapeSingleQuote('), source.indexOf('\n\tfunction formDataToJson('));
const results = [];
for (const type of ['plugin', 'theme']) for (const mode of ['submenu', 'section', 'options', 'menu']) for (const insights of [false, true]) for (const licensing of [false, true]) for (const updater of [false, true]) {
    let output = ''; const displayed = {};
    const values = {
        '#sdk-generator-form #product_type': type, '#select_product': 'synthetic-product',
        '#licenser_menu_select': mode, '#licenser_parent_menu_slug': 'options-general.php',
        '#licenser_inline_screen': 'settings_page_synthetic', '#licenser_page_title': "123 Product's License", '#licenser_menu_title': 'License',
    };
    const jquery = selector => ({
        length: 1,
        val(value) { if (value !== undefined) { if (selector === '#licenser-sdk-code-output') output = value; else values[selector] = value; return this; } return values[selector] || ''; },
        text(value) { if (value !== undefined) { displayed[selector] = value; return this; } return "123 Product's \\ License"; },
        is() { return selector === '#inc-insights' ? insights : (selector === '#inc-licensing' ? licensing : updater); },
        attr(name, value) { if (value === undefined) { if (name === 'data-product-slug') return 'actual-catalog-slug'; if (name === 'data-sdk-product') return type + ':synthetic-product'; return displayed[selector + ':' + name] || ''; } displayed[selector + ':' + name] = value; return this; },
        toggle(value) { displayed[selector + ':visible'] = value; return this; },
        prop(name, value) { displayed[selector + ':' + name] = value; return this; },
    });
    const context = vm.createContext({ $: jquery, cfg: { sdk_api_url: 'http://synthetic.test' }, sdkCodeMirror: null, msg: (key, fallback) => fallback });
    vm.runInContext(escape + generator, context);
    context.updateSdkModeVisibility();
    context.renderSdkCode();
    results.push({ type, mode, insights, licensing, updater, output, displayed });
}
process.stdout.write(JSON.stringify(results));
'''


class SdkGeneratorTests(unittest.TestCase):
    def test_screen_suggestions_use_catalog_slug_and_product_type(self):
        auto = NODE.replace("'#licenser_inline_screen': 'settings_page_synthetic'", "'#licenser_inline_screen': ''")
        auto = auto.replace("if (name === 'data-sdk-product') return type + ':synthetic-product';", '')
        result = subprocess.run(['node', '-e', auto], cwd=ROOT, text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        for scenario in json.loads(result.stdout):
            if scenario['licensing'] and scenario['mode'] == 'section':
                prefix = 'appearance_page_' if scenario['type'] == 'theme' else 'settings_page_'
                self.assertIn("'screens' => [ '" + prefix + "actual-catalog-slug' ]", scenario['output'])
                self.assertNotIn('your-plugin', scenario['output'])

    def test_plugin_and_theme_snippets_use_one_cached_function_with_sdk_lifecycle(self):
        node = subprocess.run(['node', '-e', NODE], cwd=ROOT, text=True, capture_output=True)
        self.assertEqual(node.returncode, 0, node.stderr)
        scenarios = json.loads(node.stdout)
        self.assertEqual(len(scenarios), 64)
        for scenario in scenarios:
            with self.subTest(type=scenario['type'], mode=scenario['mode'], insights=scenario['insights']):
                code = scenario['output']
                lint = subprocess.run(['php', '-l'], input=code, text=True, capture_output=True)
                self.assertEqual(lint.returncode, 0, lint.stdout + lint.stderr)
                self.assertIn('static $client = null;', code)
                self.assertIn('new Licenser\\Sdk\\V2_0_1\\Client(', code)
                self.assertIn('/licenser/src/Client.php', code)
                self.assertIn('function product_123_product_s_license_licenser_client()', code)
                self.assertEqual(code.count('function '), 1)
                self.assertEqual(scenario['displayed']['.licenser-sdk-inline-options:hidden'], scenario['mode'] != 'section' or not scenario['licensing'])
                self.assertEqual(code.count('$client->init('), 1)
                self.assertNotIn('->updater()->init(', code)
                self.assertTrue(code.endswith('product_123_product_s_license_licenser_client();\n'))
                self.assertNotIn('register_activation_hook', code)
                self.assertNotIn("add_action( 'init'", code)
                self.assertIn("'insights' => " + str(scenario['insights']).lower(), code)
                self.assertIn("'updater'  => " + str(scenario['updater']).lower(), code)
                if not scenario['licensing']:
                    self.assertIn("'license'  => false", code)
                if scenario['licensing'] and scenario['mode'] == 'section':
                    self.assertIn("'screens' => [ 'settings_page_synthetic' ]", code)
                self.assertIn('product_123_product_s_license_licenser_client()->license()->license_fields();', scenario['displayed']['#licenser-sdk-inline-function'])
                self.assertIn("do_action( 'licenser_activation_fields-synthetic-product' );", scenario['displayed']['#licenser-sdk-inline-hook'])
                self.assertEqual(scenario['displayed']['#licenser-sdk-copy-inline:data-licenser-copy'], scenario['displayed']['#licenser-sdk-inline-function'])
                self.assertEqual(scenario['displayed']['#licenser-sdk-copy-inline-hook:data-licenser-copy'], scenario['displayed']['#licenser-sdk-inline-hook'])

    def test_multisite_php_modes_and_multi_language_snippets(self):
        script = r'''
const fs = require('node:fs'), vm = require('node:vm');
const source = fs.readFileSync('assets/js/admin.js', 'utf8');
const generator = source.slice(source.indexOf('\tfunction updateSdkModeVisibility()'), source.indexOf("\n\t$(document).on('change', '#sdk-generator-form #product_type'"));
const escape = source.slice(source.indexOf('\tfunction escapeSingleQuote('), source.indexOf('\n\tfunction formDataToJson('));
const runScenario = (lang, multisite) => {
    let output = ''; const displayed = {};
    const values = {
        '#licenser-sdk-lang': lang,
        '#sdk-generator-form #product_type': 'plugin',
        '#select_product': '11111111-2222-3333-4444-555555555555',
        '#licenser_menu_select': 'submenu',
        '#licenser_parent_menu_slug': 'options-general.php',
        '#licenser_inline_screen': 'settings_page_demo',
        '#licenser_page_title': 'Demo Pro License',
        '#licenser_menu_title': 'License',
        '#licenser_multisite_mode': multisite || 'auto',
    };
    const jquery = selector => ({
        length: 1,
        val(value) { if (value !== undefined) { if (selector === '#licenser-sdk-code-output') output = value; else values[selector] = value; return this; } return values[selector] || ''; },
        text(value) { if (value !== undefined) { displayed[selector] = value; return this; } return 'Demo Pro'; },
        is() { return selector !== '#inc-insights'; },
        attr(name, value) { if (value === undefined) { if (name === 'data-product-slug') return 'demo-pro'; if (name === 'data-sdk-product') return 'plugin:11111111-2222-3333-4444-555555555555'; return displayed[selector + ':' + name] || ''; } displayed[selector + ':' + name] = value; return this; },
        toggle(value) { displayed[selector + ':visible'] = value; return this; },
        prop(name, value) { displayed[selector + ':' + name] = value; return this; },
    });
    const context = vm.createContext({ $: jquery, cfg: { sdk_api_url: 'https://licenses.example.com' }, sdkCodeMirror: null, msg: (key, fallback) => fallback });
    vm.runInContext(escape + generator, context);
    context.updateSdkModeVisibility();
    context.renderSdkCode();
    return { lang, multisite, output, displayed };
};
const out = {
    php_network: runScenario('php', 'network'),
    php_site: runScenario('php', 'site'),
    node: runScenario('node', 'auto'),
    python: runScenario('python', 'auto'),
    go: runScenario('go', 'auto'),
    curl: runScenario('curl', 'auto'),
};
process.stdout.write(JSON.stringify(out));
'''
        result = subprocess.run(['node', '-e', script], cwd=ROOT, text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        data = json.loads(result.stdout)

        # Multisite explicit PHP options lint cleanly.
        for key, expected in (('php_network', "'network'  => true,"), ('php_site', "'network'  => false,")):
            code = data[key]['output']
            self.assertIn(expected, code)
            lint = subprocess.run(['php', '-l'], input=code, text=True, capture_output=True)
            self.assertEqual(lint.returncode, 0, lint.stdout + lint.stderr)

        # Node.js / TS snippet parses cleanly with node --check (ESM).
        node_code = data['node']['output']
        self.assertIn('https://licenses.example.com/wp-json/licenser/v1/public', node_code)
        self.assertIn('11111111-2222-3333-4444-555555555555', node_code)
        self.assertIn('export const activateLicense', node_code)
        self.assertIn('export function getDownloadUrl', node_code)
        self.assertTrue(data['node']['displayed']['.licenser-sdk-wp-only:hidden'])
        self.assertFalse(data['node']['displayed']['.licenser-sdk-api-only:hidden'])
        self.assertEqual(data['node']['displayed']['#licenser-sdk-step-heading'], 'licenser-client.mjs')
        node_lint = subprocess.run(['node', '--input-type=module', '--check'], input=node_code, text=True, capture_output=True)
        self.assertEqual(node_lint.returncode, 0, node_lint.stderr)

        # Python snippet compiles cleanly.
        py_code = data['python']['output']
        compile(py_code, 'licenser_client.py', 'exec')
        self.assertIn('def activate_license(', py_code)
        self.assertIn('def download_url(', py_code)
        self.assertEqual(data['python']['displayed']['#licenser-sdk-step-heading'], 'licenser_client.py')

        # Go snippet has valid package/endpoints.
        go_code = data['go']['output']
        self.assertIn('package licenser', go_code)
        self.assertIn('func CallLicenseAPI(', go_code)
        self.assertIn('func DownloadURL(', go_code)
        self.assertEqual(data['go']['displayed']['#licenser-sdk-step-heading'], 'licenser.go')

        # cURL snippet includes all 4 routes.
        curl_code = data['curl']['output']
        for suffix in ('/activate', '/check', '/deactivate', '/products/download/'):
            self.assertIn(suffix, curl_code)
        self.assertEqual(data['curl']['displayed']['#licenser-sdk-step-heading'], 'licenser-api.sh')


if __name__ == '__main__':
    unittest.main(verbosity=2)
