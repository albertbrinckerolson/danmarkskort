<?php
/**
 * Danmarkskort v2 — Podio → public JSON for the map.
 *
 * SOURCE OF TRUTH: wordpress/danmarkskort-snippet.php in the danmarkskort repo.
 * Install/update: Code Snippets → (Add New | edit "Danmarkskort v2") → paste everything
 * BELOW the "<?php" line → "Run snippet everywhere" → Save Changes and Activate.
 * Runs alongside the old "Export Podio CSV" snippet and never touches the old CSV.
 *
 * Provides
 *  - WP-admin page "Kortdata (Podio)" (under the Danmarkskort menu, else under Tools):
 *    credentials, Podio field overview, "Refresh now", last-run log.
 *  - Public endpoint: GET /wp-json/danmarkskort/v1/events (only whitelisted public fields).
 *  - WP-cron refresh every 15 minutes (can be switched off on the admin page).
 *
 * No secrets live in this file — credentials are entered on the admin page (wp_options).
 * Requires PHP 7.4+.
 */

if (!defined('ABSPATH')) {
    return;
}

if (!defined('DK_MAP_SETTINGS_OPTION')) define('DK_MAP_SETTINGS_OPTION', 'dk_map_settings');
if (!defined('DK_MAP_DATA_OPTION')) define('DK_MAP_DATA_OPTION', 'dk_map_events');
if (!defined('DK_MAP_LOG_OPTION')) define('DK_MAP_LOG_OPTION', 'dk_map_last_run');
if (!defined('DK_MAP_CRON_HOOK')) define('DK_MAP_CRON_HOOK', 'dk_map_refresh_event');
if (!defined('DK_MAP_MAX_APPS')) define('DK_MAP_MAX_APPS', 3);

// ---------------------------------------------------------------------------
// 1. Field whitelist: JSON key => Podio field labels / external_ids to try (first non-empty wins).
//    Matching ignores case, accents and punctuation ("Organisation/Arrangør" == "organisationarrangor").
//    Anything NOT listed here is never exported — that is how phone numbers and e-mails stay private.
//    Use "Show Podio fields" on the admin page when hooking up a new app.
// ---------------------------------------------------------------------------
function dk_map_field_map() {
    return array(
        'title'            => array('Festens overskrift', 'Udstillingens overskrift'),
        'organisation'     => array('Organisation/Arrangør', 'Navn på bibliotek'),
        'party_type'       => array('Festens Karrakter', 'Festens karakter'),
        'kort_beskrivelse' => array('Kort beskrivelse af arrangementet', 'Kort beskrivelse'),
        'lang_beskrivelse' => array('Lang beskrivelse af arrangementet', 'Lang beskrivelse'),
        'location'         => array('Festens Adresse', 'Udstillingens Adresse'), // location field → adresse, lat, lng
        'lat'              => array('Festens adresse latitude', 'Udstillingens Adresse latitude'), // only if no location field
        'lng'              => array('Festens adresse longitude', 'Udstillingens Adresse longitude'),
        'dato'             => array('Dato', 'Udstilling starter', 'Startdato'),
        'festdag'          => array('Festdag (uge 23)', 'Festdag'),
        'start_tid'        => array('Starttidspunkt', 'Udstilling starter'),
        'sluttid'          => array('Sluttidspunkt', 'Udstilling slutter'),
        'hjemmeside'       => array('Link til hjemmeside', 'Link', 'Hjemmeside'),
        'engagement'       => array('Engagement'),
    );
}

/** Podio field types that are never exported, even if someone maps them by mistake. */
function dk_map_forbidden_types() {
    return array('contact', 'email', 'phone', 'app', 'image', 'tel');
}

// ---------------------------------------------------------------------------
// 2. Settings
// ---------------------------------------------------------------------------
function dk_map_settings() {
    $defaults = array(
        'client_id'     => '',
        'client_secret' => '',
        'status_filter' => 'fest planlagt',
        'auto_refresh'  => 1,
        'apps'          => array(),
    );
    $saved = get_option(DK_MAP_SETTINGS_OPTION, array());
    return array_merge($defaults, is_array($saved) ? $saved : array());
}

function dk_map_configured_apps($settings) {
    return array_values(array_filter($settings['apps'], function ($app) {
        return !empty($app['app_id']) && !empty($app['app_token']);
    }));
}

