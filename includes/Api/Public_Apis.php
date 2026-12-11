<?php

namespace Licenser\Api;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

use Licenser\Controllers\License as License_Controller;
use Licenser\Controllers\Product as Product_Controller;
use Licenser\Controllers\RateLimiter;
use Licenser\Controllers\RestController;
use Licenser\Models\Product;
use Licenser\Models\ProductRelease;
use WP_Error;
use WP_REST_Request;
use WP_REST_Response;
use WP_REST_Server;

/**
 * Public REST API routes consumed by LicenserWP/client SDK.
 */
class Public_Apis extends RestController {

	/**
	 * Initialize the class.
	 */
	public function __construct() {
		$this->rest_base = 'public';
	}

	/**
	 * Register public REST routes.
	 *
	 * @return void
	 */
	public function register_routes() {
		register_rest_route(
			$this->namespace,
			'/' . $this->rest_base . '/ping',
			[
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => [ $this, 'ping' ],
				'permission_callback' => '__return_true',
			]
		);

		// Get product metadata & latest release info by UUID.
		register_rest_route(
			$this->namespace,
			'/' . $this->rest_base . '/products/(?P<uuid>[\S]+)',
			[
				[
					'methods'             => WP_REST_Server::CREATABLE,
					'callback'            => [ $this, 'get_product_by_uuid' ],
					'permission_callback' => '__return_true',
					'args'                => [
						'uuid' => [
							'description' => __( 'Product UUID.', 'licenser' ),
							'type'        => 'string',
							'required'    => true,
						],
					],
				],
			]
		);

		// Check, activate, or deactivate a license.
		register_rest_route(
			$this->namespace,
			'/' . $this->rest_base . '/license/(?P<uuid>[\S]+)/(?P<action>[\S]+)',
			[
				[
					'methods'             => WP_REST_Server::CREATABLE,
					'callback'            => [ $this, 'handle_license_action' ],
					'permission_callback' => '__return_true',
					'args'                => [
						'uuid'        => [
							'description' => __( 'Product UUID.', 'licenser' ),
							'type'        => 'string',
							'required'    => true,
						],
						'action'      => [
							'description' => __( 'Action.', 'licenser' ),
							'type'        => 'string',
							'required'    => true,
							'enum'        => [
								'check',
								'activate',
								'deactivate',
							],
						],
						'license_key' => [
							'description' => __( 'License Key.', 'licenser' ),
							'type'        => 'string',
							'required'    => false,
						],
					],
				],
			]
		);

		// Public release download route (license-authenticated).
		register_rest_route(
			$this->namespace,
			'/' . $this->rest_base . '/products/download/(?P<uuid>[\S]+)',
			[
				[
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => [ $this, 'download_product' ],
					'permission_callback' => '__return_true',
					'args'                => [
						'uuid'        => [
							'description' => __( 'Product UUID.', 'licenser' ),
							'type'        => 'string',
							'required'    => true,
						],
						'license_key' => [
							'description' => __( 'License Key.', 'licenser' ),
							'type'        => 'string',
							'required'    => false,
						],
					],
				],
			]
		);
	}

	/**
	 * Return a public, read-only server heartbeat.
	 *
	 * @return array
	 */
	public function ping() {
		return [
			'status'    => 'ok',
			'timestamp' => time(),
			'version'   => LICENSER_VERSION,
		];
	}

