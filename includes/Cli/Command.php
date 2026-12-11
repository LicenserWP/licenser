<?php
/**
 * WP-CLI commands for managing Licenser licenses, products, releases, cache, and health.
 *
 * @package Licenser
 */

namespace Licenser\Cli;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

use Licenser\Admin\Diagnostics;
use Licenser\Models\License;
use Licenser\Models\LicensePackage;
use Licenser\Models\License_Meta;
use Licenser\Models\Product;
use Licenser\Models\ProductRelease;
use WP_CLI;

/**
 * Manages Licenser licenses, products, releases, cache, and diagnostics via WP-CLI.
 */
class Command {

	/**
	 * Register all `wp licenser` subcommands when WP-CLI is active.
	 *
	 * @return void
	 */
	public static function register() {
		if ( ! defined( 'WP_CLI' ) || ! WP_CLI || ! class_exists( 'WP_CLI' ) ) {
			return;
		}

		$instance = new self();

		WP_CLI::add_command( 'licenser license list', [ $instance, 'license_list' ] );
		WP_CLI::add_command( 'licenser license get', [ $instance, 'license_get' ] );
		WP_CLI::add_command( 'licenser license create', [ $instance, 'license_create' ] );
		WP_CLI::add_command( 'licenser license extend', [ $instance, 'license_extend' ] );
		WP_CLI::add_command( 'licenser license revoke', [ $instance, 'license_revoke' ] );
		WP_CLI::add_command( 'licenser license export', [ $instance, 'license_export' ] );

		WP_CLI::add_command( 'licenser product list', [ $instance, 'product_list' ] );
		WP_CLI::add_command( 'licenser product release', [ $instance, 'product_release' ] );

		WP_CLI::add_command( 'licenser cache clear', [ $instance, 'cache_clear' ] );
		WP_CLI::add_command( 'licenser health', [ $instance, 'health_check' ] );
		WP_CLI::add_command( 'licenser health check', [ $instance, 'health_check' ] );
	}

	/**
	 * List licenses.
	 *
	 * ## OPTIONS
	 *
	 * [--product=<id|uuid>]
	 * : Filter by Licenser product ID or UUID.
	 *
	 * [--status=<status>]
	 * : Filter by computed status (`active`, `inactive`, `expired`, `expiring_soon`, or `all`).
	 * ---
	 * default: all
	 * ---
	 *
	 * [--source=<source>]
	 * : Filter by issuance source (e.g. `wc`, `edd`, `surecart`, `cli`, `manual`).
	 *
	 * [--limit=<number>]
	 * : Maximum number of licenses to return.
	 * ---
	 * default: 50
	 * ---
	 *
	 * [--format=<format>]
	 * : Render output in a particular format.
	 * ---
	 * default: table
	 * options:
	 *   - table
	 *   - json
	 *   - csv
	 *   - ids
	 * ---
	 *
	 * @param array $args       Positional arguments.
	 * @param array $assoc_args Associative flags.
	 * @return void
	 */
	public function license_list( $args, $assoc_args ) { // phpcs:ignore Generic.CodeAnalysis.UnusedFunctionParameter.FoundBeforeLastUsed
		$product_id = 0;
		if ( ! empty( $assoc_args['product'] ) ) {
			$product = $this->resolve_product( (string) $assoc_args['product'] );
			if ( ! $product ) {
				WP_CLI::error( __( 'Product not found.', 'licenser' ) );
				return;
			}
			$product_id = (int) $product->id;
		}

		$status_filter = isset( $assoc_args['status'] ) ? sanitize_key( (string) $assoc_args['status'] ) : 'all';
		$limit         = isset( $assoc_args['limit'] ) ? max( 1, absint( $assoc_args['limit'] ) ) : 50;
		$format        = isset( $assoc_args['format'] ) ? sanitize_key( (string) $assoc_args['format'] ) : 'table';

		$query = [
			'number'     => $limit,
			'product_id' => $product_id,
			'source'     => isset( $assoc_args['source'] ) ? sanitize_text_field( (string) $assoc_args['source'] ) : '',
		];

		if ( 'all' !== $status_filter && '' !== $status_filter ) {
			$query['status_filter'] = $status_filter;
		}

		$rows = License::instance()->get_all( $query );
		$rows = is_array( $rows ) ? $rows : [];

		if ( 'ids' === $format ) {
			$ids = array_map(
				static function ( $row ) {
					return (int) $row->id;
				},
				$rows
			);
			WP_CLI::line( implode( ' ', $ids ) );
			return;
		}

		$items = [];
		foreach ( $rows as $row ) {
			$items[] = [
				'id'           => (int) $row->id,
				'license_key'  => (string) $row->license_key,
				'product_id'   => (int) $row->product_id,
				'status'       => License::instance()->get_computed_status( $row ),
				'domain_limit' => 0 === (int) $row->domain_limit ? 'unlimited' : (int) $row->domain_limit,
				'expires'      => 1 === (int) $row->is_lifetime ? 'lifetime' : (string) ( $row->end_date ?? '' ),
				'source'       => (string) ( $row->source ?? '' ),
			];
		}

		$this->format_output( $format, $items, [ 'id', 'license_key', 'product_id', 'status', 'domain_limit', 'expires', 'source' ] );
	}

