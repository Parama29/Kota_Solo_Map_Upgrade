/**
 * Test Suite: Auto-locate Nearby Destinations
 * 
 * Tests for the automatic geolocation feature that requests user location on bootstrap
 * and displays nearby destinations within 2km radius.
 * 
 * Run with: node test/test-auto-locate.js
 * 
 * Requirements Tested:
 * - Requirement 1: Automatic Geolocation Request on Page Load
 * - Requirement 2: Automatic Nearby Mode Activation
 * - Requirement 3: Map Visualization Updates
 * - Requirement 4: Geolocation Permission Denied Handling
 * - Requirement 5: Geolocation Service Unavailable Handling
 * - Requirement 6: Geolocation Timeout Handling
 * - Requirement 7: Browser Geolocation Support Detection
 * - Requirement 8: Continuous Position Tracking
 * - Requirement 9: Initial Location Event Logging
 * - Requirement 10: Manual Locate Button Behavior Preservation
 * - Requirement 11: No Fallback to Default Location
 * - Requirement 12: Accessibility Announcements
 */

// =============================================================================
// Test Infrastructure Setup
// =============================================================================

let testsPassed = 0;
let testsFailed = 0;
let currentSuite = '';

/**
 * Test runner function
 */
function test(name, fn) {
    try {
        fn();
        console.log(`  ✓ ${name}`);
        testsPassed++;
    } catch (error) {
        console.error(`  ✗ ${name}`);
        console.error(`    ${error.message}`);
        testsFailed++;
    }
}

/**
 * Assertion helper
 */
function assert(condition, message) {
    if (!condition) {
        throw new Error(message || 'Assertion failed');
    }
}

/**
 * Suite header
 */
function suite(name) {
    currentSuite = name;
    console.log(`\n${name}`);
    console.log('='.repeat(name.length));
}

// =============================================================================
// Mock Infrastructure
// =============================================================================

/**
 * Mock Geolocation API
 */
class MockGeolocation {
    constructor() {
        this.getCurrentPositionCalls = [];
        this.watchPositionCalls = [];
        this._successCallback = null;
        this._errorCallback = null;
        this._watchId = 1;
    }

    getCurrentPosition(successCallback, errorCallback, options) {
        this.getCurrentPositionCalls.push({
            successCallback,
            errorCallback,
            options
        });
        this._successCallback = successCallback;
        this._errorCallback = errorCallback;
    }

    watchPosition(successCallback, errorCallback, options) {
        this.watchPositionCalls.push({
            successCallback,
            errorCallback,
            options
        });
        return this._watchId++;
    }

    clearWatch(watchId) {
        // Mock implementation
    }

    // Test helper: simulate successful position
    simulateSuccess(latitude, longitude, accuracy) {
        if (this._successCallback) {
            const position = {
                coords: {
                    latitude,
                    longitude,
                    accuracy: accuracy || 50
                },
                timestamp: Date.now()
            };
            this._successCallback(position);
        }
    }

    // Test helper: simulate error
    simulateError(code, message) {
        if (this._errorCallback) {
            const error = {
                code,
                message: message || 'Geolocation error',
                PERMISSION_DENIED: 1,
                POSITION_UNAVAILABLE: 2,
                TIMEOUT: 3
            };
            this._errorCallback(error);
        }
    }

    // Test helper: simulate watch position update
    simulateWatchUpdate(latitude, longitude, accuracy) {
        if (this.watchPositionCalls.length > 0) {
            const lastWatch = this.watchPositionCalls[this.watchPositionCalls.length - 1];
            const position = {
                coords: {
                    latitude,
                    longitude,
                    accuracy: accuracy || 50
                },
                timestamp: Date.now()
            };
            lastWatch.successCallback(position);
        }
    }

    reset() {
        this.getCurrentPositionCalls = [];
        this.watchPositionCalls = [];
        this._successCallback = null;
        this._errorCallback = null;
    }
}

/**
 * Mock Leaflet Marker
 */
class MockMarker {
    constructor(latlng, options) {
        this.latlng = latlng;
        this.options = options;
        this.removed = false;
        this.updateCount = 0;
    }

    setLatLng(latlng) {
        this.latlng = latlng;
        this.updateCount++;
        return this;
    }

    remove() {
        this.removed = true;
        return this;
    }

    addTo(map) {
        return this;
    }
}

/**
 * Mock Leaflet Circle
 */
class MockCircle {
    constructor(latlng, options) {
        this.latlng = latlng;
        this.options = options;
        this.removed = false;
        this.updateCount = 0;
    }

