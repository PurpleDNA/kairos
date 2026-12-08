import { PositionsTable } from "@/components/app/positions-table";

export default function PositionsPage() {
  return (
    <div className="page-enter mx-auto w-full max-w-6xl px-5 py-8 md:px-8">
      <h1 className="mb-6 font-display text-4xl md:text-5xl">Positions</h1>
      <div className="rounded-2xl border border-white/8">
        <PositionsTable />
      </div>
    </div>
  );
}
