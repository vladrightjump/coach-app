import { Link } from '@tanstack/react-router';
import { InstallCard } from '../ui/InstallCard.tsx';
import { useMember } from './Shell.tsx';

export function Today() {
  const me = useMember();
  return (
    <>
      <div className="head"><h1>Hi {me.name}</h1></div>
      <div className="notes">
      <section className="card easy note">
        <h2>No workout yet</h2>
        <p>Your workouts will show up here once your coach plans them.</p>
        <Link to="/exercises" className="btn" style={{ textDecoration: 'none' }}>Look at the exercises</Link>
      </section>
      <InstallCard />
      </div>
    </>
  );
}
