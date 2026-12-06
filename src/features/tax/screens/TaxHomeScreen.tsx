import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { Button, Card, Icon, Money, formatVnd, type IconName } from '@/components/common';
import { ErrorState, LoadingState, showToast } from '@/components/feedback';
import { AppHeader, Screen, Section } from '@/components/layout';
import { StatusChip } from '@/components/status';
import { errorMessage, taxApi, type TaxObligationDto, type TaxOverviewDto } from '@/core/api';
import { LegalBasisLink } from '@/features/legal/components/LegalBasisLink';
import { isLiveApi } from '@/core/config/env';
import { saveFile } from '@/core/utils/save-file';
import { colors } from '@/theme';
import { RecordSalesBanner } from '../components/RecordSalesBanner';
import { Disclaimer, LevelChip, MonthBars, TaxNeedsServer, ThresholdGauge, YearTabs } from '../components/TaxParts';
import {
  GROUP_LABEL,
  PERIOD_STATUS_LABEL,
  PERIOD_STATUS_TONE,
  currentTaxYear,
  formatCompactVnd,
  formatDay,
} from '../tax-format';
import { useTaxOverview } from '../useTax';
import { HelpLine } from '@/components/forms';

function Standing({ overview }: { overview: TaxOverviewDto }) {
  const { revenue, policy, level, projection } = overview;
  const over = level === 'OVER';
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-sm">
        <div>
          <p className="text-body-sm text-muted">Doanh thu năm {overview.taxYear} đến nay</p>
          <Money amountVnd={revenue.total} size="lg" />
        </div>
        <div className="flex flex-wrap items-center gap-xs">
          <StatusChip label={GROUP_LABEL[overview.group]} tone="neutral" />
          <LevelChip level={level} />
        </div>
      </div>
      <p className="mt-2xs text-body-sm text-muted">{overview.groupDescription}</p>

      <div className="mt-md">
        <ThresholdGauge
          revenue={revenue.total}
          threshold={policy.revenueThreshold}
          level={level}
          projected={projection.enough ? projection.projectedRevenue : undefined}
        />
      </div>

      <p className="text-body-md text-text">
        {over
          ? `Đã vượt ngưỡng ${formatVnd(policy.revenueThreshold)} khoảng ${formatVnd(revenue.total - policy.revenueThreshold)}.`
          : `Còn ${formatVnd(overview.remainingToThreshold)} nữa là chạm ngưỡng ${formatVnd(policy.revenueThreshold)}/năm.`}
      </p>

      <dl className="mt-sm grid grid-cols-2 gap-sm border-t border-border pt-sm">
        <div>
          <dt className="text-body-xs text-muted">Từ đơn hàng StreetBiz</dt>
          <dd className="font-tabular text-body-lg text-text">{formatVnd(revenue.online)}</dd>
        </div>
        <div>
          <dt className="text-body-xs text-muted">Bán trực tiếp do hộ ghi</dt>
          <dd className="font-tabular text-body-lg text-text">{formatVnd(revenue.recorded)}</dd>
        </div>
      </dl>
    </Card>
  );
}

function Forecast({ overview }: { overview: TaxOverviewDto }) {
  const { projection } = overview;
  if (overview.yearEnded) return null;
  return (
    <Card>
      <div className="flex items-center gap-xs">
        <Icon name="chart-line" size={20} color={colors.primary} />
        <h2 className="text-headline-sm text-text">Dự báo cả năm</h2>
      </div>
      {projection.enough ? (
        <>
          <p className="mt-xs text-body-md text-text">
            Với mức bán trung bình {formatVnd(Math.round(projection.dailyRate))}/ngày, cả năm khoảng{' '}
            <strong className="font-tabular">{formatVnd(Math.round(projection.projectedRevenue))}</strong>{' '}
            (<span>{GROUP_LABEL[projection.projectedGroup]}</span>).
          </p>
          {projection.willCross && projection.crossingDate ? (
            <p className="mt-xs text-body-md font-semibold text-error">
              Dự kiến vượt ngưỡng vào {formatDay(projection.crossingDate)}.
            </p>
          ) : null}
          <HelpLine
            label="Dự đoán theo mức bán hiện tại"
            text={`Tính từ ${projection.daysOfData} ngày có bán hàng. Chỉ là dự đoán theo mức bán hiện tại.`}
            className="mt-xs text-body-xs text-muted"
          />
        </>
      ) : (
        <p className="mt-xs text-body-md text-muted">
          Chưa đủ dữ liệu để dự báo: cần ít nhất 14 ngày kể từ ngày bán đầu tiên (hiện có{' '}
          {projection.daysOfData} ngày).
        </p>
      )}
    </Card>
  );
}

