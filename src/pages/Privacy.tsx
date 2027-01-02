/** Public, because Google asks for it on the sign-in screen. Keep it true when the app changes. */
export function Privacy() {
  return (
    <main className="gate policy">
      <h1>Privacy</h1>
      <p>Coach App is a private app for a coach and the people they invite.</p>
      <section>
        <h2>What it keeps</h2>
        <p>Your name, your email, your answers about yourself (your goal and its date, when you can train, what hurts and what equipment you have), your body weight if you add it, your messages with your coach and in team chats, your comments on results, the pictures and videos you send with them, and what you log: sets, weights, times and other scores, how training felt, pain and notes.</p>
        <p>If you allow notices, it also keeps the address your phone gives it for them. A notice says that something is new and who it is from. For a comment it also names the section, and for a team chat the team. It passes through Google, Apple or Mozilla. What someone wrote is never in it.</p>
        <p>If you sign in with Google, Google also shares your name, email and profile picture. The app uses them only to sign you in. It never sees your Google password, and it can't open your mail or files.</p>
      </section>
      <section>
        <h2>Who sees it</h2>
        <p>You and the coaches of your group. Other clients never see your answers, your comments, or the pictures and videos you send. Coaches can also keep private notes about your training, and answer you if you ask what they say.</p>
        <p>A picture gets smaller before it leaves your phone, and the place where you took it is left out. A video is sent as it is. Your phone may have written the place into it, and your coaches could then read it.</p>
        <p>When a workout for the group has a ranking, others who do the same workout see your name, the score it is ranked by, such as your time, rounds or weight, how it changed since last time, and cheers. You can hide this in You. They never see your other sets and scores, body weight, notes, pain or the messages between you and your coach.</p>
        <p>Your coach can turn on a chat for your team. Everyone in the team and the coaches then see your name and what you write there. Someone new sees only what is written after they join.</p>
        <p>When your coach sends one message to several people, each of you gets it alone. Nobody sees who else got it.</p>
        <p>Anyone who has the address can open the name and the icon of the group, because phones need them for the home screen.</p>
        <p>Nothing is sold, and there are no ads.</p>
        <p>The data is stored in the European Union by Supabase, and the website runs on Vercel. Exercise videos come from YouTube, so Google receives a request from your device when pictures or videos load.</p>
      </section>
      <section>
        <h2>Changing or deleting it</h2>
        <p>You can delete a picture or video you sent, right where you see it. A coach can delete it too. Nobody can open it from then on, and the file itself is removed soon after. If you stop training in the group, the ones you sent are deleted too.</p>
        <p>You can delete what you wrote in a team chat, and a coach can delete any message there. When you stop training in the group, your messages in team chats go away too.</p>
        <p>You can change your answers in You at any time. Ask your coach to correct your data, send you a copy, or delete your account and everything in it. If you stop training with your coach in the app, your messages and settings are deleted, and the results you logged stay with your coach until you ask to delete them.</p>
      </section>
      <a className="btn quiet" href="/">Open the app</a>
      <p className="muted detail">Last changed on 28 December 2026.</p>
    </main>
  );
}
