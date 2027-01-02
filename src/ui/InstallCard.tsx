import { useInstall } from '../lib/device.ts';
import { pictureOf } from '../lib/look.ts';
import { useMember } from '../pages/Shell.tsx';

/** Offers to put the app on the home screen. Shows nothing where that isn't possible. */
export function InstallCard() {
  const install = useInstall();
  const { look, workspace } = useMember();
  if (!install) return null;
  return (
    <section className="card strength note">
      {look && <img className="app-icon" src={pictureOf(look.icon)} alt="" />}
      <h2>Keep {look ? workspace : 'it'} on your home screen</h2>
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