function dk_map_norm($text) {
    $text = remove_accents(mb_strtolower((string) $text, 'UTF-8'));
    return trim(preg_replace('/[^a-z0-9]+/', ' ', $text));
}

// ---------------------------------------------------------------------------
// 3. Podio API
// ---------------------------------------------------------------------------
function dk_map_podio_token($settings, $app) {
    $response = wp_remote_post('https://podio.com/oauth/token', array(
        'timeout' => 20,
        'body'    => array(
            'grant_type'    => 'app',
            'client_id'     => $settings['client_id'],
            'client_secret' => $settings['client_secret'],
            'app_id'        => $app['app_id'],
            'app_token'     => $app['app_token'],
        ),
    ));
    if (is_wp_error($response)) {
        return $response;
    }
    $data = json_decode(wp_remote_retrieve_body($response), true);
    if (empty($data['access_token'])) {
        $msg = isset($data['error_description']) ? $data['error_description'] : 'HTTP ' . wp_remote_retrieve_response_code($response);
        return new WP_Error('dk_map_token', 'Podio token failed for app ' . $app['app_id'] . ': ' . $msg);
    }
    return $data['access_token'];
}

function dk_map_podio_get($url, $token) {
    $response = wp_remote_get($url, array(
        'timeout' => 30,
        'headers' => array('Authorization' => 'OAuth2 ' . $token),
    ));
    if (is_wp_error($response)) {
        return $response;
    }
    $code = wp_remote_retrieve_response_code($response);
    if ($code !== 200) {
        return new WP_Error('dk_map_http', "Podio returned HTTP $code for $url");
    }
    return json_decode(wp_remote_retrieve_body($response), true);
}

function dk_map_podio_items($app_id, $token) {
    $all    = array();
    $limit  = 500;
    for ($offset = 0, $page = 0; $page < 40; $offset += $limit, $page++) {
        $data = dk_map_podio_get("https://api.podio.com/item/app/{$app_id}/?limit={$limit}&offset={$offset}", $token);
        if (is_wp_error($data)) {
            return $data;
        }
        $items = isset($data['items']) ? $data['items'] : array();
        $all   = array_merge($all, $items);
        if (count($items) < $limit) {
            break;
        }
    }
    return $all;
}

