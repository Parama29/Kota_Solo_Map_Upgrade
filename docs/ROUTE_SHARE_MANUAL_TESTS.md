# Route/share physical-device acceptance checklist

The automated tests use actual production JS with controlled APIs, plus real Chrome at 1280x800 and 375x812. These are not equivalent to physical-device acceptance.

- [ ] Android Chrome: native Web Share opens, cancel does not open WhatsApp.
- [ ] iOS Safari: native Web Share opens, cancel does not open WhatsApp.
- [ ] Android/iOS: WhatsApp link opens app when installed.
- [ ] Mobile clipboard permission granted/denied: copy succeeds or manual panel appears.
- [ ] Small viewport: toast visible, dismissible; inspect all route/share controls for 48x48 targets.
- [ ] Route button scrolls map into view on actual mobile; check fares/totals and orientation.
- [ ] NVDA/JAWS/VoiceOver: Route and Share announce destination; results announce region and mode list.
- [ ] Screen reader: toast announced without stealing focus; keyboard-only navigation, no traps.
- [ ] Verify transit stop visuals and legacy WhatsApp-only behavior manually.

Use a synthetic/test location or the device's location only with explicit browser permission. Do not use personal location in automated test fixtures.