    setLatLng(latlng) {
        this.latlng = latlng;
        this.updateCount++;
        return this;
    }

    setRadius(radius) {
        this.options.radius = radius;
        return this;
    }

    remove() {
        this.removed = true;
        return this;
    }

    addTo(map) {
        return this;
    }
}

/**
 * Mock Leaflet Map
 */
class MockMap {
    constructor() {
        this.center = null;
        this.zoom = null;
        this.flyToCalls = [];
    }

    flyTo(latlng, zoom) {
        this.center = latlng;
        this.zoom = zoom;
        this.flyToCalls.push({ latlng, zoom });
        return this;
    }

    setView(latlng, zoom) {
        this.center = latlng;
        this.zoom = zoom;
        return this;
    }

    reset() {
        this.center = null;
        this.zoom = null;
        this.flyToCalls = [];
    }
}

/**
 * Mock Leaflet Library
 */
const MockLeaflet = {
    marker: function(latlng, options) {
        return new MockMarker(latlng, options);
    },
    circle: function(latlng, options) {
        return new MockCircle(latlng, options);
    },
    icon: function(options) {
        return { options };
    }
};

/**
 * Mock map-utils.js functions
 */
const MockMapUtils = {
    toastCalls: [],
    announceCalls: [],
    distanceMetersResults: {},

    toast(message, duration) {
        this.toastCalls.push({ message, duration });
    },

    announce(message) {
        this.announceCalls.push(message);
    },

    distanceMeters(lat1, lng1, lat2, lng2) {
        const key = `${lat1},${lng1}-${lat2},${lng2}`;
        return this.distanceMetersResults[key] || 0;
    },

    setDistanceResult(lat1, lng1, lat2, lng2, distance) {
        const key = `${lat1},${lng1}-${lat2},${lng2}`;
        this.distanceMetersResults[key] = distance;
    },

    reset() {
        this.toastCalls = [];
        this.announceCalls = [];
        this.distanceMetersResults = {};
    }
};

/**
 * Mock map-activity-log.js functions
 */
const MockActivityLog = {
    events: [],

    logEvent(eventType, data) {
        this.events.push({
            type: eventType,
            data,
            timestamp: Date.now()
        });
    },

    getEvents(type) {
        return type ? this.events.filter(e => e.type === type) : this.events;
    },

    reset() {
        this.events = [];
    }
};

/**
 * Mock map-nearby.js functions
 */
const MockNearby = {
    enterNearbyModeCalls: [],
    exitNearbyModeCalls: [],

    enterNearbyMode(options) {
        this.enterNearbyModeCalls.push(options);
    },

    exitNearbyMode() {
        this.exitNearbyModeCalls.push({});
    },

    reset() {
        this.enterNearbyModeCalls = [];
        this.exitNearbyModeCalls = [];
    }
};

/**
 * Mock map-state.js functions
 */
const MockState = {
    state: {},
    setStateCalls: [],

    setState(newState) {
        this.state = { ...this.state, ...newState };
        this.setStateCalls.push(newState);
    },

    getState() {
        return this.state;
    },

    reset() {
        this.state = {};
        this.setStateCalls = [];
    }
};

/**
 * Mock map-engine.js functions
 */
const MockEngine = {
    map: new MockMap(),
    flyToCalls: [],

    getMap() {
        return this.map;
    },

    flyTo(lat, lng, zoom) {
        this.flyToCalls.push({ lat, lng, zoom });
        this.map.flyTo([lat, lng], zoom);
    },

    reset() {
        this.map.reset();
        this.flyToCalls = [];
    }
};

/**
 * Mock DOM button element
 */
class MockButton {
    constructor(id) {
        this.id = id;
        this.classList = {
            classes: [],
            add: function(className) {
                if (!this.classes.includes(className)) {
                    this.classes.push(className);
                }
            },
            remove: function(className) {
                this.classes = this.classes.filter(c => c !== className);
            },
            contains: function(className) {
                return this.classes.includes(className);
            }
        };
        this.attributes = {};
    }

    setAttribute(name, value) {
        this.attributes[name] = value;
    }

    getAttribute(name) {
        return this.attributes[name];
    }

    removeAttribute(name) {
        delete this.attributes[name];
    }

    hasAttribute(name) {
        return name in this.attributes;
    }
}

/**
 * Test Fixtures
 */
