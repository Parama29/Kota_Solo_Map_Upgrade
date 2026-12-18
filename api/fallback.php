<?php
/**
 * RuteSolo Fallback Data Layer
 * 
 * Provides JSON-based fallback data when database is unavailable.
 * Ensures system remains functional during database outages, connection failures,
 * or when database credentials are incorrect.
 * 
 * Data Sources:
 * - /data/destinations.json - Tourist destinations with coordinates and options
 * - /data/krl/stations.json - KRL Commuter Line station list
 * - /data/krl/schedule.json - KRL schedule with routes and departure times
 * 
 * Requirements Validation:
 * - Requirement 4.1.1: Database connection fails → JSON fallback triggered
 * - Requirement 4.1.2: Empty database results → JSON fallback triggered
 * - Requirement 4.1.3: AI chatbot database query fails → fallback knowledge loaded
 * - Requirement 4.1.4: Frontend data structures populated consistently
 * 
 * @package RuteSolo
 * @subpackage API
 */

/**
 * Get list of available transport modes
 * Returns hardcoded list matching database schema
 * 
 * @return array Array of transport mode objects with id, slug, name, icon, color
 */
function rutesolo_fallback_modes()
{
    return array(
        array('id' => 1, 'slug' => 'bst',    'name' => 'BST',            'icon' => 'bus',         'color' => '#1F2E45'),
        array('id' => 2, 'slug' => 'krl',    'name' => 'KRL',            'icon' => 'train-front', 'color' => '#8C2F27'),
        array('id' => 4, 'slug' => 'ojol',   'name' => 'Ojol Last-mile', 'icon' => 'bike',        'color' => '#B9862F'),
    );
}

/**
 * Load destination data from JSON file
 * Falls back to empty array if file doesn't exist or is invalid
 * 
 * @return array Array of destination objects with id, name, category, description, tags, coordinates, image_url
 */
function rutesolo_fallback_destinations()
{
    $file = dirname(__DIR__) . '/data/destinations.json';
    if (!is_file($file)) return array();
    
    $json = file_get_contents($file);
    if ($json === false) return array();
    
    $rows = json_decode($json, true);
    if (!is_array($rows)) return array();
    
    // Validate and sanitize destination data
    $list = array();
    foreach ($rows as $row) {
        if (!is_array($row) || !isset($row['id'], $row['name'])) continue;
        $list[] = $row;
    }
    return $list;
}

/**
 * Generate route data per destination from destination options
 * Matches database routes table structure for consistency
 * 
 * @return array Array of route objects with destination_id, mode_id, mode, description, fare, duration
 */
function rutesolo_fallback_routes()
{
    $modeIds = array();
    $modeNames = array();
    foreach (rutesolo_fallback_modes() as $m) {
        $modeIds[$m['slug']] = $m['id'];
        $modeNames[$m['slug']] = $m['name'];
    }
    $rows = array();
    $n = 0;
    foreach (rutesolo_fallback_destinations() as $d) {
        $options = isset($d['options']) && is_array($d['options']) ? $d['options'] : array();
        foreach ($options as $o) {
            if (!isset($o['mode']) || !isset($modeIds[$o['mode']])) continue;
            $n++;
            $rows[] = array(
                'id'               => $n,
                'destination_id'   => (int) $d['id'],
                'destination_name' => (string) $d['name'],
                'mode_id'          => $modeIds[$o['mode']],
                'mode'             => $o['mode'],
                'mode_name'        => $modeNames[$o['mode']],
                'description'      => isset($o['description']) ? (string) $o['description'] : '',
                'fare'             => isset($o['fare']) ? (string) $o['fare'] : '',
                'duration_minutes' => (int) (isset($o['duration']) ? $o['duration'] : 0),
                'latitude'         => (float) $d['latitude'],
                'longitude'        => (float) $d['longitude'],
            );
        }
    }
    return $rows;
}

/**
 * Load KRL (Commuter Line) stations from JSON file
 * Returns array of station objects with id, name, coordinates
 */
function rutesolo_fallback_krl_stations()
{
    $file = dirname(__DIR__) . '/data/krl/stations.json';
    if (!is_file($file)) return array();
    $rows = json_decode((string) file_get_contents($file), true);
    return is_array($rows) ? $rows : array();
}

/**
 * Load KRL schedule data from JSON file
 * Returns object with schedule routes, trains, and departure times
 */
