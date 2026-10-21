import { PageHeader } from '@/components/layout/PageHeader';

export function StubPage({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <div className="flex-1 flex items-center justify-center">
        <p className="text-[#484f58] text-base">En desarrollo</p>
      </div>
    </>
  );
}