const TestFixtures = {
    // Sample user locations
    userLocations: {
        solo: { lat: -7.5733936, lng: 110.8263087, accuracy: 50 },
        soloCenterAccurate: { lat: -7.5755, lng: 110.8281, accuracy: 10 },
        soloCenterInaccurate: { lat: -7.5755, lng: 110.8281, accuracy: 300 },
        moved50m: { lat: -7.5738, lng: 110.8268, accuracy: 50 },
        moved25m: { lat: -7.5736, lng: 110.8265, accuracy: 50 }
    },

    // Sample nearby destinations
    destinations: [
        { id: 'dest1', name: 'Keraton', lat: -7.5755, lng: 110.8281, category: 'sejarah' },
        { id: 'dest2', name: 'Pasar Gede', lat: -7.5685, lng: 110.8271, category: 'belanja' },
        { id: 'dest3', name: 'Museum Batik', lat: -7.5810, lng: 110.8341, category: 'experience' },
        { id: 'dest4', name: 'Far Away', lat: -7.6100, lng: 110.9000, category: 'kuliner' }
    ],

    // Error scenarios
    errors: {
        permissionDenied: { code: 1, message: 'User denied geolocation' },
        positionUnavailable: { code: 2, message: 'Position unavailable' },
        timeout: { code: 3, message: 'Timeout' }
    },

    // Expected error messages
    errorMessages: {
        permissionDenied: 'Izin lokasi ditolak.',
        positionUnavailable: 'Lokasi tidak tersedia.',
        timeout: 'Waktu permintaan lokasi habis.',
        unsupported: 'Perangkat tidak mendukung geolokasi.'
    }
};

/**
 * Reset all mocks before each test suite
 */
function resetAllMocks() {
    MockMapUtils.reset();
    MockActivityLog.reset();
    MockNearby.reset();
    MockState.reset();
    MockEngine.reset();
}

// =============================================================================
// Test Environment Setup
// =============================================================================

/**
 * Global test environment
 */
const TestEnvironment = {
    mockGeolocation: new MockGeolocation(),
    
    setupNavigator() {
        // Mock navigator.geolocation
        Object.defineProperty(globalThis, 'navigator', {
            configurable: true, writable: true,
            value: { geolocation: this.mockGeolocation }
        });
    },

    removeGeolocationSupport() {
        // Simulate unsupported browser
        Object.defineProperty(globalThis, 'navigator', {
            configurable: true, writable: true, value: {}
        });
    },

    restoreGeolocationSupport() {
        this.setupNavigator();
    },

    reset() {
        this.mockGeolocation.reset();
        resetAllMocks();
    }
};

// =============================================================================
// Main Test Suite
// =============================================================================

console.log('\n╔════════════════════════════════════════════════════════════╗');
console.log('║  Test Suite: Auto-locate Nearby Destinations              ║');
console.log('║  Task 6: Set up test infrastructure                       ║');
console.log('╚════════════════════════════════════════════════════════════╝');

suite('Test Infrastructure Verification');

test('Mock Geolocation API is functional', () => {
    const mockGeo = new MockGeolocation();
    mockGeo.getCurrentPosition(() => {}, () => {}, {});
    assert(mockGeo.getCurrentPositionCalls.length === 1, 'getCurrentPosition should be called');
});

test('Mock Leaflet marker is functional', () => {
    const marker = MockLeaflet.marker([-7.5755, 110.8281], { icon: {} });
    assert(marker.latlng[0] === -7.5755, 'Marker should store latitude');
    assert(marker.latlng[1] === 110.8281, 'Marker should store longitude');
    marker.setLatLng([-7.5800, 110.8300]);
    assert(marker.updateCount === 1, 'Marker should track updates');
});

test('Mock Leaflet circle is functional', () => {
    const circle = MockLeaflet.circle([-7.5755, 110.8281], { radius: 100 });
    assert(circle.options.radius === 100, 'Circle should store radius');
    circle.setRadius(200);
    assert(circle.options.radius === 200, 'Circle should update radius');
});

test('Mock map-utils toast is functional', () => {
    MockMapUtils.reset();
    MockMapUtils.toast('Test message');
    assert(MockMapUtils.toastCalls.length === 1, 'Toast should be called');
    assert(MockMapUtils.toastCalls[0].message === 'Test message', 'Toast should store message');
});

test('Mock map-utils announce is functional', () => {
    MockMapUtils.reset();
    MockMapUtils.announce('Test announcement');
    assert(MockMapUtils.announceCalls.length === 1, 'Announce should be called');
    assert(MockMapUtils.announceCalls[0] === 'Test announcement', 'Announce should store message');
});

