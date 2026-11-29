const production = {
  url: 'https://seccglhfnotgwyoztdsh.supabase.co',
  anonKey: 'sb_publishable_BVLJjaRsMQhQQF9J7_g3Jw_7WCC8vHf',
};

const staging = { url: '', anonKey: '' };

const backend = __DEV__ && staging.url !== '' ? staging : production;

export const SUPABASE_URL = backend.url;
export const SUPABASE_ANON_KEY = backend.anonKey;
export const IS_STAGING = backend === staging;
export const GOOGLE_WEB_CLIENT_ID = '933833210958-pe0nodt587bf4qc7mr42gicuoi711e4s.apps.googleusercontent.com';
export const GOOGLE_IOS_CLIENT_ID = '933833210958-j2on03q02ov54iek00q111qjpndmvr36.apps.googleusercontent.com';
export const POSTHOG_KEY = 'phc_yCGPYFPMpNqFS6RfP5MmPQ7kpTAjuRxgDtejNtq4HVUS';
export const POSTHOG_HOST = 'https://us.i.posthog.com';
export const WEB_URL = 'https://betterrss.app';
export const RESTORE_POSITION = true;
