import * as migration_20260714_225551_payload_admin_foundation from './20260714_225551_payload_admin_foundation';
import * as migration_20260714_230000_payload_admin_compat from './20260714_230000_payload_admin_compat';
import * as migration_20260723_141312_cms_content_collections from './20260723_141312_cms_content_collections';
import * as migration_20260816_080000_pages_publishing_seo from './20260816_080000_pages_publishing_seo';
import * as migration_20260824_090000_cms_site_content_calendar from './20260824_090000_cms_site_content_calendar';
import * as migration_20260824_110000_cms_finish_admin_auth from './20260824_110000_cms_finish_admin_auth';
import * as migration_20260824_150000_events_document_import from './20260824_150000_events_document_import';
import * as migration_20260825_120000_remove_legacy_2fa from './20260825_120000_remove_legacy_2fa';
import * as migration_20261004_080000_cms_completeness from './20261004_080000_cms_completeness';
import * as migration_20261007_120000_admin_auth_schema_contract from './20261007_120000_admin_auth_schema_contract';

import * as migration_20261011_080000_blog_localization from './20261011_080000_blog_localization';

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
  {
    up: migration_20260824_090000_cms_site_content_calendar.up,
    down: migration_20260824_090000_cms_site_content_calendar.down,
    name: '20260824_090000_cms_site_content_calendar',
  },
  {
    up: migration_20260824_110000_cms_finish_admin_auth.up,
    down: migration_20260824_110000_cms_finish_admin_auth.down,
    name: '20260824_110000_cms_finish_admin_auth',
  },
  {
    up: migration_20260824_150000_events_document_import.up,
    down: migration_20260824_150000_events_document_import.down,
    name: '20260824_150000_events_document_import',
  },
  {
    up: migration_20260825_120000_remove_legacy_2fa.up,
    down: migration_20260825_120000_remove_legacy_2fa.down,
    name: '20260825_120000_remove_legacy_2fa',
  },
  {
    up: migration_20261004_080000_cms_completeness.up,
    down: migration_20261004_080000_cms_completeness.down,
    name: '20261004_080000_cms_completeness',
  },
  {
    up: migration_20261007_120000_admin_auth_schema_contract.up,
    down: migration_20261007_120000_admin_auth_schema_contract.down,
    name: '20261007_120000_admin_auth_schema_contract',
  },
  {
    up: migration_20261011_080000_blog_localization.up,
    down: migration_20261011_080000_blog_localization.down,
    name: '20261011_080000_blog_localization',
  },
];