test('Mock map-utils distanceMeters is functional', () => {
    MockMapUtils.reset();
    MockMapUtils.setDistanceResult(-7.5755, 110.8281, -7.5800, 110.8300, 500);
    const distance = MockMapUtils.distanceMeters(-7.5755, 110.8281, -7.5800, 110.8300);
    assert(distance === 500, 'distanceMeters should return set distance');
});

test('Mock activity log is functional', () => {
    MockActivityLog.reset();
    MockActivityLog.logEvent('test_event', { key: 'value' });
    assert(MockActivityLog.events.length === 1, 'Event should be logged');
    assert(MockActivityLog.events[0].type === 'test_event', 'Event type should be stored');
    assert(MockActivityLog.events[0].data.key === 'value', 'Event data should be stored');
});

test('Mock nearby mode is functional', () => {
    MockNearby.reset();
    MockNearby.enterNearbyMode({ silent: false });
    assert(MockNearby.enterNearbyModeCalls.length === 1, 'enterNearbyMode should be called');
    assert(MockNearby.enterNearbyModeCalls[0].silent === false, 'Options should be stored');
});

test('Mock state is functional', () => {
    MockState.reset();
    MockState.setState({ userLocation: { lat: -7.5755, lng: 110.8281 } });
    assert(MockState.setStateCalls.length === 1, 'setState should be called');
    const state = MockState.getState();
    assert(state.userLocation.lat === -7.5755, 'State should be stored');
});

test('Mock engine flyTo is functional', () => {
    MockEngine.reset();
    MockEngine.flyTo(-7.5755, 110.8281, 16);
    assert(MockEngine.flyToCalls.length === 1, 'flyTo should be called');
    assert(MockEngine.flyToCalls[0].lat === -7.5755, 'flyTo should store latitude');
    assert(MockEngine.flyToCalls[0].zoom === 16, 'flyTo should store zoom');
});

test('Mock button element is functional', () => {
    const button = new MockButton('btn-locate');
    button.classList.add('is-active');
    assert(button.classList.contains('is-active'), 'Button should add class');
    button.setAttribute('aria-busy', 'true');
    assert(button.getAttribute('aria-busy') === 'true', 'Button should set attribute');
    button.classList.remove('is-active');
    assert(!button.classList.contains('is-active'), 'Button should remove class');
    button.removeAttribute('aria-busy');
    assert(!button.hasAttribute('aria-busy'), 'Button should remove attribute');
});

suite('Test Fixtures Verification');

test('User location fixtures are available', () => {
    assert(TestFixtures.userLocations.solo, 'Solo location should exist');
    assert(TestFixtures.userLocations.solo.lat === -7.5733936, 'Solo latitude should be correct');
    assert(TestFixtures.userLocations.solo.lng === 110.8263087, 'Solo longitude should be correct');
});

test('Destination fixtures are available', () => {
    assert(TestFixtures.destinations.length === 4, 'Should have 4 test destinations');
    assert(TestFixtures.destinations[0].name === 'Keraton', 'First destination should be Keraton');
});

test('Error scenario fixtures are available', () => {
    assert(TestFixtures.errors.permissionDenied.code === 1, 'Permission denied error code should be 1');
    assert(TestFixtures.errors.positionUnavailable.code === 2, 'Position unavailable error code should be 2');
    assert(TestFixtures.errors.timeout.code === 3, 'Timeout error code should be 3');
});

test('Error message fixtures are available', () => {
    assert(TestFixtures.errorMessages.permissionDenied, 'Permission denied message should exist');
    assert(TestFixtures.errorMessages.positionUnavailable, 'Position unavailable message should exist');
    assert(TestFixtures.errorMessages.timeout, 'Timeout message should exist');
    assert(TestFixtures.errorMessages.unsupported, 'Unsupported message should exist');
});

suite('Mock Geolocation Simulation');

test('Can simulate successful geolocation', () => {
    const mockGeo = new MockGeolocation();
    let capturedPosition = null;
    
    mockGeo.getCurrentPosition((pos) => {
        capturedPosition = pos;
    }, () => {}, {});
    
    mockGeo.simulateSuccess(-7.5755, 110.8281, 50);
    
    assert(capturedPosition !== null, 'Position should be captured');
    assert(capturedPosition.coords.latitude === -7.5755, 'Latitude should match');
    assert(capturedPosition.coords.longitude === 110.8281, 'Longitude should match');
    assert(capturedPosition.coords.accuracy === 50, 'Accuracy should match');
});

test('Can simulate geolocation error', () => {
    const mockGeo = new MockGeolocation();
    let capturedError = null;
    
    mockGeo.getCurrentPosition(() => {}, (err) => {
        capturedError = err;
    }, {});
    
    mockGeo.simulateError(1, 'Permission denied');
    
    assert(capturedError !== null, 'Error should be captured');
    assert(capturedError.code === 1, 'Error code should match');
});

