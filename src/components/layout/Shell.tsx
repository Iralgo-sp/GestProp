import { Sidebar } from './Sidebar';
import { TitularProvider } from '@/context/TitularContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { ConfirmDialogHost } from '@/components/ui/confirm-dialog';

interface ShellProps {
  children: React.ReactNode;
}

export function Shell({ children }: ShellProps) {
  return (
    <ThemeProvider>
      <TitularProvider>
        <div
          className="h-screen w-screen overflow-hidden"
          style={{ background: 'var(--color-bg)', padding: '5px' }}
        >
          <div className="flex h-full w-full overflow-hidden rounded-md">
            <Sidebar />
            <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
              {children}
            </main>
          </div>
        </div>
        <ConfirmDialogHost />
      </TitularProvider>
    </ThemeProvider>
  );
}
