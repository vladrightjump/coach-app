export const Loading = () => (
  <div className="bones" role="status" aria-label="Loading">
    <i /><i /><i />
  </div>
);
export const Failed = ({ retry }: { retry: () => void }) => (
  <div className="empty" role="alert">
    <h3>This didn't load</h3>
    <p className="muted">Check your connection, then try again.</p>
    <button type="button" className="btn quiet" onClick={retry}>Try again</button>
  </div>
);