function NextDeadline({ overview }: { overview: TaxOverviewDto }) {
  const navigate = useNavigate();
  const deadline = overview.nextDeadline;
  if (!deadline) return null;
  const late = deadline.daysLeft < 0;
  const near = !late && deadline.daysLeft <= 30;
  return (
    <section
      aria-label={late ? 'Việc thuế đã quá hạn' : 'Hạn thuế tiếp theo'}
      className={`rounded-[20px] p-md ring-1 md:p-lg ${
        late
          ? 'bg-[#FDEBEA] ring-[#B42318]/25 dark:bg-[#3A1414]'
          : near
            ? 'bg-[#FFF4DB] ring-[#C98A04]/30 dark:bg-[#3A2A0A]'
            : 'bg-card shadow-card ring-border/80'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-sm">
        <div className="min-w-0">
          <p className={`text-body-sm font-semibold ${late ? 'text-error' : 'text-muted'}`}>
            {late ? 'Đã quá hạn, cần làm ngay' : 'Hạn tiếp theo'}
          </p>
          <h2 className="text-headline-sm text-text">{deadline.label}</h2>
          <p className="text-body-md text-text">
            Hạn {formatDay(deadline.dueDate)} ·{' '}
            {late ? `quá hạn ${-deadline.daysLeft} ngày` : `còn ${deadline.daysLeft} ngày`}
          </p>
        </div>
        <StatusChip label={PERIOD_STATUS_LABEL[deadline.status]} tone={PERIOD_STATUS_TONE[deadline.status]} />
      </div>
      <HelpLine
        label="Bạn tự nộp thuế"
        text="Bạn tự nộp trên cổng của cơ quan thuế; sau đó xác nhận ở đây để StreetBiz ngừng nhắc."
        className="mt-xs text-body-sm text-muted"
      />
      <div className="mt-sm">
        <div className="flex flex-wrap gap-xs">
          <Button
            label="Số liệu & cách khai"
            fullWidth={false}
            onPress={() =>
              navigate(`/vendor/tax/guide?period=${deadline.periodType}-${deadline.periodNo}`)
            }
          />
          <Button
            label="Xác nhận đã nộp"
            variant="outline"
            fullWidth={false}
            onPress={() => navigate('/vendor/tax/filings')}
          />
        </div>
      </div>
    </section>
  );
}

/** Where to act on a duty: the screen that holds the figures, the form or the switch for it. */
const OBLIGATION_ACTION: Record<string, { label: string; path: string }> = {
  REGISTER_TAX_CODE: { label: 'Nhập mã số thuế', path: '/vendor/tax/settings' },
  KEEP_REVENUE_BOOK: { label: 'Mở sổ doanh thu', path: '/vendor/tax/ledger' },
  ANNUAL_REVENUE_NOTICE: { label: 'Số liệu & cách khai', path: '/vendor/tax/guide' },
  BANK_ACCOUNTS_NOTICE: { label: 'Đánh dấu đã thông báo', path: '/vendor/tax/settings' },
  DECLARE_PERIODIC: { label: 'Số liệu & cách khai', path: '/vendor/tax/guide' },
  EINVOICE: { label: 'Cập nhật hồ sơ thuế', path: '/vendor/tax/settings' },
  PAY_TAX: { label: 'Xem ước tính thuế', path: '/vendor/tax/estimate' },
  PROFIT_METHOD: { label: 'Xem ước tính thuế', path: '/vendor/tax/estimate' },
  PIT_FINALIZATION: { label: 'Số liệu & cách khai', path: '/vendor/tax/guide' },
};

function ObligationList({ items }: { items: TaxObligationDto[] }) {
  return (
    <ul className="divide-y divide-border">
      {items.map((item) => (
        <li key={item.code} className="flex gap-sm py-sm">
          <span aria-hidden="true" className="mt-0.5 shrink-0">
            <Icon
              name={item.done ? 'check-circle' : item.kind === 'TODO' ? 'circle-outline' : 'information-outline'}
              size={22}
              color={item.done ? colors.tertiary : colors.muted}
            />
          </span>
          <div className="min-w-0">
            <p className="text-body-lg font-medium text-text">
              {item.title}
              {item.done ? <span className="sr-only"> (đã xong)</span> : null}
            </p>
            <p className="text-body-sm text-muted">{item.detail}</p>
            {item.kind === 'TODO' && !item.done && OBLIGATION_ACTION[item.code] ? (
              <Link
                to={OBLIGATION_ACTION[item.code]!.path}
                className="mt-1 inline-flex min-h-[32px] items-center gap-1 text-label font-semibold text-primary underline-offset-4 hover:underline"
              >
                {OBLIGATION_ACTION[item.code]!.label}
                <Icon name="chevron-right" size={14} color="currentColor" />
              </Link>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

const LINKS: { icon: IconName; label: string; hint: string; path: string }[] = [
  { icon: 'receipt-text-outline', label: 'Sổ doanh thu', hint: 'Xem từng ngày, ghi bán trực tiếp', path: '/vendor/tax/ledger' },
  { icon: 'clipboard-text-outline', label: 'Thông báo & kê khai', hint: 'Các kỳ phải làm, xác nhận đã nộp', path: '/vendor/tax/filings' },
  { icon: 'file-document-outline', label: 'Hướng dẫn khai, nộp thuế', hint: 'Số liệu của kỳ, mẫu tờ khai, các bước trên eTax', path: '/vendor/tax/guide' },
  { icon: 'calculator', label: 'Ước tính thuế', hint: 'Số tham khảo theo doanh thu', path: '/vendor/tax/estimate' },
  { icon: 'cog-outline', label: 'Hồ sơ thuế', hint: 'Mã số thuế, tài khoản đã thông báo, quyền riêng tư', path: '/vendor/tax/settings' },
];

/** The duties still to do first; the ones done and the notes only fold away under them. */
function Obligations({ items }: { items: TaxObligationDto[] }) {
  const todo = items.filter((item) => item.kind === 'TODO' && !item.done);
  const rest = items.filter((item) => !(item.kind === 'TODO' && !item.done));
  return (
    <>
      <Card>
        {todo.length > 0 ? (
          <ObligationList items={todo} />
        ) : (
          <p className="flex items-center gap-xs text-body-md text-text">
            <Icon name="check-circle" size={20} color={colors.tertiary} />
            Không còn việc nào phải làm lúc này.
          </p>
        )}
      </Card>
      {rest.length > 0 ? (
        <details className="group rounded-[20px] bg-card p-md shadow-card ring-1 ring-border/80">
          <summary className="cursor-pointer list-none text-body-md font-semibold text-muted">
            Đã xong và thông tin thêm ({rest.length})
          </summary>
          <div className="mt-sm">
            <ObligationList items={rest} />
          </div>
        </details>
      ) : null}
    </>
  );
}

function Links() {
  const navigate = useNavigate();
  return (
    // The sidebar lists these pages from 1024px; the cards are for phones and tablets.
    <div className="grid gap-sm sm:grid-cols-2 lg:hidden">
      {LINKS.map((link) => (
        <Card key={link.path} onPress={() => navigate(link.path)}>
          <div className="flex items-center gap-sm">
            <Icon name={link.icon} size={28} color={colors.primary} weight="duotone" />
            <div className="min-w-0 flex-1">
              <p className="text-headline-sm text-text">{link.label}</p>
              <p className="text-body-sm text-muted">{link.hint}</p>
            </div>
            <Icon name="chevron-right" size={20} color={colors.muted} />
          </div>
        </Card>
      ))}
    </div>
  );
}

function Exports({ year }: { year: number }) {
  const [busy, setBusy] = useState<'xlsx' | 'pdf' | null>(null);
  const download = async (kind: 'xlsx' | 'pdf') => {
    setBusy(kind);
    try {
      const blob = await (kind === 'xlsx' ? taxApi.exportRevenueBook(year) : taxApi.exportSummary(year));
      saveFile(blob, kind === 'xlsx' ? `so-doanh-thu-${year}.xlsx` : `tong-hop-doanh-thu-${year}.pdf`);
    } catch (error) {
      showToast(errorMessage(error));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="flex flex-wrap gap-sm">
      <Button
        label="Tải sổ doanh thu (Excel)"
        variant="outline"
        fullWidth={false}
        loading={busy === 'xlsx'}
        disabled={busy !== null}
        icon={<Icon name="file-document-outline" size={18} />}
        onPress={() => void download('xlsx')}
      />
      <Button
        label="Tải bản tổng hợp (PDF)"
        variant="outline"
        fullWidth={false}
        loading={busy === 'pdf'}
        disabled={busy !== null}
        icon={<Icon name="file-document-outline" size={18} />}
        onPress={() => void download('pdf')}
      />
    </div>
  );
}

/**
 * The household's tax home: revenue against the no-tax threshold, the forecast, what it has to do
 * and the next date. StreetBiz keeps the numbers; the household files with the tax office itself.
 */
export function TaxHomeScreen() {
  const [year, setYear] = useState(currentTaxYear());
  const overview = useTaxOverview(year);
  const data = overview.data;

  return (
    <Screen>
      <AppHeader
        title="Thuế & doanh thu"
        subtitle="Số liệu tham khảo. StreetBiz không khai và không nộp thuế thay hộ."
      />
      {!isLiveApi ? (
        <TaxNeedsServer />
      ) : (
        <>
          <YearTabs year={year} onChange={setYear} />
          {overview.isLoading ? (
            <LoadingState />
          ) : overview.isError || !data ? (
            <ErrorState message={errorMessage(overview.error)} onRetry={() => overview.refetch()} />
          ) : (
            <>
              {/* Only on the current year: an earlier year's book is closed. */}
              {/* What to do first: a deadline (overdue ones loudest), then today's sales. */}
              <NextDeadline overview={data} />
              {data.taxYear === Number(data.today.slice(0, 4)) ? (
                <RecordSalesBanner lastRecordedDate={data.lastRecordedDate} today={data.today} />
              ) : null}
              <Standing overview={data} />
              <Forecast overview={data} />

              <Section title="Việc cần làm">
                <Obligations items={data.obligations} />
                {data.obligationsOnceOver.length > 0 ? (
                  <details className="group rounded-[20px] bg-card p-md shadow-card ring-1 ring-border/80">
                    <summary className="cursor-pointer list-none text-headline-sm text-text">
                      Nếu doanh thu vượt ngưỡng, bạn còn phải làm gì?
                    </summary>
                    <div className="mt-sm">
                      <ObligationList items={data.obligationsOnceOver} />
                    </div>
                  </details>
                ) : null}
              </Section>

              <Section title="Doanh thu theo tháng">
                <Card>
                  <MonthBars months={data.months} />
                </Card>
              </Section>

              <Links />
              <Exports year={data.taxYear} />

              <Disclaimer
                text={data.disclaimer}
                link={<LegalBasisLink anchor="thue" title={data.policy.legalBasis} />}
              />
              <p className="text-body-xs text-muted">
                Ngưỡng không chịu thuế {formatCompactVnd(data.policy.revenueThreshold)}/năm
                {data.policy.inherited ? `, theo quy định năm ${data.policy.taxYear} (chưa có quy định riêng cho năm ${data.taxYear})` : ''}
                .
              </p>
            </>
          )}
        </>
      )}
    </Screen>
  );
}