	/**
	 * Display details for a single license by ID or license key.
	 *
	 * ## OPTIONS
	 *
	 * <identifier>
	 * : Numeric license ID or license key.
	 *
	 * [--format=<format>]
	 * : Output format (`table`, `json`, `yaml`).
	 * ---
	 * default: table
	 * ---
	 *
	 * @param array $args       Positional arguments.
	 * @param array $assoc_args Associative flags.
	 * @return void
	 */
	public function license_get( $args, $assoc_args ) {
		$identifier = isset( $args[0] ) ? (string) $args[0] : '';
		$license    = $this->resolve_license( $identifier );
		if ( ! $license ) {
			WP_CLI::error( __( 'License not found.', 'licenser' ) );
			return;
		}

		$domains = License::instance()->get_domains(
			[
				'license_id' => (int) $license->id,
				'status'     => 1,
			]
		);
		$domains = is_array( $domains ) ? $domains : [];

		$data = [
			'id'             => (int) $license->id,
			'license_key'    => (string) $license->license_key,
			'product_id'     => (int) $license->product_id,
			'package_id'     => (int) ( $license->package_id ?? 0 ),
			'status'         => License::instance()->get_computed_status( $license ),
			'domain_limit'   => (int) $license->domain_limit,
			'active_domains' => count( $domains ),
			'is_lifetime'    => 1 === (int) $license->is_lifetime ? 'yes' : 'no',
			'end_date'       => 1 === (int) $license->is_lifetime ? 'lifetime' : (string) ( $license->end_date ?? '' ),
			'source'         => (string) ( $license->source ?? '' ),
			'source_id'      => (int) ( $license->source_id ?? 0 ),
			'dated'          => (string) ( $license->dated ?? '' ),
		];

		$format = isset( $assoc_args['format'] ) ? sanitize_key( (string) $assoc_args['format'] ) : 'table';
		if ( 'json' === $format ) {
			WP_CLI::line( (string) wp_json_encode( $data, JSON_PRETTY_PRINT ) );
			return;
		}

		$rows = [];
		foreach ( $data as $field => $value ) {
			$rows[] = [
				'Field' => $field,
				'Value' => (string) $value,
			];
		}

		$this->format_output( $format, $rows, [ 'Field', 'Value' ] );
	}