test('Can simulate watchPosition updates', () => {
    const mockGeo = new MockGeolocation();
    const positions = [];
    
    mockGeo.watchPosition((pos) => {
        positions.push(pos);
    }, () => {}, {});
    
    mockGeo.simulateWatchUpdate(-7.5755, 110.8281, 50);
    mockGeo.simulateWatchUpdate(-7.5760, 110.8285, 45);
    
    assert(positions.length === 2, 'Should capture 2 position updates');
    assert(positions[0].coords.latitude === -7.5755, 'First position should match');
    assert(positions[1].coords.latitude === -7.5760, 'Second position should match');
});

suite('Test Environment Setup');

test('Can set up navigator with geolocation', () => {
    TestEnvironment.setupNavigator();
    assert(global.navigator, 'Navigator should exist');
    assert(global.navigator.geolocation, 'Geolocation should exist');
});

test('Can remove geolocation support', () => {
    TestEnvironment.removeGeolocationSupport();
    assert(global.navigator, 'Navigator should exist');
    assert(!global.navigator.geolocation, 'Geolocation should not exist');
});

test('Can restore geolocation support', () => {
    TestEnvironment.restoreGeolocationSupport();
    assert(global.navigator.geolocation, 'Geolocation should be restored');
});

test('Reset clears all mocks', () => {
    MockMapUtils.toast('test');
    MockActivityLog.logEvent('test', {});
    MockNearby.enterNearbyMode({});
    MockState.setState({ test: true });
    
    TestEnvironment.reset();
    
    assert(MockMapUtils.toastCalls.length === 0, 'Toast calls should be cleared');
    assert(MockActivityLog.events.length === 0, 'Activity log should be cleared');
    assert(MockNearby.enterNearbyModeCalls.length === 0, 'Nearby calls should be cleared');
    assert(MockState.setStateCalls.length === 0, 'State calls should be cleared');
});

// =============================================================================
// Test Results
// =============================================================================

console.log('\n╔════════════════════════════════════════════════════════════╗');
console.log(`║  Test Results: ${testsPassed} passed, ${testsFailed} failed${' '.repeat(29 - testsPassed.toString().length - testsFailed.toString().length)}║`);
console.log('╚════════════════════════════════════════════════════════════╝\n');

if (testsFailed === 0) {
    console.log('✅ All test infrastructure tests passed!');
    console.log('\n📝 Test infrastructure is ready for unit tests (Tasks 7-14)');
    console.log('\nAvailable Mocks:');
    console.log('  • MockGeolocation - navigator.geolocation API');
    console.log('  • MockLeaflet - L.marker(), L.circle()');
    console.log('  • MockMapUtils - toast(), announce(), distanceMeters()');
    console.log('  • MockActivityLog - logEvent()');
    console.log('  • MockNearby - enterNearbyMode(), exitNearbyMode()');
    console.log('  • MockState - setState(), getState()');
    console.log('  • MockEngine - getMap(), flyTo()');
    console.log('  • MockButton - DOM button element with classList and attributes');
    console.log('\nAvailable Fixtures:');
    console.log('  • TestFixtures.userLocations - Sample user coordinates');
    console.log('  • TestFixtures.destinations - Sample nearby destinations');
    console.log('  • TestFixtures.errors - Error scenarios');
    console.log('  • TestFixtures.errorMessages - Expected error messages');
    console.log('\nTest Environment:');
    console.log('  • TestEnvironment.setupNavigator() - Add geolocation support');
    console.log('  • TestEnvironment.removeGeolocationSupport() - Simulate unsupported browser');
    console.log('  • TestEnvironment.restoreGeolocationSupport() - Re-enable geolocation');
    console.log('  • TestEnvironment.reset() - Clear all mocks and state');
    process.exit(0);
} else {
    console.log('❌ Some test infrastructure tests failed!');
    console.log('Please review the failures above before proceeding to unit tests.');
    process.exit(1);
}

// =============================================================================
// Export Mocks for Use in Unit Tests (Tasks 7-14)
// =============================================================================

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        // Test utilities
        test,
        assert,
        suite,

        // Mocks
        MockGeolocation,
        MockLeaflet,
        MockMapUtils,
        MockActivityLog,
        MockNearby,
        MockState,
        MockEngine,
        MockButton,

        // Fixtures
        TestFixtures,

        // Test environment
        TestEnvironment,

        // Helper
        resetAllMocks
    };
}
