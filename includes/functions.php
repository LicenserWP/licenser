<?php
/**
 * Global helper functions for Licenser.
 *
 * @package Licenser
 */

// Exit if accessed directly.
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Return the full prefixed name of a Licenser database table.
 *
 * @param string $table Unprefixed table suffix.
 * @return string
 */
function licenser_table( $table ) {
	global $wpdb;
	return $wpdb->prefix . 'licenser_' . $table;
}

/**
 * Format a date string using site timezone when no timestamp is supplied.
 *
 * @param string   $format    PHP date format string.
 * @param int|null $timestamp Optional Unix timestamp.
 * @return string
 */
function licenser_date( $format, $timestamp = null ) {
	if ( is_null( $timestamp ) ) {
		return wp_date( $format );
	}

	return gmdate( $format, (int) $timestamp );
}

/**
 * Get a single option from Licenser settings.
 *
 * @param string|null $name Setting key name.
 * @return mixed
 */
function licenser_get_option( $name = null ) {
	if ( ! $name ) {
		return '';
	}

	return \Licenser\Models\Settings::instance()->get( (string) $name );
}

/**
 * Get the base site URL for Licenser public API routes.
 *
 * @return string
 */
function licenser_api_url() {
	return apply_filters( 'licenser_api_url', home_url( '/' ) );
}

/**
 * Build the public download URL for a product release.
 *
 * @param string $product_uuid Product UUID.
 * @param string $license_key  Optional license key.
 * @param array  $args         Optional query arguments (`version`, `channel`).
 * @return string
 */
function licenser_product_download_url( $product_uuid, $license_key = '', $args = [] ) {
	$route = 'licenser/v1/public/products/download/' . rawurlencode( (string) $product_uuid );
	$url   = rest_url( $route );

	$default_home = trailingslashit( home_url( '/' ) );
	$custom_base  = trailingslashit( (string) licenser_api_url() );

	if ( '' !== $custom_base && $custom_base !== $default_home && 0 === strpos( $url, $default_home ) ) {
		$url = $custom_base . substr( $url, strlen( $default_home ) );
	}

	$query = [
		'license_key' => $license_key,
	];

	if ( is_array( $args ) ) {
		if ( ! empty( $args['version'] ) ) {
			$query['version'] = sanitize_text_field( (string) $args['version'] );
		}
		if ( ! empty( $args['channel'] ) ) {
			$channel = sanitize_key( (string) $args['channel'] );
			if ( in_array( $channel, [ 'stable', 'beta', 'rc' ], true ) ) {
				$query['channel'] = $channel;
			}
		}
	}

	return add_query_arg( $query, $url );
}

/**
 * Parse a file path or URL and determine whether it is local or remote.
 *
 * @param string $file_path File URL or filesystem path.
 * @return array{remote_file: bool, file_path: string}
 */
