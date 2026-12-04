'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Lock } from 'lucide-react';
import { settingsApi, type FocusArea, type ReviewPreferences, type Strictness } from '@/api/settingsApi';
import { SUPPORTED_LANGUAGES } from '../../utils/constants';
import { Field, NoticeLine, Section, type Notice } from './ui';

const STRICTNESS: { id: Strictness; label: string; text: string }[] = [
  { id: 'relaxed', label: 'Relaxed', text: 'Only real bugs, security and clear performance problems. Fewer, high-confidence findings.' },
  { id: 'balanced', label: 'Balanced', text: 'Real problems plus notable maintainability issues. No trivial nitpicks.' },
  { id: 'strict', label: 'Strict', text: 'Thorough: also style, naming, conventions and small improvements.' },
];

const AREAS: { id: FocusArea; label: string }[] = [
  { id: 'bug', label: 'Bugs & edge cases' },
  { id: 'security', label: 'Security' },
  { id: 'performance', label: 'Performance' },
  { id: 'style', label: 'Style & conventions' },
  { id: 'readability', label: 'Readability & naming' },
];

const MAX = 2000;

export function ReviewPreferencesTab({ notify }: { notify: (m: string) => void }) {
  const [prefs, setPrefs] = useState<ReviewPreferences | null>(null);
  const [saved, setSaved] = useState<ReviewPreferences | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    settingsApi
      .getReviewPreferences()
      .then((d) => { setPrefs(d.preferences); setSaved(d.preferences); setCanEdit(d.canEdit); })
      .catch(() => setNotice({ kind: 'err', text: 'Couldn’t load review preferences.' }));
  }, []);

  if (!prefs) return <div className="ap-card ap-members__empty">{notice ? <NoticeLine notice={notice} /> : 'Loading…'}</div>;

  const set = (patch: Partial<ReviewPreferences>) => { setPrefs({ ...prefs, ...patch }); setNotice(null); };
  const toggleArea = (a: FocusArea) =>
    set({ focusAreas: prefs.focusAreas.includes(a) ? prefs.focusAreas.filter((x) => x !== a) : [...prefs.focusAreas, a] });
  const dirty = JSON.stringify(prefs) !== JSON.stringify(saved);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (prefs.focusAreas.length === 0) return setNotice({ kind: 'err', text: 'Pick at least one focus area.' });
    setBusy(true);
    try {
      const d = await settingsApi.saveReviewPreferences(prefs);
      setPrefs(d.preferences);
      setSaved(d.preferences);
      setNotice({ kind: 'ok', text: 'Saved. New reviews in this workspace use these preferences.' });
      notify('Review preferences saved.');
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Couldn’t save.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="ap-set-list" onSubmit={save}>
      {!canEdit && (
        <p className="ap-set__readonly"><Lock size={15} /> Only workspace owners and admins can change these. You can see what applies to your reviews.</p>
      )}

      <Section title="Strictness" description="How picky the reviewer is.">
        <div className="ap-choice" role="radiogroup">
          {STRICTNESS.map((s) => (
            <label key={s.id} className={`ap-choice__opt ${prefs.strictness === s.id ? 'is-on' : ''} ${!canEdit ? 'is-disabled' : ''}`}>
              <input type="radio" name="strictness" value={s.id} checked={prefs.strictness === s.id} disabled={!canEdit} onChange={() => set({ strictness: s.id })} />
              <strong>{s.label}</strong>
              <small>{s.text}</small>
            </label>
          ))}
        </div>
      </Section>

      <Section title="Focus areas" description="What the reviewer looks for. Critical security problems are always reported.">
        <div className="ap-checks">
          {AREAS.map((a) => (
            <label key={a.id} className={`ap-checks__opt ${!canEdit ? 'is-disabled' : ''}`}>
              <input type="checkbox" checked={prefs.focusAreas.includes(a.id)} disabled={!canEdit} onChange={() => toggleArea(a.id)} />
              {a.label}
            </label>
          ))}
        </div>
      </Section>

      <Section title="Default language" description="Pre-selected when someone in this workspace opens the review editor.">
        <Field label="Language">
          <select className="ap-input ap-set__input" value={prefs.defaultLanguage ?? ''} disabled={!canEdit} onChange={(e) => set({ defaultLanguage: e.target.value || null })}>
            <option value="">No default (JavaScript)</option>
            {SUPPORTED_LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
          </select>
        </Field>
      </Section>

      <Section
        title="Team instructions"
        description="Extra rules for the reviewer, e.g. frameworks you use or conventions to follow. They can’t switch off security checks or change how results are reported."
      >
        <Field label="Instructions" hint={`${prefs.customInstructions.length} / ${MAX} characters`}>
          <textarea
            className="ap-input ap-set__textarea"
            rows={6}
            maxLength={MAX}
            disabled={!canEdit}
            placeholder={'We use React 19, TypeScript strict mode and Zod.\nPrefer early returns over nested ifs.\nDon’t suggest adding comments.'}
            value={prefs.customInstructions}
            onChange={(e) => set({ customInstructions: e.target.value })}
          />
        </Field>
      </Section>

      {canEdit && (
        <div className="ap-set__savebar">
          <NoticeLine notice={notice} />
          <button type="button" className="ap-btn ap-btn--ghost ap-btn--sm" disabled={!dirty || busy} onClick={() => { setPrefs(saved); setNotice(null); }}>Discard</button>
          <button type="submit" className="ap-btn ap-btn--primary ap-btn--sm" disabled={!dirty || busy}>{busy ? 'Saving…' : 'Save preferences'}</button>
        </div>
      )}
    </form>
  );
}

export default ReviewPreferencesTab;
