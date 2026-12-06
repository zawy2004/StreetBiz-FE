import { Icon } from '@/components/common';
import { VERDICT_TONES } from '@/components/illustrations';
import type { PublicFoodSafety } from '@/features/vendor-map/community-api';
import { formatCalendarDay, formatVnDay } from '../price-board-format';

type Props = {
  foodSafety: PublicFoodSafety;
  /** Static labels in Vietnamese and English (the public /q page). */
  bilingual?: boolean;
};

function En({ children, bilingual }: { children: string; bilingual?: boolean }) {
  if (!bilingual) return null;
  return (
    <span lang="en" className="block text-[0.86em] font-normal opacity-80">
      {children}
    </span>
  );
}

/**
 * BUY-02: the stall's food safety, read live with the permit: whether the vendor signed the
 * food safety commitment, and each certificate still in force with the dishes it covers.
 * When no certificate is on file the card says so plainly; it never claims more than the
 * ward has recorded.
 */
export function FoodSafetyCard({ foodSafety, bilingual }: Props) {
  const ok = VERDICT_TONES.ok;
  const neutral = VERDICT_TONES.neutral;
  const signed = formatVnDay(foodSafety.commitmentAt);
  const certificates = foodSafety.certificates;

  return (
    <section
      aria-labelledby="food-safety-title"
      className="sb-pop flex flex-col gap-md rounded-[28px] bg-card p-md shadow-card ring-1 ring-border md:p-lg"
    >
      <div className="flex items-start gap-sm">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-tint-primary text-primary">
          <Icon name="silverware-fork-knife" size={20} color="currentColor" />
        </span>
        <h2
          id="food-safety-title"
          className="font-editorial text-[24px] font-semibold leading-tight tracking-[-0.01em] text-text md:text-[26px]"
        >
          An toàn thực phẩm
          {bilingual ? (
            <span lang="en" className="block text-[0.7em] font-normal text-muted">
              Food safety
            </span>
          ) : null}
        </h2>
      </div>

      <p
        className={`flex items-start gap-xs rounded-[16px] px-md py-sm text-body-md font-semibold ${
          signed ? `${ok.wash} ${ok.ink}` : `${neutral.wash} ${neutral.ink}`
        }`}
      >
        <Icon
          name={signed ? 'check-circle' : 'information-outline'}
          size={20}
          color="currentColor"
          className="mt-0.5 shrink-0"
        />
        <span>
          {signed
            ? `Đã ký cam kết an toàn thực phẩm ngày ${signed}.`
            : 'Chưa có cam kết an toàn thực phẩm trên StreetBiz.'}
          <En bilingual={bilingual}>
            {signed
              ? `Food safety commitment signed on ${signed}.`
              : 'No food safety commitment on StreetBiz yet.'}
          </En>
        </span>
      </p>

      {certificates.length > 0 ? (
        <ul className="flex flex-col gap-sm" aria-label="Giấy chứng nhận còn hiệu lực">
          {certificates.map((certificate) => (
            <li
              key={certificate.certificateNumber}
              className="flex flex-col gap-xs rounded-[18px] px-md py-sm ring-1 ring-border"
            >
              <div className="flex flex-wrap items-center gap-xs">
                <Icon
                  name="shield-check-outline"
                  size={20}
                  color="currentColor"
                  className={`shrink-0 ${ok.ink}`}
                />
                <p className="text-body-lg font-semibold text-text">
                  Giấy chứng nhận số {certificate.certificateNumber}
                </p>
              </div>
              <p className="text-body-md text-muted">
                {certificate.issuedBy ? `${certificate.issuedBy} · ` : ''}
                Cấp ngày {formatCalendarDay(certificate.issuedOn)} · còn hiệu lực đến{' '}
                <b className="text-text">{formatCalendarDay(certificate.expiresOn)}</b>
                <En bilingual={bilingual}>
                  {`Valid until ${formatCalendarDay(certificate.expiresOn)}`}
                </En>
              </p>
              {certificate.dishes.length > 0 ? (
                <div className="flex flex-col gap-1">
                  <p className="text-body-sm font-semibold text-muted">
                    Món được chứng nhận{bilingual ? ' · Certified dishes' : ''}
                  </p>
                  <ul className="flex flex-wrap gap-xs">
                    {certificate.dishes.map((dish) => (
                      <li
                        key={dish}
                        className={`rounded-full px-sm py-1 text-body-sm font-semibold ${ok.wash} ${ok.ink}`}
                      >
                        {dish}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-body-md text-muted">
          Quầy chưa có giấy chứng nhận an toàn thực phẩm còn hiệu lực trên StreetBiz.
          <En bilingual={bilingual}>
            This stall has no food safety certificate in force on StreetBiz.
          </En>
        </p>
      )}
    </section>
  );
}
