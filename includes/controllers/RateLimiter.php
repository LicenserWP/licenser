<?php

namespace Licenser\Controllers;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

use Licenser\Models\Settings;
use WP_REST_Response;

/**
 * Public REST API rate limiter and brute-force lockout protection.
 *
 * Enforces per-IP and per-key request budgets on public license lifecycle and
 * release download routes, and temporarily locks out IPs that repeatedly submit
 * invalid license keys or product UUIDs.
 */
class RateLimiter {

	use \Licenser\Traits\SingletonTraitSelf;

	/**
	 * Transient prefix for rate-limit and lockout buckets.
	 *
	 * @var string
	 */
	const TRANSIENT_PREFIX = 'licenser_rl_';

	/**
	 * Resolve the calling client IP address without blindly trusting spoofable headers.
	 *
	 * Sites behind a trusted reverse proxy or CDN can supply the real IP via
	 * the `licenser_rate_limit_client_ip` filter.
	 *
	 * @return string Validated IP address or `'unknown'`.
	 */
	public function get_client_ip() {
		$raw_ip = isset( $_SERVER['REMOTE_ADDR'] ) ? trim( sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) ) : '';
		$ip     = filter_var( $raw_ip, FILTER_VALIDATE_IP ) ? $raw_ip : 'unknown';

		/**
		 * Filter the resolved client IP address used for public API rate limiting.
		 *
		 * @param string $ip Validated IP address from REMOTE_ADDR (or 'unknown').
		 */
		$filtered = apply_filters( 'licenser_rate_limit_client_ip', $ip );
		$filtered = is_string( $filtered ) ? trim( $filtered ) : '';

		if ( '' !== $filtered && filter_var( $filtered, FILTER_VALIDATE_IP ) ) {
			return $filtered;
		}

