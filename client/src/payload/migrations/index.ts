import * as migration_20260714_225551_payload_admin_foundation from './20260714_225551_payload_admin_foundation';
import * as migration_20260714_230000_payload_admin_compat from './20260714_230000_payload_admin_compat';

export const migrations = [
  {
    up: migration_20260714_225551_payload_admin_foundation.up,
    down: migration_20260714_225551_payload_admin_foundation.down,
    name: '20260714_225551_payload_admin_foundation'
  },
  {
    up: migration_20260714_230000_payload_admin_compat.up,
    down: migration_20260714_230000_payload_admin_compat.down,
    name: '20260714_230000_payload_admin_compat'
  },
];
