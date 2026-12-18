/**
 * Integration tests for Auto-locate Nearby Destinations feature
 * Tests the complete flow from bootstrap to nearby mode activation
 * Run with: node test/test-auto-locate-integration.js
 */

// ============================================================================
// Mock Environment Setup
// ============================================================================

// Mock DOM environment
global.document = {
    getElementById: function(id) {
        return this._elements[id] || null;
    },
    createElement: function(tag) {
        return {
            tagName: tag.toUpperCase(),
            classList: {
                _classes: [],
                add: function(cls) { this._classes.push(cls); },
                remove: function(cls) { 
                    const idx = this._classes.indexOf(cls);
                    if (idx > -1) this._classes.splice(idx, 1);
                },
                contains: function(cls) { return this._classes.includes(cls); }
            },
            setAttribute: function(name, value) {
                this._attributes = this._attributes || {};
                this._attributes[name] = value;
            },
            getAttribute: function(name) {
                return this._attributes ? this._attributes[name] : null;
            },
            removeAttribute: function(name) {
                if (this._attributes) delete this._attributes[name];
            },
            addEventListener: function(event, handler) {
                this._listeners = this._listeners || {};
                this._listeners[event] = this._listeners[event] || [];
                this._listeners[event].push(handler);
            },
            click: function() {
                if (this._listeners && this._listeners.click) {
                    this._listeners.click.forEach(h => h());
                }
            }
        };
    },
    _elements: {},
    _registerElement: function(id, element) {
        this._elements[id] = element;
    },
    _reset: function() {
        this._elements = {};
    }
};

// Mock window object
global.window = {
    location: { href: 'http://localhost/test' }
};

// Mock navigator.geolocation
const geolocationMock = {
    _callbacks: {},
    getCurrentPosition: function(success, error, options) {
        this._lastOptions = options;
        this._callbacks.currentSuccess = success;
        this._callbacks.currentError = error;
    },
    watchPosition: function(success, error, options) {
        this._watchOptions = options;
        this._callbacks.watchSuccess = success;
        this._callbacks.watchError = error;
        return this._watchId || 1;
    },
    clearWatch: function(id) {
        this._watchCleared = true;
    },
    _simulateSuccess: function(lat, lng, accuracy) {
        if (this._callbacks.currentSuccess) {
            this._callbacks.currentSuccess({
                coords: {
                    latitude: lat,
                    longitude: lng,
                    accuracy: accuracy || 50
                },
                timestamp: Date.now()
            });
        }
    },
    _simulateError: function(code) {
        if (this._callbacks.currentError) {
            this._callbacks.currentError({
                code: code,
                message: code === 1 ? 'Permission denied' : 
                        code === 2 ? 'Position unavailable' : 
                        'Timeout'
            });
        }
    },
    _simulateWatchUpdate: function(lat, lng, accuracy) {
        if (this._callbacks.watchSuccess) {
            this._callbacks.watchSuccess({
                coords: {
                    latitude: lat,
                    longitude: lng,
                    accuracy: accuracy || 50
                },
                timestamp: Date.now()
            });
        }
    },
    _reset: function() {
        this._callbacks = {};
        this._lastOptions = null;
        this._watchOptions = null;
        this._watchCleared = false;
        this._watchId = 1;
    },
    _disable: function() {
        // Simulate browser without geolocation support
        Object.defineProperty(globalThis, 'navigator', {
            configurable: true, writable: true, value: {}
        });
    },
    _enable: function() {
        Object.defineProperty(globalThis, 'navigator', {
            configurable: true, writable: true, value: { geolocation: this }
        });
    }
};

Object.defineProperty(globalThis, 'navigator', {
    configurable: true, writable: true,
    value: { geolocation: geolocationMock }
});