	/**
	 * Create a new license key.
	 *
	 * ## OPTIONS
	 *
	 * --product=<id|uuid>
	 * : Product ID or UUID to issue the license for.
	 *
	 * [--package=<id>]
	 * : Optional license package ID to inherit domain limit and duration from.
	 *
	 * [--domain-limit=<number>]
	 * : Maximum active domains (`0` for unlimited).
	 *
	 * [--expires=<date|lifetime>]
	 * : Expiration date (`YYYY-MM-DD`) or `lifetime`.
	 *
	 * [--days=<number>]
	 * : Number of days from now until expiration.
	 *
	 * [--status=<active|inactive>]
	 * : Initial license status.
	 * ---
	 * default: active
	 * ---
	 *
	 * [--key=<license_key>]
	 * : Explicit license key (auto-generated when omitted).
	 *
	 * [--source=<source>]
	 * : Issuance source label.
	 * ---
	 * default: cli
	 * ---
	 *
	 * [--email=<email>]
	 * : Optional customer email stored in license metadata.
	 *
	 * [--name=<name>]
	 * : Optional customer name stored in license metadata.
	 *
	 * [--porcelain]
	 * : Output only the generated license key.
	 *
	 * @param array $args       Positional arguments.
	 * @param array $assoc_args Associative flags.
	 * @return void
	 */
	public function license_create( $args, $assoc_args ) { // phpcs:ignore Generic.CodeAnalysis.UnusedFunctionParameter.FoundBeforeLastUsed
		if ( empty( $assoc_args['product'] ) ) {
			WP_CLI::error( __( 'The --product=<id|uuid> flag is required.', 'licenser' ) );
			return;
		}

		$product = $this->resolve_product( (string) $assoc_args['product'] );
		if ( ! $product ) {
			WP_CLI::error( __( 'Product not found.', 'licenser' ) );
			return;
		}

		$package_id   = isset( $assoc_args['package'] ) ? absint( $assoc_args['package'] ) : 0;
		$domain_limit = isset( $assoc_args['domain-limit'] ) ? absint( $assoc_args['domain-limit'] ) : null;
		$is_lifetime  = 0;
		$end_date     = null;

		if ( $package_id > 0 ) {
			$package = LicensePackage::instance()->get( $package_id );
			if ( ! $package || (int) $package->product_id !== (int) $product->id ) {
				WP_CLI::error( __( 'Package not found for the specified product.', 'licenser' ) );
				return;
			}
			if ( null === $domain_limit ) {
				$domain_limit = absint( $package->domain_limit );
			}
			if ( 0 === (int) $package->update_period ) {
				$is_lifetime = 1;
			} else {
				$end_date = licenser_date( 'Y-m-d H:i:s', time() + ( absint( $package->update_period ) * DAY_IN_SECONDS ) );
			}
		}

		if ( isset( $assoc_args['expires'] ) ) {
			$raw_expires = strtolower( trim( (string) $assoc_args['expires'] ) );
			if ( 'lifetime' === $raw_expires ) {
				$is_lifetime = 1;
				$end_date    = null;
			} else {
				$ts = strtotime( (string) $assoc_args['expires'] );
				if ( false === $ts ) {
					WP_CLI::error( __( 'Invalid --expires date format. Use YYYY-MM-DD or "lifetime".', 'licenser' ) );
					return;
				}
				$is_lifetime = 0;
				$end_date    = licenser_date( 'Y-m-d H:i:s', $ts );
			}
		} elseif ( isset( $assoc_args['days'] ) ) {
			$days = absint( $assoc_args['days'] );
			if ( 0 === $days ) {
				$is_lifetime = 1;
				$end_date    = null;
			} else {
				$is_lifetime = 0;
				$end_date    = licenser_date( 'Y-m-d H:i:s', time() + ( $days * DAY_IN_SECONDS ) );
			}
		} elseif ( null === $end_date && 0 === $is_lifetime ) {
			$end_date = licenser_date( 'Y-m-d H:i:s', time() + ( 365 * DAY_IN_SECONDS ) );
		}

		$status_raw = isset( $assoc_args['status'] ) ? sanitize_key( (string) $assoc_args['status'] ) : 'active';
		$status_int = in_array( $status_raw, [ 'inactive', '0', 'revoked' ], true ) ? 0 : 1;

		$payload = [
			'product_id'   => (int) $product->id,
			'package_id'   => $package_id > 0 ? $package_id : '',
			'status'       => $status_int,
			'license_key'  => isset( $assoc_args['key'] ) ? sanitize_text_field( (string) $assoc_args['key'] ) : '',
			'domain_limit' => null !== $domain_limit ? $domain_limit : 1,
			'is_lifetime'  => $is_lifetime,
			'end_date'     => $end_date,
			'source'       => isset( $assoc_args['source'] ) ? sanitize_text_field( (string) $assoc_args['source'] ) : 'cli',
			'source_id'    => 0,
		];

		$license_id = License::instance()->create( $payload );
		if ( ! $license_id ) {
			WP_CLI::error( __( 'Could not create license.', 'licenser' ) );
			return;
		}

		if ( ! empty( $assoc_args['email'] ) ) {
			$email = sanitize_email( (string) $assoc_args['email'] );
			if ( '' !== $email ) {
				License_Meta::instance()->update( $license_id, 'customer_email', $email );
			}
		}
		if ( ! empty( $assoc_args['name'] ) ) {
			$name = sanitize_text_field( (string) $assoc_args['name'] );
			if ( '' !== $name ) {
				License_Meta::instance()->update( $license_id, 'customer_name', $name );
			}
		}

		$created = License::instance()->get( $license_id );
		$key     = $created ? (string) $created->license_key : (string) $payload['license_key'];

		if ( ! empty( $assoc_args['porcelain'] ) ) {
			WP_CLI::line( $key );
			return;
		}

		WP_CLI::success(
			sprintf(
				/* translators: 1: Numeric license ID, 2: Generated license key. */
				__( 'Created license #%1$d: %2$s', 'licenser' ),
				$license_id,
				$key
			)
		);
	}

