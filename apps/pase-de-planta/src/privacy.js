export const PRIVACY_NOTICE_VERSION = 'pase-pruebas-2026-12-25-v1';

export const validPrivacySession = value =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

export const privacyRecordId = (userId, sessionId) => userId + '.' + sessionId;
