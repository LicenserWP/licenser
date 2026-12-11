<?php

namespace Licenser\Models;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Product release model class.
 */
class ProductRelease {

	use \Licenser\Traits\SingletonTraitSelf;

	/**
	 * Supported release channels.
	 *
	 * @var string[]
	 */
	const CHANNELS = [
		'stable',
		'beta',
		'rc',
	];

	/**
	 * Allowed columns in the product_releases table.
	 *
	 * @var string[]
	 */
	const ALLOWED_COLUMNS = [
		'id',
		'product_id',
		'version',
		'channel',
		'changelog',
		'file_name',
		'download_link',
		'release_date',
	];

	/**
	 * Normalize a release channel to one of `stable`, `beta`, or `rc`.
	 *
	 * @param mixed $channel Raw channel value.
	 * @return string
	 */
	public static function normalize_channel( $channel ) {
		$channel = sanitize_key( (string) $channel );

		return in_array( $channel, self::CHANNELS, true ) ? $channel : 'stable';
	}

	/**
	 * Sanitize a column list against allowed release columns.
	 *
	 * @param array|string $columns Requested columns.
	 * @return string
	 */
	protected function sanitize_columns( $columns ) {
		if ( empty( $columns ) || '*' === $columns ) {
			return '*';
		}

		if ( is_string( $columns ) ) {
			$columns = explode( ',', $columns );
		}

		$safe = [];
		foreach ( (array) $columns as $column ) {
			$column = trim( (string) $column );
			if ( in_array( $column, self::ALLOWED_COLUMNS, true ) ) {
				$safe[] = $column;
			}
		}

		return ! empty( $safe ) ? implode( ', ', $safe ) : '*';
	}

	/**
	 * Get a single release by release ID or product ID.
	 *
	 * @param int   $id   Release ID or product ID.
	 * @param array $args Query arguments.
	 * @return object|null
	 */
	public function get( $id, $args = [] ) {
		$args = wp_parse_args(
			$args,
			[
				'columns' => [],
				'get_by'  => '',
				'version' => '',
				'channel' => '',
			]
		);

		global $wpdb;

		$columns     = esc_sql( $this->sanitize_columns( $args['columns'] ) );
		$has_version = ! empty( $args['version'] ) ? 1 : 0;
		$version     = sanitize_text_field( (string) $args['version'] );
		$raw_channel = sanitize_key( (string) $args['channel'] );
		$has_channel = in_array( $raw_channel, self::CHANNELS, true ) ? 1 : 0;
		$channel     = $has_channel ? $raw_channel : '';

		if ( 'product_id' === $args['get_by'] ) {
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
			return $wpdb->get_row(
				$wpdb->prepare(
					"SELECT {$columns} FROM {$wpdb->licenser_product_releases} WHERE product_id = %d AND ( 0 = %d OR version = %s ) AND ( 0 = %d OR channel = %s OR ( 'stable' = %s AND ( channel = '' OR channel IS NULL ) ) ) ORDER BY id DESC, release_date DESC LIMIT 1", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
					absint( $id ),
					$has_version,
					$version,
					$has_channel,
					$channel,
					$channel
				)
			);
		}

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		return $wpdb->get_row(
			$wpdb->prepare(
				"SELECT {$columns} FROM {$wpdb->licenser_product_releases} WHERE id = %d AND ( 0 = %d OR version = %s ) AND ( 0 = %d OR channel = %s OR ( 'stable' = %s AND ( channel = '' OR channel IS NULL ) ) ) ORDER BY id DESC, release_date DESC LIMIT 1", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
				absint( $id ),
				$has_version,
				$version,
				$has_channel,
				$channel,
				$channel
			)
		);
	}

