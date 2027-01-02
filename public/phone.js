// Gives the page the name and icon of the group, for the home screen. It runs while the page loads, because that is when a
// phone may read them. The app keeps them in `look` (see src/lib/look.ts) and says so with an event of that name.
(() => {
  const at = (name) => document.head.querySelector(name);
  const tags = [
    ['meta[name="apple-mobile-web-app-title"]', 'content', (look) => look.name],
    ['link[rel="manifest"]', 'href', (look) => `/phone/${look.icon.split('/')[0]}/app.webmanifest`],
    ['link[rel="apple-touch-icon"]', 'href', (look) => `/phone/${look.icon}/180.png`],
    ['link[rel="icon"]', 'href', (look) => `/phone/${look.icon}/192.png`],
  ].map(([name, key, from]) => ({ el: at(name), key, from, usual: at(name).getAttribute(key) }));
  const title = document.title;
  const wear = () => {
    const look = JSON.parse(localStorage.getItem('look') ?? 'null');
    document.title = look?.name ?? title;
    for (const { el, key, from, usual } of tags) el.setAttribute(key, look ? from(look) : usual);
  };
  wear();
  addEventListener('look', wear);
})();
