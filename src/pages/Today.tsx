import { Link } from '@tanstack/react-router';
import { useMember } from './Shell.tsx';

export function Today() {
  const me = useMember();
  return (
    <>
      <div className="head"><h1>Hi {me.name}</h1></div>
      <section className="card easy" style={{ maxWidth: 480, display: 'grid', gap: 12, justifyItems: 'start' }}>
        <h2>No workout yet</h2>
        <p>Your workouts will show up here once your coach plans them.</p>
        <Link to="/exercises" className="btn" style={{ textDecoration: 'none' }}>Look at the exercises</Link>
      </section>
    </>
  );
}
