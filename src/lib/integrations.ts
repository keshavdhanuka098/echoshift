export type IntegrationId = 'gemini' | 'abuseipdb' | 'otx' | 'virustotal';

export interface Integration {
  id: IntegrationId;
  label: string;
  purpose: string;
  envVar: string;
  getKeyUrl: string;
  note?: string;
}

export const INTEGRATIONS: Integration[] = [
  { id: 'gemini', label: 'Gemini API', purpose: 'AI assistant', envVar: 'VITE_GEMINI_API_KEY', getKeyUrl: 'https://aistudio.google.com/apikey' },
  { id: 'abuseipdb', label: 'AbuseIPDB', purpose: 'IP reputation', envVar: 'VITE_ABUSEIPDB_API_KEY', getKeyUrl: 'https://www.abuseipdb.com/account/api' },
  { id: 'otx', label: 'AlienVault OTX', purpose: 'Threat intelligence', envVar: 'VITE_OTX_API_KEY', getKeyUrl: 'https://otx.alienvault.com/settings' },
  { id: 'virustotal', label: 'VirusTotal', purpose: 'File and hash reputation', envVar: 'VITE_VIRUSTOTAL_API_KEY', getKeyUrl: 'https://www.virustotal.com/gui/my-apikey', note: 'Free keys are for non-commercial prototype use only.' },
];

const storageKey = (id: IntegrationId) => `echoshift:key:${id}`;
const find = (id: IntegrationId) => INTEGRATIONS.find((i) => i.id === id)!;

const fromBrowser = (id: IntegrationId): string => { try { return localStorage.getItem(storageKey(id)) ?? ''; } catch { return ''; } };
const fromEnv = (id: IntegrationId): string => ((import.meta.env[find(id).envVar] as string | undefined) ?? '').trim();

export const getKey = (id: IntegrationId): string => fromBrowser(id) || fromEnv(id);

export const keySource = (id: IntegrationId): 'browser' | 'env' | 'none' => (fromBrowser(id) ? 'browser' : fromEnv(id) ? 'env' : 'none');

export const keyTail = (id: IntegrationId): string => { const k = getKey(id); return k ? k.slice(-4) : ''; };

export function setKey(id: IntegrationId, value: string) {
  try {
    const v = value.trim();
    if (v) localStorage.setItem(storageKey(id), v);
    else localStorage.removeItem(storageKey(id));
  } catch { }
}