	/**
	 * Extend a license's expiration date or convert it to lifetime.
	 *
	 * ## OPTIONS
	 *
	 * <identifier>
	 * : Numeric license ID or license key.
	 *
	 * [--days=<number>]
	 * : Number of days to add (extends from existing future expiry or from now if already expired).
	 *
	 * [--date=<YYYY-MM-DD>]
	 * : Set an explicit expiration date.
	 *
	 * [--lifetime]
	 * : Convert the license to a lifetime license.
	 *
	 * @param array $args       Positional arguments.
	 * @param array $assoc_args Associative flags.
	 * @return void
	 */
	public function license_extend( $args, $assoc_args ) {
		$identifier = isset( $args[0] ) ? (string) $args[0] : '';
		$license    = $this->resolve_license( $identifier );
		if ( ! $license ) {
			WP_CLI::error( __( 'License not found.', 'licenser' ) );
			return;
		}

		$is_lifetime = 0;
		$end_date    = null;

		if ( ! empty( $assoc_args['lifetime'] ) ) {
			$is_lifetime = 1;
			$end_date    = null;
		} elseif ( ! empty( $assoc_args['date'] ) ) {
			$ts = strtotime( (string) $assoc_args['date'] );
			if ( false === $ts ) {
				WP_CLI::error( __( 'Invalid --date value. Use YYYY-MM-DD.', 'licenser' ) );
				return;
			}
			$end_date = licenser_date( 'Y-m-d H:i:s', $ts );
		} elseif ( ! empty( $assoc_args['days'] ) ) {
			$days = absint( $assoc_args['days'] );
			if ( $days < 1 ) {
				WP_CLI::error( __( 'The --days value must be a positive integer.', 'licenser' ) );
				return;
			}
			$base = time();
			if ( 1 !== (int) $license->is_lifetime && ! empty( $license->end_date ) ) {
				$existing_ts = strtotime( (string) $license->end_date );
				if ( false !== $existing_ts && $existing_ts > $base ) {
					$base = $existing_ts;
				}
			}
			$end_date = licenser_date( 'Y-m-d H:i:s', $base + ( $days * DAY_IN_SECONDS ) );
		} else {
			WP_CLI::error( __( 'Provide --days=<n>, --date=<YYYY-MM-DD>, or --lifetime.', 'licenser' ) );
			return;
		}

		License::instance()->create(
			[
				'id'           => (int) $license->id,
				'status'       => 1,
				'license_key'  => (string) $license->license_key,
				'product_id'   => (int) $license->product_id,
				'package_id'   => isset( $license->package_id ) ? $license->package_id : '',
				'source'       => (string) ( $license->source ?? '' ),
				'source_id'    => (int) ( $license->source_id ?? 0 ),
				'end_date'     => $end_date,
				'is_lifetime'  => $is_lifetime,
				'domain_limit' => (int) $license->domain_limit,
			]
		);

		WP_CLI::success(
			sprintf(
				/* translators: 1: License ID, 2: New expiry date or 'lifetime'. */
				__( 'Extended license #%1$d (expires: %2$s).', 'licenser' ),
				(int) $license->id,
				1 === $is_lifetime ? 'lifetime' : (string) $end_date
			)
		);
	}