	/**
	 * Get the latest stable release for a product.
	 *
	 * @param int $product_id Product ID.
	 * @return object|null
	 */
	public function get_stable( $product_id ) {
		global $wpdb;

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		return $wpdb->get_row(
			$wpdb->prepare(
				"SELECT * FROM {$wpdb->licenser_product_releases} WHERE product_id = %d AND ( channel = 'stable' OR channel = '' OR channel IS NULL ) ORDER BY id DESC, release_date DESC LIMIT 1",
				absint( $product_id )
			)
		);
	}

	/**
	 * Get the newest pre-release (`beta` or `rc`) that is newer than the current stable release.
	 *
	 * @param int    $product_id Product ID.
	 * @param string $channel    Optional specific prerelease channel (`beta`, `rc`, or empty for either).
	 * @return object|null
	 */
	public function get_latest_prerelease( $product_id, $channel = '' ) {
		global $wpdb;

		$product_id = absint( $product_id );
		$channel    = sanitize_key( (string) $channel );

		if ( 'rc' === $channel ) {
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
			$prereleases = $wpdb->get_results(
				$wpdb->prepare(
					"SELECT * FROM {$wpdb->licenser_product_releases} WHERE product_id = %d AND channel = 'rc' ORDER BY id DESC, release_date DESC LIMIT 20",
					$product_id
				)
			);
		} else {
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
			$prereleases = $wpdb->get_results(
				$wpdb->prepare(
					"SELECT * FROM {$wpdb->licenser_product_releases} WHERE product_id = %d AND channel IN ( 'beta', 'rc' ) ORDER BY id DESC, release_date DESC LIMIT 20",
					$product_id
				)
			);
		}

		if ( empty( $prereleases ) || ! is_array( $prereleases ) ) {
			return null;
		}

		$best = null;
		foreach ( $prereleases as $candidate ) {
			if ( empty( $candidate->version ) ) {
				continue;
			}
			if ( null === $best || version_compare( (string) $candidate->version, (string) $best->version, '>' ) ) {
				$best = $candidate;
			}
		}

		if ( ! $best ) {
			return null;
		}

		$stable = $this->get_stable( $product_id );
		if ( $stable && ! empty( $stable->version ) && version_compare( (string) $best->version, (string) $stable->version, '<=' ) ) {
			return null;
		}

		return $best;
	}

	/**
	 * Resolve the latest release eligible for a requested update channel.
	 *
	 * - `stable`: returns the latest stable release only.
	 * - `rc`: returns the highest `rc` release if newer than stable, else latest stable.
	 * - `beta` (or `prerelease`): returns the highest `beta`/`rc` release if newer than stable, else latest stable.
	 *
	 * @param int    $product_id Product ID.
	 * @param string $channel    Requested channel (`stable`, `beta`, `rc`, `prerelease`).
	 * @return object|null
	 */
	public function get_latest_for_channel( $product_id, $channel = 'stable' ) {
		$channel = sanitize_key( (string) $channel );
		$stable  = $this->get_stable( $product_id );

		if ( ! in_array( $channel, [ 'beta', 'rc', 'prerelease' ], true ) ) {
			return $stable;
		}

		$prerelease = $this->get_latest_prerelease( $product_id, 'rc' === $channel ? 'rc' : '' );

		return $prerelease ? $prerelease : $stable;
	}

