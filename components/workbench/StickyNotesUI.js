// Provides the DOM editor, placement status, and error recovery UI for the Three.js sticky-note system.
// It delegates persistence to the shared notes API and is projected onto the room surface by NoteProjection.
import notePaper from './notePaper';
import noteDate from './noteDate';
import styles from '../../styles/Workbench.module.css';
export default function StickyNotesUI({ api, elementRef }) {
  const paper=notePaper(api.editor?.id||'');
  const createdDate=api.editor ? noteDate(api.editor.createdAt) : '';
  if(api.editor)return <div ref={elementRef} data-analytics="semantic" className={styles.noteSheet} style={{"--note-light":paper.light,"--note-base":paper.base,"--note-shade":paper.shade,"--note-band":paper.band}} onKeyDown={event=>{event.stopPropagation();if(event.key==='Escape')api.cancel();}}>
    <form className={styles.noteEditor} onSubmit={api.save} aria-label="Wall note">
      <header><strong>{api.editor.id?'':'Leave a little note'}</strong><button disabled={api.busy} type="button" onClick={api.cancel} aria-label="Close note">×</button></header>
      <label htmlFor="wall-note-text">Message</label>
      <textarea id="wall-note-text" maxLength={240} readOnly={!api.editor.canEdit} disabled={api.busy} value={api.draft} onChange={event=>api.setDraft(event.target.value)} placeholder="A thought, a hello, something worth sticking around…"/>
      {createdDate && <small><time dateTime={api.editor.createdAt}>{createdDate}</time></small>}
      {api.error && <p role="alert">{api.error}</p>}
      <footer>{api.editor.id && api.editor.canEdit && <button disabled={api.busy} type="button" onClick={api.remove}>Remove</button>}{api.editor.canEdit && <button type="submit" disabled={api.busy || !api.draft.trim()}>{api.busy?'Saving…':api.editor.id?'Save note':'Peel & stick'}</button>}</footer>
    </form>
  </div>;
  if(api.placing)return <div data-analytics="semantic" className={styles.notePlacement} role="status">{api.error || (api.busy?'Sticking your note…':'Tap the highlighted wall to share your note')} <button disabled={api.busy} onClick={api.cancel}>Cancel</button></div>;
  if(api.error)return <div data-analytics="semantic" className={styles.notePlacement} role="alert">{api.error}<button onClick={api.refresh}>Retry</button><button onClick={api.cancel}>Dismiss</button></div>;
  return null;
}
