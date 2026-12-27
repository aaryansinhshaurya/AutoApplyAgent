import { useEffect, useState, type FormEvent } from 'react';
import { ProviderMessage, ProviderReply } from '../../../lib/messages';
import {
  PROVIDER_LABELS, PROVIDER_ORDER, type CloudProviderId, type ProviderId, type ProviderStatus,
} from '../../../lib/schema';

const PROVIDER_DESCRIPTION: Record<ProviderId, string> = {
  gemini: 'First choice. Use a Google AI Studio key from a free-tier project.',
  ollama: 'Local fallback. Start Ollama and install the model you enter below.',
  groq: 'Cloud fallback. Use a Groq key from a free-tier account.',
  openrouter: 'Use openrouter/free or a model ID ending in :free.',
  nvidia: 'Use an NVIDIA API Catalog key and a model listed with a free hosted endpoint.',
  cloudflare: 'Use a Workers AI token and account ID from your Cloudflare Workers Free account.',
};

export default function ProviderPage() {
  const [settings, setSettings] = useState<ProviderStatus>();
  const [keys, setKeys] = useState<Partial<Record<CloudProviderId, string>>>({});
  const [remove, setRemove] = useState<Partial<Record<CloudProviderId, boolean>>>({});
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    void (async () => {
      try {
        const response = ProviderReply.parse(await chrome.runtime.sendMessage({ type: 'GET_PROVIDERS' }));
        if (response.ok) setSettings(response.settings);
        else setError(response.error);
      } catch {
        setError('Could not load AI provider settings.');
      }
    })();
  }, []);

  function update(id: ProviderId, changes: Partial<Pick<ProviderStatus['ollama'], 'enabled' | 'model'>>) {
    setStatus('');
    setSettings((current) => current ? { ...current, [id]: { ...current[id], ...changes } } : current);
  }

  function updatedKey(id: CloudProviderId) {
    return remove[id] ? null : keys[id]?.trim() || undefined;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings || saving) return;
    setStatus('');
    setError('');
    const message = ProviderMessage.safeParse({
      type: 'SAVE_PROVIDERS',
      settings: {
        ollama: settings.ollama,
        gemini: { ...settings.gemini, apiKey: updatedKey('gemini') },
        groq: { ...settings.groq, apiKey: updatedKey('groq') },
        openrouter: { ...settings.openrouter, apiKey: updatedKey('openrouter') },
        nvidia: { ...settings.nvidia, apiKey: updatedKey('nvidia') },
        cloudflare: { ...settings.cloudflare, apiKey: updatedKey('cloudflare') },
      },
    });
    if (!message.success) {
      setError('Check the model names, API keys, and Cloudflare account ID.');
      return;
    }
    setSaving(true);
    try {
      const response = ProviderReply.parse(await chrome.runtime.sendMessage(message.data));
      if (!response.ok) {
        setError(response.error);
        return;
      }
      setSettings(response.settings);
      setKeys({});
      setRemove({});
      setStatus('Provider settings saved.');
    } catch {
      setError('Could not save AI provider settings.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="settings-page">
      <header className="page-heading">
        <h1>AI providers</h1>
        <p>Enabled providers are tried in the order shown. Cloud providers receive the questions and relevant profile excerpts. Ollama runs on this device.</p>
      </header>
      <form onSubmit={(event) => void submit(event)}>
        <fieldset disabled={!settings || saving} className="space-y-4">
          {settings && PROVIDER_ORDER.map((id) => {
            const config = settings[id];
            return (
              <section key={id} className="card p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="flex items-center gap-2 text-base font-semibold">
                    <span className="status-dot" data-active={config.enabled} aria-hidden="true" />
                    {PROVIDER_LABELS[id]}
                  </h2>
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <span className="text-xs font-medium">{config.enabled ? 'Enabled' : 'Disabled'}</span>
                    <input type="checkbox" role="switch" aria-label={`Enable ${PROVIDER_LABELS[id]}`} checked={config.enabled} className="toggle"
                      onChange={(event) => update(id, { enabled: event.target.checked })} />
                  </label>
                </div>
                <p className="mt-1 text-sm text-slate-600">{PROVIDER_DESCRIPTION[id]}</p>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <label className="field-label">
                    Model
                    <input className="field-input" value={config.model} data-filled={Boolean(config.model.trim())}
                      required maxLength={128}
                      spellCheck={false} onChange={(event) => update(id, { model: event.target.value })} />
                  </label>
                  {id !== 'ollama' && (
                    <div>
                      <label className="field-label">
                        {id === 'cloudflare' ? 'API token' : 'API key'}
                        <input className="field-input" type="password" autoComplete="new-password" maxLength={512}
                          data-filled={Boolean(keys[id]?.trim() || (settings[id].hasKey && !remove[id]))}
                          placeholder={settings[id].hasKey ? 'Credential saved' : id === 'cloudflare' ? 'Enter API token' : 'Enter API key'}
                          disabled={remove[id]} value={keys[id] ?? ''} onChange={(event) => {
                            setStatus('');
                            setKeys({ ...keys, [id]: event.target.value });
                          }} />
                      </label>
                      {settings[id].hasKey && (
                        <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">
                          <input type="checkbox" checked={remove[id] ?? false} className="accent-teal-800"
                            onChange={(event) => {
                              setStatus('');
                              setRemove({ ...remove, [id]: event.target.checked });
                            }} />
                          {id === 'cloudflare' ? 'Remove saved token' : 'Remove saved key'}
                        </label>
                      )}
                    </div>
                  )}
                  {id === 'cloudflare' && (
                    <label className="field-label">
                      Account ID
                      <input className="field-input" spellCheck={false} data-filled={Boolean(settings.cloudflare.accountId)}
                        required={settings.cloudflare.enabled} pattern="[0-9a-fA-F]{32}" maxLength={32}
                        value={settings.cloudflare.accountId} onChange={(event) => {
                          const accountId = event.target.value.trim();
                          setStatus('');
                          setSettings((current) => current ? {
                            ...current, cloudflare: { ...current.cloudflare, accountId },
                          } : current);
                        }} />
                    </label>
                  )}
                </div>
                {id === 'ollama' && config.enabled && (
                  <p className="mt-3 break-all text-sm text-slate-600">
                    Set <code>OLLAMA_ORIGINS</code> to <code>{chrome.runtime.getURL('').replace(/\/$/, '')}</code> and restart Ollama.
                  </p>
                )}
              </section>
            );
          })}
        </fieldset>
        <div className="form-actions settings-actions">
          <p aria-live="polite" className={`text-sm ${error ? 'text-red-800' : 'text-slate-700'}`}>
            {error || status || 'Credentials are saved on this device.'}
          </p>
          <button type="submit" className="primary-button" disabled={!settings || saving}>
            {saving ? 'Saving…' : 'Save providers'}
          </button>
        </div>
      </form>
    </main>
  );
}