// ---------------------------------------------------------------------------
// 4. Value extraction
// ---------------------------------------------------------------------------
function dk_map_clean_text($value) {
    $text = (string) $value;
    $text = preg_replace('~</p>\s*<p[^>]*>~i', "\n", $text);
    $text = preg_replace('~<br\s*/?>~i', "\n", $text);
    $text = wp_strip_all_tags($text, false);
    $text = html_entity_decode($text, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    $text = preg_replace("/[ \t]+/", ' ', $text);
    $text = preg_replace("/\n{3,}/", "\n\n", $text);
    return trim($text);
}

/** Podio date value → "YYYY-MM-DD" or "YYYY-MM-DD HH:MM" (local time as entered in Podio). */
function dk_map_format_date($v, $which) {
    $date = isset($v["{$which}_date"]) ? $v["{$which}_date"] : '';
    $time = isset($v["{$which}_time"]) ? $v["{$which}_time"] : '';
    if ($date === '' && !empty($v[$which]) && is_string($v[$which])) {
        $parts = preg_split('/[ T]/', trim($v[$which], " Z"));
        $date  = $parts[0];
        $time  = isset($parts[1]) ? $parts[1] : '';
    }
    if ($date === '') {
        return '';
    }
    $time = substr((string) $time, 0, 5);
    return ($time === '' || $time === '00:00') ? $date : "$date $time";
}

/**
 * Returns the field's value as text (or, for location fields, an array with formatted/lat/lng).
 * $key is the JSON key being filled — used to pick the end of a date range for "sluttid".
 */
function dk_map_field_value($field, $key) {
    $type   = isset($field['type']) ? $field['type'] : '';
    $values = isset($field['values']) ? $field['values'] : array();
    if (in_array($type, dk_map_forbidden_types(), true) || empty($values)) {
        return '';
    }
    if ($type === 'location') {
        $v = $values[0];
        return array(
            'formatted' => isset($v['formatted']) ? $v['formatted'] : (isset($v['value']) ? $v['value'] : ''),
            'lat'       => isset($v['lat']) ? $v['lat'] : '',
            'lng'       => isset($v['lng']) ? $v['lng'] : '',
        );
    }
    $out = array();
    foreach ($values as $v) {
        switch ($type) {
            case 'category':
                $out[] = isset($v['value']['text']) ? $v['value']['text'] : '';
                break;
            case 'date':
                $end   = dk_map_format_date($v, 'end');
                $out[] = ($key === 'sluttid' && $end !== '') ? $end : dk_map_format_date($v, 'start');
                break;
            case 'link':
            case 'embed':
                if (isset($v['embed']['original_url'])) $out[] = $v['embed']['original_url'];
                elseif (isset($v['embed']['url'])) $out[] = $v['embed']['url'];
                elseif (isset($v['original_url'])) $out[] = $v['original_url'];
                elseif (isset($v['url'])) $out[] = $v['url'];
                elseif (isset($v['value']) && is_string($v['value'])) $out[] = $v['value'];
                break;
            default: // text, number, calculation, money, duration, progress, ...
                $val = isset($v['value']) ? $v['value'] : '';
                $out[] = is_scalar($val) ? dk_map_clean_text($val) : '';
        }
    }
    return implode(', ', array_filter(array_map('trim', $out), 'strlen'));
}

/** Builds one public event from a Podio item. Also records which JSON keys matched a field. */
function dk_map_build_event($item, $app, &$matched) {
    $fields = array();
    foreach ((isset($item['fields']) ? $item['fields'] : array()) as $field) {
        foreach (array('external_id', 'label') as $name) {
            if (!empty($field[$name])) {
                $fields[dk_map_norm($field[$name])] = $field;
            }
        }
    }

    $event = array('id' => (string) $item['item_id']);
    foreach (dk_map_field_map() as $key => $candidates) {
        $value = '';
        foreach ($candidates as $candidate) {
            $norm = dk_map_norm($candidate);
            if (!isset($fields[$norm])) continue;
            $value = dk_map_field_value($fields[$norm], $key);
            if ($value !== '' && $value !== array()) {
                $matched[$key] = true;
                break;
            }
        }
        if ($key === 'location') {
            if (is_array($value)) {
                $event['adresse'] = dk_map_clean_text($value['formatted']);
                $event['lat']     = $value['lat'];
                $event['lng']     = $value['lng'];
            }
            continue;
        }
        if (($key === 'lat' || $key === 'lng') && isset($event[$key]) && $event[$key] !== '') {
            continue; // already set by the location field
        }
        $event[$key] = is_array($value) ? '' : $value;
    }

    $event['party_type'] = mb_strtolower(isset($event['party_type']) ? $event['party_type'] : '', 'UTF-8');
    if ($event['party_type'] === '' && !empty($app['default_type'])) {
        $event['party_type'] = $app['default_type'];
    }
    $event['lat'] = is_numeric(isset($event['lat']) ? $event['lat'] : null) ? (float) $event['lat'] : null;
    $event['lng'] = is_numeric(isset($event['lng']) ? $event['lng'] : null) ? (float) $event['lng'] : null;
    return $event;
}

// ---------------------------------------------------------------------------
// 5. Refresh (cron + button)
// ---------------------------------------------------------------------------
function dk_map_refresh() {
    $settings = dk_map_settings();
    $apps     = dk_map_configured_apps($settings);
    $log      = array('time' => current_time('mysql'), 'apps' => array(), 'errors' => array(), 'warnings' => array());
    $events   = array();
    $matched  = array();
    $filter   = dk_map_norm($settings['status_filter']);

    if (empty($settings['client_id']) || empty($settings['client_secret']) || empty($apps)) {
        $log['errors'][] = 'Missing client id/secret or app credentials.';
    }

    foreach ($apps as $app) {
        $token = dk_map_podio_token($settings, $app);
        $items = is_wp_error($token) ? $token : dk_map_podio_items($app['app_id'], $token);
        if (is_wp_error($items)) {
            $log['errors'][] = $items->get_error_message();
            continue;
        }
        $stats = array('app_id' => $app['app_id'], 'items' => count($items), 'exported' => 0, 'not_planned' => 0, 'no_coordinates' => 0);
        foreach ($items as $item) {
            $event = dk_map_build_event($item, $app, $matched);
            if ($filter !== '' && strpos(dk_map_norm($event['engagement']), $filter) === false) {
                $stats['not_planned']++;
                continue;
            }
            if ($event['lat'] === null || $event['lng'] === null) {
                $stats['no_coordinates']++;
                continue;
            }
            $events[] = $event;
            $stats['exported']++;
        }
        $log['apps'][] = $stats;
    }

    foreach (array_keys(dk_map_field_map()) as $key) {
        if (empty($matched[$key]) && !in_array($key, array('lat', 'lng', 'location'), true)) {
            $log['warnings'][] = "No Podio field matched '$key' (check the field map).";
        }
    }
    if (empty($matched['location']) && empty($matched['lat'])) {
        $log['warnings'][] = 'No address/coordinate field matched — no events can be placed on the map.';
    }

    // Keep the last good data if anything failed: stale beats empty.
    if (empty($log['errors'])) {
        update_option(DK_MAP_DATA_OPTION, array(
            'generated_at' => gmdate('c'),
            'count'        => count($events),
            'events'       => $events,
        ), false);
        $log['exported'] = count($events);
    } else {
        $log['warnings'][] = 'Data NOT updated because of errors — the map keeps showing the previous data.';
    }
    update_option(DK_MAP_LOG_OPTION, $log, false);
    return $log;
}
add_action(DK_MAP_CRON_HOOK, 'dk_map_refresh');

add_filter('cron_schedules', function ($schedules) {
    $schedules['dk_map_15min'] = array('interval' => 15 * MINUTE_IN_SECONDS, 'display' => 'Every 15 minutes (Danmarkskort)');
    return $schedules;
});

add_action('init', function () {
    $settings = dk_map_settings();
    $next     = wp_next_scheduled(DK_MAP_CRON_HOOK);
    if (!empty($settings['auto_refresh']) && !$next) {
        wp_schedule_event(time() + 60, 'dk_map_15min', DK_MAP_CRON_HOOK);
    } elseif (empty($settings['auto_refresh']) && $next) {
        wp_clear_scheduled_hook(DK_MAP_CRON_HOOK);
    }
});

// ---------------------------------------------------------------------------
// 6. Public REST endpoint (WordPress adds CORS headers for REST requests by default)
// ---------------------------------------------------------------------------
add_action('rest_api_init', function () {
    register_rest_route('danmarkskort/v1', '/events', array(
        'methods'             => 'GET',
        'permission_callback' => '__return_true',
        'callback'            => function () {
            $data = get_option(DK_MAP_DATA_OPTION);
            if (!is_array($data)) {
                return new WP_Error('dk_map_no_data', 'No map data yet — run "Refresh now" on the admin page.', array('status' => 503));
            }
            $response = new WP_REST_Response($data, 200);
            $response->header('Cache-Control', 'public, max-age=300');
            return $response;
        },
    ));
});

// ---------------------------------------------------------------------------
// 7. Admin page
// ---------------------------------------------------------------------------
add_action('admin_menu', function () {
    $parent = post_type_exists('danmarkskort') ? 'edit.php?post_type=danmarkskort' : 'tools.php';
    add_submenu_page($parent, 'Kortdata (Podio)', 'Kortdata (Podio)', 'manage_options', 'dk-map-data', 'dk_map_render_admin');
});

function dk_map_handle_post() {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST' || empty($_POST['dk_map_action'])) {
        return array();
    }
    check_admin_referer('dk_map_admin');
    $action = sanitize_key($_POST['dk_map_action']);

    if ($action === 'save') {
        $old  = dk_map_settings();
        $apps = array();
        for ($i = 0; $i < DK_MAP_MAX_APPS; $i++) {
            $app_id = isset($_POST['app_id'][$i]) ? preg_replace('/\D/', '', wp_unslash($_POST['app_id'][$i])) : '';
            $token  = isset($_POST['app_token'][$i]) ? sanitize_text_field(wp_unslash($_POST['app_token'][$i])) : '';
            if ($token === '' && isset($old['apps'][$i]['app_token']) && $old['apps'][$i]['app_id'] === $app_id) {
                $token = $old['apps'][$i]['app_token']; // empty = keep saved token
            }
            $apps[] = array(
                'app_id'       => $app_id,
                'app_token'    => $app_id === '' ? '' : $token,
                'default_type' => isset($_POST['default_type'][$i]) ? mb_strtolower(sanitize_text_field(wp_unslash($_POST['default_type'][$i])), 'UTF-8') : '',
            );
        }
        $secret = isset($_POST['client_secret']) ? sanitize_text_field(wp_unslash($_POST['client_secret'])) : '';
        update_option(DK_MAP_SETTINGS_OPTION, array(
            'client_id'     => sanitize_text_field(wp_unslash(isset($_POST['client_id']) ? $_POST['client_id'] : '')),
            'client_secret' => $secret !== '' ? $secret : $old['client_secret'],
            'status_filter' => sanitize_text_field(wp_unslash(isset($_POST['status_filter']) ? $_POST['status_filter'] : '')),
            'auto_refresh'  => empty($_POST['auto_refresh']) ? 0 : 1,
            'apps'          => $apps,
        ), false);
        return array('notice' => 'Settings saved.');
    }
    if ($action === 'refresh') {
        $log = dk_map_refresh();
        return array('notice' => empty($log['errors']) ? 'Refreshed: ' . $log['exported'] . ' events exported.' : 'Refresh failed — see log below.');
    }
    if ($action === 'fields') {
        return array('show_fields' => true);
    }
    return array();
}

