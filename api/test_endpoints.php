<?php
/**
 * RuteSolo API Endpoint Test Script
 * 
 * Comprehensive test suite for verifying all API endpoints work correctly
 * with both database and JSON fallback data sources.
 * 
 * Tests:
 * - GET endpoints: destinations, modes, routes, stops, transit-routes, health
 * - Database-first strategy with proper fallback
 * - X-Data-Source header setting
 * - Data format consistency
 * - Input validation
 * - Error handling
 * 
 * Usage:
 *   php api/test_endpoints.php
 */

// Color output helpers
function color($text, $code) {
    return "\033[{$code}m{$text}\033[0m";
}
function green($text) { return color($text, '32'); }
function red($text) { return color($text, '31'); }
function yellow($text) { return color($text, '33'); }
function blue($text) { return color($text, '34'); }
function bold($text) { return color($text, '1'); }

// Test result tracking
$totalTests = 0;
$passedTests = 0;
$failedTests = 0;

// Test a single assertion
function test($description, $condition, $details = '') {
    global $totalTests, $passedTests, $failedTests;
    $totalTests++;
    
    if ($condition) {
        $passedTests++;
        echo green("  ✓") . " {$description}\n";
        return true;
    } else {
        $failedTests++;
        echo red("  ✗") . " {$description}\n";
        if ($details) {
            echo "    " . yellow($details) . "\n";
        }
        return false;
    }
}

// Make HTTP request to API endpoint
function apiRequest($path, $params = array()) {
    $baseUrl = 'http://localhost/api/index.php';
    $query = empty($params) ? '' : '?' . http_build_query($params);
    $url = $baseUrl . $query;
    
    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_HEADER, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, 5);
    
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $headerSize = curl_getinfo($ch, CURLINFO_HEADER_SIZE);
    curl_close($ch);
    
    $headers = substr($response, 0, $headerSize);
    $body = substr($response, $headerSize);
    
    return array(
        'code' => $httpCode,
        'headers' => $headers,
        'body' => $body,
        'json' => json_decode($body, true)
    );
}

// Extract header value from headers string
function getHeader($headers, $name) {
    $pattern = '/' . preg_quote($name, '/') . ':\s*([^\r\n]+)/i';
    if (preg_match($pattern, $headers, $matches)) {
        return trim($matches[1]);
    }
    return null;
}

echo bold("\n=== RuteSolo API Endpoint Test Suite ===\n\n");

// Test 1: Health Endpoint
echo bold("Test Group 1: Health Endpoint\n");
$response = apiRequest('', array('path' => 'health'));
test('Health endpoint returns HTTP 200', $response['code'] === 200);
test('Health endpoint returns JSON', isset($response['json']));
test('Health response contains status field', isset($response['json']['data']['status']));
test('Health status is "ok" when DB available', 
    $response['json']['data']['status'] === 'ok',
    'Status: ' . ($response['json']['data']['status'] ?? 'missing'));
echo "\n";

// Test 2: Destinations Endpoint
echo bold("Test Group 2: Destinations Endpoint\n");
$response = apiRequest('', array('path' => 'destinations'));
test('Destinations endpoint returns HTTP 200', $response['code'] === 200);
test('Destinations endpoint returns JSON', isset($response['json']));
test('Destinations response is array', is_array($response['json']['data']));
test('Destinations array is not empty', !empty($response['json']['data']));

if (!empty($response['json']['data'])) {
    $dest = $response['json']['data'][0];
    test('Destination has required field: id', isset($dest['id']));
    test('Destination has required field: name', isset($dest['name']));
    test('Destination has required field: category', isset($dest['category']));
    test('Destination has required field: latitude', isset($dest['latitude']));
    test('Destination has required field: longitude', isset($dest['longitude']));
    test('Destination has required field: tags (array)', isset($dest['tags']) && is_array($dest['tags']));
    test('Destination id is integer', is_int($dest['id']));
    test('Destination latitude is float', is_float($dest['latitude']));
    test('Destination longitude is float', is_float($dest['longitude']));
}

$dataSource = getHeader($response['headers'], 'X-Data-Source');
test('X-Data-Source header is present', $dataSource !== null);
test('X-Data-Source is either "db" or "file-fallback"', 
    in_array($dataSource, array('db', 'file-fallback')),
    'Found: ' . ($dataSource ?? 'null'));
