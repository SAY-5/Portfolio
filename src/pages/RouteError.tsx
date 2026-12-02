import '../styles/notfound.css';

// Shown when a page throws, most often because a newer build replaced the
// files this tab was loaded with. A full reload picks up the current build.
export default function RouteError() {
  return (
    <main id="main">
      <section className="wrap notfound" aria-labelledby="err-title">
        <h1 id="err-title" className="notfound__title">
          <span className="notfound__text">This page did not load.</span>
        </h1>
        <p className="notfound__sub">Reloading usually fixes it.</p>
        <div className="notfound__links">
          <a className="btn btn--solid" href={window.location.pathname}>
            Reload
          </a>
          <a className="tlink" href="/work">
            Open the index
          </a>
        </div>
      </section>
    </main>
  );
}