function dk_map_render_fields_table($settings) {
    $map_by_norm = array();
    foreach (dk_map_field_map() as $key => $candidates) {
        foreach ($candidates as $c) {
            $map_by_norm[dk_map_norm($c)] = $key;
        }
    }
    foreach (dk_map_configured_apps($settings) as $app) {
        echo '<h3>App ' . esc_html($app['app_id']) . '</h3>';
        $token = dk_map_podio_token($settings, $app);
        $def   = is_wp_error($token) ? $token : dk_map_podio_get('https://api.podio.com/app/' . rawurlencode($app['app_id']), $token);
        if (is_wp_error($def)) {
            echo '<p style="color:#b32d2e">' . esc_html($def->get_error_message()) . '</p>';
            continue;
        }
        echo '<table class="widefat striped"><thead><tr><th>Label</th><th>external_id</th><th>Type</th><th>Exported as</th></tr></thead><tbody>';
        foreach ((isset($def['fields']) ? $def['fields'] : array()) as $f) {
            if (isset($f['status']) && $f['status'] !== 'active') continue;
            $label = isset($f['label']) ? $f['label'] : (isset($f['config']['label']) ? $f['config']['label'] : '');
            $ext   = isset($f['external_id']) ? $f['external_id'] : '';
            $key   = isset($map_by_norm[dk_map_norm($label)]) ? $map_by_norm[dk_map_norm($label)] : (isset($map_by_norm[dk_map_norm($ext)]) ? $map_by_norm[dk_map_norm($ext)] : '');
            $blocked = in_array($f['type'], dk_map_forbidden_types(), true);
            echo '<tr><td>' . esc_html($label) . '</td><td><code>' . esc_html($ext) . '</code></td><td>' . esc_html($f['type']) . '</td><td>'
                . ($blocked ? '<em>never (private type)</em>' : ($key ? '<strong>' . esc_html($key) . '</strong>' : '—'))
                . '</td></tr>';
        }
        echo '</tbody></table>';
    }
}