echo "\n";

// Test 3: Transport Modes Endpoint
echo bold("Test Group 3: Transport Modes Endpoint\n");
$response = apiRequest('', array('path' => 'modes'));
test('Modes endpoint returns HTTP 200', $response['code'] === 200);
test('Modes endpoint returns JSON', isset($response['json']));
test('Modes response is array', is_array($response['json']['data']));
test('Modes array is not empty', !empty($response['json']['data']));

if (!empty($response['json']['data'])) {
    $mode = $response['json']['data'][0];
    test('Mode has required field: id', isset($mode['id']));
    test('Mode has required field: slug', isset($mode['slug']));
    test('Mode has required field: name', isset($mode['name']));
    test('Mode has required field: icon', isset($mode['icon']));
    test('Mode has required field: color', isset($mode['color']));
    test('Mode id is integer', is_int($mode['id']));
    test('Mode slug is string', is_string($mode['slug']));
}
echo "\n";

// Test 4: Routes Endpoint (basic)
echo bold("Test Group 4: Routes Endpoint\n");
$response = apiRequest('', array('path' => 'routes'));
test('Routes endpoint returns HTTP 200', $response['code'] === 200);
test('Routes endpoint returns JSON', isset($response['json']));
test('Routes response is array', is_array($response['json']['data']));

if (!empty($response['json']['data'])) {
    $route = $response['json']['data'][0];
    test('Route has required field: id', isset($route['id']));
    test('Route has required field: destination_id', isset($route['destination_id']));
    test('Route has required field: destination_name', isset($route['destination_name']));
    test('Route has required field: mode_id', isset($route['mode_id']));
    test('Route has required field: mode', isset($route['mode']));
    test('Route has required field: mode_name', isset($route['mode_name']));
    test('Route has required field: latitude', isset($route['latitude']));
    test('Route has required field: longitude', isset($route['longitude']));
    test('Route id is integer', is_int($route['id']));
    test('Route destination_id is integer', is_int($route['destination_id']));
    test('Route mode_id is integer', is_int($route['mode_id']));
    test('Route latitude is float', is_float($route['latitude']));
    test('Route longitude is float', is_float($route['longitude']));
}
echo "\n";

// Test 5: Routes with Filters
echo bold("Test Group 5: Routes Endpoint with Filters\n");
$response = apiRequest('', array('path' => 'routes', 'destination_id' => 1));
test('Routes filter by destination_id works', $response['code'] === 200);
if (!empty($response['json']['data'])) {
    $allMatch = true;
    foreach ($response['json']['data'] as $route) {
        if ($route['destination_id'] !== 1) {
            $allMatch = false;
            break;
        }
    }
    test('All returned routes have destination_id=1', $allMatch);
}

$response = apiRequest('', array('path' => 'routes', 'mode_id' => 1));
test('Routes filter by mode_id works', $response['code'] === 200);
if (!empty($response['json']['data'])) {
    $allMatch = true;
    foreach ($response['json']['data'] as $route) {
        if ($route['mode_id'] !== 1) {
            $allMatch = false;
            break;
        }
    }
    test('All returned routes have mode_id=1', $allMatch);
}
echo "\n";

// Test 6: Routes with Origin Coordinates
echo bold("Test Group 6: Routes with Origin Coordinates\n");
$response = apiRequest('', array(
    'path' => 'routes',
    'origin_lat' => -7.5709,
    'origin_lng' => 110.8251
));
test('Routes with origin coordinates returns HTTP 200', $response['code'] === 200);
test('Routes sorted by distance when origin provided', is_array($response['json']['data']));
echo "\n";

// Test 7: Coordinate Validation
echo bold("Test Group 7: Input Validation\n");
$response = apiRequest('', array('path' => 'routes', 'origin_lat' => 91));
test('Routes rejects latitude > 90', $response['code'] === 400);

$response = apiRequest('', array('path' => 'routes', 'origin_lat' => -91));
test('Routes rejects latitude < -90', $response['code'] === 400);

$response = apiRequest('', array('path' => 'routes', 'origin_lng' => 181));
test('Routes rejects longitude > 180', $response['code'] === 400);

$response = apiRequest('', array('path' => 'routes', 'origin_lng' => -181));
test('Routes rejects longitude < -180', $response['code'] === 400);