	/**
	 * Revoke (deactivate) or re-activate a license key.
	 *
	 * ## OPTIONS
	 *
	 * <identifier>
	 * : Numeric license ID or license key.
	 *
	 * [--reactivate]
	 * : Re-activate the license instead of revoking it.
	 *
	 * @param array $args       Positional arguments.
	 * @param array $assoc_args Associative flags.
	 * @return void
	 */
	public function license_revoke( $args, $assoc_args ) {
		$identifier = isset( $args[0] ) ? (string) $args[0] : '';
		$license    = $this->resolve_license( $identifier );
		if ( ! $license ) {
			WP_CLI::error( __( 'License not found.', 'licenser' ) );
			return;
		}

		$new_status = ! empty( $assoc_args['reactivate'] ) ? 1 : 0;

		License::instance()->create(
			[
				'id'           => (int) $license->id,
				'status'       => $new_status,
				'license_key'  => (string) $license->license_key,
				'product_id'   => (int) $license->product_id,
				'package_id'   => isset( $license->package_id ) ? $license->package_id : '',
				'source'       => (string) ( $license->source ?? '' ),
				'source_id'    => (int) ( $license->source_id ?? 0 ),
				'end_date'     => $license->end_date,
				'is_lifetime'  => (int) $license->is_lifetime,
				'domain_limit' => (int) $license->domain_limit,
			]
		);

		if ( 1 === $new_status ) {
			WP_CLI::success(
				sprintf(
					/* translators: %d: Numeric license ID. */
					__( 'Reactivated license #%d.', 'licenser' ),
					(int) $license->id
				)
			);
			return;
		}

		WP_CLI::success(
			sprintf(
				/* translators: %d: Numeric license ID. */
				__( 'Revoked license #%d.', 'licenser' ),
				(int) $license->id
			)
		);
	}

	/**
	 * Export licenses as formula-safe CSV to stdout or a file.
	 *
	 * ## OPTIONS
	 *
	 * [--product=<id|uuid>]
	 * : Optional product filter.
	 *
	 * [--status=<status>]
	 * : Optional computed status filter (`active`, `inactive`, `expired`, `expiring_soon`, `all`).
	 * ---
	 * default: all
	 * ---
	 *
	 * [--file=<path>]
	 * : Write CSV to the given file path instead of stdout.
	 *
	 * @param array $args       Positional arguments.
	 * @param array $assoc_args Associative flags.
	 * @return void
	 */
	public function license_export( $args, $assoc_args ) { // phpcs:ignore Generic.CodeAnalysis.UnusedFunctionParameter.FoundBeforeLastUsed
		$product_id = 0;
		if ( ! empty( $assoc_args['product'] ) ) {
			$product = $this->resolve_product( (string) $assoc_args['product'] );
			if ( ! $product ) {
				WP_CLI::error( __( 'Product not found.', 'licenser' ) );
				return;
			}
			$product_id = (int) $product->id;
		}

		$status_filter = isset( $assoc_args['status'] ) ? sanitize_key( (string) $assoc_args['status'] ) : 'all';
		$query         = [
			'number'     => -1,
			'product_id' => $product_id,
		];
		if ( 'all' !== $status_filter && '' !== $status_filter ) {
			$query['status_filter'] = $status_filter;
		}

		$rows = License::instance()->get_all( $query );
		$rows = is_array( $rows ) ? $rows : [];

		$lines   = [];
		$lines[] = $this->csv_row( [ 'id', 'license_key', 'product_id', 'package_id', 'status', 'domain_limit', 'is_lifetime', 'end_date', 'source', 'source_id', 'dated' ] );

		foreach ( $rows as $row ) {
			$lines[] = $this->csv_row(
				[
					(string) (int) $row->id,
					(string) $row->license_key,
					(string) (int) $row->product_id,
					(string) (int) ( $row->package_id ?? 0 ),
					License::instance()->get_computed_status( $row ),
					(string) (int) $row->domain_limit,
					(string) (int) $row->is_lifetime,
					1 === (int) $row->is_lifetime ? '' : (string) ( $row->end_date ?? '' ),
					(string) ( $row->source ?? '' ),
					(string) (int) ( $row->source_id ?? 0 ),
					(string) ( $row->dated ?? '' ),
				]
			);
		}

		$csv = implode( "\n", $lines ) . "\n";

		if ( ! empty( $assoc_args['file'] ) ) {
			$file = (string) $assoc_args['file'];
			if ( ! function_exists( 'WP_Filesystem' ) && defined( 'ABSPATH' ) && file_exists( ABSPATH . 'wp-admin/includes/file.php' ) ) {
				require_once ABSPATH . 'wp-admin/includes/file.php';
			}
			global $wp_filesystem;
			if ( function_exists( 'WP_Filesystem' ) && WP_Filesystem() && is_object( $wp_filesystem ) ) {
				if ( ! $wp_filesystem->put_contents( $file, $csv, defined( 'FS_CHMOD_FILE' ) ? FS_CHMOD_FILE : 0644 ) ) {
					WP_CLI::error( __( 'Unable to write CSV export file.', 'licenser' ) );
					return;
				}
			} else {
				WP_CLI::error( __( 'WordPress filesystem could not be initialized.', 'licenser' ) );
				return;
			}

			WP_CLI::success(
				sprintf(
					/* translators: 1: Exported license count, 2: Destination file path. */
					__( 'Exported %1$d license(s) to %2$s.', 'licenser' ),
					count( $rows ),
					$file
				)
			);
			return;
		}

		WP_CLI::line( rtrim( $csv, "\n" ) );
	}