function dk_map_render_admin() {
    if (!current_user_can('manage_options')) {
        return;
    }
    $result   = dk_map_handle_post();
    $settings = dk_map_settings();
    $log      = get_option(DK_MAP_LOG_OPTION);
    $data     = get_option(DK_MAP_DATA_OPTION);
    $endpoint = rest_url('danmarkskort/v1/events');
    $next     = wp_next_scheduled(DK_MAP_CRON_HOOK);
    ?>
    <div class="wrap">
        <h1>Kortdata (Podio → Danmarkskort)</h1>
        <?php if (!empty($result['notice'])) : ?>
            <div class="notice notice-info"><p><?php echo esc_html($result['notice']); ?></p></div>
        <?php endif; ?>

        <h2>Status</h2>
        <p>
            Public endpoint: <a href="<?php echo esc_url($endpoint); ?>" target="_blank"><code><?php echo esc_html($endpoint); ?></code></a><br>
            Events published: <strong><?php echo is_array($data) ? (int) $data['count'] : 0; ?></strong>
            <?php if (is_array($data)) echo '(generated ' . esc_html($data['generated_at']) . ' UTC)'; ?><br>
            Automatic refresh: <?php echo $next ? 'next run ' . esc_html(get_date_from_gmt(gmdate('Y-m-d H:i:s', $next))) : '<strong>off</strong>'; ?>
        </p>
        <?php if (is_array($log)) : ?>
            <h3>Last run (<?php echo esc_html($log['time']); ?>)</h3>
            <ul>
                <?php foreach ($log['apps'] as $a) : ?>
                    <li>App <?php echo esc_html($a['app_id']); ?>: <?php echo (int) $a['items']; ?> items → <?php echo (int) $a['exported']; ?> exported,
                        <?php echo (int) $a['not_planned']; ?> skipped by status filter, <?php echo (int) $a['no_coordinates']; ?> without coordinates</li>
                <?php endforeach; ?>
                <?php foreach ($log['errors'] as $e) : ?><li style="color:#b32d2e">Error: <?php echo esc_html($e); ?></li><?php endforeach; ?>
                <?php foreach ($log['warnings'] as $w) : ?><li style="color:#996800">Warning: <?php echo esc_html($w); ?></li><?php endforeach; ?>
            </ul>
        <?php endif; ?>

        <form method="post" style="display:inline-block;margin-right:8px">
            <?php wp_nonce_field('dk_map_admin'); ?>
            <input type="hidden" name="dk_map_action" value="refresh">
            <?php submit_button('Refresh now', 'primary', 'submit', false); ?>
        </form>
        <form method="post" style="display:inline-block">
            <?php wp_nonce_field('dk_map_admin'); ?>
            <input type="hidden" name="dk_map_action" value="fields">
            <?php submit_button('Show Podio fields', 'secondary', 'submit', false); ?>
        </form>

        <?php if (!empty($result['show_fields'])) : ?>
            <h2>Podio fields</h2>
            <p>Only fields with a value in “Exported as” are published. Edit <code>dk_map_field_map()</code> in the snippet (via the repo) to change this.</p>
            <?php dk_map_render_fields_table($settings); ?>
        <?php endif; ?>

        <h2>Settings</h2>
        <form method="post">
            <?php wp_nonce_field('dk_map_admin'); ?>
            <input type="hidden" name="dk_map_action" value="save">
            <table class="form-table" role="presentation">
                <tr><th scope="row"><label for="dk_client_id">Podio client id</label></th>
                    <td><input id="dk_client_id" name="client_id" class="regular-text" value="<?php echo esc_attr($settings['client_id']); ?>"></td></tr>
                <tr><th scope="row"><label for="dk_client_secret">Podio client secret</label></th>
                    <td><input id="dk_client_secret" name="client_secret" type="password" class="regular-text" autocomplete="new-password"
                               placeholder="<?php echo $settings['client_secret'] ? esc_attr('saved — leave empty to keep') : ''; ?>"></td></tr>
                <tr><th scope="row"><label for="dk_status_filter">Only publish when “Engagement” contains</label></th>
                    <td><input id="dk_status_filter" name="status_filter" class="regular-text" value="<?php echo esc_attr($settings['status_filter']); ?>">
                        <p class="description">Empty = publish all items with coordinates.</p></td></tr>
                <tr><th scope="row">Automatic refresh</th>
                    <td><label><input type="checkbox" name="auto_refresh" value="1" <?php checked(!empty($settings['auto_refresh'])); ?>> Every 15 minutes (WP-cron)</label></td></tr>
                <?php for ($i = 0; $i < DK_MAP_MAX_APPS; $i++) :
                    $app = isset($settings['apps'][$i]) ? $settings['apps'][$i] : array('app_id' => '', 'app_token' => '', 'default_type' => ''); ?>
                    <tr><th scope="row">Podio app <?php echo $i + 1; ?></th>
                        <td>
                            <input name="app_id[<?php echo $i; ?>]" placeholder="app id" value="<?php echo esc_attr($app['app_id']); ?>" style="width:9em">
                            <input name="app_token[<?php echo $i; ?>]" type="password" autocomplete="new-password" placeholder="<?php echo $app['app_token'] ? esc_attr('token saved — leave empty to keep') : 'app token'; ?>" style="width:18em">
                            <input name="default_type[<?php echo $i; ?>]" placeholder="default type, e.g. bibliotek" value="<?php echo esc_attr($app['default_type']); ?>" style="width:14em">
                        </td></tr>
                <?php endfor; ?>
            </table>
            <?php submit_button('Save settings'); ?>
        </form>
    </div>
    <?php
}