	/**
	 * Handle public license `check`, `activate`, and `deactivate` actions.
	 *
	 * @param WP_REST_Request $request Full request object.
	 * @return WP_REST_Response
	 */
	public function handle_license_action( $request ) {
		$uuid        = sanitize_text_field( (string) $request->get_param( 'uuid' ) );
		$action      = sanitize_key( (string) $request->get_param( 'action' ) );
		$license_key = sanitize_text_field( (string) $request->get_param( 'license_key' ) );
		$calling_url = esc_url_raw( (string) $request->get_param( 'url' ) );

		$rate_context = [
			'action'       => $action,
			'product_uuid' => $uuid,
			'license_key'  => $license_key,
			'url'          => $calling_url,
		];
		$rate_limiter = RateLimiter::instance();
		$rate_result  = $rate_limiter->check( 'license', $rate_context );
		if ( empty( $rate_result['allowed'] ) ) {
			return $rate_limiter->build_rest_response( $rate_result, 'license' );
		}

		$product = Product::instance()->get(
			$uuid,
			[
				'inc_stable_release' => false,
				'inc_releases'       => false,
				'inc_packages'       => false,
				'get_by'             => 'uuid',
				'columns'            => [ 'status', 'id' ],
			]
		);

		if ( ! $product ) {
			$rate_context['error_code'] = 'invalid_product_uuid';
			$rate_limiter->record_failure( 'license', $rate_context );

			return $rate_limiter->attach_headers(
				rest_ensure_response(
					[
						'success' => false,
						'error'   => __( 'Invalid Product ID.', 'licenser' ),
					]
				),
				$rate_result
			);
		}

		$rate_context['product_id'] = (int) $product->id;

		if ( 'active' !== $product->status ) {
			return $rate_limiter->attach_headers(
				rest_ensure_response(
					[
						'success' => false,
						'error'   => __( 'Product is not active.', 'licenser' ),
					]
				),
				$rate_result
			);
		}

		$license_controller = License_Controller::instance();
		$response           = [
			'success' => false,
			'error'   => __( 'Invalid license action.', 'licenser' ),
		];

		if ( 'check' === $action ) {
			$response = $license_controller->check_public(
				[
					'license_key' => $license_key,
					'url'         => (string) $request->get_param( 'url' ),
					'product_id'  => (int) $product->id,
				]
			);
		} elseif ( 'activate' === $action ) {
			$response = $license_controller->activate(
				[
					'license_key' => $license_key,
					'url'         => (string) $request->get_param( 'url' ),
					'is_local'    => (bool) $request->get_param( 'is_local' ),
					'client'      => sanitize_text_field( (string) $request->get_param( 'client' ) ),
					'product_id'  => (int) $product->id,
				]
			);
		} elseif ( 'deactivate' === $action ) {
			$response = $license_controller->deactivate(
				[
					'license_key' => $license_key,
					'url'         => (string) $request->get_param( 'url' ),
					'product_id'  => (int) $product->id,
				]
			);
		}

		if ( is_wp_error( $response ) ) {
			$error_code = (string) $response->get_error_code();
			if ( in_array( $error_code, [ 'invalid_license', 'invalid_product' ], true ) ) {
				$rate_context['error_code'] = $error_code;
				$rate_limiter->record_failure( 'license', $rate_context );
			}
			$response = [
				'success' => false,
				'error'   => $response->get_error_message(),
			];
		} elseif ( is_array( $response ) && empty( $response['success'] ) ) {
			$error_code = isset( $response['error_code'] ) ? sanitize_key( (string) $response['error_code'] ) : '';
			if ( in_array( $error_code, [ 'invalid_license', 'invalid_product', 'missing_license_key' ], true ) ) {
				$rate_context['error_code'] = $error_code;
				$rate_limiter->record_failure( 'license', $rate_context );
			}
		}

		return $rate_limiter->attach_headers( rest_ensure_response( $response ), $rate_result );
	}

	/**
	 * Get update and package details for a single product by UUID.
	 *
	 * @param WP_REST_Request $request Full data about the request.
	 * @return WP_Error|WP_REST_Response
	 */
	public function get_product_by_uuid( $request ) {
		$uuid = sanitize_text_field( (string) $request->get_param( 'uuid' ) );

		$product = Product::instance()->get(
			$uuid,
			[
				'inc_stable_release' => true,
				'inc_releases'       => false,
				'inc_packages'       => false,
				'get_by'             => 'uuid',
			]
		);

		if ( ! $product || 'active' !== (string) $product->status ) {
			return new WP_Error(
				'not_found',
				__( 'Invalid Product UUID.', 'licenser' ),
				[ 'status' => 404 ]
			);
		}

		if ( 'theme' === $product->product_type ) {
			$response = $this->prepare_response_for_theme( $product, $request );
		} else {
			$response = $this->prepare_response_for_plugin( $product, $request );
		}

		return rest_ensure_response( $response );
	}

