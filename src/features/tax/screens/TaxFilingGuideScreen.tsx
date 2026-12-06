import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { Button, Card, Icon, formatVnd } from '@/components/common';
import { ErrorState, LoadingState, showToast } from '@/components/feedback';
import { HelpTip } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import { StatusChip } from '@/components/status';
import { errorMessage, taxApi, type TaxPeriodDto, type TaxPeriodType } from '@/core/api';
import { isLiveApi } from '@/core/config/env';
import { saveFile } from '@/core/utils/save-file';
import { Disclaimer, FactRow, TaxNeedsServer, YearTabs } from '../components/TaxParts';
import {
  PERIOD_STATUS_LABEL,
  PERIOD_STATUS_TONE,
  currentTaxYear,
  formatDay,
  formatPercent,
} from '../tax-format';
import { useTaxDeclarations, useTaxFilingSheet } from '../useTax';

/** Which period to open first: the one in the link, else the next one due, else the first. */
function pickPeriod(periods: TaxPeriodDto[], wanted: string | null): TaxPeriodDto | undefined {
  const byKey = wanted
    ? periods.find((p) => `${p.periodType}-${p.periodNo}` === wanted)
    : undefined;
  if (byKey) return byKey;
  const open = periods
    .filter((p) => p.required && p.status !== 'FILED' && p.status !== 'NOT_YET')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return open[0] ?? periods.find((p) => p.required) ?? periods[0];
}

/**
 * "Hướng dẫn khai, nộp thuế": for one notice or quarter, the form to use, the figures StreetBiz
 * recorded, a reference tax for a quarter and the steps on eTax Mobile / the tax portal. StreetBiz
 * does not file anything: the household files itself and then confirms it here.
 */
