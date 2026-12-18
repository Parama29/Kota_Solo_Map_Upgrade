/**
 * Solo Explorer — Centralised Configuration
 */

export const CONFIG = {
  api: {
    base: '..',
    destinations: '/data/destinations.json',
    stops:        '/data/stops.json',
    krlStations:  '/data/krl/stations.json',
    krlSchedule:  '/data/krl/schedule.json',
  },

  map: {
    center: [-7.5670, 110.8300],
    zoom: 13,
    minZoom: 10,
    maxZoom: 19,
    // Diperluas ke barat/selatan supaya stasiun KRL Yogyakarta-Klaten ikut terjangkau.
    maxBounds: [[-7.86, 110.30], [-7.40, 111.00]],
    maxBoundsViscosity: 0.7
  },

  tile: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19
  },

  markers: {
    stopMinZoom: 13,
    krlStopMinZoom: 0, // stasiun KRL tersebar 50 km, jadi tampil di semua zoom
  },

  krl: {
    color: '#2b6fa3',
    dash: '10 10'
  },

  storage: {
    theme: 'solo-explorer:theme',
    favorites: 'solo-explorer:favorites'
  },

  categories: {
    all:        { label: 'Semua',      icon: 'map' },
    religi:     { label: 'Religi',     icon: 'mosque' },
    sejarah:    { label: 'Sejarah',    icon: 'landmark' },
    belanja:    { label: 'Belanja',    icon: 'shopping-bag' },
    experience: { label: 'Experience', icon: 'sparkles' }
  },

    routeColors: {
      '1':   '#0088c3', // Biru
      '2':   '#fb8a17', // Oranye terang
      '3':   '#e2af79', // Krem / coklat muda
      '4':   '#9bba3b', // Hijau lime
      '5':   '#9f91c6', // Ungu muda (lavender)
      '6':   '#10b981', // Hijau Tosca (fallback untuk 6)
      'F7':  '#96393f', // Marun
      'F8':  '#5c4273', // Ungu tua
      'F9':  '#41b7b6', // Teal
      'F10': '#e49535', // Oranye muda
      'F12': '#d33739', // Merah
      'S1':  '#a14f23', // Coklat
      'S2':  '#548f45', // Hijau tua
    },

  requestTimeoutMs: 12000,
  searchDebounceMs: 220,

  /* === Activity Log (server sync) === */
  log: {
    endpoint: './api/log.php',
    // Keep diagnostics local until server logging is deliberately configured.
    syncEnabled: false,
    token: '',
    flushIntervalMs: 60000,
    flushOnCount: 20,
    maxLocalBuffer: 500,
    minSyncIntervalMs: 15000
  }
};

export const ENDPOINTS = {
  destinations: CONFIG.api.base + CONFIG.api.destinations,
  stops:        CONFIG.api.base + CONFIG.api.stops,
  krlStations:  CONFIG.api.base + CONFIG.api.krlStations,
  krlSchedule:  CONFIG.api.base + CONFIG.api.krlSchedule,
};