	/**
	 * Determine the requested release channel from an updater request.
	 *
	 * @param WP_REST_Request $request Full request object.
	 * @return string Normalized channel (`stable`, `beta`, or `rc`).
	 */
	protected function resolve_requested_channel( $request ) {
		$raw_channel = sanitize_key( (string) $request->get_param( 'channel' ) );
		if ( in_array( $raw_channel, [ 'beta', 'rc', 'prerelease' ], true ) ) {
			return 'prerelease' === $raw_channel ? 'beta' : $raw_channel;
		}

		$beta_param = $request->get_param( 'beta' );
		if ( true === $beta_param || '1' === (string) $beta_param || 'true' === strtolower( (string) $beta_param ) || 'yes' === strtolower( (string) $beta_param ) ) {
			return 'beta';
		}

		return 'stable';
	}

	/**
	 * Resolve the active release object for the requested channel.
	 *
	 * @param object          $product Product object.
	 * @param WP_REST_Request $request Full request object.
	 * @return object|null
	 */
	protected function resolve_release_for_request( $product, $request ) {
		$requested_channel = $this->resolve_requested_channel( $request );

		if ( 'stable' !== $requested_channel && ! empty( $product->id ) ) {
			return ProductRelease::instance()->get_latest_for_channel( (int) $product->id, $requested_channel );
		}

		return ! empty( $product->stable_release ) ? $product->stable_release : null;
	}

	/**
	 * Prepare WordPress updater payload for a plugin product.
	 *
	 * @param object          $product Product object.
	 * @param WP_REST_Request $request Full request object.
	 * @return array
	 */
	public function prepare_response_for_plugin( $product, $request ) {
		$license_key     = sanitize_text_field( (string) $request->get_param( 'license_key' ) );
		$release         = $this->resolve_release_for_request( $product, $request );
		$release_channel = $release && isset( $release->channel ) ? ProductRelease::normalize_channel( $release->channel ) : 'stable';
		$download_args   = [];

		if ( $release && 'stable' !== $release_channel && ! empty( $release->version ) ) {
			$download_args['version'] = (string) $release->version;
			$download_args['channel'] = $release_channel;
		}

		$download_url = licenser_product_download_url( $product->uuid, $license_key, $download_args );

		if ( ! empty( $license_key ) ) {
			$download_url = add_query_arg( 'refurl', esc_url_raw( (string) $request->get_param( 'url' ) ), $download_url );
		}

		$changelog = '';

		if ( $release && ! empty( $release->version ) ) {
			$release_ts    = ! empty( $release->release_date ) ? strtotime( (string) $release->release_date ) : false;
			$date_label    = $release_ts ? licenser_date( 'M d, Y', $release_ts ) : '';
			$channel_badge = '';
			if ( 'beta' === $release_channel ) {
				$channel_badge = ' (' . __( 'Beta', 'licenser' ) . ')';
			} elseif ( 'rc' === $release_channel ) {
				$channel_badge = ' (' . __( 'RC', 'licenser' ) . ')';
			}
			$changelog = '<h4>' . esc_html( $release->version . $channel_badge ) . ( $date_label ? ' - ' . esc_html( $date_label ) : '' ) . '</h4>' . wp_kses_post( (string) $release->changelog );
		}

		$banners = is_array( $product->banners ) ? $product->banners : [];

		return [
			'id'            => $product->uuid,
			'name'          => $product->name,
			'slug'          => $product->slug,
			'plugin'        => $product->slug,
			'url'           => $product->homepage_url,
			'icons'         => [
				'1x' => $product->icon_url,
				'2x' => $product->icon_url,
			],
			'banners'       => [
				'low'  => isset( $banners['low'] ) ? $banners['low'] : '',
				'high' => isset( $banners['high'] ) ? $banners['high'] : '',
			],
			'tested'        => $product->tested,
			'requires_php'  => $product->requires_php,
			'requires'      => $product->requires,
			'sections'      => [
				'description' => $product->description,
				'changelog'   => $changelog,
			],
			'new_version'   => ( $release && isset( $release->version ) ) ? $release->version : '',
			'channel'       => $release_channel,
			'last_updated'  => ( $release && isset( $release->release_date ) ) ? $release->release_date : '',
			'package'       => $download_url,
			'download_link' => $download_url,
			'author'        => $product->author_name,
		];
	}

