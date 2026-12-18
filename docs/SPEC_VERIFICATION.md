# TFS spec verification

Date: 2026-12-07

Only newly verified tasks are checked. Pre-existing completed tasks were not reset.

## Evidence

- 121 JS tests passed across geolocation, route/share, state, chatbot, and HalteStops suites.
- 27 Python tests passed, including isolated localhost PHP API with forced database connection failure and KRL CSV validation.
- Real Chrome smoke passed at desktop and mobile viewport; actual UI/bootstrap with mocked OSRM and geolocation.
- map-location.js coverage: 94.29% lines, 92.19% branches, 100% functions.

## Decisions / limitations

- Auto-locate loading behavior follows design.md and tasks.md (no automatic button loading); requirements.md 1.5-1.6 conflict. Manual locate still shows loading.
- WhatsApp opens an initially blank window, clears opener and navigates, rather than using a direct noopener call whose return value can be null even when successful.
- Actual iOS/Android apps, screen reader voice output, full keyboard navigation, real Gemini/OSRM and live DB-vs-JSON parity not certified. External responses are mocked; PHP fallback is tested against isolated DB failure. No production DB writes.
- Final auto-locate checkpoint left open because full console-warning and manual review acceptance were not exhaustively verified.
- Existing activity logger stores location information: review privacy/consent before public deployment.

## Re-run

```powershell
node --test test/test-route-share-unit.js test/test-route-share-integration.js test/test-route-share-live.cjs test/test-halte-live.cjs test/test-state-live.cjs test/test-frontend-functional-live.cjs KotaSolo_Map/test/test-auto-locate.js KotaSolo_Map/test/test-auto-locate-integration.js KotaSolo_Map/test/test-auto-locate-live.cjs test/test-browser-smoke.cjs
python -m unittest discover -s test -p "test_*.py" -v
```

## Remaining tasks

### auto-locate-nearby-destinations: 24 newly checked; 1 remain

- 25. Final checkpoint - All tests pass, code reviewed

### functional-issues-verification: 29 newly checked; 6 remain

- 2.1 Write integration tests for database fallback
- 5.1 Write unit tests for knowledge loading
- 19.1 Write property test for route bounds
- 39.1 Write integration tests for fallback equivalence
- 39.2 Write property test for fallback equivalence
- 42.1 Write integration tests for KRL pipeline

### integrate-route-share-buttons: 58 newly checked; 39 remain

- 7.1.1 Write accessibility test: Route button aria-label announced by screen reader
- 7.1.4 Write accessibility test: Transport modes announced as list
- 7.1.5 Write accessibility test: Result panel region identified by screen reader
- 7.2.2 Write accessibility test: Share success toast announced to screen readers
- 7.2.3 Write accessibility test: Clipboard button (if shown) is keyboard-activatable
- 7.2.4 Write accessibility test: Share text readable by screen readers (no special characters)
- 8.1.1 Write integration test (mobile viewport): Route button click scrolls map into view
- 8.1.3 Write mobile test: Touch target sizes >= 48x48px (manual inspection)
- 8.2.1 Write mobile integration test: Web Share API triggered on iOS/Android
- 8.2.2 Write mobile integration test: WhatsApp fallback opens app on mobile
- 8.2.3 Write mobile integration test: Clipboard fallback works on mobile browser
- 8.2.4 Write mobile test: Toast visible on small viewport (manual inspection)
- 9.2.2 Write full route flow tests (10 tests)
- 9.2.4 Write state preservation tests (4 tests)
- 9.2.5 Write transit integration tests (4 tests)
- 9.3.1 Write share button flow tests (7 tests)
- 9.3.2 Write Web Share API tests (4 tests)
- 9.3.3 Write WhatsApp fallback tests (5 tests)
- 9.3.4 Write Clipboard fallback tests (4 tests)
- 9.3.5 Write error scenario tests (5 tests)
- 9.3.6 Write accessibility tests (4 tests)
- 9.4.2 Write mobile route button tests (5 tests)
- 9.4.3 Write mobile share button tests (5 tests)
- 9.4.4 Write mobile responsiveness tests (5 tests)
- Click Route button → Map scrolls into view ✓
- All buttons have ≥ 48x48px tap targets ✓
- Fares and totals visible without scrolling ✓
- Click Share button → Web Share API / WhatsApp / Clipboard works ✓
- Toast visible and dismissible ✓
- Enable screen reader (NVDA, JAWS, VoiceOver)
- Route button aria-label announced ✓
- Toast messages announced ✓
- Result panel identified as region ✓
- Transport modes announced as list ✓
- Share button aria-label announced ✓
- No keyboard traps ✓
- All functionality accessible via keyboard only (Tab, Enter, Space) ✓
- Transit stops visualization unchanged ✓
- Existing share (WhatsApp-only) still works ✓
