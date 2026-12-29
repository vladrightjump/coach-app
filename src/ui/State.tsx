import type { ReactNode } from 'react';

export const Loading = () => (
  <div className="bones" role="status" aria-label="Loading">
    <i /><i /><i />
  </div>
);
/** A search or a filter that leaves nothing, and the way back to everything. `children` is for one more way on. */
export const NoneFits = ({ what, all = `${what}s`, onAll, children }: { what: string; all?: string; onAll: () => void; children?: ReactNode }) => (
  <div className="empty">
    <h3 aria-live="polite">No {what} fits</h3>
    <button type="button" className="btn quiet" onClick={onAll}>Show all {all}</button>
    {children}
  </div>
);
export const Failed = ({ retry }: { retry: () => void }) => (
  <div className="empty" role="alert">
    <h3>This didn't load</h3>
    <p className="muted">Check your connection, then try again.</p>
    <button type="button" className="btn quiet" onClick={retry}>Try again</button>
  </div>
);
