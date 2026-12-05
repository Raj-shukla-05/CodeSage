'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { notificationsApi, type EmailSettings } from '@/api/notificationsApi';
import { NoticeLine, Section, type Notice } from './ui';

const OPTIONS: { key: keyof EmailSettings; label: string; hint: string }[] = [
  { key: 'emailCritical', label: 'Critical issues found', hint: 'A review you ran found at least one critical issue.' },
  { key: 'emailFailed', label: 'Review failed', hint: 'A review you ran couldn’t finish after retries.' },
  { key: 'emailDone', label: 'Review finished', hint: 'Every review you run. Can get busy.' },
  { key: 'emailMemberJoined', label: 'Someone joined a workspace', hint: 'For workspaces where you are an owner or admin.' },
  { key: 'emailRoleChanged', label: 'Your role changed', hint: 'Someone changed your role in a workspace.' },
];

export function NotificationsTab({ notify }: { notify: (m: string) => void }) {
  const [settings, setSettings] = useState<EmailSettings | null>(null);
  const [saved, setSaved] = useState<EmailSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    notificationsApi
      .getEmailSettings()
      .then((d) => { setSettings(d.settings); setSaved(d.settings); })
      .catch(() => setNotice({ kind: 'err', text: 'Couldn’t load notification settings.' }));
  }, []);

  if (!settings) return <div className="ap-card ap-members__empty">{notice ? <NoticeLine notice={notice} /> : 'Loading…'}</div>;

  const dirty = JSON.stringify(settings) !== JSON.stringify(saved);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const d = await notificationsApi.saveEmailSettings(settings);
      setSettings(d.settings);
      setSaved(d.settings);
      setNotice({ kind: 'ok', text: 'Saved.' });
      notify('Notification settings saved.');
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Couldn’t save.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="ap-set-list" onSubmit={save}>
      <Section
        title="Email me about"
        description="Everything always shows up in the bell. Pick what should also arrive by email. Workspace invitations are always emailed."
      >
        <div className="ap-checks ap-checks--stack">
          {OPTIONS.map((o) => (
            <label key={o.key} className="ap-checks__opt">
              <input type="checkbox" checked={settings[o.key]} onChange={() => { setSettings({ ...settings, [o.key]: !settings[o.key] }); setNotice(null); }} />
              <span>
                {o.label}
                <small className="ap-set__hint"> — {o.hint}</small>
              </span>
            </label>
          ))}
        </div>
      </Section>
      <div className="ap-set__savebar">
        <NoticeLine notice={notice} />
        <button type="button" className="ap-btn ap-btn--ghost ap-btn--sm" disabled={!dirty || busy} onClick={() => { setSettings(saved); setNotice(null); }}>Discard</button>
        <button type="submit" className="ap-btn ap-btn--primary ap-btn--sm" disabled={!dirty || busy}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  );
}

export default NotificationsTab;