	/**
	 * Prepare WordPress updater payload for a theme product.
	 *
	 * @param object          $product Product object.
	 * @param WP_REST_Request $request Full request object.
	 * @return array
	 */
	public function prepare_response_for_theme( $product, $request ) {
		$license_key     = sanitize_text_field( (string) $request->get_param( 'license_key' ) );
		$release         = $this->resolve_release_for_request( $product, $request );
		$release_channel = $release && isset( $release->channel ) ? ProductRelease::normalize_channel( $release->channel ) : 'stable';
		$download_args   = [];

		if ( $release && 'stable' !== $release_channel && ! empty( $release->version ) ) {
			$download_args['version'] = (string) $release->version;
			$download_args['channel'] = $release_channel;
		}

		$download_url = licenser_product_download_url( $product->uuid, $license_key, $download_args );

		if ( ! empty( $license_key ) ) {
			$download_url = add_query_arg( 'refurl', esc_url_raw( (string) $request->get_param( 'url' ) ), $download_url );
		}

		$banners = is_array( $product->banners ) ? $product->banners : [];

		return [
			'id'            => $product->uuid,
			'name'          => $product->name,
			'slug'          => $product->slug,
			'theme'         => $product->slug,
			'url'           => $product->homepage_url,
			'icons'         => [
				'1x' => $product->icon_url,
				'2x' => $product->icon_url,
			],
			'banners'       => [
				'low'  => isset( $banners['low'] ) ? $banners['low'] : '',
				'high' => isset( $banners['high'] ) ? $banners['high'] : '',
			],
			'tested'        => $product->tested,
			'requires_php'  => $product->requires_php,
			'requires'      => $product->requires,
			'sections'      => [
				'description' => $product->description,
				'changelog'   => ( $release && isset( $release->changelog ) ) ? $release->changelog : '',
			],
			'new_version'   => ( $release && isset( $release->version ) ) ? $release->version : '',
			'channel'       => $release_channel,
			'last_updated'  => ( $release && isset( $release->release_date ) ) ? $release->release_date : '',
			'package'       => $download_url,
			'download_link' => $download_url,
		];
	}

	/**
	 * Download a release archive for a product by UUID.
	 *
	 * @param WP_REST_Request $request Full data about the request.
	 * @return WP_Error|WP_REST_Response
	 */
	public function download_product( $request ) {
		$uuid        = sanitize_text_field( (string) $request->get_param( 'uuid' ) );
		$license_key = sanitize_text_field( (string) $request->get_param( 'license_key' ) );
		$refurl      = esc_url_raw( (string) $request->get_param( 'refurl' ) );
		$version     = sanitize_text_field( (string) $request->get_param( 'version' ) );
		$channel     = sanitize_key( (string) $request->get_param( 'channel' ) );

		$rate_context = [
			'action'       => 'download',
			'product_uuid' => $uuid,
			'license_key'  => $license_key,
			'url'          => $refurl,
		];
		$rate_limiter = RateLimiter::instance();
		$rate_result  = $rate_limiter->check( 'download', $rate_context );
		if ( empty( $rate_result['allowed'] ) ) {
			return $rate_limiter->build_rest_response( $rate_result, 'download' );
		}

		if ( empty( $license_key ) ) {
			$rate_context['error_code'] = 'missing_license_key';
			$rate_limiter->record_failure( 'download', $rate_context );

			return new WP_Error(
				'missing_license_key',
				__( 'License key is required.', 'licenser' ),
				[ 'status' => 400 ]
			);
		}

		$product = Product::instance()->get(
			$uuid,
			[
				'inc_stable_release' => true,
				'inc_releases'       => false,
				'inc_packages'       => false,
				'get_by'             => 'uuid',
			]
		);

		if ( ! $product || 'active' !== (string) $product->status ) {
			$rate_context['error_code'] = 'not_found';
			$rate_limiter->record_failure( 'download', $rate_context );

			return new WP_Error(
				'not_found',
				__( 'Invalid Product ID.', 'licenser' ),
				[ 'status' => 404 ]
			);
		}

		$rate_context['product_id'] = (int) $product->id;
		$result                     = Product_Controller::instance()->download(
			[
				'product_id'  => (int) $product->id,
				'license_key' => $license_key,
				'version'     => $version,
				'channel'     => $channel,
				'ref_domain'  => $refurl,
			]
		);

		if ( is_wp_error( $result ) && in_array( (string) $result->get_error_code(), [ 'invalid_license', 'invalid_product' ], true ) ) {
			$rate_context['error_code'] = (string) $result->get_error_code();
			$rate_limiter->record_failure( 'download', $rate_context );
		}

		return $result;
	}
}
