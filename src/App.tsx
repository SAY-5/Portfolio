import { Outlet, useLocation } from 'react-router-dom';
import { useCallback, useEffect, useState } from 'react';
import SiteHeader from './components/SiteHeader';
import SiteFooter from './components/SiteFooter';
import CommandPalette from './components/CommandPalette';
import CursorFollower from './components/CursorFollower';
import './styles/layout.css';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

// The frame around every page: header, the routed page, footer, and the
// project search that opens from anywhere.
export default function App() {
  const [searching, setSearching] = useState(false);
  const openSearch = useCallback(() => setSearching(true), []);
  const closeSearch = useCallback(() => setSearching(false), []);

  // Cmd+K or Ctrl+K opens the project search from any page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Autofill can dispatch keydown without a key.
      if (e.key?.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey)
        return;
      e.preventDefault();
      setSearching((open) => !open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <ScrollToTop />
      <SiteHeader onSearch={openSearch} />
      <main id="main">
        <Outlet />
      </main>
      <SiteFooter />
      <CommandPalette open={searching} onClose={closeSearch} />
      <CursorFollower />
    </>
  );
}
