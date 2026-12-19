import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CASHFLOW_COLORS } from '../data/catalog';
import { formatLakhs, formatNumberIN, getTrailingMonthLabels } from '../lib/format';
import type { Financials } from '../types';

interface TooltipItem {
  name?: string | number;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
}

function CashflowTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipItem[];
  label?: string | number;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="min-w-[190px] rounded-xl border border-slate-200 bg-white/95 px-3.5 py-3 shadow-lift backdrop-blur">
      <p className="mb-1.5 text-[11px] font-extrabold text-navy-950">{label}</p>
      {payload.map((item) => (
        <div key={String(item.dataKey ?? item.name)} className="flex items-center justify-between gap-5 py-0.5">
          <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-slate-500">
            <span className="h-2 w-2 rounded-full" style={{ background: item.color ?? '#64748B' }} />
            {item.name}
          </span>
          <span className="font-mono text-[11.5px] font-semibold text-navy-950">
            {formatLakhs(Number(item.value ?? 0))}
          </span>
        </div>
      ))}
    </div>
  );
}

export function CashflowChart({
  financials,
  now,
  height = 290,
  showGst = true,
  showBook = true,
  showLegend = true,
}: {
  financials: Financials;
  now: Date;
  height?: number;
  showGst?: boolean;
  showBook?: boolean;
  showLegend?: boolean;
}) {
  const labels = getTrailingMonthLabels(now);
  const data = labels.map((label, index) => ({
    name: label.short,
    full: label.long,
    bank: financials.monthlyBankCredits[index] ?? 0,
    gst: financials.monthlyGstr3b[index] ?? 0,
    book: financials.monthlyBsRevenue[index] ?? 0,
  }));

  return (
    <div className="w-full min-w-0">
      {showLegend && (
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-semibold text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: CASHFLOW_COLORS.bank }} />
            Bank credits
          </span>
          {showGst && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-[3px] w-4 rounded-full" style={{ background: CASHFLOW_COLORS.gst }} />
              GSTR-3B turnover
            </span>
          )}
          {showBook && (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-[3px] w-4 rounded-full"
                style={{
                  backgroundImage: `repeating-linear-gradient(90deg, ${CASHFLOW_COLORS.book} 0 5px, transparent 5px 8px)`,
                }}
              />
              Balance sheet revenue
            </span>
          )}
        </div>
      )}
      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CASHFLOW_COLORS.grid} />
            <XAxis
              dataKey="name"
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: CASHFLOW_COLORS.muted, fontWeight: 600 }}
              dy={8}
              interval="preserveStartEnd"
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={54}
              tick={{ fontSize: 10.5, fill: CASHFLOW_COLORS.muted, fontWeight: 600 }}
              tickFormatter={(value: number) => `₹${formatNumberIN(value, 0)}L`}
            />
            <Tooltip
              content={<CashflowTooltip />}
              cursor={{ fill: 'rgba(15, 28, 46, 0.035)' }}
            />
            <Bar
              dataKey="bank"
              name="Bank credits"
              fill={CASHFLOW_COLORS.bank}
              radius={[5, 5, 0, 0]}
              barSize={18}
              fillOpacity={0.9}
            />
            {showGst && (
              <Line
                type="monotone"
                dataKey="gst"
                name="GSTR-3B turnover"
                stroke={CASHFLOW_COLORS.gst}
                strokeWidth={2.4}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: '#ffffff' }}
              />
            )}
            {showBook && (
              <Line
                type="monotone"
                dataKey="book"
                name="Balance sheet revenue"
                stroke={CASHFLOW_COLORS.book}
                strokeWidth={2.2}
                strokeDasharray="5 4"
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: '#ffffff' }}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
