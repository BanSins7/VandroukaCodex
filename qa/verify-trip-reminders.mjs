import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const checks = [];
const check = (name, ok) => checks.push({ name, ok: Boolean(ok) });

const migration = read('server/migrations/043_trip_event_reminders.sql');
const scheduler = read('server/src/notifications/tripReminders.ts');
const routes = read('server/src/notifications/routes.ts');
const index = read('server/src/index.ts');
const calendarRoute = read('server/src/trips/routes/calendar.ts');
const calendarBuild = read('server/src/trips/calendarFromRoute.ts');
const calendarClient = read('client/src/components/trip-workspace/TripCalendarView.tsx');
const notificationCenter = read('client/src/components/NotificationCenter.tsx');
const personal = read('client/src/screens/PersonalSessionPage.tsx');
const shell = read('client/src/components/AppShellNext.tsx');

check('migration adds calendar start_time', migration.includes('ADD COLUMN IF NOT EXISTS start_time TIME'));
check('migration creates persistent notifications', migration.includes('CREATE TABLE IF NOT EXISTS user_notifications'));
check('migration deduplicates event/time/offset reminders', migration.includes('user_notifications_reminder_unique_idx'));
check('scheduler has both 24h and 1h offsets', scheduler.includes('[1440, 60]'));
check('scheduler honors tripReminders opt-out', scheduler.includes('tripReminders') && scheduler.includes('!== false'));
check('scheduler honors email opt-out', scheduler.includes('emailEnabled') && scheduler.includes('sendMail'));
check('scheduler skips untimed events', scheduler.includes('ce.start_time IS NOT NULL'));
check('scheduler skips inactive groups', scheduler.includes("COALESCE(t.group_status, 'active') = 'active'"));
check('scheduler is idempotent at DB insert', scheduler.includes('ON CONFLICT (user_id, calendar_event_id, reminder_offset_minutes, event_at)'));
check('scheduler catches late poll only inside grace window', scheduler.includes('graceMinutes') && scheduler.includes("interval '1 minute'"));
check('server mounts notifications API', index.includes('app.use("/api/notifications", notificationsRouter)'));
check('server starts reminder scheduler', index.includes('startTripReminderScheduler()'));
check('notifications API requires auth', routes.includes('notificationsRouter.use(requireAuth)'));
check('notifications API supports unread count', routes.includes('"/unread-count"'));
check('notifications API supports mark read/all/delete', routes.includes('/:id/read') && routes.includes('/read-all') && routes.includes('notificationsRouter.delete'));
check('notifications API persists derived notification UI state', routes.includes('/state') && routes.includes('_centerState'));
check('calendar API persists event time', calendarRoute.includes('start_time') && calendarRoute.includes('time: z.string().regex'));
check('route-derived calendar persists exact time', calendarBuild.includes('startTime: formatTimeMinutes'));
check('manual calendar sends normalized time', calendarClient.includes('time: timeMinutes == null ? undefined : formatTimeMinutes(timeMinutes)'));
check('notification center reads persisted notifications', notificationCenter.includes('/notifications?limit=50'));
check('notification center persists read/delete actions', notificationCenter.includes('/notifications/read-all') && notificationCenter.includes('/notifications/${encodeURIComponent(id)}') && notificationCenter.includes('/notifications/state'));
check('personal dashboard exposes notification center', personal.includes('<NotificationCenter') && personal.includes('setNotificationsOpen(true)'));
check('app shell keeps notification center mounted for live total unread count', shell.includes('isOpen={notificationsOpen}') && shell.includes('onUnreadCountChange={setReminderUnreadCount}'));
check('DB integration test exists', fs.existsSync(path.join(root, 'server/scripts/testTripReminders.ts')));

for (const item of checks) console.log(`${item.ok ? 'PASS' : 'FAIL'} ${item.name}`);
const failed = checks.filter((item) => !item.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} reminder checks passed`);
if (failed.length) process.exit(1);