	/**
	 * List registered Licenser products.
	 *
	 * ## OPTIONS
	 *
	 * [--type=<plugin|theme>]
	 * : Filter by product type.
	 *
	 * [--status=<active|draft|trash|all>]
	 * : Filter by product status.
	 * ---
	 * default: active
	 * ---
	 *
	 * [--format=<format>]
	 * : Output format (`table`, `json`, `csv`).
	 * ---
	 * default: table
	 * ---
	 *
	 * @param array $args       Positional arguments.
	 * @param array $assoc_args Associative flags.
	 * @return void
	 */
	public function product_list( $args, $assoc_args ) { // phpcs:ignore Generic.CodeAnalysis.UnusedFunctionParameter.FoundBeforeLastUsed
		$query = [
			'number'       => -1,
			'inc_packages' => false,
			'status'       => isset( $assoc_args['status'] ) ? sanitize_key( (string) $assoc_args['status'] ) : 'active',
		];
		if ( ! empty( $assoc_args['type'] ) ) {
			$query['product_type'] = sanitize_key( (string) $assoc_args['type'] );
		}

		$products = Product::instance()->get_all( $query );
		$products = is_array( $products ) ? $products : [];

		$items = [];
		foreach ( $products as $product ) {
			$items[] = [
				'id'           => (int) $product->id,
				'name'         => (string) $product->name,
				'slug'         => (string) $product->slug,
				'product_type' => (string) $product->product_type,
				'status'       => (string) $product->status,
				'uuid'         => (string) $product->uuid,
			];
		}

		$format = isset( $assoc_args['format'] ) ? sanitize_key( (string) $assoc_args['format'] ) : 'table';
		$this->format_output( $format, $items, [ 'id', 'name', 'slug', 'product_type', 'status', 'uuid' ] );
	}

