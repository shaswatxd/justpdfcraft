const SECTIONS = [
  ['Your files', 'Documents you open are read and processed inside your browser. JustPDFCraft has no upload endpoint and no server that receives, stores or reads your files.'],
  ['What stays on your device', 'Your theme, favourite tools and recently used tools are saved in your browser’s local storage. Document contents and passwords are not saved. Clearing site data removes everything.'],
  ['Offline cache', 'A service worker keeps the app’s own code, fonts and OCR language data in your browser cache so tools work offline. It never caches your documents.'],
  ['Hosting', 'The website itself is static and hosted on GitHub Pages. Like any web host, GitHub may log standard request information such as your IP address when your browser downloads the app.'],
  ['Analytics and ads', 'The app includes no analytics, advertising or tracking scripts, and loads no assets from third-party servers.'],
  ['Check it yourself', 'Open your browser’s developer tools, watch the Network tab and run any tool. Or load a tool once, go offline and use it again.'],
];

export function Privacy() {
  return (
    <article className="container-page max-w-3xl py-12">
      <h1 className="text-3xl font-extrabold tracking-tight">Privacy</h1>
      <p className="mt-2 text-muted">Short version: your documents stay with you.</p>
      {SECTIONS.map(([title, text]) => (
        <section key={title} className="mt-8">
          <h2 className="text-lg font-bold">{title}</h2>
          <p className="mt-2 leading-relaxed text-muted">{text}</p>
        </section>
      ))}
    </article>
  );
}
