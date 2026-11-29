const SECTIONS = [
  ['Your files', 'Documents you open are read and processed inside your browser. JustPDFCraft has no upload endpoint and no server that receives, stores or reads your files.'],
  ['What stays on your device', 'Your favourite tools and recently used tools are saved in your browser’s local storage. Document contents and passwords are not saved. Clearing site data removes everything.'],
  ['Offline cache', 'A service worker keeps the app’s own code, fonts and OCR language data in your browser cache so tools work offline. It never caches your documents.'],
  ['Hosting', 'The website is static, hosted on GitHub Pages and delivered through Cloudflare. Like any web host, they may log standard request information such as your IP address when your browser downloads the app.'],
  ['Analytics and ads', 'There are no ads. Cloudflare adds its Web Analytics script to the live site to measure page visits and loading speed. Your documents are not part of that data. The app’s own code loads no other third-party assets.'],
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
