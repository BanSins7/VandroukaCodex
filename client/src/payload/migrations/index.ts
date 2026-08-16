import * as migration_20260714_225551_payload_admin_foundation from './20260714_225551_payload_admin_foundation';
import * as migration_20260714_230000_payload_admin_compat from './20260714_230000_payload_admin_compat';
import * as migration_20260723_141312_cms_content_collections from './20260723_141312_cms_content_collections';
import * as migration_20260816_080000_pages_publishing_seo from './20260816_080000_pages_publishing_seo';

export const migrations = [
  {
    up: migration_20260714_225551_payload_admin_foundation.up,
    down: migration_20260714_225551_payload_admin_foundation.down,
    name: '20260714_225551_payload_admin_foundation',
  },
  {
    up: migration_20260714_230000_payload_admin_compat.up,
    down: migration_20260714_230000_payload_admin_compat.down,
    name: '20260714_230000_payload_admin_compat',
  },
  {
    up: migration_20260723_141312_cms_content_collections.up,
    down: migration_20260723_141312_cms_content_collections.down,
    name: '20260723_141312_cms_content_collections'
  },
  {
    up: migration_20260816_080000_pages_publishing_seo.up,
    down: migration_20260816_080000_pages_publishing_seo.down,
    name: '20260816_080000_pages_publishing_seo',
  },
];
