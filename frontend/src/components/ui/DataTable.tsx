import React from 'react';

export interface DataColumn<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  align?: 'left' | 'right';
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyText = 'No rows available.',
}: {
  columns: DataColumn<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  emptyText?: string;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-card border border-swiggy-border bg-swiggy-bg-grey p-6 text-center text-[13px] text-swiggy-text-secondary">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-card border border-swiggy-border bg-swiggy-white shadow-swiggy-card">
      <table className="w-full text-left text-[13px]">
        <thead className="bg-swiggy-bg-grey text-swiggy-text-secondary uppercase text-[11px] font-bold tracking-wider">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                className={`px-4 py-3 ${col.align === 'right' ? 'text-right' : 'text-left'}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-swiggy-border text-swiggy-text-body">
          {rows.map((row, idx) => (
            <tr key={rowKey(row, idx)} className="hover:bg-swiggy-bg-grey/40">
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`px-4 py-3 ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
