import { EyeOff } from 'lucide-react';

/** What someone should know before using a pasted-code review, such as hidden passwords. */
export const ReviewNotes = ({ notes }: { notes?: string[] }) =>
  notes?.length ? (
    <div className="ap-elsewhere" style={{ flexWrap: 'nowrap' }}>
      <EyeOff size={16} className="ap-gold" style={{ flexShrink: 0 }} />
      <div>{notes.map((note) => <p key={note}>{note}</p>)}</div>
    </div>
  ) : null;

export default ReviewNotes;