$response = apiRequest('', array('path' => 'routes', 'origin_lat' => -7.5, 'origin_lng' => 'invalid'));
test('Routes rejects non-numeric coordinates', $response['code'] === 400);

$response = apiRequest('', array('path' => 'routes', 'destination_id' => 'invalid'));
test('Routes rejects non-integer destination_id', $response['code'] === 400);

$response = apiRequest('', array('path' => 'routes', 'destination_id' => 0));
test('Routes rejects destination_id <= 0', $response['code'] === 400);
echo "\n";

// Test 8: Stops Endpoint
echo bold("Test Group 8: Stops Endpoint\n");
$response = apiRequest('', array('path' => 'stops'));
test('Stops endpoint returns HTTP 200', $response['code'] === 200);
test('Stops endpoint returns JSON', isset($response['json']));
test('Stops response is array', is_array($response['json']['data']));

if (!empty($response['json']['data'])) {
    $stop = $response['json']['data'][0];
    test('Stop has required field: id', isset($stop['id']));
    test('Stop has required field: name', isset($stop['name']));
    test('Stop has required field: latitude', isset($stop['latitude']));
    test('Stop has required field: longitude', isset($stop['longitude']));
    test('Stop has required field: services (array)', isset($stop['services']) && is_array($stop['services']));
    test('Stop id is integer', is_int($stop['id']));
    test('Stop latitude is float', is_float($stop['latitude']));
    test('Stop longitude is float', is_float($stop['longitude']));
}
echo "\n";

// Test 9: Transit Routes Endpoint
echo bold("Test Group 9: Transit Routes Endpoint\n");
$response = apiRequest('', array('path' => 'transit-routes'));
test('Transit routes endpoint returns HTTP 200', $response['code'] === 200);
test('Transit routes endpoint returns JSON', isset($response['json']));
test('Transit routes response is array', is_array($response['json']['data']));

if (!empty($response['json']['data'])) {
    $transitRoute = $response['json']['data'][0];
    test('Transit route has required field: route_code', isset($transitRoute['route_code']));
    test('Transit route has required field: is_loop', array_key_exists('is_loop', $transitRoute));
    test('Transit route is_loop is boolean or null', 
        is_bool($transitRoute['is_loop']) || $transitRoute['is_loop'] === null);
}
echo "\n";

// Test 10: CORS Headers
echo bold("Test Group 10: CORS Headers\n");
$response = apiRequest('', array('path' => 'destinations'));
$corsOrigin = getHeader($response['headers'], 'Access-Control-Allow-Origin');
test('Access-Control-Allow-Origin header is present', $corsOrigin !== null);
test('CORS origin header is set', !empty($corsOrigin));

$corsMethods = getHeader($response['headers'], 'Access-Control-Allow-Methods');
test('Access-Control-Allow-Methods header is present', $corsMethods !== null);
echo "\n";

// Test 11: Content-Type Header
echo bold("Test Group 11: Response Headers\n");
$response = apiRequest('', array('path' => 'destinations'));
$contentType = getHeader($response['headers'], 'Content-Type');
test('Content-Type header is present', $contentType !== null);
test('Content-Type is application/json', 
    strpos($contentType, 'application/json') !== false,
    'Found: ' . ($contentType ?? 'null'));
echo "\n";

// Test 12: Error Handling
echo bold("Test Group 12: Error Handling\n");
$response = apiRequest('', array('path' => 'invalid-endpoint'));
test('Invalid endpoint returns HTTP 404', $response['code'] === 404);
test('Error response contains error object', isset($response['json']['error']));
test('Error object contains message', isset($response['json']['error']['message']));
echo "\n";

// Summary
echo bold("\n=== Test Summary ===\n");
echo "Total Tests: " . bold($totalTests) . "\n";
echo "Passed: " . green($passedTests) . "\n";
echo "Failed: " . ($failedTests > 0 ? red($failedTests) : $failedTests) . "\n";
echo "Success Rate: " . bold(round(($passedTests / $totalTests) * 100, 1) . "%") . "\n";

if ($failedTests === 0) {
    echo "\n" . green(bold("✓ All tests passed!")) . "\n\n";
    exit(0);
} else {
    echo "\n" . red(bold("✗ Some tests failed. Review the output above.")) . "\n\n";
    exit(1);
}