		return 'unknown';
	}

	/**
	 * Build normalized rate-limit configuration for a given public endpoint scope.
	 *
	 * @param string $scope   Endpoint scope (`license` or `download`).
	 * @param array  $context Optional request metadata.
	 * @return array<string, mixed>
	 */
	public function get_config( $scope, $context = [] ) {
		$scope    = 'download' === $scope ? 'download' : 'license';
		$settings = Settings::instance()->get_all();

		$enabled         = ! array_key_exists( 'rate_limit_enabled', $settings ) || 'on' === $settings['rate_limit_enabled'];
		$license_limit   = isset( $settings['rate_limit_license_per_minute'] ) ? absint( $settings['rate_limit_license_per_minute'] ) : 60;
		$download_limit  = isset( $settings['rate_limit_download_per_minute'] ) ? absint( $settings['rate_limit_download_per_minute'] ) : 30;
		$brute_max       = isset( $settings['rate_limit_brute_force_max'] ) ? absint( $settings['rate_limit_brute_force_max'] ) : 15;
		$lockout_minutes = isset( $settings['rate_limit_lockout_minutes'] ) ? absint( $settings['rate_limit_lockout_minutes'] ) : 15;

		$ip_limit  = 'download' === $scope ? max( 1, $download_limit ) : max( 1, $license_limit );
		$key_limit = 'download' === $scope
			? max( 1, (int) ceil( $ip_limit * 2 / 3 ) )
			: max( 1, (int) ceil( $ip_limit / 2 ) );

		$config = [
			'enabled'         => $enabled,
			'window_seconds'  => 60,
			'ip_limit'        => $ip_limit,
			'key_limit'       => $key_limit,
			'brute_force_max' => max( 0, $brute_max ),
			'lockout_seconds' => max( 60, $lockout_minutes * 60 ),
		];

		/**
		 * Filter the active public API rate-limit configuration.
		 *
		 * @param array  $config  Normalized rate-limit configuration.
		 * @param string $scope   Endpoint scope (`license` or `download`).
		 * @param array  $context Request context.
		 */
		$filtered = apply_filters( 'licenser_rate_limit_config', $config, $scope, $context );

		if ( ! is_array( $filtered ) ) {
			return $config;
		}

		return [
			'enabled'         => ! empty( $filtered['enabled'] ),
			'window_seconds'  => max( 10, absint( $filtered['window_seconds'] ?? $config['window_seconds'] ) ),
			'ip_limit'        => max( 1, absint( $filtered['ip_limit'] ?? $config['ip_limit'] ) ),
			'key_limit'       => max( 1, absint( $filtered['key_limit'] ?? $config['key_limit'] ) ),
			'brute_force_max' => max( 0, absint( $filtered['brute_force_max'] ?? $config['brute_force_max'] ) ),
			'lockout_seconds' => max( 60, absint( $filtered['lockout_seconds'] ?? $config['lockout_seconds'] ) ),
		];
	}

	/**
	 * Evaluate whether a public API request is allowed or must be throttled/locked out.
	 *
	 * @param string $scope   Endpoint scope (`license` or `download`).
	 * @param array  $context Request context (`action`, `product_uuid`, `product_id`, `license_key`, `url`).
	 * @return array<string, mixed>
	 */
	public function check( $scope, $context = [] ) {
		$scope   = 'download' === $scope ? 'download' : 'license';
		$context = is_array( $context ) ? $context : [];
		$config  = $this->get_config( $scope, $context );

		/**
		 * Filter whether to bypass public API rate limiting for the current request.
		 *
		 * @param bool   $bypass  Default false.
		 * @param string $scope   Endpoint scope (`license` or `download`).
		 * @param array  $context Request context.
		 */
		$bypass = (bool) apply_filters( 'licenser_rate_limit_bypass', false, $scope, $context );

		if ( ! $config['enabled'] || $bypass ) {
			return [
				'allowed'   => true,
				'bypassed'  => true,
				'limit'     => $config['ip_limit'],
				'remaining' => $config['ip_limit'],
				'reset'     => time() + $config['window_seconds'],
			];
		}

		$now         = time();
		$ip          = $this->get_client_ip();
		$ip_hash     = md5( $ip );
		$license_key = isset( $context['license_key'] ) ? trim( (string) $context['license_key'] ) : '';

		// 1. Check active per-IP brute-force lockout first.
		$lock_key = self::TRANSIENT_PREFIX . 'lock_' . $ip_hash;
		$locked   = get_transient( $lock_key );
		if ( is_array( $locked ) && ! empty( $locked['reset'] ) && (int) $locked['reset'] > $now ) {
			$retry_after = max( 1, (int) $locked['reset'] - $now );
			$result      = [
				'allowed'     => false,
				'status'      => 429,
				'reason'      => 'brute_force_lockout',
				'limit'       => max( 1, $config['brute_force_max'] ),
				'remaining'   => 0,
				'reset'       => (int) $locked['reset'],
				'retry_after' => $retry_after,
				'message'     => sprintf(
					/* translators: %d: Number of seconds until the temporary lockout expires. */
					__( 'Too many invalid license attempts. Please try again in %d seconds.', 'licenser' ),
					$retry_after
				),
			];

			$this->notify_blocked( $scope, $result, $context, $ip );
			return $result;
		}

		// 2. Enforce per-IP request rate limit.
		$ip_bucket = $this->increment_bucket(
			self::TRANSIENT_PREFIX . 'ip_' . $scope . '_' . $ip_hash,
			$config['window_seconds'],
			$now
		);

		if ( $ip_bucket['count'] > $config['ip_limit'] ) {
			$retry_after = max( 1, $ip_bucket['reset'] - $now );
			$result      = [
				'allowed'     => false,
				'status'      => 429,
				'reason'      => 'ip_rate_limit',
				'limit'       => $config['ip_limit'],
				'remaining'   => 0,
				'reset'       => $ip_bucket['reset'],
				'retry_after' => $retry_after,
				'message'     => sprintf(
					/* translators: %d: Number of seconds until the rate limit resets. */
					__( 'Rate limit exceeded. Please try again in %d seconds.', 'licenser' ),
					$retry_after
				),
			];

			$this->notify_blocked( $scope, $result, $context, $ip );
			return $result;
		}

		$effective_limit     = $config['ip_limit'];
		$effective_remaining = max( 0, $config['ip_limit'] - $ip_bucket['count'] );
		$effective_reset     = $ip_bucket['reset'];

		// 3. Enforce per-key request rate limit when a license key is provided.
		if ( '' !== $license_key ) {
			$key_hash   = md5( strtolower( $license_key ) );
			$key_bucket = $this->increment_bucket(
				self::TRANSIENT_PREFIX . 'key_' . $scope . '_' . $key_hash,
				$config['window_seconds'],
				$now
			);

			if ( $key_bucket['count'] > $config['key_limit'] ) {
				$retry_after = max( 1, $key_bucket['reset'] - $now );
				$result      = [
					'allowed'     => false,
					'status'      => 429,
					'reason'      => 'key_rate_limit',
					'limit'       => $config['key_limit'],
					'remaining'   => 0,
					'reset'       => $key_bucket['reset'],
					'retry_after' => $retry_after,
					'message'     => sprintf(
						/* translators: %d: Number of seconds until the rate limit resets. */
						__( 'Too many requests for this license key. Please try again in %d seconds.', 'licenser' ),
						$retry_after
					),
				];

				$this->notify_blocked( $scope, $result, $context, $ip );
				return $result;
			}

			$key_remaining = max( 0, $config['key_limit'] - $key_bucket['count'] );
			if ( $key_remaining < $effective_remaining ) {
				$effective_limit     = $config['key_limit'];
				$effective_remaining = $key_remaining;
				$effective_reset     = $key_bucket['reset'];
			}
		}

		return [
			'allowed'   => true,
			'bypassed'  => false,
			'limit'     => $effective_limit,
			'remaining' => $effective_remaining,
			'reset'     => $effective_reset,
		];
	}

	/**
	 * Record an invalid-key or invalid-product failure toward the per-IP brute-force threshold.
	 *
	 * @param string $scope   Endpoint scope (`license` or `download`).
	 * @param array  $context Request context (`action`, `product_uuid`, `product_id`, `license_key`, `error_code`, `url`).
	 * @return bool True if the failure triggered a new lockout.
	 */
	public function record_failure( $scope, $context = [] ) {
		$scope   = 'download' === $scope ? 'download' : 'license';
		$context = is_array( $context ) ? $context : [];
		$config  = $this->get_config( $scope, $context );
		$bypass  = (bool) apply_filters( 'licenser_rate_limit_bypass', false, $scope, $context );

		if ( ! $config['enabled'] || $bypass || $config['brute_force_max'] <= 0 ) {
			return false;
		}

		$now     = time();
		$ip      = $this->get_client_ip();
		$ip_hash = md5( $ip );

		$fail_bucket = $this->increment_bucket(
			self::TRANSIENT_PREFIX . 'fail_' . $ip_hash,
			$config['lockout_seconds'],
			$now
		);

		if ( $fail_bucket['count'] >= $config['brute_force_max'] ) {
			$reset = $now + $config['lockout_seconds'];
			set_transient(
				self::TRANSIENT_PREFIX . 'lock_' . $ip_hash,
				[
					'count' => $fail_bucket['count'],
					'reset' => $reset,
				],
				$config['lockout_seconds']
			);

			$result = [
				'allowed'     => false,
				'status'      => 429,
				'reason'      => 'brute_force_lockout',
				'limit'       => $config['brute_force_max'],
				'remaining'   => 0,
				'reset'       => $reset,
				'retry_after' => $config['lockout_seconds'],
				'message'     => sprintf(
					/* translators: %d: Number of seconds until the temporary lockout expires. */
					__( 'Temporary lockout triggered after repeated invalid license attempts (%d seconds).', 'licenser' ),
					$config['lockout_seconds']
				),
			];

			$this->notify_blocked( $scope, $result, $context, $ip );
			return true;
		}

		return false;
	}

	/**
	 * Build an HTTP 429 REST response with standard rate-limit headers.
	 *
	 * @param array  $result Blocked result from `check()`.
	 * @param string $scope  Endpoint scope (`license` or `download`).
	 * @return WP_REST_Response
	 */
	public function build_rest_response( $result, $scope = 'license' ) {
		$retry_after = isset( $result['retry_after'] ) ? max( 1, absint( $result['retry_after'] ) ) : 60;
		$reason      = isset( $result['reason'] ) ? sanitize_key( (string) $result['reason'] ) : 'rate_limited';
		$message     = isset( $result['message'] ) ? (string) $result['message'] : __( 'Rate limit exceeded. Please try again later.', 'licenser' );

		if ( 'download' === $scope ) {
			$body = [
				'code'    => $reason,
				'message' => $message,
				'data'    => [
					'status'      => 429,
					'retry_after' => $retry_after,
				],
			];
		} else {
			$body = [
				'success'     => false,
				'error'       => $message,
				'error_code'  => $reason,
				'retry_after' => $retry_after,
			];
		}

		$response = new WP_REST_Response( $body, 429 );
		$response->header( 'Retry-After', (string) $retry_after );
		$this->attach_headers( $response, $result );

		return $response;
	}

	/**
	 * Attach standard X-RateLimit-* headers to a REST response object.
	 *
	 * @param WP_REST_Response $response Response object.
	 * @param array            $result   Result array from `check()`.
	 * @return WP_REST_Response
	 */
	public function attach_headers( $response, $result ) {
		if ( ! ( $response instanceof WP_REST_Response ) || ! is_array( $result ) || ! empty( $result['bypassed'] ) ) {
			return $response;
		}

		if ( isset( $result['limit'] ) ) {
			$response->header( 'X-RateLimit-Limit', (string) max( 0, (int) $result['limit'] ) );
		}
		if ( isset( $result['remaining'] ) ) {
			$response->header( 'X-RateLimit-Remaining', (string) max( 0, (int) $result['remaining'] ) );
		}
		if ( isset( $result['reset'] ) ) {
			$response->header( 'X-RateLimit-Reset', (string) max( 0, (int) $result['reset'] ) );
		}

		return $response;
	}

	/**
	 * Mask a license key to a non-secret 4-character prefix for logs and telemetry hooks.
	 *
	 * @param string $license_key Raw license key.
	 * @return string
	 */
	public function mask_key( $license_key ) {
		$clean = trim( sanitize_text_field( (string) $license_key ) );
		if ( '' === $clean ) {
			return '';
		}
		if ( strlen( $clean ) <= 4 ) {
			return str_repeat( '*', strlen( $clean ) );
		}

		return substr( $clean, 0, 4 ) . '…';
	}

	/**
	 * Increment a fixed-window transient counter.
	 *
	 * @param string $key            Transient key.
	 * @param int    $window_seconds Window length in seconds.
	 * @param int    $now            Current Unix timestamp.
	 * @return array{count: int, reset: int}
	 */
	private function increment_bucket( $key, $window_seconds, $now ) {
		$bucket = get_transient( $key );
		if ( ! is_array( $bucket ) || empty( $bucket['reset'] ) || (int) $bucket['reset'] <= $now ) {
			$bucket = [
				'count' => 1,
				'reset' => $now + $window_seconds,
			];
			set_transient( $key, $bucket, $window_seconds );

			return $bucket;
		}

		$bucket['count'] = (int) ( $bucket['count'] ?? 0 ) + 1;
		$ttl             = max( 1, (int) $bucket['reset'] - $now );
		set_transient( $key, $bucket, $ttl );

		return [
			'count' => $bucket['count'],
			'reset' => (int) $bucket['reset'],
		];
	}

	/**
	 * Fire the `licenser_public_rate_limited` action for audit/security integrations (e.g. Pro Activity Log).
	 *
	 * @param string $scope   Endpoint scope.
	 * @param array  $result  Blocked result details.
	 * @param array  $context Request context.
	 * @param string $ip      Client IP address.
	 * @return void
	 */
	private function notify_blocked( $scope, $result, $context, $ip ) {
		$payload = [
			'scope'              => $scope,
			'reason'             => isset( $result['reason'] ) ? (string) $result['reason'] : 'rate_limited',
			'action'             => isset( $context['action'] ) ? sanitize_key( (string) $context['action'] ) : '',
			'product_uuid'       => isset( $context['product_uuid'] ) ? sanitize_text_field( (string) $context['product_uuid'] ) : '',
			'product_id'         => isset( $context['product_id'] ) ? absint( $context['product_id'] ) : 0,
			'license_key_prefix' => $this->mask_key( isset( $context['license_key'] ) ? (string) $context['license_key'] : '' ),
			'url'                => isset( $context['url'] ) ? esc_url_raw( (string) $context['url'] ) : '',
			'ip'                 => $ip,
			'limit'              => isset( $result['limit'] ) ? absint( $result['limit'] ) : 0,
			'retry_after'        => isset( $result['retry_after'] ) ? absint( $result['retry_after'] ) : 0,
			'message'            => isset( $result['message'] ) ? (string) $result['message'] : '',
		];

		/**
		 * Fires when a public Licenser REST request is blocked by rate limiting or brute-force lockout.
		 *
		 * @param array $payload Sanitized rate-limit event metadata (never includes the full license key).
		 */
		do_action( 'licenser_public_rate_limited', $payload );
	}
}
