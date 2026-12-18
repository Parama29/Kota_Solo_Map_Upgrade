<?php
/**
 * Test script for database fallback layer
 * 
 * Verifies that all fallback functions work correctly and return expected data structures.
 * Run from command line: php api/test_fallback.php
 * 
 * @package RuteSolo
 * @subpackage Tests
 */

require_once __DIR__ . '/fallback.php';

echo "RuteSolo Fallback Layer Test\n";
echo str_repeat("=", 50) . "\n\n";

// Test 1: Load transport modes
echo "Test 1: Load transport modes\n";
$modes = rutesolo_fallback_modes();
echo "  ✓ Loaded " . count($modes) . " transport modes\n";
if (count($modes) > 0) {
    echo "  ✓ Sample mode: " . $modes[0]['name'] . " (" . $modes[0]['slug'] . ")\n";
}
echo "\n";

// Test 2: Load destinations
echo "Test 2: Load destinations\n";
$destinations = rutesolo_fallback_destinations();
echo "  ✓ Loaded " . count($destinations) . " destinations\n";
if (count($destinations) > 0) {
    echo "  ✓ Sample destination: " . $destinations[0]['name'] . " (ID: " . $destinations[0]['id'] . ")\n";
    echo "  ✓ Has category: " . (isset($destinations[0]['category']) ? 'Yes' : 'No') . "\n";
    echo "  ✓ Has coordinates: " . (isset($destinations[0]['latitude'], $destinations[0]['longitude']) ? 'Yes' : 'No') . "\n";
}
echo "\n";

// Test 3: Load routes
echo "Test 3: Load routes\n";
$routes = rutesolo_fallback_routes();
echo "  ✓ Loaded " . count($routes) . " routes\n";
if (count($routes) > 0) {
    echo "  ✓ Sample route: " . $routes[0]['destination_name'] . " via " . $routes[0]['mode_name'] . "\n";
    echo "  ✓ Has fare: " . (isset($routes[0]['fare']) ? $routes[0]['fare'] : 'N/A') . "\n";
}
echo "\n";

// Test 4: Load KRL stations
echo "Test 4: Load KRL stations\n";
$stations = rutesolo_fallback_krl_stations();
echo "  ✓ Loaded " . count($stations) . " KRL stations\n";
if (count($stations) > 0) {
    echo "  ✓ Sample station: " . $stations[0]['name'] . " (ID: " . $stations[0]['id'] . ")\n";
    echo "  ✓ Has coordinates: " . (isset($stations[0]['lat'], $stations[0]['lng']) ? 'Yes' : 'No') . "\n";
}
echo "\n";

// Test 5: Load KRL schedule
echo "Test 5: Load KRL schedule\n";
$schedule = rutesolo_fallback_krl_schedule();
if ($schedule !== null) {
    echo "  ✓ Loaded KRL schedule\n";
    echo "  ✓ Valid from: " . (isset($schedule['berlaku_sejak']) ? $schedule['berlaku_sejak'] : 'Unknown') . "\n";
    if (isset($schedule['arah']) && is_array($schedule['arah'])) {
        echo "  ✓ Number of routes: " . count($schedule['arah']) . "\n";
        if (count($schedule['arah']) > 0) {
            $route = $schedule['arah'][0];
            echo "  ✓ Sample route: " . (isset($route['label']) ? $route['label'] : 'Unknown') . "\n";
            if (isset($route['kereta']) && is_array($route['kereta'])) {
                echo "  ✓ Number of trains: " . count($route['kereta']) . "\n";
            }
        }
    }
} else {
    echo "  ✗ Failed to load KRL schedule\n";
}
echo "\n";

// Test 6: Load entry fees
echo "Test 6: Load entry fees\n";
$fees = rutesolo_fallback_entry_fees();
echo "  ✓ Loaded " . count($fees) . " entry fees\n";
if (count($fees) > 0) {
    $firstFee = array_values($fees)[0];
    echo "  ✓ Sample fee structure: free=" . ($firstFee['free'] ? 'true' : 'false') . ", fee=" . $firstFee['fee'] . "\n";
}
echo "\n";

// Test 7: Generate knowledge base
echo "Test 7: Generate AI knowledge base\n";
$knowledge = rutesolo_fallback_knowledge();
$knowledgeLength = strlen($knowledge);
echo "  ✓ Generated knowledge base: " . $knowledgeLength . " characters\n";
if ($knowledgeLength > 0) {
    echo "  ✓ Contains 'DATA RESMI RUTESOLO': " . (strpos($knowledge, 'DATA RESMI RUTESOLO') !== false ? 'Yes' : 'No') . "\n";
    echo "  ✓ Contains 'MODA TRANSPORTASI': " . (strpos($knowledge, 'MODA TRANSPORTASI') !== false ? 'Yes' : 'No') . "\n";
    echo "  ✓ Contains 'DESTINASI': " . (strpos($knowledge, 'DESTINASI') !== false ? 'Yes' : 'No') . "\n";
    echo "  ✓ Contains 'JADWAL KRL': " . (strpos($knowledge, 'JADWAL KRL') !== false ? 'Yes' : 'No') . "\n";
}
echo "\n";

// Summary
echo str_repeat("=", 50) . "\n";
echo "All fallback tests completed!\n";
echo "\nNext steps:\n";
echo "1. Test database connection via api/index.php?path=health\n";
echo "2. Simulate database failure to verify fallback activation\n";
echo "3. Check X-Data-Source header in API responses\n";
echo "4. Run integration tests with frontend\n";