// Mock Leaflet library
global.L = {
    marker: function(coords, options) {
        return {
            _coords: coords,
            _options: options,
            _addedToMap: false,
            setLatLng: function(newCoords) {
                this._coords = newCoords;
            },
            addTo: function(map) {
                this._addedToMap = true;
                return this;
            },
            remove: function() {
                this._removed = true;
            },
            getLatLng: function() {
                return { lat: this._coords[0], lng: this._coords[1] };
            }
        };
    },
    circle: function(coords, options) {
        return {
            _coords: coords,
            _options: options,
            _addedToMap: false,
            setLatLng: function(newCoords) {
                this._coords = newCoords;
            },
            setRadius: function(radius) {
                this._options.radius = radius;
            },
            addTo: function(map) {
                this._addedToMap = true;
                return this;
            },
            remove: function() {
                this._removed = true;
            }
        };
    },
    icon: function(options) {
        return { _options: options, _isIcon: true };
    },
    map: function(containerId, options) {
        return {
            _containerId: containerId,
            _options: options,
            _center: null,
            _zoom: null,
            _layers: [],
            setView: function(coords, zoom) {
                this._center = coords;
                this._zoom = zoom;
                return this;
            },
            flyTo: function(lat, lng, zoom) {
                this._center = [lat, lng];
                this._zoom = zoom;
            },
            addLayer: function(layer) {
                this._layers.push(layer);
            },
            removeLayer: function(layer) {
                const idx = this._layers.indexOf(layer);
                if (idx > -1) this._layers.splice(idx, 1);
            },
            hasLayer: function(layer) {
                return this._layers.includes(layer);
            }
        };
    }
};

// Mock state management
const mockState = {
    _state: {
        userLocation: null,
        viewMode: 'all',
        destinations: [],
        activeCategory: 'all',
        selectedId: null,
        mapReady: false,
        bottomsheet: 'hidden'
    },
    setState: function(updates) {
        this._state = { ...this._state, ...updates };
        this._lastUpdate = updates;
    },
    getState: function() {
        return { ...this._state };
    },
    _reset: function() {
        this._state = {
            userLocation: null,
            viewMode: 'all',
            destinations: [],
            activeCategory: 'all',
            selectedId: null,
            mapReady: false,
            bottomsheet: 'hidden'
        };
        this._lastUpdate = null;
    }
};

// Mock map engine
const mockMapEngine = {
    _map: null,
    getMap: function() {
        if (!this._map) {
            this._map = L.map('map', {});
        }
        return this._map;
    },
    flyTo: function(lat, lng, zoom) {
        if (this._map) {
            this._map.flyTo(lat, lng, zoom);
        }
        this._lastFlyTo = { lat, lng, zoom };
    },
    _reset: function() {
        this._map = null;
        this._lastFlyTo = null;
    }
};

