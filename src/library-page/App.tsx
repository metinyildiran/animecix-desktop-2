import { LibraryApp } from './components/LibraryApp';
import { DownloadsApp } from './components/DownloadsApp';

export function App() {
  const downloads = location.pathname === '/downloads';
  return downloads ? <DownloadsApp /> : <LibraryApp />;
}
