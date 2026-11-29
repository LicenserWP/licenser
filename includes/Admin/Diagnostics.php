<?php
/**
 * Server health and release storage diagnostics.
 *
 * @package Licenser
 */

namespace Licenser\Admin;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Read-only diagnostics shared by SDK Studio and WordPress Site Health.
 */
class Diagnostics {

	/**
	 * Register native Site Health checks.
	 *
	 * @param bool $register_hooks Whether to register WordPress hooks.
	 */
	public function __construct( $register_hooks = true ) {
		if ( $register_hooks ) {
			add_filter( 'site_status_tests', [ $this, 'register_tests' ] );
		}
	}

	/**
	 * Add direct tests to WordPress Site Health.
	 *
	 * @param array $tests Registered tests.
	 * @return array
	 */
	public function register_tests( $tests ) {
		foreach ( [ 'rest_api', 'storage_security', 'tables' ] as $check ) {
			$tests['direct'][ 'licenser_' . $check ] = [
				'label' => __( 'Licenser', 'licenser' ),
				'test'  => function () use ( $check ) {
					$method = 'check_' . $check;
					return $this->site_health_result( $this->$method(), 'licenser_' . $check );
				},
			];
		}

		return $tests;
	}

	/**
	 * Run fresh diagnostics without changing files, settings, or database records.
	 *
	 * @return array
	 */
	public function get_diagnostics_report() {
		return [
			'rest_api'         => $this->check_rest_api(),
			'storage_security' => $this->check_storage_security(),
			'database'         => $this->check_tables(),
			'environment'      => $this->check_environment(),
		];
	}

	/**
	 * Test the public REST route without forwarding administrator credentials.
	 *
	 * @return array
	 */
	public function check_rest_api() {
		$result = $this->result( 'warning', __( 'REST API reachability could not be verified', 'licenser' ), __( 'The REST URL helper is unavailable.', 'licenser' ) );
		if ( ! function_exists( 'rest_url' ) ) {
			return $result;
		}

		$url               = rest_url( 'licenser/v1/public/ping' );
		$response          = wp_remote_get(
			$url,
			[
				'timeout'             => 5,
				'redirection'         => 0,
				'limit_response_size' => 4096,
			]
		);
		$result['details'] = [ __( 'Endpoint', 'licenser' ) => $url ];
		if ( is_wp_error( $response ) ) {
			$result['message']        = $response->get_error_message();
			$result['recommendation'] = __( 'Check loopback DNS, TLS certificates, and hosting firewall rules. Allow unauthenticated access to the public Licenser REST routes.', 'licenser' );
			return $result;
		}

		$code = (int) wp_remote_retrieve_response_code( $response );
		$body = json_decode( wp_remote_retrieve_body( $response ), true );
		$result['details'][ __( 'HTTP status', 'licenser' ) ] = (string) $code;
		if ( 200 === $code && is_array( $body ) && isset( $body['status'] ) && 'ok' === $body['status'] ) {
			$result['status']  = 'good';
			$result['label']   = __( 'REST API is reachable', 'licenser' );
			$result['message'] = __( 'The public ping endpoint returned HTTP 200 and status ok.', 'licenser' );
			return $result;
		}

		$result['status']         = 'critical';
		$result['label']          = __( 'The public REST API is blocked or invalid', 'licenser' );
		$result['message']        = __( 'The loopback request did not return the expected public ping response. License activation and updates may be affected.', 'licenser' );
		$result['recommendation'] = __( 'Check WordPress permalinks and REST restrictions. Exclude public Licenser routes from Cloudflare challenges, basic authentication, and firewall blocks. Redirects and login pages are not valid ping responses.', 'licenser' );
		return $result;
	}

