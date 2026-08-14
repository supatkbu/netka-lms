export type EmployeeInfoCardProps = {
  department?: string;
  position?: string;
  supervisor?: string;
};

export function EmployeeInfoCard({ department, position, supervisor }: EmployeeInfoCardProps) {
  const fields: [string, string | undefined][] = [
    ["แผนก", department],
    ["ตำแหน่ง", position],
    ["หัวหน้างาน", supervisor],
  ].filter(([, value]) => !!value) as [string, string][];

  if (fields.length === 0) return null;

  return (
    <div className="rounded-xl border border-gray-200 p-5 mb-6">
      <div className="text-[13px] font-semibold text-ink mb-3">ข้อมูลพนักงาน</div>
      <div className="grid grid-cols-2 gap-3 text-[12.5px]">
        {fields.map(([label, value]) => (
          <div key={label}>
            <span className="text-muted text-[12px]">{label}</span>
            <div className="font-semibold text-ink">{value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