function licenser_parse_file_path( $file_path ) {
	$file_path      = trim( (string) $file_path );
	$wp_uploads     = wp_upload_dir();
	$wp_uploads_dir = untrailingslashit( (string) $wp_uploads['basedir'] );
	$wp_uploads_url = untrailingslashit( (string) $wp_uploads['baseurl'] );

	// Paths that begin with '//' are always remote URLs.
	if ( '//' === substr( $file_path, 0, 2 ) ) {
		return [
			'remote_file' => true,
			'file_path'   => is_ssl() ? 'https:' . $file_path : 'http:' . $file_path,
		];
	}

	/*
	 * Match both HTTP and HTTPS schemes against wp_upload_dir() so customized
	 * uploads directories resolve reliably regardless of URL scheme.
	 */
	$url_prefixes = [];
	if ( '' !== $wp_uploads_url && '' !== $wp_uploads_dir ) {
		$url_prefixes[ set_url_scheme( $wp_uploads_url, 'https' ) ] = $wp_uploads_dir;
		$url_prefixes[ set_url_scheme( $wp_uploads_url, 'http' ) ]  = $wp_uploads_dir;
	}

	foreach ( $url_prefixes as $url_prefix => $dir_prefix ) {
		if ( 0 === strpos( $file_path, $url_prefix . '/' ) ) {
			return [
				'remote_file' => false,
				'file_path'   => $dir_prefix . substr( $file_path, strlen( $url_prefix ) ),
			];
		}
	}

	// Resolve root-relative paths under the configured uploads URL path.
	$uploads_url_path = untrailingslashit( (string) wp_parse_url( $wp_uploads_url, PHP_URL_PATH ) );

	if ( '' !== $uploads_url_path && '' !== $wp_uploads_dir && 0 === strpos( $file_path, $uploads_url_path . '/' ) ) {
		$resolved = realpath( $wp_uploads_dir . substr( $file_path, strlen( $uploads_url_path ) ) );
		return [
			'remote_file' => false,
			'file_path'   => $resolved ? $resolved : $wp_uploads_dir . substr( $file_path, strlen( $uploads_url_path ) ),
		];
	}

	$parsed_file_path = wp_parse_url( $file_path );
	$is_remote_scheme = isset( $parsed_file_path['scheme'] ) && in_array( strtolower( (string) $parsed_file_path['scheme'] ), [ 'http', 'https', 'ftp' ], true );

	if ( ! $is_remote_scheme && isset( $parsed_file_path['path'] ) ) {
		return [
			'remote_file' => false,
			'file_path'   => $parsed_file_path['path'],
		];
	}

	return [
		'remote_file' => true,
		'file_path'   => $file_path,
	];
}

/**
 * Check whether the current HTTP upload request is an authorized Licenser release upload.
 *
 * Verified strictly per request via Plupload multipart parameters and nonce,
 * preventing any cross-tab or unrelated media upload redirection.
 *
 * @return bool
 */
function licenser_is_release_upload_request() {
	if ( ! current_user_can( (string) apply_filters( 'licenser_admin_capability', 'manage_options', 'products' ) ) ) {
		return false;
	}

	if ( ! isset( $_POST['licenser_release_upload'], $_POST['licenser_upload_nonce'] ) ) {
		return false;
	}

	if ( '1' !== sanitize_text_field( wp_unslash( $_POST['licenser_release_upload'] ) ) ) {
		return false;
	}

	return (bool) wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['licenser_upload_nonce'] ) ), 'licenser_release_upload' );
}

/**
 * Ensure the release uploads directory contains protective `index.php` and `.htaccess` files.
 *
 * @param string $dir Absolute directory path.
 * @return void
 */
function licenser_protect_release_dir( $dir ) {
	if ( '' === $dir || ! wp_mkdir_p( $dir ) ) {
		return;
	}

	if ( ! function_exists( 'WP_Filesystem' ) ) {
		require_once ABSPATH . 'wp-admin/includes/file.php';
	}

	global $wp_filesystem;
	if ( ! WP_Filesystem() || ! $wp_filesystem ) {
		return;
	}

	$index_file = trailingslashit( $dir ) . 'index.php';
	if ( ! $wp_filesystem->exists( $index_file ) ) {
		$wp_filesystem->put_contents( $index_file, "<?php\n// Silence is golden.\n", FS_CHMOD_FILE );
	}

	$htaccess_file = trailingslashit( $dir ) . '.htaccess';
	if ( ! $wp_filesystem->exists( $htaccess_file ) ) {
		$rules = "<IfModule mod_authz_core.c>\n\tRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n\tOrder deny,allow\n\tDeny from all\n</IfModule>\nOptions -Indexes\n";
		$wp_filesystem->put_contents( $htaccess_file, $rules, FS_CHMOD_FILE );
	}
}

/**
 * Attach custom upload directory filter strictly for verified Licenser release uploads.
 *
 * @param array $file Uploaded file data.
 * @return array
 */
function licenser_license_manager_pre_upload( $file ) {
	if ( licenser_is_release_upload_request() ) {
		add_filter( 'upload_dir', 'licenser_license_manager_uploads_dir' );
		add_filter( 'wp_handle_upload', 'licenser_license_manager_post_upload' );
	}

	return $file;
}
add_filter( 'wp_handle_upload_prefilter', 'licenser_license_manager_pre_upload' );

