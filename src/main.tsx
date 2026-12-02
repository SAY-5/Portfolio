import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import './index.css';
import App from './App.tsx';
import Home from './pages/Home';
import Work from './pages/Work';
import Detail from './pages/Detail';
import NotFound from './pages/NotFound';
import RouteError from './pages/RouteError';

// Lets the header show the right modifier key for the search shortcut.
if (/Mac|iPhone|iPad/.test(navigator.platform)) document.documentElement.classList.add('is-mac');

// Navigating again while a page transition is still running makes the browser
// skip it and reject its promise. That is expected, not a failure.
window.addEventListener('unhandledrejection', (event) => {
  const reason: unknown = event.reason;
  if (
    reason instanceof DOMException &&
    reason.name === 'AbortError' &&
    /transition/i.test(reason.message)
  ) {
    event.preventDefault();
  }
});

// A data router, because view transitions on navigation need one.
const router = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Home /> },
      { path: 'work', element: <Work /> },
      { path: 'p/:name', element: <Detail /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