export function TaxFilingGuideScreen() {
  const [params, setParams] = useSearchParams();
  const [year, setYear] = useState(currentTaxYear());
  const declarations = useTaxDeclarations(year);
  const periods = useMemo(() => declarations.data?.periods ?? [], [declarations.data]);
  const selected = pickPeriod(periods, params.get('period'));
  const sheet = useTaxFilingSheet(year, selected?.periodType, selected?.periodNo);
  const [downloading, setDownloading] = useState(false);

  const choose = (type: TaxPeriodType, no: number) =>
    setParams({ period: `${type}-${no}` }, { replace: true });

  const download = async () => {
    if (!selected) return;
    setDownloading(true);
    try {
      const blob = await taxApi.exportFilingSheet(year, selected.periodType, selected.periodNo);
      saveFile(
        blob,
        `so-lieu-khai-thue-${year}-${selected.periodType.toLowerCase()}-${selected.periodNo}.pdf`,
      );
    } catch (error) {
      showToast(errorMessage(error));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Screen>
      <AppHeader
        title="Hướng dẫn khai, nộp thuế"
        subtitle="Số liệu của kỳ và các bước tự khai trên kênh chính thức"
        back
      />
      {!isLiveApi ? (
        <TaxNeedsServer />
      ) : (
        <div className="flex flex-col gap-md">
          <section className="flex items-start gap-sm rounded-[20px] bg-tint-primary p-md text-body-md text-text">
            <span className="mt-0.5 text-primary">
              <Icon name="information-outline" size={22} color="currentColor" />
            </span>
            <p>
              StreetBiz <b>không khai, không nộp thuế thay</b> bạn. Màn này gom sẵn số liệu và các
              bước để bạn tự khai trên <b>eTax Mobile</b> hoặc <b>thuedientu.gdt.gov.vn</b>, rồi
              quay lại bấm “Tôi đã nộp” ở mục Thông báo & kê khai.
            </p>
          </section>

          <YearTabs year={year} onChange={setYear} />

          {declarations.isLoading ? (
            <LoadingState />
          ) : declarations.isError ? (
            <ErrorState
              message={errorMessage(declarations.error)}
              onRetry={() => declarations.refetch()}
            />
          ) : (
            <>
              <nav aria-label="Chọn kỳ" className="-mx-md overflow-x-auto px-md">
                <ul className="flex gap-xs pb-1">
                  {periods.map((period) => {
                    const active =
                      selected?.periodType === period.periodType &&
                      selected.periodNo === period.periodNo;
                    return (
                      <li key={`${period.periodType}-${period.periodNo}`}>
                        <button
                          type="button"
                          aria-pressed={active}
                          onClick={() => choose(period.periodType, period.periodNo)}
                          className={`flex min-h-[44px] flex-col items-start whitespace-nowrap rounded-[14px] px-sm py-1.5 text-left ring-1 transition-colors ${
                            active
                              ? 'bg-primary text-on-primary ring-primary'
                              : 'bg-card text-text ring-border hover:ring-text/30'
                          }`}
                        >
                          <span className="text-label font-semibold">{period.label}</span>
                          <span
                            className={`text-body-xs ${active ? 'text-on-primary/80' : 'text-muted'}`}
                          >
                            Hạn {formatDay(period.dueDate)} · {PERIOD_STATUS_LABEL[period.status]}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </nav>

              {sheet.isLoading ? (
                <LoadingState />
              ) : sheet.isError || !sheet.data ? (
                sheet.isError ? (
                  <ErrorState message={errorMessage(sheet.error)} onRetry={() => sheet.refetch()} />
                ) : null
              ) : (
                <div className="grid gap-md lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
                  <div className="flex min-w-0 flex-col gap-md">
                    <Card>
                      <div className="flex flex-wrap items-start justify-between gap-sm">
                        <div className="min-w-0">
                          <p className="text-label text-muted">Mẫu {sheet.data.formCode}</p>
                          <h2 className="text-headline-sm text-text">{sheet.data.formName}</h2>
                          <p className="text-body-sm text-muted">
                            {formatDay(sheet.data.start)} – {formatDay(sheet.data.end)} · hạn nộp{' '}
                            <b className="text-text">{formatDay(sheet.data.dueDate)}</b>
                          </p>
                        </div>
                        <StatusChip
                          label={PERIOD_STATUS_LABEL[sheet.data.status]}
                          tone={PERIOD_STATUS_TONE[sheet.data.status]}
                        />
                      </div>
                      <div className="mt-sm divide-y divide-border">
                        <FactRow
                          label="Doanh thu của kỳ (StreetBiz ghi nhận)"
                          value={formatVnd(sheet.data.total)}
                          strong
                        />
                        <FactRow
                          label="Trong đó: đơn hàng StreetBiz"
                          value={formatVnd(sheet.data.online)}
                        />
                        <FactRow
                          label="Trong đó: bán trực tiếp đã ghi sổ"
                          value={formatVnd(sheet.data.recorded)}
                        />
                        <FactRow
                          label="Luỹ kế từ đầu năm đến hết kỳ"
                          value={formatVnd(sheet.data.cumulativeThroughEnd)}
                          hint={`Ngưỡng không chịu thuế ${formatVnd(sheet.data.threshold)}/năm`}
                        />
                        {sheet.data.vatEstimate !== null && sheet.data.pitEstimate !== null ? (
                          <>
                            <FactRow
                              label="Thuế GTGT tham khảo"
                              value={formatVnd(sheet.data.vatEstimate)}
                              hint={`${formatPercent(sheet.data.vatRate)} doanh thu (${sheet.data.industryName})`}
                            />
                            <FactRow
                              label="Thuế TNCN tham khảo"
                              value={formatVnd(sheet.data.pitEstimate)}
                              hint={sheet.data.pitNote ?? undefined}
                            />
                          </>
                        ) : (
                          <FactRow
                            label="Thuế phải nộp kỳ này"
                            value="Không (chỉ thông báo doanh thu)"
                          />
                        )}
                      </div>
                      <div className="mt-sm flex flex-wrap gap-xs">
                        <Button
                          label={downloading ? 'Đang tải…' : 'Tải bản nháp số liệu (PDF)'}
                          variant="outline"
                          size="sm"
                          fullWidth={false}
                          loading={downloading}
                          onPress={() => void download()}
                        />
                        <Link
                          to="/vendor/tax/filings"
                          className="inline-flex min-h-[36px] items-center rounded-full px-sm text-label font-semibold text-primary hover:bg-tint-primary"
                        >
                          Đã nộp? Xác nhận ở Thông báo & kê khai
                        </Link>
                      </div>
                    </Card>

                    <Card>
                      <h2 className="mb-sm text-headline-sm text-text">Các bước tự khai</h2>
                      <ol className="flex flex-col gap-sm">
                        {sheet.data.steps.map((step, index) => (
                          <li key={step} className="flex items-start gap-sm">
                            <span
                              aria-hidden="true"
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-tint-primary font-sign text-[15px] font-bold text-primary"
                            >
                              {index + 1}
                            </span>
                            <span className="pt-1 text-body-md text-text">{step}</span>
                          </li>
                        ))}
                      </ol>
                    </Card>
                  </div>

                  <aside className="flex min-w-0 flex-col gap-md">
                    <Card>
                      <h2 className="mb-sm text-headline-sm text-text">
                        Kênh khai, nộp chính thức
                      </h2>
                      <ul className="flex flex-col gap-sm">
                        {sheet.data.channels.map((channel) => (
                          <li key={channel.name} className="text-body-md">
                            <p className="font-semibold text-text">
                              {channel.url ? (
                                <a
                                  href={channel.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-primary underline-offset-4 hover:underline"
                                >
                                  {channel.name}
                                </a>
                              ) : (
                                channel.name
                              )}
                            </p>
                            <p className="text-body-sm text-muted">{channel.description}</p>
                          </li>
                        ))}
                      </ul>
                    </Card>
                    <Card>
                      <h2 className="mb-xs text-headline-sm text-text">Cần nhớ trong năm</h2>
                      <ul className="flex list-disc flex-col gap-1 pl-md text-body-sm text-text">
                        <li>
                          Ghi sổ doanh thu hằng ngày; StreetBiz tự ghi đơn online, bạn ghi phần bán
                          trực tiếp.
                        </li>
                        <li>
                          Thông báo tài khoản ngân hàng, ví dùng để bán hàng cho cơ quan thuế (mẫu
                          01/BK-STK).
                        </li>
                        <li>
                          Doanh thu vượt ngưỡng: khai theo quý từ quý vượt, dùng hoá đơn điện tử,
                          quyết toán thuế TNCN năm.
                        </li>
                      </ul>
                      <p className="relative mt-xs flex items-center gap-1 text-body-xs text-muted">
                        Về các mẫu tờ khai
                        <HelpTip text={sheet.data.formsNote} />
                      </p>
                    </Card>
                  </aside>
                </div>
              )}
              {sheet.data ? <Disclaimer text={sheet.data.disclaimer} /> : null}
            </>
          )}
        </div>
      )}
    </Screen>
  );
}