/**
 * Remove the custom upload directory filter immediately after the release upload completes.
 *
 * @param array $upload Completed upload metadata.
 * @return array
 */
function licenser_license_manager_post_upload( $upload ) {
	remove_filter( 'upload_dir', 'licenser_license_manager_uploads_dir' );
	remove_filter( 'wp_handle_upload', 'licenser_license_manager_post_upload' );

	return $upload;
}

/**
 * Redirect verified Licenser release uploads into `uploads/license-manager`.
 *
 * @param array $param Upload directory parameters.
 * @return array
 */
function licenser_license_manager_uploads_dir( $param ) {
	if ( licenser_is_release_upload_request() ) {
		$mydir         = '/license-manager';
		$param['path'] = $param['basedir'] . $mydir;
		$param['url']  = $param['baseurl'] . $mydir;

		licenser_protect_release_dir( $param['path'] );
	}

	return $param;
}

/**
 * Normalize a domain or URL to `host/path` without scheme, `www.`, or trailing slash.
 *
 * @param string $url Raw URL or domain string.
 * @return string
 */
function licenser_get_clean_url( $url ) {
	$url = trim( (string) $url );
	if ( '' === $url ) {
		return '';
	}

	$parsed_url = wp_parse_url( $url );
	$host       = isset( $parsed_url['host'] ) ? strtolower( $parsed_url['host'] ) : '';
	$path       = isset( $parsed_url['path'] ) ? $parsed_url['path'] : '';

	$clean_url = $host . $path;

	// Remove leading www.
	$clean_url = preg_replace( '/^www\./i', '', $clean_url );

	// Remove trailing slash.
	$clean_url = untrailingslashit( (string) $clean_url );

	return $clean_url;
}

/**
 * Ensure a stored clean domain has a URL scheme for clickable links.
 *
 * @param string $domain Normalized domain or full URL.
 * @return string
 */
function licenser_format_domain_url( $domain ) {
	$domain = trim( (string) $domain );
	if ( '' === $domain ) {
		return '';
	}

	if ( ! preg_match( '#^https?://#i', $domain ) ) {
		$domain = 'https://' . ltrim( $domain, '/' );
	}

	return $domain;
}

/**
 * Return the transient cache prefix used by Licenser.
 *
 * @return string
 */
function licenser_cache_key() {
	return 'licenser_cache_';
}

/**
 * Retrieve a cached transient value.
 *
 * @param string $key Cache key suffix.
 * @return mixed
 */
function licenser_get_cache( $key ) {
	return get_transient( licenser_cache_key() . $key );
}

/**
 * Store a value in transient cache.
 *
 * @param string $key        Cache key suffix.
 * @param mixed  $value      Value to store.
 * @param int    $expiration Expiration in seconds (default 1 hour).
 * @return bool
 */
function licenser_set_cache( $key, $value, $expiration = HOUR_IN_SECONDS ) {
	return set_transient( licenser_cache_key() . $key, $value, $expiration );
}

/**
 * Delete one or all matching Licenser transient cache entries.
 *
 * @param string $key        Cache key or prefix.
 * @param bool   $sql_method Whether to delete all transients starting with `$key`.
 * @return bool|int
 */
function licenser_delete_cache( $key, $sql_method = false ) {
	$full_key = licenser_cache_key() . $key;

	if ( $sql_method ) {
		global $wpdb;

		$like_transient = $wpdb->esc_like( '_transient_' . $full_key ) . '%';

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		$option_names = $wpdb->get_col(
			$wpdb->prepare(
				"SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE %s",
				$like_transient
			)
		);

		$deleted = 0;
		foreach ( (array) $option_names as $option_name ) {
			$option_name = (string) $option_name;
			if ( 0 === strpos( $option_name, '_transient_' ) ) {
				$transient_name = substr( $option_name, strlen( '_transient_' ) );
				if ( delete_transient( $transient_name ) ) {
					++$deleted;
				}
			}
		}

		return $deleted;
	}

	return delete_transient( $full_key );
}