// Mock utilities
const mockUtils = {
    _toasts: [],
    _announcements: [],
    toast: function(message) {
        this._toasts.push(message);
    },
    announce: function(message) {
        this._announcements.push(message);
    },
    distanceMeters: function(lat1, lng1, lat2, lng2) {
        // Haversine formula
        const R = 6371000; // Earth radius in meters
        const toRad = (deg) => deg * Math.PI / 180;
        const dLat = toRad(lat2 - lat1);
        const dLng = toRad(lng2 - lng1);
        const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                  Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
                  Math.sin(dLng/2) * Math.sin(dLng/2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
        return R * c;
    },
    _reset: function() {
        this._toasts = [];
        this._announcements = [];
    }
};

// Mock activity log
const mockActivityLog = {
    _events: [],
    logEvent: function(type, data) {
        this._events.push({
            type,
            timestamp: new Date().toISOString(),
            ...data
        });
    },
    getEvents: function() {
        return [...this._events];
    },
    _reset: function() {
        this._events = [];
    }
};

// Mock nearby mode
const mockNearbyMode = {
    _entered: false,
    _exited: false,
    _lastOptions: null,
    _nearbyDestinations: [],
    _radiusCircle: null,
    enterNearbyMode: function(options) {
        this._entered = true;
        this._lastOptions = options;
        const state = mockState.getState();
        const userLoc = state.userLocation;
        if (userLoc) {
            // Filter destinations within 2km
            this._nearbyDestinations = state.destinations.filter(dest => {
                const dist = mockUtils.distanceMeters(
                    userLoc.lat, userLoc.lng,
                    dest.latitude, dest.longitude
                );
                return dist <= 2000;
            });
            
            // Sort by distance
            this._nearbyDestinations.sort((a, b) => {
                const distA = mockUtils.distanceMeters(userLoc.lat, userLoc.lng, a.latitude, a.longitude);
                const distB = mockUtils.distanceMeters(userLoc.lat, userLoc.lng, b.latitude, b.longitude);
                return distA - distB;
            });
            
            // Log event
            mockActivityLog.logEvent('nearby_mode', {
                description: `Mode nearby aktif (${this._nearbyDestinations.length} destinasi dalam 2km)`,
                nearbyCount: this._nearbyDestinations.length,
                radiusMeters: 2000
            });
            
            // Show toast if not silent
            if (!options || !options.silent) {
                mockUtils.toast(`${this._nearbyDestinations.length} destinasi dalam radius 2km`);
            }
            
            // Create radius circle overlay
            this._radiusCircle = L.circle([userLoc.lat, userLoc.lng], {
                radius: 2000,
                color: '#4CAF50',
                fillOpacity: 0.1
            });
        }
    },
    exitNearbyMode: function() {
        this._exited = true;
        this._nearbyDestinations = [];
        this._radiusCircle = null;
    },
    getNearbyDestinations: function() {
        return [...this._nearbyDestinations];
    },
    _reset: function() {
        this._entered = false;
        this._exited = false;
        this._lastOptions = null;
        this._nearbyDestinations = [];
        this._radiusCircle = null;
    }
};

// Mock data loading
const mockDataLoader = {
    _destinations: [],
    _stops: [],
    _routes: [],
    loadAll: async function() {
        // Simulate loading data
        await new Promise(resolve => setTimeout(resolve, 10));
        mockState.setState({ 
            destinations: this._destinations,
            mapReady: true 
        });
    },
    setDestinations: function(destinations) {
        this._destinations = destinations;
    },
    _reset: function() {
        this._destinations = [];
        this._stops = [];
        this._routes = [];
    }
};

// ============================================================================
// Test Runner
// ============================================================================

let passed = 0;
let failed = 0;
let testSuite = '';

function describe(name, fn) {
    console.log(`\n${name}`);
    console.log('='.repeat(60));
    testSuite = name;
    fn();
}

function test(name, fn) {
    try {
        fn();
        console.log(`  ✓ ${name}`);
        passed++;
    } catch (error) {
        console.error(`  ✗ ${name}`);
        console.error(`    ${error.message}`);
        if (error.stack) {
            console.error(`    ${error.stack.split('\n')[1]}`);
        }
        failed++;
    }
}

function assert(condition, message) {
    if (!condition) {
        throw new Error(message || 'Assertion failed');
    }
}

function assertEquals(actual, expected, message) {
    if (actual !== expected) {
        throw new Error(message || `Expected ${expected}, got ${actual}`);
    }
}

function assertDeepEquals(actual, expected, message) {
    const actualStr = JSON.stringify(actual);
    const expectedStr = JSON.stringify(expected);
    if (actualStr !== expectedStr) {
        throw new Error(message || `Expected ${expectedStr}, got ${actualStr}`);
    }
}

function assertContains(array, item, message) {
    if (!array.includes(item)) {
        throw new Error(message || `Expected array to contain ${item}`);
    }
}

function assertGreaterThan(actual, threshold, message) {
    if (actual <= threshold) {
        throw new Error(message || `Expected ${actual} > ${threshold}`);
    }
}

function assertLessThanOrEqual(actual, threshold, message) {
    if (actual > threshold) {
        throw new Error(message || `Expected ${actual} <= ${threshold}`);
    }
}

// Reset all mocks before each test
function beforeEach() {
    geolocationMock._reset();
    geolocationMock._enable();
    mockState._reset();
    mockMapEngine._reset();
    mockUtils._reset();
    mockActivityLog._reset();
    mockNearbyMode._reset();
    mockDataLoader._reset();
    document._reset();
}

// ============================================================================
// Test Helper Functions
// ============================================================================

function createTestDestinations() {
    // User location: Solo city center (-7.5733936, 110.8263087)
    return [
        {
            id: 'dest1',
            name: 'Keraton Surakarta',
            latitude: -7.5750,
            longitude: 110.8250,
            // Distance: ~200m from user
        },
        {
            id: 'dest2',
            name: 'Pasar Klewer',
            latitude: -7.5800,
            longitude: 110.8300,
            // Distance: ~850m from user
        },
        {
            id: 'dest3',
            name: 'Museum Radya Pustaka',
            latitude: -7.5650,
            longitude: 110.8200,
            // Distance: ~1.1km from user
        },
        {
            id: 'dest4',
            name: 'Taman Balekambang',
            latitude: -7.5500,
            longitude: 110.8400,
            // Distance: ~2.8km from user (OUTSIDE 2km)
        },
        {
            id: 'dest5',
            name: 'Solo Paragon',
            latitude: -7.5900,
            longitude: 110.8500,
            // Distance: ~3.5km from user (OUTSIDE 2km)
        }
    ];
}

function simulateBootstrap() {
    // Simulate the bootstrap sequence
    mockMapEngine.getMap(); // Initialize map
    mockState.setState({ mapReady: true });
}

// ============================================================================
// Integration Tests
// ============================================================================

describe('Integration Test Infrastructure', () => {
    test('Mock geolocation API is available', () => {
        beforeEach();
        assert(navigator.geolocation !== undefined, 'Geolocation should be defined');
        assert(typeof navigator.geolocation.getCurrentPosition === 'function', 
            'getCurrentPosition should be a function');
    });

    test('Mock Leaflet is available', () => {
        beforeEach();
        assert(L !== undefined, 'Leaflet should be defined');
        assert(typeof L.marker === 'function', 'L.marker should be a function');
        assert(typeof L.circle === 'function', 'L.circle should be a function');
    });

    test('Mock state management works', () => {
        beforeEach();
        mockState.setState({ userLocation: { lat: -7.5, lng: 110.8, accuracy: 50 } });
        const state = mockState.getState();
        assert(state.userLocation !== null, 'User location should be set');
        assertEquals(state.userLocation.lat, -7.5, 'Latitude should match');
    });

    test('Mock utils toast works', () => {
        beforeEach();
        mockUtils.toast('Test message');
        assertEquals(mockUtils._toasts.length, 1, 'Should have 1 toast');
        assertEquals(mockUtils._toasts[0], 'Test message', 'Toast message should match');
    });

    test('Mock activity log works', () => {
        beforeEach();
        mockActivityLog.logEvent('test_event', { description: 'Test' });
        assertEquals(mockActivityLog._events.length, 1, 'Should have 1 event');
        assertEquals(mockActivityLog._events[0].type, 'test_event', 'Event type should match');
    });

    test('Mock data loader works', () => {
        beforeEach();
        const destinations = createTestDestinations();
        mockDataLoader.setDestinations(destinations);
        assert(mockDataLoader._destinations.length === 5, 'Should have 5 destinations');
    });

    test('Mock DOM works', () => {
        beforeEach();
        const btn = document.createElement('button');
        btn.setAttribute('id', 'test-btn');
        document._registerElement('test-btn', btn);
        const found = document.getElementById('test-btn');
        assert(found !== null, 'Should find registered element');
    });

    test('Distance calculation is accurate', () => {
        beforeEach();
        // Distance from Solo center to Keraton (nearby test data)
        const dist = mockUtils.distanceMeters(-7.5733936, 110.8263087, -7.5750, 110.8250);
        assertGreaterThan(dist, 150, 'Distance should be > 150m');
        assertLessThanOrEqual(dist, 250, 'Distance should be <= 250m');
    });

    test('Reset functions work', () => {
        beforeEach();
        mockUtils.toast('Test');
        mockActivityLog.logEvent('test', {});
        beforeEach(); // Reset again
        assertEquals(mockUtils._toasts.length, 0, 'Toasts should be cleared');
        assertEquals(mockActivityLog._events.length, 0, 'Events should be cleared');
    });
});

describe('Mock Geolocation Behavior', () => {
    test('Can simulate successful geolocation', () => {
        beforeEach();
        let receivedPosition = null;
        navigator.geolocation.getCurrentPosition(
            (pos) => { receivedPosition = pos; },
            (err) => {}
        );
        geolocationMock._simulateSuccess(-7.5733936, 110.8263087, 50);
        assert(receivedPosition !== null, 'Should receive position');
        assertEquals(receivedPosition.coords.latitude, -7.5733936, 'Latitude should match');
        assertEquals(receivedPosition.coords.accuracy, 50, 'Accuracy should match');
    });

    test('Can simulate geolocation error', () => {
        beforeEach();
        let receivedError = null;
        navigator.geolocation.getCurrentPosition(
            (pos) => {},
            (err) => { receivedError = err; }
        );
        geolocationMock._simulateError(1); // Permission denied
        assert(receivedError !== null, 'Should receive error');
        assertEquals(receivedError.code, 1, 'Error code should be 1');
    });

    test('Can simulate watch position updates', () => {
        beforeEach();
        let updateCount = 0;
        navigator.geolocation.watchPosition(
            (pos) => { updateCount++; },
            (err) => {}
        );
        geolocationMock._simulateWatchUpdate(-7.5733936, 110.8263087, 50);
        geolocationMock._simulateWatchUpdate(-7.5734936, 110.8264087, 55);
        assertEquals(updateCount, 2, 'Should receive 2 updates');
    });

    test('Can disable geolocation support', () => {
        beforeEach();
        geolocationMock._disable();
        assert(navigator.geolocation === undefined, 'Geolocation should be undefined');
    });

    test('Captures geolocation options', () => {
        beforeEach();
        navigator.geolocation.getCurrentPosition(
            (pos) => {},
            (err) => {},
            { enableHighAccuracy: true, timeout: 10000 }
        );
        assert(geolocationMock._lastOptions !== null, 'Should capture options');
        assertEquals(geolocationMock._lastOptions.enableHighAccuracy, true, 
            'High accuracy should be enabled');
        assertEquals(geolocationMock._lastOptions.timeout, 10000, 
            'Timeout should be 10000');
    });
});

describe('Mock Nearby Mode Behavior', () => {
    test('Filters destinations within 2km radius', () => {
        beforeEach();
        const destinations = createTestDestinations();
        mockDataLoader.setDestinations(destinations);
        mockState.setState({ 
            destinations,
            userLocation: { lat: -7.5733936, lng: 110.8263087, accuracy: 50 }
        });
        
        mockNearbyMode.enterNearbyMode({ silent: false });
        
        const nearby = mockNearbyMode.getNearbyDestinations();
        assertEquals(nearby.length, 3, 'Should have 3 nearby destinations (within 2km)');
        
        // Verify the far ones are excluded
        const ids = nearby.map(d => d.id);
        assertContains(ids, 'dest1', 'Keraton should be included');
        assertContains(ids, 'dest2', 'Pasar Klewer should be included');
        assertContains(ids, 'dest3', 'Museum should be included');
        assert(!ids.includes('dest4'), 'Taman Balekambang should be excluded');
        assert(!ids.includes('dest5'), 'Solo Paragon should be excluded');
    });

    test('Sorts destinations by distance', () => {
        beforeEach();
        const destinations = createTestDestinations();
        mockDataLoader.setDestinations(destinations);
        mockState.setState({ 
            destinations,
            userLocation: { lat: -7.5733936, lng: 110.8263087, accuracy: 50 }
        });
        
        mockNearbyMode.enterNearbyMode({ silent: false });
        
        const nearby = mockNearbyMode.getNearbyDestinations();
        assertEquals(nearby[0].id, 'dest1', 'Closest destination should be first (Keraton)');
    });

    test('Shows toast with count when not silent', () => {
        beforeEach();
        const destinations = createTestDestinations();
        mockDataLoader.setDestinations(destinations);
        mockState.setState({ 
            destinations,
            userLocation: { lat: -7.5733936, lng: 110.8263087, accuracy: 50 }
        });
        
        mockNearbyMode.enterNearbyMode({ silent: false });
        
        assert(mockUtils._toasts.length > 0, 'Should show toast');
        assert(mockUtils._toasts[0].includes('3 destinasi'), 'Toast should mention count');
    });

    test('Logs nearby_mode event', () => {
        beforeEach();
        const destinations = createTestDestinations();
        mockDataLoader.setDestinations(destinations);
        mockState.setState({ 
            destinations,
            userLocation: { lat: -7.5733936, lng: 110.8263087, accuracy: 50 }
        });
        
        mockNearbyMode.enterNearbyMode({ silent: false });
        
        const events = mockActivityLog.getEvents();
        const nearbyEvent = events.find(e => e.type === 'nearby_mode');
        assert(nearbyEvent !== undefined, 'Should log nearby_mode event');
        assertEquals(nearbyEvent.nearbyCount, 3, 'Event should contain correct count');
        assertEquals(nearbyEvent.radiusMeters, 2000, 'Event should contain 2000m radius');
    });

    test('Creates 2km radius circle overlay', () => {
        beforeEach();
        const destinations = createTestDestinations();
        mockDataLoader.setDestinations(destinations);
        mockState.setState({ 
            destinations,
            userLocation: { lat: -7.5733936, lng: 110.8263087, accuracy: 50 }
        });
        
        mockNearbyMode.enterNearbyMode({ silent: false });
        
        assert(mockNearbyMode._radiusCircle !== null, 'Should create radius circle');
        assertEquals(mockNearbyMode._radiusCircle._options.radius, 2000, 
            'Radius should be 2000m');
    });
});

describe('Mock Leaflet Marker and Circle', () => {
    test('Can create and position marker', () => {
        beforeEach();
        const marker = L.marker([-7.5733936, 110.8263087], { 
            icon: L.icon({ iconUrl: 'test.png' }),
            zIndexOffset: 2000 
        });
        assert(marker !== null, 'Should create marker');
        assertEquals(marker._coords[0], -7.5733936, 'Marker latitude should match');
        assertEquals(marker._options.zIndexOffset, 2000, 'zIndexOffset should match');
    });

    test('Can update marker position', () => {
        beforeEach();
        const marker = L.marker([-7.5733936, 110.8263087], {});
        marker.setLatLng([-7.5800, 110.8300]);
        assertEquals(marker._coords[0], -7.5800, 'Updated latitude should match');
        assertEquals(marker._coords[1], 110.8300, 'Updated longitude should match');
    });

    test('Can create accuracy circle with radius', () => {
        beforeEach();
        const circle = L.circle([-7.5733936, 110.8263087], {
            radius: 50,
            color: '#2f9cf4'
        });
        assert(circle !== null, 'Should create circle');
        assertEquals(circle._options.radius, 50, 'Radius should be 50');
        assertEquals(circle._options.color, '#2f9cf4', 'Color should match');
    });

    test('Can remove marker', () => {
        beforeEach();
        const marker = L.marker([-7.5733936, 110.8263087], {});
        marker.remove();
        assert(marker._removed === true, 'Marker should be marked as removed');
    });
});

// ============================================================================
// Test Results
// ============================================================================

console.log('\n' + '='.repeat(60));
console.log(`Test Results: ${passed} passed, ${failed} failed`);
console.log('='.repeat(60));

if (failed === 0) {
    console.log('✅ All integration test infrastructure tests passed!');
    console.log('\nThe integration test infrastructure is ready for use.');
    console.log('Next steps:');
    console.log('  - Implement actual integration tests for bootstrap flow');
    console.log('  - Test error recovery scenarios');
    console.log('  - Test continuous position tracking');
    console.log('  - Test manual button behavior after auto-locate');
    process.exit(0);
} else {
    console.log('❌ Some infrastructure tests failed!');
    console.log('Fix the infrastructure before writing integration tests.');
    process.exit(1);
}
