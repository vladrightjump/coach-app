/** Public, because Google asks for it on the sign-in screen. Keep it true when the app changes. */
export function Privacy() {
  return (
    <main className="gate policy">
      <h1>Privacy</h1>
      <p>Coach App is a private app for a coach and the people they invite.</p>
      <section>
        <h2>What it keeps</h2>
        <p>Your name, your email, your answers after joining, your body weight if you add it, your messages with your coach, and what you log: sets, weights, times, how training felt, pain and notes.</p>
        <p>If you allow notices, it also keeps the address your phone gives it for them. A notice says that something is new and who it is from, and passes through Google, Apple or Mozilla. What someone wrote is never in it.</p>
        <p>If you sign in with Google, Google also shares your name, email and profile picture. The app uses them only to sign you in. It never sees your Google password, and it can't open your mail or files.</p>
      </section>
      <section>
        <h2>Who sees it</h2>
        <p>You and your coach. Coaches can also keep private notes about your training, and answer you if you ask what they say.</p>
        <p>When a workout for the group is done for time, others who do the same workout see your name, your time, how much faster or slower you were than last time, and cheers. You can hide this in You. They never see your weights, body weight, notes, pain or messages.</p>
        <p>Nothing is sold, and there are no ads.</p>
        <p>The data is stored in the European Union by Supabase, and the website runs on Vercel. Exercise videos come from YouTube, so Google receives a request from your device when pictures or videos load.</p>
      </section>
      <section>
        <h2>Changing or deleting it</h2>
        <p>Ask your coach to correct your data, send you a copy, or delete your account and everything in it. If you stop training with your coach in the app, your messages and settings are deleted, and the results you logged stay with your coach until you ask to delete them.</p>
      </section>
      <a className="btn quiet" href="/">Open the app</a>
      <p className="muted detail">Last changed on 28 December 2026.</p>
    </main>
  );
}