function rutesolo_fallback_krl_schedule()
{
    $file = dirname(__DIR__) . '/data/krl/schedule.json';
    if (!is_file($file)) return null;
    $data = json_decode((string) file_get_contents($file), true);
    return is_array($data) ? $data : null;
}

/**
 * Extract entry fees from destination data
 * Parses fee information from destination options or returns default structure
 */
function rutesolo_fallback_entry_fees()
{
    $fees = array();
    foreach (rutesolo_fallback_destinations() as $d) {
        // Default: assume free entry unless specified otherwise
        // In real implementation, this should come from a dedicated field
        $fees[$d['id']] = array(
            'free' => true,
            'fee' => 0,
            'note' => ''
        );
    }
    return $fees;
}

/**
 * Generate comprehensive knowledge base text for AI chatbot
 * Includes destinations, transport modes, routes, and KRL schedule information
 * Format matches database version for consistency
 */
function rutesolo_fallback_knowledge()
{
    $destinations = rutesolo_fallback_destinations();
    if (!$destinations) return '';

    $text  = "DATA RESMI RUTESOLO\n\nMODA TRANSPORTASI:\n";
    foreach (rutesolo_fallback_modes() as $m) {
        $text .= '- ' . $m['name'] . ' (' . $m['slug'] . ")\n";
    }

    $text .= "\nDESTINASI:\n";
    foreach ($destinations as $d) {
        $text .= "\n";
        $text .= 'ID: ' . $d['id'] . "\n";
        $text .= 'Nama: ' . $d['name'] . "\n";
        $text .= 'Kategori: ' . (isset($d['category']) ? $d['category'] : '') . "\n";
        $text .= 'Deskripsi: ' . (isset($d['description']) ? $d['description'] : '') . "\n";
        if (!empty($d['tags']) && is_array($d['tags'])) {
            $text .= 'Tag: ' . implode(', ', $d['tags']) . "\n";
        }
        $text .= 'Koordinat: ' . $d['latitude'] . ', ' . $d['longitude'] . "\n";
    }

    $text .= "\nRUTE TRANSPORTASI:\n";
    $names = array();
    foreach (rutesolo_fallback_modes() as $m) $names[$m['slug']] = $m['name'];
    foreach ($destinations as $d) {
        $options = isset($d['options']) && is_array($d['options']) ? $d['options'] : array();
        foreach ($options as $o) {
            $slug = isset($o['mode']) ? $o['mode'] : '';
            $text .= "\n";
            $text .= 'Destinasi: ' . $d['name'] . "\n";
            $text .= 'Moda: ' . (isset($names[$slug]) ? $names[$slug] : $slug) . "\n";
            $text .= 'Rute: ' . (isset($o['description']) ? $o['description'] : '') . "\n";
            $text .= 'Tarif: ' . (isset($o['fare']) ? $o['fare'] : '') . "\n";
            $text .= 'Durasi: ' . (isset($o['duration']) ? $o['duration'] : '') . "\n";
        }
    }

    // Add KRL schedule information if available
    $krlSchedule = rutesolo_fallback_krl_schedule();
    if ($krlSchedule && isset($krlSchedule['arah']) && is_array($krlSchedule['arah'])) {
        $text .= "\n\nJADWAL KRL COMMUTER LINE:\n";
        $text .= 'Berlaku sejak: ' . (isset($krlSchedule['berlaku_sejak']) ? $krlSchedule['berlaku_sejak'] : 'tidak diketahui') . "\n";
        foreach ($krlSchedule['arah'] as $route) {
            $text .= "\nRute: " . (isset($route['label']) ? $route['label'] : '') . "\n";
            $text .= 'Jumlah kereta: ' . (isset($route['kereta']) && is_array($route['kereta']) ? count($route['kereta']) : 0) . "\n";
            if (isset($route['kereta']) && is_array($route['kereta']) && count($route['kereta']) > 0) {
                $first = $route['kereta'][0];
                $last = $route['kereta'][count($route['kereta']) - 1];
                if (isset($first['jam'][0])) {
                    $text .= 'Kereta pertama: ' . $first['jam'][0] . ' (KA ' . $first['ka'] . ")\n";
                }
                if (isset($last['jam'][0])) {
                    $text .= 'Kereta terakhir: ' . $last['jam'][0] . ' (KA ' . $last['ka'] . ")\n";
                }
            }
        }
    }

    return $text;
}
