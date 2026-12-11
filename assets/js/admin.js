/**
 * Licenser — Admin UI & Interactions Controller
 */

function licenserGenerateUniqueId() {
	if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
		var randomBytes = new Uint8Array(16);
		crypto.getRandomValues(randomBytes);

		randomBytes[6] = (randomBytes[6] & 0x0f) | 0x40;
		randomBytes[8] = (randomBytes[8] & 0x3f) | 0x80;

		return Array.from(randomBytes)
			.map(function (byte) {
				return byte.toString(16).padStart(2, '0');
			})
			.join('');
	}

	return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
		var r = (Math.random() * 16) | 0;
		var v = c === 'x' ? r : (r & 0x3) | 0x8;
		return v.toString(16);
	});
}

jQuery(function ($) {
	'use strict';

	var cfg = typeof Licenser !== 'undefined' ? Licenser : {};
	var i18n = cfg.i18n || {};

	function msg(key, fallback) {
		return i18n[key] || fallback;
	}

	function escapeHtml(str) {
		return String(str == null ? '' : str)
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;')
			.replace(/'/g, '&#039;');
	}

	function escapeSingleQuote(str) {
		return String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
	}

	function formDataToJson(formEl) {
		var formData = new FormData(formEl);
		var jsonObject = {};

		formData.forEach(function (value, key) {
			if (key.indexOf('[') !== -1 && key.indexOf(']') !== -1) {
				var keys = key.match(/\w+/g);
				if (!keys || !keys.length) {
					return;
				}
				var current = jsonObject;
				for (var i = 0; i < keys.length - 1; i++) {
					current[keys[i]] = current[keys[i]] || {};
					current = current[keys[i]];
				}
				current[keys[keys.length - 1]] = value;
			} else {
				jsonObject[key] = value;
			}
		});

		return jsonObject;
	}

	function renderTemplate(templateId, data) {
		var el = document.getElementById(templateId);
		if (!el) {
			return '';
		}

		var html = el.innerHTML;
		Object.keys(data || {}).forEach(function (key) {
			var pattern = new RegExp('\\{\\{\\{\\s*data\\.' + key + '\\s*\\}\\}\\}', 'g');
			html = html.replace(pattern, escapeHtml(data[key]));
		});

		return html;
	}

	function formatPackageSummary(days, sites) {
		var d = parseInt(days, 10) || 0;
		var s = parseInt(sites, 10) || 0;
		var periodText = d > 0 ? d + ' ' + msg('days_suffix', 'Days') : msg('lifetime', 'Lifetime');
		var sitesText =
			s > 0
				? s + ' ' + (s === 1 ? msg('site_singular', 'Site') : msg('sites_suffix', 'Sites'))
				: msg('unlimited', 'Unlimited');
		return periodText + ' \u2022 ' + sitesText;
	}

	function extractErrorMessage(xhr, fallback) {
		if (xhr && xhr.responseJSON && xhr.responseJSON.message) {
			return xhr.responseJSON.message;
		}
		return fallback || msg('generic_error', 'Something went wrong. Please try again.');
	}

	// -------------------------------------------------------------------------
	// Frosted Toast & Inline Notices
	// -------------------------------------------------------------------------
	function getToastStack() {
		var $stack = $('#licenser-toast-stack');
		if (!$stack.length) {
			$stack = $('<div id="licenser-toast-stack" class="licenser-toast-stack" aria-live="polite" aria-atomic="true"></div>');
			$('body').append($stack);
		}
		return $stack;
	}

	function showToast(text, type) {
		if (!text) {
			return;
		}
		var variant = type || 'success';
		var toastRole = variant === 'error' ? 'alert' : 'status';
		var toastLive = variant === 'error' ? 'assertive' : 'polite';
		var $toast = $(
			'<div class="licenser-toast licenser-toast--' +
				escapeHtml(variant) +
				'" role="' +
				toastRole +
				'" aria-live="' +
				toastLive +
				'">' +
				'<span class="licenser-toast__dot" aria-hidden="true"></span>' +
				'<span class="licenser-toast__text"></span>' +
				'<button type="button" class="licenser-toast__close" aria-label="Dismiss">&times;</button>' +
				'</div>'
		);
		$toast.find('.licenser-toast__text').text(text);
		getToastStack().append($toast);

		window.requestAnimationFrame(function () {
			$toast.addClass('is-visible');
		});

		var removeToast = function () {
			$toast.removeClass('is-visible');
			window.setTimeout(function () {
				$toast.remove();
			}, 220);
		};

		var timer = window.setTimeout(removeToast, 3600);
		$toast.on('click', '.licenser-toast__close', function () {
			window.clearTimeout(timer);
			removeToast();
		});
	}

	function showInlineNotice(text, type) {
		var $host = $('.licenser-notices');
		if (type === 'remove') {
			$host.empty();
			return;
		}
		if ($host.length) {
			var kind = type || 'info';
			var $notice = $('<div class="notice is-dismissible inline"></div>')
				.addClass('notice-' + kind)
				.attr('role', kind === 'error' ? 'alert' : 'status')
				.append($('<p></p>').text(text));
			$host.empty().append($notice);
			$(document).trigger('wp-updates-notice-added');
		}
	}

	$(document).on('licenser_notice lmfwppt_notice', function (event, noticeText, type) {
		if (type === 'remove') {
			showInlineNotice('', 'remove');
			return;
		}
		showToast(noticeText, type || 'success');
		if (type === 'error') {
			showInlineNotice(noticeText, 'error');
		}
	});

	// -------------------------------------------------------------------------
	// Accessible Confirmation Modal & Focus Trap (Zero browser confirm()/alert())
	// -------------------------------------------------------------------------
	var activeModalCleanup = null;

	function handleModalFocusTrap(e, $modalRoot) {
		if (e.key !== 'Tab') {
			return;
		}
		var focusables = $modalRoot
			.find('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
			.filter(':visible');
		if (!focusables.length) {
			return;
		}
		var first = focusables[0];
		var last = focusables[focusables.length - 1];
		if (e.shiftKey) {
			if (document.activeElement === first || !$modalRoot[0].contains(document.activeElement)) {
				e.preventDefault();
				last.focus();
			}
		} else if (document.activeElement === last || !$modalRoot[0].contains(document.activeElement)) {
			e.preventDefault();
			first.focus();
		}
	}

	function closeModal() {
		var $backdrop = $('#licenser-confirm-modal');
		if ($backdrop.length) {
			$backdrop.removeClass('is-open');
			window.setTimeout(function () {
				$backdrop.remove();
			}, 180);
		}
		$(document).off('keydown.licenserModal');
		if (typeof activeModalCleanup === 'function') {
			activeModalCleanup();
			activeModalCleanup = null;
		}
	}

	function openConfirmModal(options) {
		closeModal();

		var opts = $.extend(
			{
				title: msg('confirm_delete_title', 'Confirm Deletion'),
				message: '',
				details: [],
				checkboxLabel: '',
				checkboxChecked: true,
				confirmLabel: msg('delete_label', 'Delete'),
				confirmVariant: 'danger-solid',
				cancelLabel: msg('cancel_label', 'Cancel'),
				secondaryAction: null,
				onConfirm: null
			},
			options || {}
		);

		var previousFocus = document.activeElement;
		activeModalCleanup = function () {
			if (previousFocus && typeof previousFocus.focus === 'function') {
				previousFocus.focus();
			}
		};

		var $backdrop = $(
			'<div id="licenser-confirm-modal" class="licenser-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="licenser-modal-title">' +
				'<div class="licenser-modal">' +
				'<div class="licenser-modal__header">' +
				'<h3 id="licenser-modal-title"></h3>' +
				'<button type="button" class="licenser-icon-btn licenser-modal-close" aria-label="Close"><span class="dashicons dashicons-no-alt"></span></button>' +
				'</div>' +
				'<div class="licenser-modal__body"></div>' +
				'<div class="licenser-modal__footer"></div>' +
				'</div>' +
				'</div>'
		);

		$backdrop.find('#licenser-modal-title').text(opts.title);

		var $body = $backdrop.find('.licenser-modal__body');
		if (opts.message) {
			$body.append($('<p></p>').text(opts.message));
		}

		if (Array.isArray(opts.details) && opts.details.length) {
			var $details = $('<div class="licenser-modal__details"></div>');
			opts.details.forEach(function (item) {
				$details.append(
					$('<span class="licenser-badge"></span>')
						.addClass(item.variant ? 'licenser-badge--' + item.variant : '')
						.text(item.label)
				);
			});
			$body.append($details);
		}

		if (opts.checkboxLabel) {
			var $cbWrap = $('<label class="licenser-modal__checkbox"></label>');
			var $cb = $('<input type="checkbox" id="licenser-modal-checkbox" />').prop('checked', !!opts.checkboxChecked);
			$cbWrap.append($cb).append($('<span></span>').text(opts.checkboxLabel));
			$body.append($cbWrap);
		}

		var $footer = $backdrop.find('.licenser-modal__footer');
		var $cancelBtn = $('<button type="button" class="licenser-btn licenser-btn--secondary licenser-modal-close"></button>').text(opts.cancelLabel);
		$footer.append($cancelBtn);

		if (opts.secondaryAction && opts.secondaryAction.label) {
			var $secBtn = $(
				'<button type="button" class="licenser-btn licenser-btn--' +
					escapeHtml(opts.secondaryAction.variant || 'primary') +
					'"></button>'
			).text(opts.secondaryAction.label);
			$secBtn.on('click', function () {
				closeModal();
				if (typeof opts.secondaryAction.onClick === 'function') {
					opts.secondaryAction.onClick();
				}
			});
			$footer.append($secBtn);
		}

		var $confirmBtn = $(
			'<button type="button" class="licenser-btn licenser-btn--' + escapeHtml(opts.confirmVariant) + '"></button>'
		).text(opts.confirmLabel);
		$confirmBtn.on('click', function () {
			var checked = $backdrop.find('#licenser-modal-checkbox').is(':checked');
			closeModal();
			if (typeof opts.onConfirm === 'function') {
				opts.onConfirm({ checked: checked });
			}
		});
		$footer.append($confirmBtn);

		$backdrop.on('click', '.licenser-modal-close', closeModal);
		$backdrop.on('click', function (e) {
			if (e.target === $backdrop[0]) {
				closeModal();
			}
		});

		$(document).on('keydown.licenserModal', function (e) {
			if (e.key === 'Escape') {
				closeModal();
				return;
			}
			handleModalFocusTrap(e, $backdrop);
		});

		var $host = $('.licenser-app').first();
		($host.length ? $host : $('body')).append($backdrop);
		window.requestAnimationFrame(function () {
			$backdrop.addClass('is-open');
			// Focus Cancel safely on destructive dialogs to prevent accidental Enter confirmation.
			var $initialFocus = opts.confirmVariant === 'danger-solid' ? $cancelBtn : $confirmBtn;
			$initialFocus.trigger('focus');
		});
	}

	// Expose shared Cupertino UI helpers for Pro/extension scripts.
	window.LicenserUI = {
		toast: showToast,
		notice: showInlineNotice,
		confirm: openConfirmModal,
		extractError: extractErrorMessage
	};

	// -------------------------------------------------------------------------
	// Universal One-Click Clipboard Copy
	// -------------------------------------------------------------------------
	function copyTextToClipboard(text) {
		if (navigator.clipboard && navigator.clipboard.writeText) {
			return navigator.clipboard.writeText(text);
		}

		return new Promise(function (resolve, reject) {
			var $temp = $('<textarea></textarea>')
				.val(text)
				.css({ position: 'fixed', top: '-9999px', left: '-9999px' })
				.appendTo('body');
			$temp[0].select();
			try {
				var ok = document.execCommand('copy');
				$temp.remove();
				if (ok) {
					resolve();
				} else {
					reject(new Error('copy_failed'));
				}
			} catch (err) {
				$temp.remove();
				reject(err);
			}
		});
	}

	$(document).on('click', '[data-licenser-copy], [data-licenser-copy-target]', function (e) {
		e.preventDefault();
		var $btn = $(this);
		var targetSelector = $btn.attr('data-licenser-copy-target');
		var value = targetSelector ? $(targetSelector).val() || $(targetSelector).text() : $btn.attr('data-licenser-copy');

		if (!value) {
			return;
		}

		copyTextToClipboard(String(value))
			.then(function () {
				var $icon = $btn.find('.dashicons');
				var $label = $btn.find('.licenser-copy-label');
				var origIcon = $btn.data('orig-icon') || ($icon.length ? $icon.attr('class') : '');
				var origLabel = $btn.data('orig-label') || ($label.length ? $label.text() : '');

				if (!$btn.data('orig-icon') && origIcon) {
					$btn.data('orig-icon', origIcon);
				}
				if (!$btn.data('orig-label') && origLabel) {
					$btn.data('orig-label', origLabel);
				}

				$btn.addClass('is-copied');
				if ($icon.length) {
					$icon.attr('class', 'dashicons dashicons-yes');
				}
				if ($label.length) {
					$label.text(msg('copied', 'Copied!'));
				}

				showToast(msg('copied_toast', 'Copied to clipboard.'), 'success');

				window.clearTimeout($btn.data('copy-timer'));
				$btn.data(
					'copy-timer',
					window.setTimeout(function () {
						$btn.removeClass('is-copied');
						if ($icon.length && $btn.data('orig-icon')) {
							$icon.attr('class', $btn.data('orig-icon'));
						}
						if ($label.length && $btn.data('orig-label')) {
							$label.text($btn.data('orig-label'));
						}
					}, 1800)
				);
			})
			.catch(function () {
				showToast(msg('copy_failed', 'Could not copy automatically.'), 'error');
			});
	});

	// -------------------------------------------------------------------------
	// Accordions & Scroll-Spy Side Navigation
	// -------------------------------------------------------------------------
	function toggleItemCard($card) {
		var isOpen = !$card.hasClass('is-open');
		$card.toggleClass('is-open', isOpen);
		$card.find('.licenser-item-toggle-btn').attr('aria-expanded', isOpen ? 'true' : 'false');
	}

	$(document).on('click', '.licenser-item-card__head', function (e) {
		if ($(e.target).closest('input, button, a, .licenser-no-toggle').length) {
			return;
		}
		toggleItemCard($(this).closest('.licenser-item-card'));
	});

	$(document).on('click', '.licenser-item-toggle-btn', function (e) {
		e.preventDefault();
		e.stopPropagation();
		toggleItemCard($(this).closest('.licenser-item-card'));
	});

	var $sidenavLinks = $('.licenser-sidenav a[href^="#"]');
	if ($sidenavLinks.length) {
		$sidenavLinks.first().addClass('is-active');

		$sidenavLinks.on('click', function () {
			$sidenavLinks.removeClass('is-active');
			$(this).addClass('is-active');
		});

		var sectionIds = $sidenavLinks
			.map(function () {
				return $(this).attr('href');
			})
			.get();

		$(window).on('scroll.licenserSpy', function () {
			var scrollTop = $(window).scrollTop() + 150;
			var activeHref = sectionIds[0];

			sectionIds.forEach(function (href) {
				var $sec = $(href);
				if ($sec.length && $sec.offset().top <= scrollTop) {
					activeHref = href;
				}
			});

			$sidenavLinks.removeClass('is-active');
			$sidenavLinks.filter('[href="' + activeHref + '"]').addClass('is-active');
		});
	}

	// Topbar external Save button triggers target form submission.
	$(document).on('click', '[data-licenser-submit-form]', function (e) {
		e.preventDefault();
		var formSelector = $(this).attr('data-licenser-submit-form');
		var $form = $(formSelector);
		if ($form.length) {
			if (typeof $form[0].requestSubmit === 'function') {
				$form[0].requestSubmit();
			} else {
				$form.trigger('submit');
			}
		}
	});

	// -------------------------------------------------------------------------
	// Media Frame File Picker + Live Image Previews
	// -------------------------------------------------------------------------
	var mediaFileFrame;
	var releaseFileFrame;
	var activeMediaBtn = null;

	function applyReleaseUploadParams(frame) {
		if (!frame || !frame.uploader || !cfg.release_upload_nonce) {
			return;
		}
		var params = {
			licenser_release_upload: '1',
			licenser_upload_nonce: cfg.release_upload_nonce
		};

		if (frame.uploader.options && frame.uploader.options.uploader) {
			frame.uploader.options.uploader.params = $.extend({}, frame.uploader.options.uploader.params || {}, params);
		}
		if (frame.uploader.uploader && typeof frame.uploader.uploader.param === 'function') {
			frame.uploader.uploader.param(params);
		}
	}

	function bindMediaSelection(frame) {
		frame.on('select', function () {
			if (!activeMediaBtn) {
				return;
			}
			var attachment = frame.state().get('selection').first().toJSON();
			var pushSelector = activeMediaBtn.attr('data-push_selector');
			var filenameSelector = activeMediaBtn.attr('data-filename_selector');

			if (pushSelector && attachment && attachment.url) {
				$(pushSelector).val(attachment.url).trigger('change');
			}
			if (filenameSelector && attachment && attachment.filename && !$(filenameSelector).val()) {
				$(filenameSelector).val(attachment.filename);
			}
		});
	}

	function updateMediaPreview($input) {
		var previewSelector = $input.attr('data-preview-target');
		if (!previewSelector) {
			return;
		}
		var $box = $(previewSelector);
		if (!$box.length) {
			return;
		}

		var url = String($input.val() || '').trim();
		if (url && /^https?:\/\//i.test(url)) {
			$box.find('.licenser-media-preview__empty').hide();
			var $img = $box.find('img');
			if (!$img.length) {
				$img = $('<img alt="" />');
				$box.append($img);
			}
			$img.attr('src', url).show();
		} else {
			$box.find('img').hide();
			$box.find('.licenser-media-preview__empty').show();
		}
	}

	$(document).on('input change', '[data-preview-target]', function () {
		updateMediaPreview($(this));
	});

	$(document).on('click', '.licenser-clear-media', function (e) {
		e.preventDefault();
		var selector = $(this).attr('data-target');
		if (selector) {
			$(selector).val('').trigger('change');
		}
	});

	$(document).on('click', '.trigger_media_frame', function (e) {
		e.preventDefault();
		activeMediaBtn = $(this);
		var isReleaseZip = activeMediaBtn.attr('data-media-scope') === 'release';

		if (isReleaseZip) {
			if (undefined === releaseFileFrame) {
				releaseFileFrame = wp.media({
					title: msg('select_media_title', 'Select File'),
					multiple: false,
					library: {},
					button: { text: msg('select_media_button', 'Use File') }
				});
				releaseFileFrame.on('uploader:ready', function () {
					applyReleaseUploadParams(releaseFileFrame);
				});
				releaseFileFrame.on('open', function () {
					applyReleaseUploadParams(releaseFileFrame);
				});
				bindMediaSelection(releaseFileFrame);
			}
			applyReleaseUploadParams(releaseFileFrame);
			releaseFileFrame.open();
			return;
		}

		if (undefined === mediaFileFrame) {
			mediaFileFrame = wp.media({
				title: msg('select_media_title', 'Select File'),
				multiple: false,
				library: {},
				button: { text: msg('select_media_button', 'Use File') }
			});
			bindMediaSelection(mediaFileFrame);
		}

		mediaFileFrame.open();
	});

	// -------------------------------------------------------------------------
	// Products List: Safe Delete & Quick Archive / Restore
	// -------------------------------------------------------------------------
	$(document).on('click', '.licenser-delete-product', function (e) {
		e.preventDefault();
		var $btn = $(this);
		var productId = parseInt($btn.attr('data-id'), 10);
		var productName = $btn.attr('data-name') || '';
		var releases = parseInt($btn.attr('data-releases'), 10) || 0;
		var packages = parseInt($btn.attr('data-packages'), 10) || 0;
		var licenses = parseInt($btn.attr('data-licenses'), 10) || 0;
		var $row = $btn.closest('tr');

		if (!productId) {
			return;
		}

		var details = [
			{ label: releases + ' ' + msg('releases_suffix', 'Releases'), variant: 'neutral' },
			{ label: packages + ' ' + msg('packages_suffix', 'Packages'), variant: 'neutral' },
			{ label: licenses + ' ' + msg('licenses_suffix', 'Licenses'), variant: licenses > 0 ? 'warning' : 'neutral' }
		];

		var modalOpts = {
			title: productName ? msg('confirm_delete_title', 'Confirm Deletion') + ': ' + productName : msg('confirm_delete_title', 'Confirm Deletion'),
			message: licenses > 0 ? msg('confirm_delete_product_warn', 'This product has issued licenses.') : msg('confirm_delete_product', 'Are you sure you want to delete this product?'),
			details: details,
			checkboxLabel: releases > 0 || packages > 0 ? msg('cascade_checkbox', 'Also delete linked releases and license packages') : '',
			checkboxChecked: licenses === 0,
			confirmLabel: licenses > 0 ? msg('delete_anyway', 'Delete Anyway') : msg('delete_label', 'Delete'),
			confirmVariant: 'danger-solid',
			onConfirm: function (res) {
				var cascadeParam = res && res.checked ? '?cascade=1' : '';
				$.ajax({
					type: 'DELETE',
					url: cfg.rest_url + 'products/' + productId + cascadeParam,
					beforeSend: function (xhr) {
						xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
						$row.css('opacity', '0.5');
					},
					success: function () {
						showToast(msg('product_deleted', 'Product deleted successfully.'), 'success');
						$row.fadeOut(180, function () {
							$row.remove();
						});
					},
					error: function (xhr) {
						$row.css('opacity', '1');
						showToast(extractErrorMessage(xhr), 'error');
					}
				});
			}
		};

		if (licenses > 0) {
			modalOpts.secondaryAction = {
				label: msg('archive_instead', 'Archive Instead'),
				variant: 'primary',
				onClick: function () {
					$.ajax({
						type: 'POST',
						url: cfg.rest_url + 'products/' + productId + '/status',
						contentType: 'application/json',
						data: JSON.stringify({ status: 'draft' }),
						beforeSend: function (xhr) {
							xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
							$row.css('opacity', '0.6');
						},
						success: function () {
							showToast(msg('product_archived', 'Product archived (set to Draft).'), 'success');
							window.location.reload();
						},
						error: function (xhr) {
							$row.css('opacity', '1');
							showToast(extractErrorMessage(xhr), 'error');
						}
					});
				}
			};
		}

		openConfirmModal(modalOpts);
	});

	$(document).on('click', '.licenser-toggle-product-status', function (e) {
		e.preventDefault();
		var $btn = $(this);
		var productId = parseInt($btn.attr('data-id'), 10);
		var targetStatus = $btn.attr('data-status') || 'draft';

		if (!productId) {
			return;
		}

		var isRestore = targetStatus === 'active';
		openConfirmModal({
			title: isRestore ? msg('restore_label', 'Restore') : msg('archive_label', 'Archive'),
			message: isRestore
				? msg('confirm_restore_product', 'Restore this product to Active status?')
				: msg('confirm_archive_product', 'Archive this product (set to Draft)?'),
			confirmLabel: isRestore ? msg('restore_label', 'Restore') : msg('archive_label', 'Archive'),
			confirmVariant: isRestore ? 'primary' : 'danger-solid',
			onConfirm: function () {
				$.ajax({
					type: 'POST',
					url: cfg.rest_url + 'products/' + productId + '/status',
					contentType: 'application/json',
					data: JSON.stringify({ status: targetStatus }),
					beforeSend: function (xhr) {
						xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
					},
					success: function () {
						showToast(
							isRestore
								? msg('product_restored', 'Product restored to Active.')
								: msg('product_archived', 'Product archived (set to Draft).'),
							'success'
						);
						window.location.reload();
					},
					error: function (xhr) {
						showToast(extractErrorMessage(xhr), 'error');
					}
				});
			}
		});
	});

	// -------------------------------------------------------------------------
	// Product Editor: Save, Releases CRUD, Packages CRUD
	// -------------------------------------------------------------------------
	$(document).on('input', '#product-form #slug', function () {
		var value = $(this).val().replace(/\s+/g, '-').replace(/[^a-zA-Z0-9-_]/g, '');
		$(this).val(value);
	});

	$(document).on('submit', '#product-form', function (e) {
		e.preventDefault();
		var $form = $(this);
		var jsonObject = formDataToJson(this);
		var productType = $('#product_type').val() || 'plugin';
		var $saveBtns = $form.find('[type="submit"]').add('[data-licenser-submit-form="#product-form"]');

		$.ajax({
			type: 'POST',
			url: cfg.rest_url + 'products',
			data: JSON.stringify(jsonObject),
			contentType: 'application/json',
			beforeSend: function (xhr) {
				xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
				$saveBtns.prop('disabled', true).addClass('is-loading');
				$form.find('.licenser-inline-spinner').removeAttr('hidden');
				showInlineNotice('', 'remove');
			},
			complete: function () {
				$saveBtns.prop('disabled', false).removeClass('is-loading');
				$form.find('.licenser-inline-spinner').attr('hidden', true);
			},
			success: function (res) {
				if ($('.licenser-edit-id').val()) {
					showToast(msg('product_updated', 'Product updated successfully.'), 'success');
					if (res && Array.isArray(res.releases) && $('.licenser-add-release-form').children().length) {
						renderReleasesList(res.releases);
						$('.licenser-add-release-form').empty();
					}
					if (res && Array.isArray(res.packages)) {
						hydratePackages(res.packages);
					}
				} else if (res && res.id) {
					showToast(msg('product_added', 'Product created successfully. Redirecting...'), 'success');
					window.location = cfg.admin_url + '?page=licenser-' + productType + 's&action=edit&id=' + res.id + '&message=1';
				}
			},
			error: function (xhr) {
				var errMsg = extractErrorMessage(xhr);
				showToast(errMsg, 'error');
				showInlineNotice(errMsg, 'error');
			}
		});
	});

	// Packages hydration & interactive live summary
	function hydratePackages(packages) {
		var $container = $('#license-packages-fields');
		if (!$container.length) {
			return;
		}
		$container.empty();
		if (!Array.isArray(packages) || !packages.length) {
			$('.licenser-packages-empty').show();
			return;
		}
		$('.licenser-packages-empty').hide();
		packages.forEach(function (pkg) {
			var html = renderTemplate('licenser-tmpl-license-package-field', {
				field_id: pkg.id || licenserGenerateUniqueId(),
				id: pkg.id || '',
				package_id: pkg.package_id || '',
				label: pkg.label || '',
				update_period: pkg.update_period != null ? pkg.update_period : '',
				domain_limit: pkg.domain_limit != null ? pkg.domain_limit : '',
				summary: formatPackageSummary(pkg.update_period, pkg.domain_limit)
			});
			var $card = $(html);
			if (!pkg.package_id) {
				$card.find('.licenser-package-uuid-wrap').hide();
			}
			$container.append($card);
		});
	}

	var $pkgHost = $('#license-packages-fields');
	if ($pkgHost.length) {
		var rawPackages = $pkgHost.attr('data-packages');
		if (rawPackages) {
			try {
				hydratePackages(JSON.parse(rawPackages));
			} catch (err) {
				// Ignore malformed JSON.
			}
		}
	}

	$(document).on('click', '.licenser-add-package-btn', function (e) {
		e.preventDefault();
		$('.licenser-packages-empty').hide();
		var html = renderTemplate('licenser-tmpl-license-package-field', {
			field_id: licenserGenerateUniqueId(),
			id: '',
			package_id: '',
			label: '',
			update_period: '365',
			domain_limit: '1',
			summary: formatPackageSummary(365, 1)
		});
		var $card = $(html).addClass('is-open');
		$card.find('.licenser-package-uuid-wrap').hide();
		$('#license-packages-fields').append($card);
		$card.find('.licenser-package-name').trigger('focus');
	});

	$(document).on('input change', '.licenser-pkg-period, .licenser-pkg-limit', function () {
		var $card = $(this).closest('.licenser-item-card');
		var days = $card.find('.licenser-pkg-period').val();
		var sites = $card.find('.licenser-pkg-limit').val();
		$card.find('.licenser-pkg-summary').text(formatPackageSummary(days, sites));
	});

	$(document).on('click', '.licenser-remove-package-btn', function (e) {
		e.preventDefault();
		e.stopPropagation();
		var $card = $(this).closest('.licenser-item-card');
		var pkgId = $card.find('.license-package-id').val();
		var pkgLabel = $card.find('.licenser-package-name').val() || '';

		openConfirmModal({
			title: pkgLabel ? msg('confirm_delete_title', 'Confirm Deletion') + ': ' + pkgLabel : msg('confirm_delete_title', 'Confirm Deletion'),
			message: msg('confirm_delete_package', 'Remove this license package?'),
			confirmLabel: msg('delete_label', 'Delete'),
			confirmVariant: 'danger-solid',
			onConfirm: function () {
				if (!pkgId) {
					$card.remove();
					if (!$('#license-packages-fields .licenser-item-card').length) {
						$('.licenser-packages-empty').show();
					}
					return;
				}
				$.ajax({
					type: 'DELETE',
					url: cfg.rest_url + 'products/packages/' + pkgId,
					beforeSend: function (xhr) {
						xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
						$card.css('opacity', '0.5');
					},
					success: function () {
						$card.remove();
						if (!$('#license-packages-fields .licenser-item-card').length) {
							$('.licenser-packages-empty').show();
						}
						showToast(msg('package_deleted', 'License package removed.'), 'success');
					},
					error: function (xhr) {
						$card.css('opacity', '1');
						showToast(extractErrorMessage(xhr), 'error');
					}
				});
			}
		});
	});

	// Releases Full History CRUD
	function formatReleaseDateShort(dateStr) {
		if (!dateStr) {
			return '';
		}
		var normalized = String(dateStr).replace(' ', 'T');
		var parsed = new Date(normalized);
		if (isNaN(parsed.getTime())) {
			return String(dateStr);
		}
		return parsed.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
	}

	function normalizeReleaseChannel(ch) {
		var val = String(ch || 'stable').toLowerCase();
		return val === 'beta' || val === 'rc' ? val : 'stable';
	}

	function renderReleasesList(releases) {
		var $list = $('#licenser-releases-list');
		if (!$list.length) {
			return;
		}
		$list.empty();
		if (!Array.isArray(releases) || !releases.length) {
			$('.licenser-releases-empty').show();
			return;
		}
		$('.licenser-releases-empty').hide();

		var latestStableId = 0;
		var latestPreId = 0;
		releases.forEach(function (rel) {
			var ch = normalizeReleaseChannel(rel.channel);
			if (!latestStableId && ch === 'stable') {
				latestStableId = parseInt(rel.id, 10) || 0;
			}
			if (!latestPreId && (ch === 'beta' || ch === 'rc')) {
				latestPreId = parseInt(rel.id, 10) || 0;
			}
		});

		releases.forEach(function (rel, idx) {
			var relId = parseInt(rel.id, 10) || 0;
			var ch = normalizeReleaseChannel(rel.channel);
			var isStable = latestStableId > 0 && relId === latestStableId;
			var isLatestPre = latestPreId > 0 && relId === latestPreId;
			var badgeClass = 'licenser-badge--inactive';
			var badgeLabel = msg('previous', 'Previous');

			if (isStable) {
				badgeClass = 'licenser-badge--active';
				badgeLabel = msg('stable', 'Stable');
			} else if (isLatestPre && ch === 'rc') {
				badgeClass = 'licenser-badge--accent';
				badgeLabel = msg('rc', 'RC');
			} else if (isLatestPre && ch === 'beta') {
				badgeClass = 'licenser-badge--warning';
				badgeLabel = msg('beta', 'Beta');
			} else if (ch === 'rc') {
				badgeLabel = msg('previous_rc', 'Previous RC');
			} else if (ch === 'beta') {
				badgeLabel = msg('previous_beta', 'Previous Beta');
			}

			var rawDate = rel.release_date ? String(rel.release_date).slice(0, 10) : '';
			var html = renderTemplate('licenser-tmpl-release-item', {
				id: rel.id || '',
				version: rel.version || '',
				channel: ch,
				badge_class: badgeClass,
				badge_label: badgeLabel,
				date_formatted: formatReleaseDateShort(rel.release_date),
				release_date_iso: rawDate,
				file_name: rel.file_name || '',
				download_link: rel.download_link || '',
				changelog: rel.changelog || ''
			});
			var $item = $(html);
			if (idx === 0) {
				$item.addClass('is-open');
			}
			$list.append($item);
		});
	}

	function openReleaseEditorForm(data) {
		var today = new Date().toISOString().slice(0, 10);
		var d = $.extend(
			{
				id: '',
				form_title: data && data.id ? msg('edit_release', 'Edit Release') : msg('add_new_release', 'Add New Release'),
				version: '',
				channel: 'stable',
				release_date: today,
				file_name: '',
				download_link: '',
				changelog: ''
			},
			data || {}
		);

		var html = renderTemplate('licenser-tmpl-release-form', d);
		$('.licenser-add-release-form').html(html);
		var $ch = $('#licenser-rel-channel');
		$ch.val(normalizeReleaseChannel(d.channel)).data('manual', Boolean(data && data.id));
		$('#licenser-rel-version').trigger('focus');
	}

	$(document).on('change', '#licenser-rel-channel', function () {
		$(this).data('manual', true);
	});

	$(document).on('input', '#licenser-rel-version', function () {
		var $ch = $('#licenser-rel-channel');
		if (!$ch.length || $ch.data('manual')) {
			return;
		}
		var ver = String($(this).val() || '').toLowerCase();
		if (/-rc(?:\.|\d|$)/.test(ver)) {
			$ch.val('rc');
		} else if (/-(?:beta|alpha|dev|pre)(?:\.|\d|$)/.test(ver)) {
			$ch.val('beta');
		} else {
			$ch.val('stable');
		}
	});

	$(document).on('click', '.licenser-add-release-btn', function (e) {
		e.preventDefault();
		openReleaseEditorForm({});
	});

	$(document).on('click', '.licenser-edit-release-btn', function (e) {
		e.preventDefault();
		e.stopPropagation();
		var $btn = $(this);
		openReleaseEditorForm({
			id: $btn.attr('data-id') || '',
			version: $btn.attr('data-version') || '',
			channel: $btn.attr('data-channel') || 'stable',
			release_date: $btn.attr('data-date') || '',
			file_name: $btn.attr('data-filename') || '',
			download_link: $btn.attr('data-url') || '',
			changelog: $btn.closest('.licenser-item-card').find('.licenser-changelog-box').text() || ''
		});
	});

	$(document).on('click', '.licenser-cancel-release-btn', function (e) {
		e.preventDefault();
		$('.licenser-add-release-form').empty();
	});

	$(document).on('click', '.licenser-save-release-btn', function (e) {
		e.preventDefault();
		var $btn = $(this);
		var productId = parseInt($('.licenser-edit-id').val(), 10) || 0;
		var payload = {
			id: parseInt($('#licenser-rel-id').val(), 10) || 0,
			product_id: productId,
			version: String($('#licenser-rel-version').val() || '').trim(),
			channel: normalizeReleaseChannel($('#licenser-rel-channel').val()),
			release_date: String($('#licenser-rel-date').val() || '').trim(),
			file_name: String($('#licenser-rel-filename').val() || '').trim(),
			download_link: String($('#licenser-rel-url').val() || '').trim(),
			changelog: String($('#licenser-rel-changelog').val() || '')
		};

		if (!payload.version || !payload.download_link) {
			showToast(msg('release_fields_required', 'Version and File URL are required.'), 'error');
			return;
		}

		// For brand-new unsaved products, keep fields in main form so saving the product creates both.
		if (!productId) {
			showToast(msg('release_ready_hint', 'Release ready — click Add Product to save.'), 'info');
			return;
		}

		$.ajax({
			type: 'POST',
			url: cfg.rest_url + 'products/releases',
			contentType: 'application/json',
			data: JSON.stringify(payload),
			beforeSend: function (xhr) {
				xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
				$btn.prop('disabled', true).addClass('is-loading');
			},
			complete: function () {
				$btn.prop('disabled', false).removeClass('is-loading');
			},
			success: function (res) {
				if (res && Array.isArray(res.releases)) {
					renderReleasesList(res.releases);
				}
				$('.licenser-add-release-form').empty();
				showToast(msg('release_saved', 'Release saved successfully.'), 'success');
			},
			error: function (xhr) {
				showToast(extractErrorMessage(xhr), 'error');
			}
		});
	});

	$(document).on('click', '.licenser-delete-release-btn', function (e) {
		e.preventDefault();
		e.stopPropagation();
		var $btn = $(this);
		var releaseId = parseInt($btn.attr('data-id'), 10);
		var version = $btn.attr('data-version') || '';
		var $card = $btn.closest('.licenser-item-card');

		if (!releaseId) {
			return;
		}

		openConfirmModal({
			title: version ? msg('confirm_delete_title', 'Confirm Deletion') + ': v' + version : msg('confirm_delete_title', 'Confirm Deletion'),
			message: msg('confirm_delete_release', 'Delete this release entry?'),
			confirmLabel: msg('delete_label', 'Delete'),
			confirmVariant: 'danger-solid',
			onConfirm: function () {
				$.ajax({
					type: 'DELETE',
					url: cfg.rest_url + 'products/releases/' + releaseId,
					beforeSend: function (xhr) {
						xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
						$card.css('opacity', '0.5');
					},
					success: function () {
						$card.remove();
						var $first = $('#licenser-releases-list .licenser-item-card').first();
						if ($first.length) {
							$first
								.find('.licenser-release-badge')
								.removeClass('licenser-badge--inactive')
								.addClass('licenser-badge--active')
								.find('.licenser-release-badge-text')
								.text(msg('stable', 'Stable'));
						} else {
							$('.licenser-releases-empty').show();
						}
						showToast(msg('release_deleted', 'Release deleted successfully.'), 'success');
					},
					error: function (xhr) {
						$card.css('opacity', '1');
						showToast(extractErrorMessage(xhr), 'error');
					}
				});
			}
		});
	});

	// -------------------------------------------------------------------------
	// Licenses List: Delete, Quick Toggle & Bulk Generator Modal
	// -------------------------------------------------------------------------
	$(document).on('click', '.licenser-delete-license', function (e) {
		e.preventDefault();
		var $btn = $(this);
		var licenseId = parseInt($btn.attr('data-id'), 10);
		var redirectOnSuccess = $btn.attr('data-redirect') || '';
		var $row = $btn.closest('tr');

		if (!licenseId) {
			return;
		}

		openConfirmModal({
			title: msg('confirm_delete_title', 'Confirm Deletion'),
			message: msg('confirm_delete_license', 'Delete this license key?'),
			confirmLabel: msg('delete_label', 'Delete'),
			confirmVariant: 'danger-solid',
			onConfirm: function () {
				$.ajax({
					type: 'DELETE',
					url: cfg.rest_url + 'licenses/' + licenseId,
					beforeSend: function (xhr) {
						xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
						if ($row.length) {
							$row.css('opacity', '0.5');
						}
					},
					success: function () {
						showToast(msg('license_deleted', 'License deleted successfully.'), 'success');
						if (redirectOnSuccess) {
							window.location = redirectOnSuccess;
						} else if ($row.length) {
							$row.fadeOut(180, function () {
								$row.remove();
							});
						}
					},
					error: function (xhr) {
						if ($row.length) {
							$row.css('opacity', '1');
						}
						showToast(extractErrorMessage(xhr), 'error');
					}
				});
			}
		});
	});

	// Bulk License Generator Modal (with focus trap & focus restoration)
	var bulkModalReturnFocus = null;

	function closeBulkModal() {
		var $modal = $('#licenser-bulk-modal');
		$modal.removeClass('is-open');
		$(document).off('keydown.licenserBulkModal');
		if (bulkModalReturnFocus && typeof bulkModalReturnFocus.focus === 'function') {
			bulkModalReturnFocus.focus();
			bulkModalReturnFocus = null;
		}
	}

	$(document).on('click', '.licenser-open-bulk-modal', function (e) {
		e.preventDefault();
		var $modal = $('#licenser-bulk-modal');
		if (!$modal.length) {
			return;
		}
		bulkModalReturnFocus = document.activeElement;
		$modal.find('.licenser-bulk-results').attr('hidden', true);
		$modal.find('.licenser-bulk-results__list').text('');
		$modal.addClass('is-open');
		window.setTimeout(function () {
			$('#licenser-bulk-product').trigger('focus');
		}, 30);
		$(document).on('keydown.licenserBulkModal', function (ev) {
			if (ev.key === 'Escape') {
				closeBulkModal();
				return;
			}
			handleModalFocusTrap(ev, $modal);
		});
	});

	$(document).on('click', '#licenser-bulk-modal .licenser-modal-close', closeBulkModal);

	$(document).on('click', '#licenser-bulk-modal', function (e) {
		if (e.target === this) {
			closeBulkModal();
		}
	});

	$(document).on('change', '#licenser-bulk-lifetime', function () {
		$('#licenser-bulk-end-date').prop('disabled', $(this).is(':checked'));
	});

	$(document).on('change', '#licenser-bulk-product', function () {
		var productId = $(this).val();
		var $pkgSelect = $('#licenser-bulk-package');
		if (!productId) {
			$pkgSelect.html('<option value="">' + escapeHtml(msg('select_package', 'Select Package')) + '</option>').prop('disabled', true);
			return;
		}
		$.ajax({
			type: 'GET',
			url: cfg.rest_url + 'products/packages',
			data: { product_id: productId },
			beforeSend: function (xhr) {
				xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
			},
			success: function (packages) {
				var opts = '<option value="">' + escapeHtml(msg('select_package', 'Select Package')) + '</option>';
				if (Array.isArray(packages) && packages.length) {
					packages.forEach(function (pkg) {
						opts +=
							'<option value="' +
							escapeHtml(pkg.id) +
							'" data-period="' +
							escapeHtml(pkg.update_period) +
							'" data-limit="' +
							escapeHtml(pkg.domain_limit) +
							'">' +
							escapeHtml(pkg.label) +
							' (' +
							escapeHtml(formatPackageSummary(pkg.update_period, pkg.domain_limit)) +
							')</option>';
					});
					$pkgSelect.prop('disabled', false);
				} else {
					opts = '<option value="">' + escapeHtml(msg('no_package_found', 'No Package Found')) + '</option>';
					$pkgSelect.prop('disabled', true);
				}
				$pkgSelect.html(opts);
			}
		});
	});

	$(document).on('submit', '#licenser-bulk-form', function (e) {
		e.preventDefault();
		var $form = $(this);
		var $submit = $form.find('[type="submit"]');
		var payload = {
			product_id: parseInt($('#licenser-bulk-product').val(), 10) || 0,
			package_id: parseInt($('#licenser-bulk-package').val(), 10) || 0,
			quantity: parseInt($('#licenser-bulk-qty').val(), 10) || 10,
			status: parseInt($('#licenser-bulk-status').val(), 10),
			domain_limit: $('#licenser-bulk-limit').val(),
			is_lifetime: $('#licenser-bulk-lifetime').is(':checked') ? 1 : 0,
			end_date: $('#licenser-bulk-end-date').val() || '',
			source: $('#licenser-bulk-source').val() || 'bulk'
		};

		$.ajax({
			type: 'POST',
			url: cfg.rest_url + 'licenses/bulk',
			contentType: 'application/json',
			data: JSON.stringify(payload),
			beforeSend: function (xhr) {
				xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
				$submit.prop('disabled', true).addClass('is-loading');
			},
			complete: function () {
				$submit.prop('disabled', false).removeClass('is-loading');
			},
			success: function (res) {
				var keys = (res && Array.isArray(res.licenses) ? res.licenses : []).map(function (item) {
					return item.license_key;
				});
				var keysText = keys.join('\n');
				var $results = $('.licenser-bulk-results');
				$results.find('.licenser-bulk-results__list').text(keysText);
				$results.find('.licenser-bulk-copy-all').attr('data-licenser-copy', keysText);
				$results.find('.licenser-bulk-count').text(keys.length);
				$results.removeAttr('hidden');
				showToast(msg('bulk_created', 'Licenses generated successfully.'), 'success');
			},
			error: function (xhr) {
				showToast(extractErrorMessage(xhr), 'error');
			}
		});
	});

	$(document).on('click', '.licenser-bulk-download-csv', function (e) {
		e.preventDefault();
		var text = $('.licenser-bulk-results__list').text() || '';
		if (!text) {
			return;
		}
		var csv = 'license_key\n' + text;
		var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
		var url = URL.createObjectURL(blob);
		var link = document.createElement('a');
		link.href = url;
		link.download = 'licenser-bulk-keys.csv';
		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);
		URL.revokeObjectURL(url);
	});

	// -------------------------------------------------------------------------
	// License Editor: Save, Key Gen, Package Autofill, Domains & Meta CRUD
	// -------------------------------------------------------------------------
	function syncLifetimeToggle() {
		var isLife = $('#is_lifetime').is(':checked');
		$('#end_date').prop('disabled', isLife);
		$('.licenser-preset-row').toggle(!isLife);
	}

	$(document).on('change', '#is_lifetime', syncLifetimeToggle);

	$(document).on('click', '.licenser-preset-btn', function (e) {
		e.preventDefault();
		var days = parseInt($(this).attr('data-days'), 10) || 365;
		var target = new Date(Date.now() + days * 86400000);
		var iso =
			target.getFullYear() +
			'-' +
			String(target.getMonth() + 1).padStart(2, '0') +
			'-' +
			String(target.getDate()).padStart(2, '0') +
			'T' +
			String(target.getHours()).padStart(2, '0') +
			':' +
			String(target.getMinutes()).padStart(2, '0');
		$('#is_lifetime').prop('checked', false);
		syncLifetimeToggle();
		$('#end_date').val(iso);
	});

	$(document).on('submit', '#license-add-form', function (e) {
		e.preventDefault();
		var $form = $(this);
		var jsonObject = formDataToJson(this);
		jsonObject.is_lifetime = $('#is_lifetime').is(':checked') ? 1 : 0;
		var $saveBtns = $form.find('[type="submit"]').add('[data-licenser-submit-form="#license-add-form"]');

		$.ajax({
			type: 'POST',
			url: cfg.rest_url + 'licenses',
			data: JSON.stringify(jsonObject),
			contentType: 'application/json',
			beforeSend: function (xhr) {
				xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
				$saveBtns.prop('disabled', true).addClass('is-loading');
				$form.find('.licenser-inline-spinner').removeAttr('hidden');
				showInlineNotice('', 'remove');
			},
			complete: function () {
				$saveBtns.prop('disabled', false).removeClass('is-loading');
				$form.find('.licenser-inline-spinner').attr('hidden', true);
			},
			success: function (res) {
				if ($('.licenser-edit-id').val()) {
					showToast(msg('license_updated', 'License updated successfully.'), 'success');
				} else if (res && res.id) {
					showToast(msg('license_added', 'License issued successfully. Redirecting...'), 'success');
					window.location = cfg.admin_url + '?page=licenser-licenses&action=edit&id=' + res.id + '&message=1';
				}
			},
			error: function (xhr) {
				var errMsg = extractErrorMessage(xhr);
				showToast(errMsg, 'error');
				showInlineNotice(errMsg, 'error');
			}
		});
	});

	$(document).on('click', '#generate_key', function (e) {
		e.preventDefault();
		var $btn = $(this);

		$.ajax({
			type: 'POST',
			url: cfg.rest_url + 'licenses/generate-key',
			data: { product_id: $('#license-add-form .licenser-products-select').val() || 0 },
			beforeSend: function (xhr) {
				xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
				$btn.prop('disabled', true).addClass('is-loading');
			},
			complete: function () {
				$btn.prop('disabled', false).removeClass('is-loading');
			},
			success: function (data) {
				$('#license_key').val(data);
				$('.licenser-copy-key-btn').attr('data-licenser-copy', data);
			},
			error: function (xhr) {
				showToast(extractErrorMessage(xhr), 'error');
			}
		});
	});

	$(document).on('change', '#license-add-form #product_type', function (e, isEdit) {
		var thisVal = $(this).val();
		$('#license-add-form .theme-opt, #license-add-form .plugin-opt').hide();

		if (!isEdit) {
			$('#license-add-form .licenser-products-select').val('');
			$('#licenser_package_list').val('');
		}

		if (thisVal) {
			$('#license-add-form .' + thisVal + '-opt').show();
		} else {
			$('#license-add-form .theme-opt, #license-add-form .plugin-opt').show();
		}
	});

	$(document).on('change', '#license-add-form .licenser-products-select', function (e, isEdit) {
		var $this = $(this);
		var $packageSelect = $('#licenser_package_list');
		var selected = $packageSelect.attr('data-pack_value') || '';

		if (!$this.val()) {
			$packageSelect
				.html('<option value="" class="blank">' + escapeHtml(msg('select_package', 'Select Package')) + '</option>')
				.prop('disabled', true);
			return;
		}

		$.ajax({
			type: 'GET',
			data: { product_id: $this.val() },
			url: cfg.rest_url + 'products/packages',
			beforeSend: function (xhr) {
				xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
			},
			success: function (packages) {
				var options = '';
				if (Array.isArray(packages) && packages.length) {
					options = '<option value="" class="blank">' + escapeHtml(msg('select_package', 'Select Package')) + '</option>';
					packages.forEach(function (pkg) {
						options +=
							'<option value="' +
							escapeHtml(pkg.id) +
							'" data-period="' +
							escapeHtml(pkg.update_period) +
							'" data-limit="' +
							escapeHtml(pkg.domain_limit) +
							'">' +
							escapeHtml(pkg.label) +
							' (' +
							escapeHtml(formatPackageSummary(pkg.update_period, pkg.domain_limit)) +
							')</option>';
					});
					$packageSelect.prop('disabled', false);
				} else {
					options = '<option value="" class="blank">' + escapeHtml(msg('no_package_found', 'No Package Found')) + '</option>';
					$packageSelect.prop('disabled', true);
				}

				$packageSelect.html(options);
				if (isEdit && selected) {
					$packageSelect.val(selected);
				}
			},
			error: function (xhr) {
				showToast(extractErrorMessage(xhr), 'error');
			}
		});
	});

	// Auto-populate defaults from selected package on new licenses.
	$(document).on('change', '#licenser_package_list', function () {
		if ($('.licenser-edit-id').val()) {
			return;
		}
		var $opt = $(this).find('option:selected');
		if (!$opt.val()) {
			return;
		}
		var period = parseInt($opt.attr('data-period'), 10) || 0;
		var limit = parseInt($opt.attr('data-limit'), 10) || 0;

		$('#domain_limit').val(limit);
		if (period > 0) {
			var target = new Date(Date.now() + period * 86400000);
			var iso =
				target.getFullYear() +
				'-' +
				String(target.getMonth() + 1).padStart(2, '0') +
				'-' +
				String(target.getDate()).padStart(2, '0') +
				'T' +
				String(target.getHours()).padStart(2, '0') +
				':' +
				String(target.getMinutes()).padStart(2, '0');
			$('#is_lifetime').prop('checked', false);
			syncLifetimeToggle();
			$('#end_date').val(iso);
		} else {
			$('#is_lifetime').prop('checked', true);
			syncLifetimeToggle();
			$('#end_date').val('');
		}
	});

	// Add Domain manually
	$(document).on('click', '#licenser-add-domain-btn', function (e) {
		e.preventDefault();
		var $btn = $(this);
		var licenseId = parseInt($btn.attr('data-license-id'), 10) || 0;
		var domainVal = String($('#licenser-new-domain-input').val() || '').trim();

		if (!licenseId || !domainVal) {
			showToast(msg('domain_required', 'Please enter a domain name or URL.'), 'error');
			return;
		}

		$.ajax({
			type: 'POST',
			url: cfg.rest_url + 'licenses/' + licenseId + '/domains',
			contentType: 'application/json',
			data: JSON.stringify({ domain: domainVal, status: 1 }),
			beforeSend: function (xhr) {
				xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
				$btn.prop('disabled', true).addClass('is-loading');
			},
			complete: function () {
				$btn.prop('disabled', false).removeClass('is-loading');
			},
			success: function (res) {
				$('#licenser-new-domain-input').val('');
				$('.licenser-domains-empty').hide();
				var html = renderTemplate('licenser-tmpl-domain-row', {
					id: res.id,
					domain: res.domain,
					href: res.href || '',
					dated: res.dated || ''
				});
				$('#licenser-domains-list').prepend(html);
				updateActiveDomainsCountUI();
				showToast(msg('domain_added', 'Domain added successfully.'), 'success');
			},
			error: function (xhr) {
				showToast(extractErrorMessage(xhr), 'error');
			}
		});
	});

	// Toggle Domain Active / Inactive (confirmation-guarded)
	$(document).on('click', '.licenser-toggle-domain-btn', function (e) {
		e.preventDefault();
		var $btn = $(this);
		var domainId = parseInt($btn.attr('data-id'), 10);
		var currentStatus = parseInt($btn.attr('data-status'), 10) === 1 ? 1 : 0;
		var nextStatus = currentStatus === 1 ? 0 : 1;
		var $row = $btn.closest('.licenser-domain-row');
		var domainName = $btn.attr('data-domain') || $row.find('.licenser-domain-row__url').text().trim();

		if (!domainId) {
			return;
		}

		var isDeactivating = nextStatus === 0;
		var actionLabel = isDeactivating ? msg('deactivate', 'Deactivate') : msg('activate', 'Activate');

		openConfirmModal({
			title: domainName ? actionLabel + ': ' + domainName : msg('confirm_action_title', 'Confirm Action'),
			message: isDeactivating
				? msg('confirm_deactivate_domain', 'Deactivating this domain will block license checks and updates until reactivated.')
				: msg('confirm_activate_domain', 'Reactivate licensing and update access for this domain?'),
			confirmLabel: actionLabel,
			confirmVariant: isDeactivating ? 'danger-solid' : 'primary',
			onConfirm: function () {
				$.ajax({
					type: 'POST',
					url: cfg.rest_url + 'licenses/domains/' + domainId,
					contentType: 'application/json',
					data: JSON.stringify({ status: nextStatus }),
					beforeSend: function (xhr) {
						xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
						$btn.prop('disabled', true);
					},
					complete: function () {
						$btn.prop('disabled', false);
					},
					success: function () {
						$btn.attr('data-status', nextStatus);
						$btn.text(nextStatus === 1 ? msg('deactivate', 'Deactivate') : msg('activate', 'Activate'));
						$row.attr('data-status', nextStatus);
						var $badge = $row.find('.licenser-domain-status-badge');
						$badge
							.toggleClass('licenser-badge--active', nextStatus === 1)
							.toggleClass('licenser-badge--inactive', nextStatus === 0)
							.find('.licenser-badge-label')
							.text(nextStatus === 1 ? msg('active', 'Active') : msg('inactive', 'Inactive'));
						updateActiveDomainsCountUI();
						showToast(msg('domain_updated', 'Domain status updated.'), 'success');
					},
					error: function (xhr) {
						showToast(extractErrorMessage(xhr), 'error');
					}
				});
			}
		});
	});

	// Delete Domain
	$(document).on('click', '.licenser-delete-domain-btn', function (e) {
		e.preventDefault();
		var $btn = $(this);
		var domainId = parseInt($btn.attr('data-id'), 10);
		var domainName = $btn.attr('data-domain') || '';
		var $row = $btn.closest('.licenser-domain-row');

		if (!domainId) {
			return;
		}

		openConfirmModal({
			title: domainName ? msg('confirm_delete_title', 'Confirm Deletion') + ': ' + domainName : msg('confirm_delete_title', 'Confirm Deletion'),
			message: msg('confirm_delete_domain', 'Remove this activated domain from the license?'),
			confirmLabel: msg('delete_label', 'Delete'),
			confirmVariant: 'danger-solid',
			onConfirm: function () {
				$.ajax({
					type: 'DELETE',
					url: cfg.rest_url + 'licenses/domains/' + domainId,
					beforeSend: function (xhr) {
						xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
						$row.css('opacity', '0.5');
					},
					success: function () {
						$row.remove();
						if (!$('#licenser-domains-list .licenser-domain-row').length) {
							$('.licenser-domains-empty').show();
						}
						updateActiveDomainsCountUI();
						showToast(msg('domain_deleted', 'Domain removed successfully.'), 'success');
					},
					error: function (xhr) {
						$row.css('opacity', '1');
						showToast(extractErrorMessage(xhr), 'error');
					}
				});
			}
		});
	});

	function updateActiveDomainsCountUI() {
		var activeCount = $('#licenser-domains-list .licenser-domain-row[data-status="1"]').length;
		$('.licenser-active-domain-count').text(activeCount);
	}

	// Add Custom Meta Row
	$(document).on('click', '#licenser-add-meta-btn', function (e) {
		e.preventDefault();
		var $btn = $(this);
		var licenseId = parseInt($btn.attr('data-license-id'), 10) || 0;
		var metaKey = String($('#licenser-new-meta-key').val() || '').trim();
		var metaValue = String($('#licenser-new-meta-value').val() || '').trim();

		if (!licenseId || !metaKey) {
			showToast(msg('meta_key_required', 'Meta key is required.'), 'error');
			return;
		}

		$.ajax({
			type: 'POST',
			url: cfg.rest_url + 'licenses/' + licenseId + '/meta',
			contentType: 'application/json',
			data: JSON.stringify({ meta_key: metaKey, meta_value: metaValue }),
			beforeSend: function (xhr) {
				xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
				$btn.prop('disabled', true).addClass('is-loading');
			},
			complete: function () {
				$btn.prop('disabled', false).removeClass('is-loading');
			},
			success: function (res) {
				$('#licenser-new-meta-key').val('');
				$('#licenser-new-meta-value').val('');
				$('.licenser-meta-empty').hide();

				if (res && res.id) {
					$('#licenser-meta-list .licenser-meta-row[data-id="' + res.id + '"]').remove();
					var html = renderTemplate('licenser-tmpl-meta-row', {
						id: res.id,
						meta_key: res.meta_key,
						meta_value: res.meta_value
					});
					$('#licenser-meta-list').append(html);
				}
				showToast(msg('meta_added', 'Metadata saved successfully.'), 'success');
			},
			error: function (xhr) {
				showToast(extractErrorMessage(xhr), 'error');
			}
		});
	});

	// Delete Meta Row
	$(document).on('click', '.licenser-delete-meta-btn', function (e) {
		e.preventDefault();
		var $btn = $(this);
		var metaId = parseInt($btn.attr('data-id'), 10);
		var $row = $btn.closest('.licenser-meta-row');

		if (!metaId) {
			return;
		}

		openConfirmModal({
			title: msg('confirm_delete_title', 'Confirm Deletion'),
			message: msg('confirm_delete_meta', 'Delete this metadata entry?'),
			confirmLabel: msg('delete_label', 'Delete'),
			confirmVariant: 'danger-solid',
			onConfirm: function () {
				$.ajax({
					type: 'DELETE',
					url: cfg.rest_url + 'licenses/meta/' + metaId,
					beforeSend: function (xhr) {
						xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
						$row.css('opacity', '0.5');
					},
					success: function () {
						$row.remove();
						if (!$('#licenser-meta-list .licenser-meta-row').length) {
							$('.licenser-meta-empty').show();
						}
						showToast(msg('meta_deleted', 'Metadata entry deleted.'), 'success');
					},
					error: function (xhr) {
						$row.css('opacity', '1');
						showToast(extractErrorMessage(xhr), 'error');
					}
				});
			}
		});
	});

	if ($('#license-add-form').length) {
		syncLifetimeToggle();
		if ($('#license_key').val() === '') {
			$('#generate_key').trigger('click');
		}
		if ($('#license-add-form #product_type').val()) {
			$('#license-add-form #product_type').trigger('change', [true]);
		}
		if ($('#license-add-form .licenser-products-select').val()) {
			$('#license-add-form .licenser-products-select').trigger('change', [true]);
		}
	}

	// -------------------------------------------------------------------------
	// Settings Form: Live Sample Key Preview & Cache Clear
	// -------------------------------------------------------------------------
	function generateSampleKeyPreview() {
		var $preview = $('#licenser-sample-key');
		if (!$preview.length) {
			return;
		}
		var prefix = String($('#license_code_prefix').val() || '');
		var method = $('input[name="license_generate_method"]:checked').val() || 'microtime';
		var limit = parseInt($('#license_code_character_limit').val(), 10) || 32;
		if (limit < 8) {
			limit = 8;
		}
		if (limit > 64) {
			limit = 64;
		}

		// Only WP Password uses the character limit; patterns define their own length.
		$('#license_code_character_limit').prop('disabled', method !== 'wp_generate');
		$('#licenser-key-pattern-row').prop('hidden', method !== 'pattern');

		var sample = '';
		if (method === 'uuid') {
			var hex = licenserGenerateUniqueId();
			sample =
				hex.slice(0, 8) +
				'-' +
				hex.slice(8, 12) +
				'-4' +
				hex.slice(13, 16) +
				'-a' +
				hex.slice(17, 20) +
				'-' +
				hex.slice(20, 32);
		} else if (method === 'pattern') {
			var pattern = String($('#license_code_pattern').val() || '').trim() || 'XXXX-XXXX-XXXX-XXXX';
			var tokens = {
				X: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
				x: 'abcdefghijklmnopqrstuvwxyz0123456789',
				'#': '0123456789',
				A: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
				a: 'abcdefghijklmnopqrstuvwxyz',
				'*': 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
			};
			sample = pattern.replace(/[Xx#Aa*]/g, function (token) {
				var characters = tokens[token];
				return characters.charAt(Math.floor(Math.random() * characters.length));
			});
		} else if (method === 'wp_generate') {
			var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
			for (var i = 0; i < limit; i++) {
				sample += chars.charAt(Math.floor(Math.random() * chars.length));
			}
		} else {
			sample = licenserGenerateUniqueId().slice(0, 32);
		}

		$preview.text(prefix + sample);
	}

	if ($('#setting-add-form').length) {
		generateSampleKeyPreview();
	}

	$(document).on('input change', '#license_code_prefix, input[name="license_generate_method"], #license_code_character_limit, #license_code_pattern', generateSampleKeyPreview);
	$(document).on('click', '#licenser-regen-sample', function (e) {
		e.preventDefault();
		generateSampleKeyPreview();
	});

	$(document).on('submit', '#setting-add-form', function (e) {
		e.preventDefault();
		var $form = $(this);
		var $btn = $form.find('[type="submit"]').add('[data-licenser-submit-form="#setting-add-form"]');

		// Re-enable character limit briefly so FormData captures its value.
		var wasDisabled = $('#license_code_character_limit').prop('disabled');
		$('#license_code_character_limit').prop('disabled', false);
		var jsonObject = formDataToJson(this);
		$('#license_code_character_limit').prop('disabled', wasDisabled);

		['hide_wclm_info_from_cart', 'hide_wclm_info_from_ordermeta', 'allow_customer_domain_deactivation', 'auto_suspend_on_refund', 'rate_limit_enabled'].forEach(
			function (toggleKey) {
				jsonObject[toggleKey] = $form.find('[name="' + toggleKey + '"]').is(':checked') ? 'on' : '';
			}
		);

		$form.find('input[type="checkbox"][data-licenser-toggle="1"]').each(function () {
			var name = $(this).attr('name');
			if (name) {
				jsonObject[name] = $(this).is(':checked') ? 'on' : '';
			}
		});

		$.ajax({
			type: 'POST',
			url: cfg.rest_url + 'settings',
			data: JSON.stringify(jsonObject),
			contentType: 'application/json',
			beforeSend: function (xhr) {
				xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
				$btn.prop('disabled', true).addClass('is-loading');
				$form.find('.licenser-inline-spinner').removeAttr('hidden');
				showInlineNotice('', 'remove');
			},
			complete: function () {
				$btn.prop('disabled', false).removeClass('is-loading');
				$form.find('.licenser-inline-spinner').attr('hidden', true);
			},
			success: function () {
				showToast(msg('settings_saved', 'Settings saved successfully.'), 'success');
			},
			error: function (xhr) {
				var errMsg = extractErrorMessage(xhr);
				showToast(errMsg, 'error');
				showInlineNotice(errMsg, 'error');
			}
		});
	});

	// Clear Product Cache button (Dashboard & Settings)
	$(document).on('click', '.licenser-clear-cache-btn', function (e) {
		e.preventDefault();
		var $btn = $(this);

		$.ajax({
			type: 'POST',
			url: cfg.rest_url + 'settings/clear-cache',
			beforeSend: function (xhr) {
				xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
				$btn.prop('disabled', true).addClass('is-loading');
			},
			complete: function () {
				$btn.prop('disabled', false).removeClass('is-loading');
			},
			success: function () {
				showToast(msg('cache_cleared', 'Product cache cleared successfully.'), 'success');
			},
			error: function (xhr) {
				showToast(extractErrorMessage(xhr), 'error');
			}
		});
	});

	// -------------------------------------------------------------------------
	// Addons & Integrations: Enable / Disable Store Integrations
	// -------------------------------------------------------------------------
	function submitIntegrationToggle($input, slug, enabled) {
		var $card = $input.closest('.licenser-addon-card');
		var depName = $card.attr('data-dependency-name') || '';

		$.ajax({
			type: 'POST',
			url: cfg.rest_url + 'settings/integrations',
			contentType: 'application/json',
			data: JSON.stringify({
				integration: slug,
				enabled: !!enabled
			}),
			beforeSend: function (xhr) {
				xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
				$input.prop('disabled', true);
			},
			complete: function () {
				$input.prop('disabled', false);
			},
			success: function (res) {
				var isEnabled = !!(res && res.enabled);
				var status = (res && res.status) || (isEnabled ? 'active' : 'disabled');
				var $badge = $card.find('.licenser-addon-status-badge');
				var $label = $card.find('.licenser-addon-toggle__label');

				$input.prop('checked', isEnabled);
				$card.toggleClass('licenser-addon-card--disabled', !isEnabled);
				$label.text(isEnabled ? msg('enabled_label', 'Enabled') : msg('disabled_label', 'Disabled'));

				if (isEnabled) {
					$card.find('.licenser-addon-configure-btn').removeAttr('hidden');
					$card.find('.licenser-addon-unloaded-note').attr('hidden', true);
				} else {
					$card.find('.licenser-addon-configure-btn').attr('hidden', true);
					$card.find('.licenser-addon-unloaded-note').removeAttr('hidden');
				}

				$badge.removeClass('licenser-badge--active licenser-badge--inactive licenser-badge--warning');
				if (status === 'active') {
					$badge.addClass('licenser-badge--active').find('.licenser-badge-label').text(msg('active', 'Active'));
				} else if (status === 'dependency_missing') {
					var reqLabel = depName ? msg('requires_prefix', 'Requires') + ' ' + depName : msg('inactive', 'Inactive');
					$badge.addClass('licenser-badge--warning').find('.licenser-badge-label').text(reqLabel);
				} else {
					$badge.addClass('licenser-badge--inactive').find('.licenser-badge-label').text(msg('disabled_label', 'Disabled'));
				}

				showToast(
					isEnabled
						? msg('integration_enabled', 'Integration enabled.')
						: msg('integration_disabled', 'Integration disabled. Related integration files will no longer be loaded.'),
					'success'
				);
			},
			error: function (xhr) {
				$input.prop('checked', !enabled);
				showToast(extractErrorMessage(xhr), 'error');
			}
		});
	}

	$(document).on('change', '.licenser-integration-toggle', function () {
		var $input = $(this);
		var slug = $input.attr('data-integration') || '';
		var name = $input.attr('data-name') || slug;
		var nextEnabled = $input.is(':checked');

		if (!slug) {
			return;
		}

		if (!nextEnabled) {
			// Hold the switch visually on until confirmed, so cancelling leaves it cleanly on.
			$input.prop('checked', true);
			openConfirmModal({
				title: msg('disable_label', 'Disable') + ': ' + name,
				message: msg(
					'confirm_disable_integration',
					'Disabling this integration stops loading its PHP files, admin hooks, and storefront features until re-enabled. Existing licenses remain untouched.'
				),
				confirmLabel: msg('disable_label', 'Disable'),
				confirmVariant: 'danger-solid',
				onConfirm: function () {
					submitIntegrationToggle($input, slug, false);
				}
			});
			return;
		}

		submitIntegrationToggle($input, slug, true);
	});

	// One-click "Enable Integration" button inside Settings store tab callouts (WooCommerce, EDD, etc.)
	$(document).on('click', '.licenser-quick-enable-integration', function (e) {
		e.preventDefault();
		var $btn = $(this);
		var slug = $btn.attr('data-integration') || '';
		if (!slug) {
			return;
		}
		var calloutSelector = $btn.attr('data-callout') || (slug === 'woocommerce' ? '#licenser-wc-disabled-callout' : '#licenser-' + slug + '-disabled-callout');
		var badgeSelector = $btn.attr('data-badge') || (slug === 'woocommerce' ? '#licenser-wc-settings-badge' : '#licenser-' + slug + '-settings-badge');
		var dotSelector = $btn.attr('data-dot') || (slug === 'woocommerce' ? '#licenser-wc-tab-dot' : '#licenser-' + slug + '-tab-dot');
		var activeLabel = $btn.attr('data-active-label') || (slug === 'woocommerce' ? 'WooCommerce Active' : msg('active', 'Active'));

		$.ajax({
			type: 'POST',
			url: cfg.rest_url + 'settings/integrations',
			contentType: 'application/json',
			data: JSON.stringify({
				integration: slug,
				enabled: true
			}),
			beforeSend: function (xhr) {
				xhr.setRequestHeader('X-WP-Nonce', cfg.nonce);
				$btn.prop('disabled', true).addClass('is-loading');
			},
			complete: function () {
				$btn.prop('disabled', false).removeClass('is-loading');
			},
			success: function (res) {
				var status = (res && res.status) || 'active';
				$(calloutSelector).attr('hidden', true);

				var $badge = $(badgeSelector);
				$badge.removeClass('licenser-badge--active licenser-badge--inactive licenser-badge--warning');
				var $dot = $(dotSelector);
				$dot.removeClass('licenser-tab__dot--active licenser-tab__dot--inactive licenser-tab__dot--warning');

				if (status === 'active') {
					$badge.addClass('licenser-badge--active').find('.licenser-badge-label').text(activeLabel);
					$dot.addClass('licenser-tab__dot--active');
				} else {
					var depName = (res && res.dependency_name) || slug;
					$badge.addClass('licenser-badge--warning').find('.licenser-badge-label').text(msg('requires_prefix', 'Requires') + ' ' + depName);
					$dot.addClass('licenser-tab__dot--warning');
				}

				showToast(msg('integration_enabled', 'Integration enabled.'), 'success');
			},
			error: function (xhr) {
				showToast(extractErrorMessage(xhr), 'error');
			}
		});
	});

	// -------------------------------------------------------------------------
	// SDK Studio, Settings Tabs & Live API Diagnostics Tester
	// -------------------------------------------------------------------------
	function activateTab($tab) {
		var tab = $tab.attr('data-licenser-tab');
		var healthUrl = $('#licenser-tab-health').attr('data-licenser-health-url');
		if (tab === 'health' && healthUrl) {
			window.location.assign(healthUrl);
			return;
		}
		var $list = $tab.closest('[role="tablist"]');
		var $tabs = $list.length ? $list.find('[data-licenser-tab]') : $('[data-licenser-tab]');
		$tabs.removeClass('is-active').attr({ 'aria-selected': 'false', tabindex: '-1' });
		$tab.addClass('is-active').attr({ 'aria-selected': 'true', tabindex: '0' });
		$('.licenser-tab-panel').removeClass('is-active');
		$('#licenser-tab-' + tab).addClass('is-active');

		if ($tab.attr('data-licenser-tab-sync') === '1' && window.history && window.history.replaceState) {
			try {
				var url = new URL(window.location.href);
				url.searchParams.set('tab', tab);
				if ($tab.closest('.licenser-migration').length) {
					if (tab === 'ai') { url.searchParams.delete('entity'); }
					else { url.searchParams.set('entity', tab); }
				}
				window.history.replaceState({}, '', url.toString());
			} catch (err) {
				// Ignore URL API failures in restricted environments.
			}
		}
	}

	$(document).on('click', '[data-licenser-tab]', function (e) {
		e.preventDefault();
		activateTab($(this));
	});

	$(document).on('click', '#licenser-health-refresh', function (e) {
		e.preventDefault();
		$(this).attr('aria-busy', 'true');
		window.location.assign(this.href);
	});

	// WAI-ARIA keyboard navigation for tablists (ArrowLeft, ArrowRight, Home, End)
	$(document).on('keydown', '[role="tablist"] [data-licenser-tab]', function (e) {
		var $tabs = $(this).closest('[role="tablist"]').find('[data-licenser-tab]');
		var idx = $tabs.index(this);
		var nextIdx = -1;
		if (e.key === 'ArrowRight') {
			nextIdx = (idx + 1) % $tabs.length;
		} else if (e.key === 'ArrowLeft') {
			nextIdx = (idx - 1 + $tabs.length) % $tabs.length;
		} else if (e.key === 'Home') {
			nextIdx = 0;
		} else if (e.key === 'End') {
			nextIdx = $tabs.length - 1;
		}
		if (nextIdx >= 0) {
			e.preventDefault();
			var $target = $tabs.eq(nextIdx);
			activateTab($target);
			$target.trigger('focus');
		}
	});

	var sdkCodeMirror = null;

	function updateSdkModeVisibility() {
		var $menuSelect = $('#licenser_menu_select');
		if (!$menuSelect.length) {
			return;
		}
		var lang = $('#licenser-sdk-lang').val() || 'php';
		var isPhp = lang === 'php';
		var incLicensing = $('#inc-licensing').is(':checked');

		$('.licenser-sdk-wp-only').prop('hidden', !isPhp);
		$('.licenser-sdk-api-only').prop('hidden', isPhp);
		$('.licenser-sdk-licensing-options').toggle(isPhp && incLicensing);

		var mode = $menuSelect.val();
		var $hint = $('#licenser-sdk-mode-hint');
		var hints = {
			menu: $hint.attr('data-hint-menu') || '',
			submenu: $hint.attr('data-hint-submenu') || '',
			options: $hint.attr('data-hint-options') || '',
			section: $hint.attr('data-hint-section') || ''
		};

		$hint.text(hints[mode] || '');
		$('.licenser-sdk-parent-slug-field').toggle(mode === 'submenu');
		$('.licenser-sdk-title-fields').toggle(mode !== 'section');
		$('.licenser-sdk-inline-options').prop('hidden', !isPhp || mode !== 'section' || !incLicensing);
	}

	function escapeDoubleQuote(str) {
		return String(str || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
	}

	function buildSdkLanguageSnippet(lang, apiUrl, uuid, productName) {
		var base = String(apiUrl || '').replace(/\/+$/, '') + '/wp-json/licenser/v1/public';
		var safeBase = escapeDoubleQuote(base);
		var safeUuid = escapeDoubleQuote(uuid);
		var safeName = escapeDoubleQuote(productName);

		if (lang === 'node') {
			return '// ' + safeName + ' — Licenser Public REST Client (Node.js 18+ / TypeScript)\n' +
				'const LICENSER_API = "' + safeBase + '";\n' +
				'const PRODUCT_UUID = "' + safeUuid + '";\n\n' +
				'async function callLicenseApi(action, licenseKey, siteUrl) {\n' +
				'  const response = await fetch(`${LICENSER_API}/license/${PRODUCT_UUID}/${action}`, {\n' +
				'    method: "POST",\n' +
				'    headers: { "Content-Type": "application/json", Accept: "application/json" },\n' +
				'    body: JSON.stringify({\n' +
				'      license_key: licenseKey,\n' +
				'      url: siteUrl,\n' +
				'      client: "2.0.1",\n' +
				'    }),\n' +
				'  });\n' +
				'  const data = await response.json();\n' +
				'  if (!response.ok || !data.success) {\n' +
				'    throw new Error(data.error || `HTTP ${response.status}`);\n' +
				'  }\n' +
				'  return data;\n' +
				'}\n\n' +
				'export const activateLicense = (key, url) => callLicenseApi("activate", key, url);\n' +
				'export const checkLicense = (key, url) => callLicenseApi("check", key, url);\n' +
				'export const deactivateLicense = (key, url) => callLicenseApi("deactivate", key, url);\n\n' +
				'export function getDownloadUrl(licenseKey, siteUrl = "") {\n' +
				'  const params = new URLSearchParams({ license_key: licenseKey });\n' +
				'  if (siteUrl) params.set("refurl", siteUrl);\n' +
				'  return `${LICENSER_API}/products/download/${PRODUCT_UUID}?${params.toString()}`;\n' +
				'}\n';
		}

		if (lang === 'python') {
			return '# ' + safeName + ' — Licenser Public REST Client (Python 3 stdlib)\n' +
				'import json\n' +
				'import urllib.parse\n' +
				'import urllib.request\n\n' +
				'LICENSER_API = "' + safeBase + '"\n' +
				'PRODUCT_UUID = "' + safeUuid + '"\n\n\n' +
				'def call_license_api(action: str, license_key: str, site_url: str) -> dict:\n' +
				'    endpoint = f"{LICENSER_API}/license/{PRODUCT_UUID}/{action}"\n' +
				'    payload = json.dumps({\n' +
				'        "license_key": license_key,\n' +
				'        "url": site_url,\n' +
				'        "client": "2.0.1",\n' +
				'    }).encode("utf-8")\n' +
				'    req = urllib.request.Request(\n' +
				'        endpoint,\n' +
				'        data=payload,\n' +
				'        headers={"Content-Type": "application/json", "Accept": "application/json"},\n' +
				'        method="POST",\n' +
				'    )\n' +
				'    with urllib.request.urlopen(req, timeout=15) as resp:\n' +
				'        data = json.loads(resp.read().decode("utf-8"))\n' +
				'    if not data.get("success"):\n' +
				'        raise RuntimeError(data.get("error", "License request failed"))\n' +
				'    return data\n\n\n' +
				'def activate_license(license_key: str, site_url: str) -> dict:\n' +
				'    return call_license_api("activate", license_key, site_url)\n\n\n' +
				'def check_license(license_key: str, site_url: str) -> dict:\n' +
				'    return call_license_api("check", license_key, site_url)\n\n\n' +
				'def deactivate_license(license_key: str, site_url: str) -> dict:\n' +
				'    return call_license_api("deactivate", license_key, site_url)\n\n\n' +
				'def download_url(license_key: str, site_url: str = "") -> str:\n' +
				'    query = {"license_key": license_key}\n' +
				'    if site_url:\n' +
				'        query["refurl"] = site_url\n' +
				'    return f"{LICENSER_API}/products/download/{PRODUCT_UUID}?{urllib.parse.urlencode(query)}"\n';
		}

		if (lang === 'go') {
			return '// ' + safeName + ' — Licenser Public REST Client (Go net/http)\n' +
				'package licenser\n\n' +
				'import (\n' +
				'\t"bytes"\n' +
				'\t"encoding/json"\n' +
				'\t"fmt"\n' +
				'\t"net/http"\n' +
				'\t"net/url"\n' +
				'\t"time"\n' +
				')\n\n' +
				'const (\n' +
				'\tLicenserAPI = "' + safeBase + '"\n' +
				'\tProductUUID = "' + safeUuid + '"\n' +
				')\n\n' +
				'type LicenseResponse struct {\n' +
				'\tSuccess         bool   `json:"success"`\n' +
				'\tError           string `json:"error,omitempty"`\n' +
				'\tRemaining       int    `json:"remaining,omitempty"`\n' +
				'\tActivationLimit int    `json:"activation_limit,omitempty"`\n' +
				'}\n\n' +
				'func CallLicenseAPI(action, licenseKey, siteURL string) (*LicenseResponse, error) {\n' +
				'\tbody, err := json.Marshal(map[string]string{\n' +
				'\t\t"license_key": licenseKey,\n' +
				'\t\t"url":         siteURL,\n' +
				'\t\t"client":      "2.0.1",\n' +
				'\t})\n' +
				'\tif err != nil {\n' +
				'\t\treturn nil, err\n' +
				'\t}\n\n' +
				'\tendpoint := fmt.Sprintf("%s/license/%s/%s", LicenserAPI, ProductUUID, action)\n' +
				'\treq, err := http.NewRequest(http.MethodPost, endpoint, bytes.NewReader(body))\n' +
				'\tif err != nil {\n' +
				'\t\treturn nil, err\n' +
				'\t}\n' +
				'\treq.Header.Set("Content-Type", "application/json")\n' +
				'\treq.Header.Set("Accept", "application/json")\n\n' +
				'\tclient := &http.Client{Timeout: 15 * time.Second}\n' +
				'\tresp, err := client.Do(req)\n' +
				'\tif err != nil {\n' +
				'\t\treturn nil, err\n' +
				'\t}\n' +
				'\tdefer resp.Body.Close()\n\n' +
				'\tvar parsed LicenseResponse\n' +
				'\tif err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {\n' +
				'\t\treturn nil, err\n' +
				'\t}\n' +
				'\tif resp.StatusCode >= 400 || !parsed.Success {\n' +
				'\t\treturn &parsed, fmt.Errorf("licenser error: %s", parsed.Error)\n' +
				'\t}\n' +
				'\treturn &parsed, nil\n' +
				'}\n\n' +
				'func DownloadURL(licenseKey, siteURL string) string {\n' +
				'\tq := url.Values{}\n' +
				'\tq.Set("license_key", licenseKey)\n' +
				'\tif siteURL != "" {\n' +
				'\t\tq.Set("refurl", siteURL)\n' +
				'\t}\n' +
				'\treturn fmt.Sprintf("%s/products/download/%s?%s", LicenserAPI, ProductUUID, q.Encode())\n' +
				'}\n';
		}

		// cURL
		return '# ' + safeName + ' — Licenser Public REST API (cURL)\n' +
			'LICENSER_API="' + safeBase + '"\n' +
			'PRODUCT_UUID="' + safeUuid + '"\n' +
			'LICENSE_KEY="YOUR-LICENSE-KEY"\n' +
			'SITE_URL="https://app.example.com"\n\n' +
			'# 1. Activate a license\n' +
			'curl -sS -X POST "${LICENSER_API}/license/${PRODUCT_UUID}/activate" \\\n' +
			'  -H "Content-Type: application/json" \\\n' +
			'  -d "{\\"license_key\\":\\"${LICENSE_KEY}\\",\\"url\\":\\"${SITE_URL}\\",\\"client\\":\\"2.0.1\\"}"\n\n' +
			'# 2. Validate / check license status\n' +
			'curl -sS -X POST "${LICENSER_API}/license/${PRODUCT_UUID}/check" \\\n' +
			'  -H "Content-Type: application/json" \\\n' +
			'  -d "{\\"license_key\\":\\"${LICENSE_KEY}\\",\\"url\\":\\"${SITE_URL}\\",\\"client\\":\\"2.0.1\\"}"\n\n' +
			'# 3. Deactivate a license slot\n' +
			'curl -sS -X POST "${LICENSER_API}/license/${PRODUCT_UUID}/deactivate" \\\n' +
			'  -H "Content-Type: application/json" \\\n' +
			'  -d "{\\"license_key\\":\\"${LICENSE_KEY}\\",\\"url\\":\\"${SITE_URL}\\",\\"client\\":\\"2.0.1\\"}"\n\n' +
			'# 4. Download latest release ZIP\n' +
			'curl -fL -o release.zip "${LICENSER_API}/products/download/${PRODUCT_UUID}?license_key=${LICENSE_KEY}&refurl=${SITE_URL}"\n';
	}

	function renderSdkCode() {
		var $form = $('#sdk-generator-form');
		if (!$form.length) {
			return;
		}

		var lang = $('#licenser-sdk-lang').val() || 'php';
		var productType = $('#sdk-generator-form #product_type').val() || 'plugin';
		var $selectedOpt = $('#select_product option:selected');
		var productId = $('#select_product').val() || '';
		var productName = productId ? $selectedOpt.text().trim() : 'My Awesome Product';
		var productSlug = productName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'my_product';
		if (/^[0-9]/.test(productSlug)) productSlug = 'product_' + productSlug;
		var menuType = $('#licenser_menu_select').val() || 'submenu';
		var parentSlug = $('#licenser_parent_menu_slug').val() || 'options-general.php';
		var pageTitle = $('#licenser_page_title').val() || productName + ' License Activation';
		var menuTitle = $('#licenser_menu_title').val() || productName + ' License';
		var multisiteMode = $('#licenser_multisite_mode').val() || 'auto';
		var apiUrl = cfg.sdk_api_url || window.location.origin;
		var incLicensing = $('#inc-licensing').is(':checked');
		var incUpdater = $('#inc-updater').is(':checked');
		var incInsights = $('#inc-insights').is(':checked');

		var displayUuid = productId || 'YOUR-PRODUCT-UUID-HERE';
		var langMeta = {
			php: {
				label: msg('sdk_chrome_paste', 'Paste into'),
				file: productType === 'theme' ? msg('sdk_step_theme', 'functions.php') : msg('sdk_step_plugin', 'your-plugin.php'),
				copy: msg('sdk_copy_php', 'Copy PHP'),
				cmMode: 'application/x-httpd-php'
			},
			node: {
				label: msg('sdk_chrome_snippet', 'Snippet'),
				file: 'licenser-client.mjs',
				copy: msg('sdk_copy_node', 'Copy Node.js'),
				cmMode: 'text/javascript'
			},
			python: {
				label: msg('sdk_chrome_snippet', 'Snippet'),
				file: 'licenser_client.py',
				copy: msg('sdk_copy_python', 'Copy Python'),
				cmMode: 'text/plain'
			},
			go: {
				label: msg('sdk_chrome_snippet', 'Snippet'),
				file: 'licenser.go',
				copy: msg('sdk_copy_go', 'Copy Go'),
				cmMode: 'text/plain'
			},
			curl: {
				label: msg('sdk_chrome_snippet', 'Snippet'),
				file: 'licenser-api.sh',
				copy: msg('sdk_copy_curl', 'Copy cURL'),
				cmMode: 'text/plain'
			}
		};
		var activeMeta = langMeta[lang] || langMeta.php;

		$('#licenser-sdk-chrome-label').text(activeMeta.label);
		$('#licenser-sdk-step-heading').text(activeMeta.file);
		$('#licenser-copy-sdk-label').text(activeMeta.copy);

		var catalogSlug = ($selectedOpt.attr('data-product-slug') || productName).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^[-_]+|[-_]+$/g, '') || 'my-product';
		var suggestedScreen = (productType === 'theme' ? 'appearance_page_' : 'settings_page_') + catalogSlug;
		var $screenInput = $('#licenser_inline_screen');
		var screenProduct = productType + ':' + productId;
		if ($screenInput.attr('data-sdk-product') !== screenProduct) {
			$screenInput.val(productId ? suggestedScreen : '').attr('data-sdk-product', screenProduct);
		}
		$screenInput.prop('disabled', !productId);
		$screenInput.attr('placeholder', productId ? suggestedScreen : $screenInput.attr('data-empty-placeholder'));
		var screenId = String($screenInput.val() || '').trim() || suggestedScreen;
		var clientFunction = productSlug + '_licenser_client';

		var output = '';
		if (lang === 'php') {
			output = String.fromCharCode(60) + "?php\nif ( ! defined( 'ABSPATH' ) ) {\n\texit;\n}\n\n" +
				'/**\n * Return and initialize this product\'s cached Licenser client.\n *\n * @return \\Licenser\\Sdk\\V2_0_1\\Client\n */\n' +
				'function ' + clientFunction + '() {\n\tstatic $client = null;\n\n' +
				'\tif ( null !== $client ) {\n\t\treturn $client;\n\t}\n\n' +
				"\tif ( ! class_exists( 'Licenser\\\\Sdk\\\\V2_0_1\\\\Client', false ) ) {\n" +
				"\t\trequire_once __DIR__ . '/licenser/src/Client.php';\n\t}\n\n" +
				'\t$client = new Licenser\\Sdk\\V2_0_1\\Client(\n' +
				"\t\t'" + escapeSingleQuote(displayUuid) + "',\n" +
				"\t\t'" + escapeSingleQuote(productName) + "',\n" +
				'\t\t__FILE__,\n' +
				"\t\t'" + escapeSingleQuote(apiUrl) + "'\n\t);\n\n" +
				'\t$client->init(\n\t\t[\n';
			if (incLicensing) {
				output += "\t\t\t'license'  => [\n\t\t\t\t'type'" + (menuType === 'section' ? '    ' : '        ') + "=> '" + escapeSingleQuote(menuType) + "',\n";
				if (menuType === 'section') {
					output += "\t\t\t\t'screens' => [ '" + escapeSingleQuote(screenId.trim()) + "' ],\n";
				} else {
					output += "\t\t\t\t'menu_title'  => '" + escapeSingleQuote(menuTitle) + "',\n" +
						"\t\t\t\t'page_title'  => '" + escapeSingleQuote(pageTitle) + "',\n" +
						"\t\t\t\t'menu_slug'   => '" + escapeSingleQuote(productSlug) + "_settings',\n";
					output += "\t\t\t\t'parent_slug' => '" + escapeSingleQuote(menuType === 'submenu' ? parentSlug : 'options-general.php') + "',\n";
				}
				output += '\t\t\t],\n';
			} else {
				output += "\t\t\t'license'  => false,\n";
			}
			if (multisiteMode === 'network' || multisiteMode === 'site') {
				output += "\t\t\t'network'  => " + (multisiteMode === 'network' ? 'true' : 'false') + ",\n";
			}
			output += "\t\t\t'updater'  => " + (incUpdater ? 'true' : 'false') + ",\n" +
				"\t\t\t'insights' => " + (incInsights ? 'true' : 'false') + ",\n" +
				'\t\t]\n\t);\n\n\treturn $client;\n}\n\n' +
				'// Call from the main file so the SDK can register lifecycle hooks early.\n' + clientFunction + '();\n';
		} else {
			output = buildSdkLanguageSnippet(lang, apiUrl, displayUuid, productName);
		}

		var renderCode = String.fromCharCode(60) + '?php ' + clientFunction + '()->license()->license_fields(); ?>';
		var actionCode = String.fromCharCode(60) + "?php do_action( 'licenser_activation_fields-" + escapeSingleQuote(displayUuid) + "' ); ?>";
		$('#licenser-sdk-inline-function').text(renderCode);
		$('#licenser-sdk-inline-hook').text(actionCode);
		$('#licenser-sdk-copy-inline').attr('data-licenser-copy', renderCode);
		$('#licenser-sdk-copy-inline-hook').attr('data-licenser-copy', actionCode);

		$('#licenser-copy-sdk-btn').attr('data-licenser-copy', output);

		var $textarea = $('#licenser-sdk-code-output');
		$textarea.val(output);

		if (sdkCodeMirror && sdkCodeMirror.codemirror) {
			if (sdkCodeMirror.codemirror.setOption) {
				sdkCodeMirror.codemirror.setOption('mode', activeMeta.cmMode);
			}
			sdkCodeMirror.codemirror.setValue(output);
		} else if (typeof wp !== 'undefined' && wp.codeEditor && typeof licenser_cm !== 'undefined') {
			sdkCodeMirror = wp.codeEditor.initialize($textarea[0], licenser_cm);
		}
	}

	$(document).on('change', '#sdk-generator-form #product_type', function () {
		var type = $(this).val();
		var $select = $('#select_product');
		$select.find('option').not('.blank').hide();
		if (type) {
			$select.find('option.' + type + '-opt').show();
		} else {
			$select.find('option').show();
		}
		var $firstVisible = $select.find('option.' + type + '-opt').first();
		$select.val($firstVisible.length ? $firstVisible.val() : '').trigger('change');
	});

	$(document).on('change', '#sdk-generator-form #select_product', function () {
		var val = $(this).val();
		var productName = $('#select_product option:selected').text().trim();
		if (!val) {
			$('#licenser_page_title').val('');
			$('#licenser_menu_title').val('License');
			$('#licenser-sdk-uuid-badge').text('—');
			$('#licenser-sdk-uuid-copy').attr('data-licenser-copy', '');
		} else {
			$('#licenser_page_title').val(productName + ' License');
			$('#licenser_menu_title').val('License');
			$('#licenser-sdk-uuid-badge').text(val);
			$('#licenser-sdk-uuid-copy').attr('data-licenser-copy', val);
		}
		renderSdkCode();
	});

	$(document).on('change input', '#sdk-generator-form #licenser_menu_select, #licenser_parent_menu_slug, #licenser_inline_screen, #licenser_page_title, #licenser_menu_title, #licenser_multisite_mode, #inc-licensing, #inc-updater, #inc-insights', function () {
		updateSdkModeVisibility();
		renderSdkCode();
	});

	$(document).on('click', '.licenser-sdk-lang-pills [data-sdk-lang]', function () {
		var $btn = $(this);
		var lang = $btn.attr('data-sdk-lang') || 'php';
		$('#licenser-sdk-lang').val(lang);
		$('.licenser-sdk-lang-pills [data-sdk-lang]')
			.removeClass('is-active')
			.attr('aria-selected', 'false');
		$btn.addClass('is-active').attr('aria-selected', 'true');
		updateSdkModeVisibility();
		renderSdkCode();
	});

	$(document).on('keydown', '.licenser-sdk-lang-pills [data-sdk-lang]', function (e) {
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') {
			return;
		}
		var $tabs = $('.licenser-sdk-lang-pills [data-sdk-lang]');
		var idx = $tabs.index(this);
		if (idx < 0) {
			return;
		}
		e.preventDefault();
		var nextIdx = idx;
		if (e.key === 'ArrowRight') nextIdx = (idx + 1) % $tabs.length;
		else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + $tabs.length) % $tabs.length;
		else if (e.key === 'Home') nextIdx = 0;
		else if (e.key === 'End') nextIdx = $tabs.length - 1;
		$tabs.eq(nextIdx).trigger('focus').trigger('click');
	});

	$(document).on('submit', '#sdk-generator-form', function (e) {
		e.preventDefault();
		renderSdkCode();
	});

	if ($('#sdk-generator-form').length) {
		updateSdkModeVisibility();
		renderSdkCode();
	}

	// API Diagnostics Tester
	$(document).on('change', '#licenser-diag-action', function () {
		var action = $(this).val();
		var isWrite = action === 'activate' || action === 'deactivate';
		$('#licenser-diag-write-warn').prop('hidden', !isWrite);
		$('#licenser-diag-url-wrap').toggle(action !== 'product');
	});

	$(document).on('submit', '#licenser-diag-form', function (e) {
		e.preventDefault();
		var action = $('#licenser-diag-action').val() || 'check';
		var uuid = $('#licenser-diag-product').val() || '';
		var key = String($('#licenser-diag-key').val() || '').trim();
		var siteUrl = String($('#licenser-diag-url').val() || '').trim();
		var $btn = $(this).find('[type="submit"]');

		if (!uuid) {
			showToast(msg('select_product_error', 'Please select a product.'), 'error');
			return;
		}

		var endpoint =
			action === 'product'
				? cfg.public_api_base + '/products/' + encodeURIComponent(uuid)
				: cfg.public_api_base + '/license/' + encodeURIComponent(uuid) + '/' + encodeURIComponent(action);

		var payload = {
			license_key: key,
			url: siteUrl,
			version: '1.0.0',
			client: '2.0.1'
		};

		var startTime = performance.now();
		$btn.prop('disabled', true).addClass('is-loading');
		$('#licenser-diag-output').text(msg('running_request', 'Running request...'));

		fetch(endpoint, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json'
			},
			body: JSON.stringify(payload)
		})
			.then(function (response) {
				var status = response.status;
				var ok = response.ok;
				return response.text().then(function (rawText) {
					var elapsed = Math.round(performance.now() - startTime);
					var pretty = rawText;
					try {
						pretty = JSON.stringify(JSON.parse(rawText), null, 2);
					} catch (parseErr) {
						// Keep raw text if non-JSON.
					}

					var $statusBadge = $('#licenser-diag-status');
					$statusBadge
						.removeClass('licenser-badge--active licenser-badge--expired licenser-badge--inactive')
						.addClass(ok ? 'licenser-badge--active' : 'licenser-badge--expired')
						.text('HTTP ' + status);

					$('#licenser-diag-time').text(elapsed + ' ms');
					$('#licenser-diag-endpoint').text('POST ' + endpoint);
					$('#licenser-diag-output').text(pretty);
					$('#licenser-copy-diag-btn').attr('data-licenser-copy', pretty);
				});
			})
			.catch(function (err) {
				$('#licenser-diag-status')
					.removeClass('licenser-badge--active')
					.addClass('licenser-badge--expired')
					.text('Network Error');
				$('#licenser-diag-output').text(String(err));
			})
			.finally(function () {
				$btn.prop('disabled', false).removeClass('is-loading');
			});
	});
	// -------------------------------------------------------------------------
	// CSV Migration: local parsing, explicit mapping review and bounded imports.
	// -------------------------------------------------------------------------
	var $migration = $('[data-licenser-migration]');
	if ($migration.length) {
		var migration = JSON.parse($migration.attr('data-licenser-migration'));
		var ml = migration.labels;

		function normalizeImportHeader(value) {
			return String(value).trim().replace(/ /g, '_').toLowerCase().replace(/[^a-z0-9_\-]/g, '');
		}

		function parseImportCsv(text) {
			if (!text.trim() || text.indexOf('\0') !== -1 || new Blob([text]).size > 2 * 1024 * 1024) {
				throw new Error(ml.invalid_csv);
			}
			text = text.replace(/^\uFEFF/, '');
			var rows = [], row = [], cell = '', quoted = false, closed = false;
			for (var i = 0; i < text.length; i++) {
				var ch = text[i];
				if (quoted) {
					if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
					else if (ch === '"') { quoted = false; closed = true; }
					else { cell += ch; }
				} else if (ch === '"' && cell === '' && !closed) {
					quoted = true;
				} else if (ch === ',' || ch === '\r' || ch === '\n') {
					row.push(cell); cell = ''; closed = false;
					if (ch !== ',') {
						if (ch === '\r' && text[i + 1] === '\n') { i++; }
						if (row.length !== 1 || row[0] !== '') { rows.push(row); }
						row = [];
						if (rows.length > 1001) { throw new Error(ml.invalid_csv); }
					}
				} else {
					if (closed && !/\s/.test(ch)) { throw new Error(ml.bad_quotes); }
					if (!closed) { cell += ch; }
				}
			}
			if (quoted) { throw new Error(ml.bad_quotes); }
			if (cell !== '' || row.length || closed) { row.push(cell); rows.push(row); }
			if (!rows.length || rows.length > 1001) { throw new Error(ml.invalid_csv); }
			var headers = rows.shift();
			var normalized = headers.map(normalizeImportHeader);
			if (normalized.some(function (h) { return !h; }) || new Set(normalized).size !== headers.length) {
				throw new Error(ml.invalid_csv);
			}
			if (rows.some(function (r) { return r.length !== headers.length; })) { throw new Error(ml.bad_columns); }
			return { headers: headers, normalized: normalized, rows: rows };
		}

		function safeImportText(value) {
			var text = String(value == null ? '' : value);
			return /^\s*[=+@\-]/.test(text) ? "'" + text : text;
		}

		function refreshMigrationProducts(page) {
			$.ajax({ url: cfg.rest_url + 'products', data: { page: page, per_page: 100, status: 'all' }, beforeSend: function (xhr) { xhr.setRequestHeader('X-WP-Nonce', cfg.nonce); } }).done(function (products) {
				if (!Array.isArray(products)) { return; }
				$migration.find('[name="default_product_id"]').each(function () {
					var $select = $(this);
					products.forEach(function (product) {
						var $option = $select.find('option').filter(function () { return this.value === String(product.id); });
						if ($option.length) { $option.text(product.name); }
						else { $select.append($('<option></option>').val(product.id).text(product.name)); }
					});
				});
				if (products.length === 100) { refreshMigrationProducts(page + 1); }
			});
		}

		$migration.on('click', '[data-import-download]', function () {
			var entity = $(this).attr('data-import-download');
			var url = URL.createObjectURL(new Blob([migration.samples[entity]], { type: 'text/csv;charset=utf-8' }));
			var anchor = document.createElement('a');
			anchor.href = url;
			anchor.download = 'sample-' + entity + '.csv';
			document.body.appendChild(anchor);
			anchor.click();
			anchor.remove();
			window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
		});

		$migration.find('.licenser-import-form').each(function () {
			var $form = $(this), entity = $form.attr('data-entity');
			var $editor = $form.find('[name="csv"]'), $mapping = $form.find('.licenser-import-mapping');
			var $validation = $form.find('.licenser-import-validation');
			var parsed = null, previousHeaders = '', overrides = Object.create(null), timer, busy = false, fileToken = 0;
			var requiredField = entity === 'products' ? 'name' : (entity === 'packages' ? 'label' : 'license_key');

			function invalidateResults() { $form.find('.licenser-import-results').prop('hidden', true); }
			function validation(text) { $validation.text(text || '').prop('hidden', !text); }
			function columnMap() {
				var map = Object.create(null);
				$mapping.find('select').each(function () { map[$(this).attr('data-field')] = $(this).val(); });
				return map;
			}
			function updateButtons() {
				var map = columnMap();
				$form.find('[data-import-run]').prop('disabled', busy || !parsed || !parsed.rows.length || !map[requiredField]);
			}
			function sampleValue($select) {
				var index = parsed.headers.indexOf($select.val());
				var value = index >= 0 && parsed.rows.length ? parsed.rows[0][index] : '';
				$select.closest('tr').find('.licenser-import-sample-value').text(value ? safeImportText(value) : ml.empty);
			}
			function buildMapping(reset) {
				if (!parsed) { return; }
				if (reset) { overrides = Object.create(null); }
				var preset = $form.find('[name="preset"]').val();
				if (preset === 'auto') {
					preset = parsed.normalized.some(function (h) { return ['secret_key', 'user_email', 'quota', 'plan_id', 'is_cancelled'].indexOf(h) !== -1; }) ? 'freemius' : (parsed.normalized.indexOf('code') !== -1 || parsed.normalized.indexOf('expires_at') !== -1 ? 'appsero' : 'edd_sl');
				}
				var aliases = migration.aliases[entity][preset] || {};
				var $body = $mapping.find('tbody').empty();
				migration.fields[entity].forEach(function (field) {
					var candidates = [field].concat(aliases[field] || []), selected = '';
					candidates.some(function (candidate) {
						var index = parsed.normalized.indexOf(normalizeImportHeader(candidate));
						if (index < 0) {
							var fuzzy = normalizeImportHeader(candidate).replace(/[_\-]/g, '');
							index = parsed.normalized.findIndex(function (h) { return h.replace(/[_\-]/g, '') === fuzzy; });
						}
						if (index >= 0) { selected = parsed.headers[index]; return true; }
						return false;
					});
					if (Object.prototype.hasOwnProperty.call(overrides, field)) { selected = overrides[field]; }
					var $row = $('<tr></tr>'), $label = $('<td></td>').append($('<code></code>').text(field));
					if (field === requiredField) { $label.append(' ').append($('<span class="licenser-badge licenser-badge--warning"></span>').text(ml.required)); }
					var $select = $('<select></select>').attr({ 'data-field': field, 'aria-label': field });
					$select.append($('<option></option>').val('').text(ml.ignore));
					parsed.headers.forEach(function (header) { $select.append($('<option></option>').val(header).text(header)); });
					$select.val(selected);
					$row.append($label).append($('<td class="licenser-field"></td>').append($select)).append($('<td class="licenser-import-sample-value"></td>'));
					$body.append($row); sampleValue($select);
				});
				$mapping.prop('hidden', false); updateButtons();
			}
			function parseEditor(reset) {
				validation(''); parsed = null;
				try {
					if (!$editor.val().trim()) { $mapping.prop('hidden', true); updateButtons(); return; }
					parsed = parseImportCsv($editor.val());
					var headerKey = JSON.stringify(parsed.headers);
					buildMapping(reset || headerKey !== previousHeaders);
					previousHeaders = headerKey;
				} catch (err) {
					$mapping.prop('hidden', true); validation(err.message); updateButtons();
				}
			}
			$form.on('submit', function (e) { e.preventDefault(); });
			$editor.on('input', function () {
				fileToken++; invalidateResults(); parsed = null; updateButtons();
				window.clearTimeout(timer); timer = window.setTimeout(function () { parseEditor(false); }, 150);
			});
			$form.on('change', '[name="preset"]', function () { invalidateResults(); parseEditor(true); });
			$form.on('change', '[name="default_product_id"], [name="duplicate_mode"]', invalidateResults);
			$mapping.on('change', 'select', function () {
				overrides[$(this).attr('data-field')] = $(this).val(); sampleValue($(this)); invalidateResults(); updateButtons();
			});
			$form.on('click', '[data-import-load]', function () {
				fileToken++; $editor.val(migration.samples[entity]);
				$form.find('input[type="file"]').val('');
				invalidateResults(); parseEditor(true); $editor.trigger('focus');
			});
			$form.on('change', 'input[type="file"]', function () {
				var file = this.files && this.files[0];
				if (!file) { return; }
				var uploadToken = ++fileToken;
				window.clearTimeout(timer); invalidateResults(); validation('');
				$editor.val(''); parsed = null; $mapping.prop('hidden', true); updateButtons();
				if (file.size > 2 * 1024 * 1024) { validation(ml.invalid_csv); this.value = ''; return; }
				var reader = new FileReader();
				reader.onload = function () {
					if (uploadToken !== fileToken) { return; }
					try {
						var decoded = new TextDecoder('utf-8', { fatal: true }).decode(reader.result);
						$editor.val(decoded); parseEditor(true);
					} catch (err) { validation(ml.utf8); }
				};
				reader.onerror = function () { validation(ml.invalid_csv); };
				reader.readAsArrayBuffer(file);
			});
			function renderReport(report) {
				if (entity === 'products' && !report.dry_run && (report.created || report.updated)) { refreshMigrationProducts(1); }
				var $results = $form.find('.licenser-import-results').prop('hidden', false);
				var $summary = $results.find('.licenser-import-summary').empty();
				$summary.append($('<strong></strong>').text(report.dry_run ? ml.dry_run : ml.imported));
				var $counts = $('<div class="licenser-import-counts"></div>');
				['total_rows', 'created', 'updated', 'skipped', 'errors'].forEach(function (key) {
					var count = key === 'errors' ? (report.errors || []).length : report[key];
					$counts.append($('<span></span>').append($('<b></b>').text(count || 0)).append(' ' + (key === 'total_rows' ? ml.rows : ml[key])));
				});
				$summary.append($counts);
				var $preview = $results.find('.licenser-import-preview tbody').empty();
				(report.preview || []).forEach(function (item) {
					var $row = $('<tr></tr>'), $info = $('<td></td>');
					$info.append($('<strong class="licenser-import-identifier"></strong>').text(safeImportText(item.identifier)));
					$info.append($('<span class="licenser-import-row-summary"></span>').text(safeImportText(typeof item.summary === 'object' ? JSON.stringify(item.summary) : item.summary)));
					if (item.details) {
						$info.append($('<details></details>').append($('<summary></summary>').text(ml.details)).append($('<pre></pre>').text(JSON.stringify(item.details, null, 2))));
					}
					var operation = item.operation;
					var $badge = $('<span class="licenser-badge"></span>').addClass(operation === 'skipped' ? 'licenser-badge--inactive' : 'licenser-badge--active').text(ml[operation] || operation);
					$preview.append($row.append($('<td></td>').text(item.row)).append($('<td></td>').append($badge)).append($info));
				});
				if (!(report.preview || []).length) { $preview.append($('<tr></tr>').append($('<td colspan="3" class="licenser-empty-state--inline"></td>').text(ml.no_preview))); }
				var $errors = $results.find('.licenser-import-errors tbody').empty();
				(report.errors || []).forEach(function (item) { $errors.append($('<tr></tr>').append($('<td></td>').text(item.row)).append($('<td></td>').text(safeImportText(item.message)))); });
				if (!(report.errors || []).length) { $errors.append($('<tr></tr>').append($('<td colspan="2" class="licenser-empty-state--inline"></td>').text(ml.no_errors))); }
				$results[0].scrollIntoView({ behavior: 'smooth', block: 'start' });
			}
			function runImport(dryRun) {
				if (busy) { return; }
				parseEditor(false);
				var map = columnMap();
				if (!parsed || !parsed.rows.length || !map[requiredField]) { validation(ml.required_map); return; }
				var payload = { entity: entity, csv: $editor.val(), preset: $form.find('[name="preset"]').val(), column_map: map, default_product_id: Number($form.find('[name="default_product_id"]').val() || 0), duplicate_mode: $form.find('[name="duplicate_mode"]').val(), dry_run: dryRun };
				busy = true; invalidateResults(); $form.attr('aria-busy', 'true').find(':input').prop('disabled', true);
				$.ajax({ url: cfg.rest_url + 'import', type: 'POST', contentType: 'application/json', data: JSON.stringify(payload), beforeSend: function (xhr) { xhr.setRequestHeader('X-WP-Nonce', cfg.nonce); } })
					.done(renderReport)
					.fail(function (xhr) { validation(extractErrorMessage(xhr)); })
					.always(function () { busy = false; $form.attr('aria-busy', 'false').find(':input').prop('disabled', false); updateButtons(); });
			}
			$form.on('click', '[data-import-run]', function () {
				if ($(this).attr('data-import-run') === 'preview') { runImport(true); return; }
				window.LicenserUI.confirm({ title: ml.run_title, message: ml.run_body, confirmLabel: ml.run_button, cancelLabel: ml.cancel, confirmVariant: 'primary', onConfirm: function () { runImport(false); } });
			});
			updateButtons();
		});
	}

});