	/**
	 * Publish a new release for a Licenser product.
	 *
	 * ## OPTIONS
	 *
	 * <product>
	 * : Product ID or UUID.
	 *
	 * --version=<version>
	 * : Release version number (e.g. `1.4.0` or `2.0.0-beta.1`).
	 *
	 * --download-link=<url>
	 * : Release ZIP download URL.
	 *
	 * [--file-name=<name>]
	 * : Optional archive file name.
	 *
	 * [--channel=<stable|beta|rc>]
	 * : Release channel.
	 * ---
	 * default: stable
	 * ---
	 *
	 * [--changelog=<html_or_text>]
	 * : Optional release changelog.
	 *
	 * [--release-date=<date>]
	 * : Optional release date (`YYYY-MM-DD` or `YYYY-MM-DD HH:MM:SS`).
	 *
	 * @param array $args       Positional arguments.
	 * @param array $assoc_args Associative flags.
	 * @return void
	 */
	public function product_release( $args, $assoc_args ) {
		$identifier = isset( $args[0] ) ? (string) $args[0] : '';
		$product    = $this->resolve_product( $identifier );
		if ( ! $product ) {
			WP_CLI::error( __( 'Product not found.', 'licenser' ) );
			return;
		}

		$version       = isset( $assoc_args['version'] ) ? sanitize_text_field( (string) $assoc_args['version'] ) : '';
		$download_link = isset( $assoc_args['download-link'] ) ? esc_url_raw( (string) $assoc_args['download-link'] ) : '';

		if ( '' === $version ) {
			WP_CLI::error( __( 'The --version=<version> flag is required.', 'licenser' ) );
			return;
		}
		if ( '' === $download_link || ! preg_match( '#^https?://#i', $download_link ) ) {
			WP_CLI::error( __( 'A valid HTTP/HTTPS --download-link=<url> is required.', 'licenser' ) );
			return;
		}

		$channel = isset( $assoc_args['channel'] ) ? ProductRelease::normalize_channel( (string) $assoc_args['channel'] ) : 'stable';

		$release_id = ProductRelease::instance()->create(
			[
				'product_id'    => (int) $product->id,
				'version'       => $version,
				'channel'       => $channel,
				'download_link' => $download_link,
				'file_name'     => isset( $assoc_args['file-name'] ) ? sanitize_text_field( (string) $assoc_args['file-name'] ) : '',
				'changelog'     => isset( $assoc_args['changelog'] ) ? (string) $assoc_args['changelog'] : '',
				'release_date'  => isset( $assoc_args['release-date'] ) ? sanitize_text_field( (string) $assoc_args['release-date'] ) : '',
			]
		);

		if ( ! $release_id ) {
			WP_CLI::error( __( 'Failed to publish product release.', 'licenser' ) );
			return;
		}

		$release = ProductRelease::instance()->get( $release_id );
		if ( $release ) {
			/**
			 * Fires after a release is published via WP-CLI.
			 *
			 * @param object $product Product record.
			 * @param object $release Published release record.
			 */
			do_action( 'licenser_cli_release_published', $product, $release );
		}

		WP_CLI::success(
			sprintf(
				/* translators: 1: Release version, 2: Channel name, 3: Product name, 4: Release ID. */
				__( 'Published release v%1$s (%2$s) for %3$s (release #%4$d).', 'licenser' ),
				$version,
				$channel,
				(string) $product->name,
				$release_id
			)
		);
	}

	/**
	 * Clear all cached Licenser product transients.
	 *
	 * @param array $args       Positional arguments.
	 * @param array $assoc_args Associative flags.
	 * @return void
	 */
	public function cache_clear( $args, $assoc_args ) { // phpcs:ignore Generic.CodeAnalysis.UnusedFunctionParameter.FoundAfterLastUsed
		if ( function_exists( 'licenser_delete_cache' ) ) {
			licenser_delete_cache();
		}

		WP_CLI::success( __( 'Cleared all Licenser product caches.', 'licenser' ) );
	}

	/**
	 * Run read-only Licenser server health and storage security diagnostics.
	 *
	 * ## OPTIONS
	 *
	 * [--format=<format>]
	 * : Output format (`table`, `json`).
	 * ---
	 * default: table
	 * ---
	 *
	 * [--no-fail]
	 * : Exit with code 0 even if a diagnostic reports critical status.
	 *
	 * @param array $args       Positional arguments.
	 * @param array $assoc_args Associative flags.
	 * @return void
	 */
	public function health_check( $args, $assoc_args ) { // phpcs:ignore Generic.CodeAnalysis.UnusedFunctionParameter.FoundBeforeLastUsed
		$diagnostics = new Diagnostics( false );
		$report      = $diagnostics->get_diagnostics_report();
		$format      = isset( $assoc_args['format'] ) ? sanitize_key( (string) $assoc_args['format'] ) : 'table';

		$has_critical = false;
		$rows         = [];
		foreach ( $report as $check_key => $item ) {
			$status = isset( $item['status'] ) ? (string) $item['status'] : 'warning';
			if ( 'critical' === $status ) {
				$has_critical = true;
			}
			$rows[] = [
				'check'   => $check_key,
				'status'  => $status,
				'label'   => isset( $item['label'] ) ? (string) $item['label'] : '',
				'message' => isset( $item['message'] ) ? (string) $item['message'] : '',
			];
		}

		if ( 'json' === $format ) {
			WP_CLI::line( (string) wp_json_encode( $report, JSON_PRETTY_PRINT ) );
		} else {
			$this->format_output( $format, $rows, [ 'check', 'status', 'label', 'message' ] );
		}

		if ( $has_critical && empty( $assoc_args['no-fail'] ) ) {
			WP_CLI::error( __( 'One or more Licenser health checks reported a critical issue.', 'licenser' ) );
			return;
		}

		WP_CLI::success( __( 'Licenser health checks completed.', 'licenser' ) );
	}

