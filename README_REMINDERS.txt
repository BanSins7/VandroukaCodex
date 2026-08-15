Vandrouka — trip reminders 24h / 1h

Implemented:
- calendar events persist exact HH:mm when available;
- migration 043 adds calendar start_time and persistent user_notifications;
- background scheduler checks once per minute;
- 24h and 1h reminders are idempotent (no duplicates after restart/multiple runs);
- tripReminders=false disables reminders;
- email=false disables email while keeping the in-app reminder;
- reminders appear in NotificationCenter and persist read/delete state;
- personal dashboard now exposes the notification center;
- optional email is sent when configured and enabled;
- DB integration test does not send external email.

After copying over C:\vandrouka:

1) Static verification:
   cd C:\vandrouka
   node qa\verify-trip-reminders.mjs
   Expected: 23/23 reminder checks passed

2) Apply DB migration and integration test:
   cd C:\vandrouka\server
   npm run migrate
   npm run test:trip-reminders
   Expected: 5/5 trip reminder integration checks passed

3) Build server:
   npm run build

4) Build client:
   cd C:\vandrouka\client
   npm run check:i18n
   npm run build:prod

Optional env:
TRIP_REMINDERS_ENABLED=true
TRIP_REMINDER_TIMEZONE=Europe/Minsk