	/**
	 * Check protective files and HEAD an existing ZIP without downloading it.
	 *
	 * A missing ZIP cannot prove protection; never report success from a 404
	 * for a made-up file or from dotfile restrictions alone.
	 *
	 * @return array
	 */
	public function check_storage_security() {
		$result = $this->result( 'warning', __( 'ZIP storage protection needs verification', 'licenser' ), __( 'The uploads directory helper is unavailable.', 'licenser' ) );
		if ( ! function_exists( 'wp_upload_dir' ) ) {
			return $result;
		}

		$uploads = wp_upload_dir( null, false );
		if ( ! empty( $uploads['error'] ) || empty( $uploads['basedir'] ) || empty( $uploads['baseurl'] ) ) {
			$result['message'] = __( 'WordPress could not resolve the uploads directory.', 'licenser' );
			return $result;
		}

		$dir     = trailingslashit( $uploads['basedir'] ) . 'license-manager/';
		$missing = [];
		foreach ( [ '.htaccess', 'index.php' ] as $file ) {
			if ( ! is_file( $dir . $file ) ) {
				$missing[] = $file;
			}
		}
		$result['details']        = [
			__( 'Directory', 'licenser' )        => $dir,
			__( 'Protection files', 'licenser' ) => $missing ? implode( ', ', $missing ) . ' ' . __( '(missing)', 'licenser' ) : __( '.htaccess and index.php are present', 'licenser' ),
		];
		$result['recommendation'] = __( 'Ensure .htaccess and index.php exist in the release directory. Nginx ignores .htaccess: ask your host to block the entire license-manager URL path, including ZIP files and subdirectories, then re-run this check.', 'licenser' );
		$result['message']        = __( 'No existing ZIP is available to test. Upload a release through Licenser, then re-run this check. Protection cannot be confirmed from a nonexistent file.', 'licenser' );

		if ( ! is_dir( $dir ) || ! is_readable( $dir ) ) {
			$result['message'] = __( 'The release storage directory is missing or unreadable. Upload a release through Licenser to initialize its protection files.', 'licenser' );
			return $result;
		}

		$archive = '';
		try {
			$files = new \DirectoryIterator( $dir );
		} catch ( \UnexpectedValueException $exception ) {
			$result['message'] = __( 'The release directory could not be inspected. Check its filesystem permissions and re-run.', 'licenser' );
			return $result;
		}
		foreach ( $files as $file ) {
			if ( ! $file->isLink() && $file->isFile() && 'zip' === strtolower( $file->getExtension() ) ) {
				$archive = $file->getFilename();
				break;
			}
		}
		if ( '' === $archive ) {
			return $result;
		}

		$url      = trailingslashit( $uploads['baseurl'] ) . 'license-manager/' . rawurlencode( $archive );
		$response = wp_remote_head(
			$url,
			[
				'timeout'     => 5,
				'redirection' => 0,
			]
		);
		if ( is_wp_error( $response ) ) {
			$result['message'] = __( 'The direct archive request failed; storage protection is unverified.', 'licenser' ) . ' ' . $response->get_error_message();
			return $result;
		}

		$code = (int) wp_remote_retrieve_response_code( $response );
		$result['details'][ __( 'Archive HTTP status', 'licenser' ) ] = (string) $code;
		if ( in_array( $code, [ 403, 404 ], true ) ) {
			$result['status']  = $missing ? 'warning' : 'good';
			$result['label']   = $missing ? __( 'Storage denies access but protection files are missing', 'licenser' ) : __( 'ZIP storage is protected', 'licenser' );
			$result['message'] = __( 'Direct HTTP access to an existing release ZIP was denied with HTTP 403 or 404. This samples one archive; confirm the server rule covers the entire directory.', 'licenser' );
			if ( ! $missing ) {
				$result['recommendation'] = '';
			}
		} elseif ( 200 === $code || 206 === $code ) {
			$result['status']  = 'critical';
			$result['label']   = __( 'Release ZIPs are publicly accessible', 'licenser' );
			$result['message'] = __( 'The server allows direct access to a release ZIP, bypassing license validation. Nginx needs a blocking directive; Apache must honor the deny rules in .htaccess.', 'licenser' );
		} else {
			$result['message'] = __( 'The archive request returned an unexpected status or redirect. Only HTTP 403 or 404 confirms denial; check the server configuration and re-run.', 'licenser' );
		}

		return $result;
	}