	/**
	 * Resolve a Licenser product by numeric ID or UUID.
	 *
	 * @param string $identifier Product ID or UUID.
	 * @return object|null
	 */
	private function resolve_product( $identifier ) {
		$identifier = trim( sanitize_text_field( $identifier ) );
		if ( '' === $identifier ) {
			return null;
		}

		$model = Product::instance();
		if ( ctype_digit( $identifier ) ) {
			$product = $model->get( absint( $identifier ) );
			if ( $product ) {
				return $product;
			}
		}

		return $model->get( $identifier, [ 'get_by' => 'uuid' ] );
	}

	/**
	 * Resolve a license by numeric ID or license key.
	 *
	 * @param string $identifier License ID or key.
	 * @return object|null
	 */
	private function resolve_license( $identifier ) {
		$identifier = trim( sanitize_text_field( $identifier ) );
		if ( '' === $identifier ) {
			return null;
		}

		$model = License::instance();
		if ( ctype_digit( $identifier ) ) {
			$license = $model->get( absint( $identifier ) );
			if ( $license ) {
				return $license;
			}
		}

		return $model->get( $identifier, [ 'get_by' => 'key' ] );
	}

	/**
	 * Format tabular or structured WP-CLI output with a fallback when WP_CLI\Utils is stubbed.
	 *
	 * @param string $format Output format (`table`, `json`, `csv`, `yaml`).
	 * @param array  $items  Array of associative arrays.
	 * @param array  $fields Column names.
	 * @return void
	 */
	private function format_output( $format, $items, $fields ) {
		if ( function_exists( 'WP_CLI\\Utils\\format_items' ) ) {
			\WP_CLI\Utils\format_items( $format, $items, $fields );
			return;
		}

		if ( 'json' === $format ) {
			WP_CLI::line( (string) wp_json_encode( $items, JSON_PRETTY_PRINT ) );
			return;
		}

		if ( 'csv' === $format ) {
			WP_CLI::line( $this->csv_row( $fields ) );
			foreach ( $items as $item ) {
				$line = [];
				foreach ( $fields as $field ) {
					$line[] = isset( $item[ $field ] ) ? (string) $item[ $field ] : '';
				}
				WP_CLI::line( $this->csv_row( $line ) );
			}
			return;
		}

		WP_CLI::line( implode( "\t", $fields ) );
		foreach ( $items as $item ) {
			$line = [];
			foreach ( $fields as $field ) {
				$line[] = isset( $item[ $field ] ) ? (string) $item[ $field ] : '';
			}
			WP_CLI::line( implode( "\t", $line ) );
		}
	}

	/**
	 * Serialize a single RFC-4180 CSV line while neutralizing spreadsheet formula injection.
	 *
	 * @param array<int, string> $cells Cell values.
	 * @return string
	 */
	private function csv_row( $cells ) {
		$encoded = [];
		foreach ( $cells as $cell ) {
			$value = (string) $cell;
			if ( '' !== $value && in_array( $value[0], [ '=', '+', '-', '@', "\t", "\r" ], true ) ) {
				$value = "'" . $value;
			}
			$encoded[] = '"' . str_replace( '"', '""', $value ) . '"';
		}

		return implode( ',', $encoded );
	}
}
