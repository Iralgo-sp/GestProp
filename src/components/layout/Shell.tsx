import { Sidebar } from './Sidebar';
import { HcStatusbar } from './HcStatusbar';
import { TitularProvider } from '@/context/TitularContext';
import { ConfirmDialogHost } from '@/components/ui/confirm-dialog';

const IS_HOMECORE = import.meta.env.VITE_HOMECORE === '1';

interface ShellProps {
  children: React.ReactNode;
}

export function Shell({ children }: ShellProps) {
  return (
    <TitularProvider>
      <div
        className="h-screen w-screen overflow-hidden"
        style={{
          background: 'var(--color-bg)',
          padding: IS_HOMECORE ? '5px 5px 41px 5px' : '5px',
        }}
      >
        <div className="flex h-full w-full overflow-hidden rounded-md">
          <Sidebar />
          <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
            {children}
          </main>
        </div>
      </div>
      <ConfirmDialogHost />
      {IS_HOMECORE && <HcStatusbar />}
    </TitularProvider>
  );
}
