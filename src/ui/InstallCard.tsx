import { useInstall } from '../lib/device.ts';

/** Offers to put the app on the home screen. Shows nothing where that isn't possible. */
export function InstallCard() {
  const install = useInstall();
  if (!install) return null;
  return (
    <section className="card strength note">
      <h2>Keep it on your home screen</h2>
      {install.how === 'button' ? (
        <>
          <p>It opens like any other app, without the browser around it.</p>
          <button type="button" className="btn" onClick={() => void install.install()}>Add it</button>
        </>
      ) : (
        <>
          <ol>
            <li>Open the browser's share menu</li>
            <li>Choose Add to Home Screen</li>
            <li>Open it from there and sign in once more</li>
          </ol>
        </>
      )}
    </section>
  );
}