	/**
	 * Get all releases matching arguments.
	 *
	 * @param array $args Query arguments.
	 * @return array
	 */
	public function get_all( $args = [] ) {
		global $wpdb;

		$defaults = [
			'number'      => 20,
			'offset'      => 0,
			'orderby'     => 'id',
			'order'       => 'DESC',
			'count_total' => true,
			'product_id'  => '',
			'channel'     => '',
		];

		$args        = wp_parse_args( $args, $defaults );
		$has_product = ! empty( $args['product_id'] ) ? 1 : 0;
		$product_id  = absint( $args['product_id'] );
		$raw_channel = sanitize_key( (string) $args['channel'] );
		$has_channel = in_array( $raw_channel, self::CHANNELS, true ) ? 1 : 0;
		$channel     = $has_channel ? $raw_channel : '';

		$orderby      = in_array( $args['orderby'], self::ALLOWED_COLUMNS, true ) ? $args['orderby'] : 'id';
		$order        = 'ASC' === strtoupper( (string) $args['order'] ) ? 'ASC' : 'DESC';
		$order_by_sql = sanitize_sql_orderby( "{$orderby} {$order}" );

		if ( ! empty( $args['number'] ) && -1 !== (int) $args['number'] ) {
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
			return $wpdb->get_results(
				$wpdb->prepare(
					"SELECT * FROM {$wpdb->licenser_product_releases} WHERE ( 0 = %d OR product_id = %d ) AND ( 0 = %d OR channel = %s OR ( 'stable' = %s AND ( channel = '' OR channel IS NULL ) ) ) ORDER BY {$order_by_sql} LIMIT %d, %d", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
					$has_product,
					$product_id,
					$has_channel,
					$channel,
					$channel,
					absint( $args['offset'] ),
					absint( $args['number'] )
				)
			);
		}

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		return $wpdb->get_results(
			$wpdb->prepare(
				"SELECT * FROM {$wpdb->licenser_product_releases} WHERE ( 0 = %d OR product_id = %d ) AND ( 0 = %d OR channel = %s OR ( 'stable' = %s AND ( channel = '' OR channel IS NULL ) ) ) ORDER BY {$order_by_sql}", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
				$has_product,
				$product_id,
				$has_channel,
				$channel,
				$channel
			)
		);
	}

	/**
	 * Create or update a product release.
	 *
	 * @param array $data Release payload.
	 * @return int Release ID.
	 */
	public function create( $data ) {
		$data = wp_parse_args(
			$data,
			[
				'product_id'    => 0,
				'version'       => '',
				'channel'       => 'stable',
				'changelog'     => '',
				'file_name'     => '',
				'download_link' => '',
				'release_date'  => '',
			]
		);

		global $wpdb;

		$product_id   = absint( $data['product_id'] );
		$release_ts   = ! empty( $data['release_date'] ) ? strtotime( (string) $data['release_date'] ) : false;
		$release_date = $release_ts ? licenser_date( 'Y-m-d H:i:s', $release_ts ) : licenser_date( 'Y-m-d H:i:s' );
		$file_name    = ! empty( $data['file_name'] ) ? sanitize_text_field( $data['file_name'] ) : basename( (string) $data['download_link'] );

		$record = [
			'product_id'    => $product_id,
			'version'       => sanitize_text_field( $data['version'] ),
			'channel'       => self::normalize_channel( $data['channel'] ),
			'changelog'     => wp_kses_post( $data['changelog'] ),
			'file_name'     => $file_name,
			'download_link' => esc_url_raw( $data['download_link'] ),
			'release_date'  => $release_date,
		];

		if ( ! empty( $data['id'] ) ) {
			$insert_id = absint( $data['id'] );

			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
			$wpdb->update(
				$wpdb->licenser_product_releases,
				$record,
				[ 'id' => $insert_id ]
			);
		} else {
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery
			$wpdb->insert( $wpdb->licenser_product_releases, $record );
			$insert_id = (int) $wpdb->insert_id;
		}

		if ( $product_id > 0 ) {
			Product::instance()->clear_cache( $product_id );
		}

		return $insert_id;
	}

	/**
	 * Delete a single release by ID and invalidate its parent product cache.
	 *
	 * @param int $id Release ID.
	 * @return bool
	 */
	public function delete( $id ) {
		global $wpdb;

		$id      = absint( $id );
		$release = $this->get( $id );

		if ( ! $release ) {
			return false;
		}

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		$wpdb->delete(
			$wpdb->licenser_product_releases,
			[ 'id' => $id ],
			[ '%d' ]
		);

		if ( ! empty( $release->product_id ) ) {
			Product::instance()->clear_cache( (int) $release->product_id );
		}

		return true;
	}
}
