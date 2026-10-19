import { Sidebar } from './Sidebar';
import { TitularProvider } from '@/context/TitularContext';
import { ThemeProvider } from '@/context/ThemeContext';

interface ShellProps {
  children: React.ReactNode;
}

export function Shell({ children }: ShellProps) {
  return (
    <ThemeProvider>
      <TitularProvider>
        <div
          className="flex h-screen w-screen overflow-hidden"
          style={{ background: 'var(--color-bg)' }}
        >
          <Sidebar />
          <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
            {children}
          </main>
        </div>
      </TitularProvider>
    </ThemeProvider>
  );
}