	/**
	 * Verify the six tables actually owned by Installer (settings are an option).
	 *
	 * @return array
	 */
	public function check_tables() {
		global $wpdb;

		$tables = [ 'licenses', 'products', 'license_packages', 'license_domains', 'product_releases', 'license_meta' ];
		$result = $this->result( 'good', __( 'All six Licenser tables are present', 'licenser' ), __( 'The installed database matches the core table inventory. Activations use license_domains; settings are stored in the licenser_settings option.', 'licenser' ) );
		$found  = 0;
		foreach ( $tables as $suffix ) {
			$table = $wpdb->prefix . 'licenser_' . $suffix;
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Fresh, read-only schema diagnostics.
			$exists                      = $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $table ) ) );
			$result['details'][ $table ] = $exists === $table ? __( 'Present', 'licenser' ) : __( 'Missing or inaccessible', 'licenser' );
			if ( $exists === $table ) {
				++$found;
			}
		}
		$result['verified'] = $found;
		$result['total']    = count( $tables );
		if ( count( $tables ) !== $found ) {
			$result['status']         = 'critical';
			$result['label']          = __( 'Licenser database tables are missing or inaccessible', 'licenser' );
			$result['recommendation'] = __( 'Back up the database and ask your administrator to check database permissions and the Licenser installation or upgrade process. This diagnostic does not repair tables.', 'licenser' );
		}
		return $result;
	}

	/**
	 * Describe the runtime without exposing credentials or customer data.
	 *
	 * @return array
	 */
	public function check_environment() {
		global $wpdb;

		$server            = isset( $_SERVER['SERVER_SOFTWARE'] ) ? sanitize_text_field( wp_unslash( $_SERVER['SERVER_SOFTWARE'] ) ) : __( 'Unknown', 'licenser' );
		$result            = $this->result( 'good', __( 'PHP and server environment', 'licenser' ), __( 'Runtime versions and configured PHP memory limits.', 'licenser' ) );
		$result['details'] = [
			'PHP'                      => PHP_VERSION,
			'MySQL / MariaDB'          => $wpdb->db_version(),
			__( 'Memory', 'licenser' ) => (string) ini_get( 'memory_limit' ),
			__( 'Server', 'licenser' ) => $server,
		];
		return $result;
	}

	/**
	 * Return an Nginx deny rule for the configured uploads URL path.
	 *
	 * @return string
	 */
	public function get_nginx_rule() {
		if ( ! function_exists( 'wp_upload_dir' ) ) {
			return '';
		}
		$uploads = wp_upload_dir( null, false );
		$path    = wp_parse_url( $uploads['baseurl'], PHP_URL_PATH );
		$path    = trailingslashit( (string) $path ) . 'license-manager/';
		return 'location ^~ "' . str_replace( [ '\\', '"', '$', "\n", "\r" ], [ '\\\\', '\\"', '\\$', '', '' ], $path ) . '" {' . "\n    deny all;\n    return 403;\n}";
	}

	/**
	 * Detect Nginx from WordPress or the server software string.
	 *
	 * @return bool
	 */
	public function is_nginx() {
		global $is_nginx;

		return ! empty( $is_nginx ) || ( isset( $_SERVER['SERVER_SOFTWARE'] ) && false !== stripos( sanitize_text_field( wp_unslash( $_SERVER['SERVER_SOFTWARE'] ) ), 'nginx' ) );
	}

	/**
	 * Build a consistent diagnostic result.
	 *
	 * @param string $status  Good, warning, or critical.
	 * @param string $label   Summary label.
	 * @param string $message Explanation.
	 * @return array
	 */
	private function result( $status, $label, $message ) {
		return [
			'status'         => $status,
			'label'          => $label,
			'message'        => $message,
			'details'        => [],
			'recommendation' => '',
		];
	}

	/**
	 * Adapt the shared result to the native Site Health contract.
	 *
	 * @param array  $result Structured diagnostic.
	 * @param string $test   Unique test name.
	 * @return array
	 */
	private function site_health_result( $result, $test ) {
		$description = '<p>' . esc_html( $result['message'] ) . '</p>';
		foreach ( $result['details'] as $label => $value ) {
			$description .= '<p><strong>' . esc_html( $label ) . ':</strong> ' . esc_html( $value ) . '</p>';
		}
		return [
			'label'       => $result['label'],
			'status'      => 'warning' === $result['status'] ? 'recommended' : $result['status'],
			'badge'       => [
				'label' => __( 'Licenser', 'licenser' ),
				'color' => 'blue',
			],
			'description' => $description,
			'actions'     => $result['recommendation'] ? '<p>' . esc_html( $result['recommendation'] ) . '</p>' : '',
			'test'        => $test,
		];
	}
}
